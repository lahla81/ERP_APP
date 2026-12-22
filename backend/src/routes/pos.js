const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const pool = require('../config/db');
const { authenticate, authorize, logAudit } = require('../middleware/auth');
const {
  formatDateOnly,
  deductFromOldestBatches,
  restoreBatchesForSaleReturn,
} = require('../utils/batches');

const ALLOWED_PAYMENT_METHODS = ['cash', 'visa', 'instapay', 'wallet', 'credit'];
const ALLOWED_SETTLEMENT_METHODS = ['cash', 'visa', 'instapay', 'wallet'];

// دالة مساعدة لاستخراج معرّف المستخدم من التوكن بأمان
const getUserId = (req) =>
  req.user?.id ?? req.user?.userId ?? req.user?.user_id ?? null;

// دالة مساعدة للتحقق من صلاحية الأدمن
const isAdminUser = (req) => {
  const role = String(req.user?.role ?? req.user?.role_name ?? '').toLowerCase();
  const permissions = Array.isArray(req.user?.permissions) ? req.user.permissions : [];
  return (
    role === 'admin' ||
    role === 'super_admin' ||
    req.user?.is_admin === true ||
    permissions.includes('users.manage')
  );
};

// دالة مساعدة للتحقق من صلاحية إدارة المخزون (لإظهار سعر التكلفة)
const canManageInventory = (req) => {
  const permissions = Array.isArray(req.user?.permissions) ? req.user.permissions : [];
  return isAdminUser(req) || permissions.includes('inventory.manage');
};

// تسجيل حركة التدقيق بأمان بعد COMMIT حتى لا يُرجِع خطأ وهمياً إذا فشل اللوج
const safeAudit = async (userId, action, details) => {
  if (typeof logAudit !== 'function' || !userId) return;
  try {
    await logAudit(userId, action, details);
  } catch (err) {
    console.error('AUDIT LOG ERROR:', err.message);
  }
};

// دالة مساعدة لتوليد رقم فاتورة فريد غير قابل للتصادم
const generateInvoiceNumber = () => {
  const now = new Date();
  const datePart = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('');
  const randPart = crypto.randomInt(100000, 999999);
  const timeTail = Date.now().toString().slice(-4);
  return `INV-${datePart}-${timeTail}${randPart}`;
};

// حساب السعر الفعلي للصنف (الخصم يُطبَّق فقط إذا كان موجباً وأقل من سعر البيع)
const getEffectivePrice = (product) => {
  const salePrice = Number(product.sale_price || 0);
  const discountRaw = product.discount_price;
  const discountPrice =
    discountRaw !== null && discountRaw !== undefined && discountRaw !== ''
      ? Number(discountRaw)
      : NaN;
  const hasValidDiscount =
    Number.isFinite(discountPrice) && discountPrice > 0 && discountPrice < salePrice;
  return {
    effectivePrice: hasValidDiscount ? discountPrice : salePrice,
    hasValidDiscount,
  };
};

// توحيد حقول الفاتورة المرجعة للواجهة الأمامية
const formatInvoiceRow = (inv) => ({
  ...inv,
  delivery_fee: Number(inv.delivery_fee || 0),
  delivery_paid_from_drawer: Boolean(inv.delivery_paid_from_drawer),
  extra_charge_name: String(inv.extra_charge_name || ''),
  extra_charge_rate: Number(inv.extra_charge_rate || 0),
  extra_charge_value: Number(inv.extra_charge_value || 0),
  extra_charge_amount: Number(inv.extra_charge_amount || 0),
  total: Number(inv.total_amount || 0),
  paid_amount: Number(inv.paid_amount ?? inv.total_amount ?? 0),
  remaining_amount: Number(inv.remaining_amount || 0),
  change_amount: Number(inv.change_amount || 0),
  payment_status:
    inv.payment_status ||
    (String(inv.payment_method || '').toLowerCase() === 'credit'
      ? 'UNPAID'
      : Number(inv.remaining_amount || 0) > 0
      ? 'PARTIAL'
      : 'PAID'),
});

// تفعيل التحقق من التوكن وصلاحية نقطة البيع على جميع مسارات الكاشير
router.use(authenticate);
router.use((req, res, next) => {
  if (isAdminUser(req)) return next();
  if (typeof authorize === 'function') {
    return authorize('pos.sell')(req, res, next);
  }
  return next();
});

// ============================================================
// 1. إدارة الورديات (POS Shifts)
// ============================================================

/**
 * GET /api/pos/shifts/active
 * جلب الوردية المفتوحة حالياً للمستخدم المسجل دخوله
 */
router.get('/shifts/active', async (req, res) => {
  const userId = getUserId(req);
  if (!userId) {
    return res.status(400).json({ message: 'معرّف المستخدم (user_id) غير موجود في الطلب' });
  }

  try {
    const result = await pool.query(
      `SELECT * FROM pos_shifts
       WHERE user_id = $1 AND status = 'OPEN'
       ORDER BY opened_at DESC
       LIMIT 1`,
      [userId]
    );

    if (result.rows.length === 0) {
      return res.json(null);
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error('GET ACTIVE SHIFT ERROR:', err);
    res.status(500).json({ message: 'خطأ في السيرفر أثناء جلب الوردية النشطة', error: err.message });
  }
});

/**
 * GET /api/pos/shifts
 * عرض سجل الورديات (الأدمن يرى الجميع، والكاشير يرى وردياته فقط)
 */
router.get('/shifts', async (req, res) => {
  const userId = getUserId(req);
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));

  try {
    const result = isAdminUser(req)
      ? await pool.query(
          `SELECT ps.*, u.full_name AS user_name
           FROM pos_shifts ps
           LEFT JOIN users u ON ps.user_id = u.id
           ORDER BY ps.opened_at DESC
           LIMIT $1`,
          [limit]
        )
      : await pool.query(
          `SELECT ps.*, u.full_name AS user_name
           FROM pos_shifts ps
           LEFT JOIN users u ON ps.user_id = u.id
           WHERE ps.user_id = $1
           ORDER BY ps.opened_at DESC
           LIMIT $2`,
          [userId, limit]
        );
    res.json(result.rows);
  } catch (err) {
    console.error('LIST SHIFTS ERROR:', err);
    res.status(500).json({ message: 'خطأ في السيرفر أثناء جلب سجل الورديات', error: err.message });
  }
});

/**
 * POST /api/pos/shifts/open
 * فتح وردية جديدة — يستخدم قفل transaction لمنع فتح ورديتين متزامنتين
 * ويرفض الفتح (409) إذا كانت لدى المستخدم وردية مفتوحة بالفعل لإجباره على إغلاقها
 */
router.post('/shifts/open', async (req, res) => {
  const userId = getUserId(req);
  const openingRaw = req.body?.opening_cash ?? req.body?.openingCash ?? 0;
  const openingCash = openingRaw === '' ? 0 : Number(openingRaw);

  if (!userId) {
    return res.status(400).json({ message: 'معرّف المستخدم (user_id) غير موجود في الطلب' });
  }
  if (!Number.isFinite(openingCash) || openingCash < 0) {
    return res.status(400).json({ message: 'الرصيد الافتتاحي غير صالح' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // منع السباق (Race Condition) لنفس المستخدم عند النقر المزدوج السريع
    await client.query('SELECT pg_advisory_xact_lock($1)', [Number(userId)]);

    const openShift = await client.query(
      `SELECT * FROM pos_shifts
       WHERE user_id = $1 AND status = 'OPEN'
       ORDER BY opened_at DESC
       LIMIT 1`,
      [userId]
    );

    if (openShift.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        code: 'SHIFT_ALREADY_OPEN',
        message: 'لديك وردية مفتوحة بالفعل، يجب إغلاقها وجرد الدرج أولاً.',
        activeShift: openShift.rows[0],
      });
    }

    const roundedOpening = Number(openingCash.toFixed(2));
    const newShift = await client.query(
      `INSERT INTO pos_shifts (user_id, opening_cash, status, opened_at)
       VALUES ($1, $2, 'OPEN', NOW())
       RETURNING *`,
      [userId, roundedOpening]
    );

    await client.query('COMMIT');
    await safeAudit(userId, 'OPEN_SHIFT', `فتح وردية #${newShift.rows[0].id} برصيد ${roundedOpening.toFixed(2)}`);

    res.status(201).json({
      message: 'تم فتح الوردية بنجاح',
      shift: newShift.rows[0],
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('OPEN SHIFT ERROR:', err);
    res.status(500).json({ message: 'خطأ في السيرفر أثناء فتح الوردية', error: err.message });
  } finally {
    client.release();
  }
});

/**
 * POST /api/pos/shifts/:id/close
 * إغلاق الوردية وحساب النقدية المتوقعة (expected_cash) والمبيعات الآجلة والفرق تلقائياً
 * ملاحظة محاسبية: يحسب المحصَّل الفعلي (paid_amount - change_amount) حتى لا تُحسب
 * الفواتير الآجلة أو الجزء غير المدفوع من فواتير "سداد" كنقدية داخل الدرج.
 */
router.post('/shifts/:id/close', async (req, res) => {
  const shiftId = Number(req.params.id);
  const userId = getUserId(req);
  const actualCashRaw = req.body?.actual_cash ?? req.body?.actualCash;
  const actualCash =
    actualCashRaw === undefined || actualCashRaw === null || actualCashRaw === ''
      ? NaN
      : Number(actualCashRaw);
  const notes = String(req.body?.notes ?? '').trim();

  if (!Number.isInteger(shiftId) || shiftId <= 0) {
    return res.status(400).json({ message: 'رقم الوردية غير صالح' });
  }
  if (!Number.isFinite(actualCash) || actualCash < 0) {
    return res.status(400).json({
      message: 'يرجى إدخال النقدية الفعلية في الدرج (actual_cash) بشكل صحيح',
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const shiftRes = await client.query(
      `SELECT * FROM pos_shifts WHERE id = $1 FOR UPDATE`,
      [shiftId]
    );

    if (shiftRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'الوردية غير موجودة' });
    }

    const shift = shiftRes.rows[0];

    if (shift.status !== 'OPEN') {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'هذه الوردية مغلقة بالفعل' });
    }

    // إلزام صاحب الوردية بإغلاقها (مع السماح للأدمن عند الضرورة)
    if (userId && Number(shift.user_id) !== Number(userId) && !isAdminUser(req)) {
      await client.query('ROLLBACK');
      return res.status(403).json({ message: 'لا يمكنك إغلاق وردية مفتوحة بواسطة مستخدم آخر' });
    }

    // ملخص المحصَّل الفعلي حسب طريقة الدفع + إجمالي المبيعات الآجلة (remaining_amount)
    const salesSummaryRes = await client.query(
      `SELECT
         COALESCE(SUM(CASE WHEN LOWER(payment_method) = 'cash'
           THEN GREATEST(0, COALESCE(paid_amount, total_amount) - COALESCE(change_amount, 0))
           ELSE 0 END), 0) AS cash_sales,
         COALESCE(SUM(CASE WHEN LOWER(payment_method) = 'visa'
           THEN GREATEST(0, COALESCE(paid_amount, total_amount) - COALESCE(change_amount, 0))
           ELSE 0 END), 0) AS visa_sales,
         COALESCE(SUM(CASE WHEN LOWER(payment_method) = 'instapay'
           THEN GREATEST(0, COALESCE(paid_amount, total_amount) - COALESCE(change_amount, 0))
           ELSE 0 END), 0) AS instapay_sales,
         COALESCE(SUM(CASE WHEN LOWER(payment_method) = 'wallet'
           THEN GREATEST(0, COALESCE(paid_amount, total_amount) - COALESCE(change_amount, 0))
           ELSE 0 END), 0) AS wallet_sales,
         COALESCE(SUM(COALESCE(remaining_amount, 0)), 0) AS credit_sales,
         COALESCE(SUM(CASE WHEN COALESCE(delivery_paid_from_drawer, FALSE) = TRUE
           THEN COALESCE(delivery_fee, 0) ELSE 0 END), 0) AS delivery_cash_paid,
         COALESCE(SUM(total_amount), 0) AS total_sales,
         COUNT(*) AS invoice_count
       FROM sales_invoices
       WHERE shift_id = $1`,
      [shiftId]
    );

    // إجمالي المرتجعات النقدية لفواتير هذه الوردية، بحد أقصى ما دُفع نقداً فعلاً في كل فاتورة
    const cashReturnsRes = await client.query(
      `SELECT
         COALESCE(SUM(
           LEAST(
             GREATEST(0, COALESCE(inv.paid_amount, inv.total_amount) - COALESCE(inv.change_amount, 0)),
             CASE
               WHEN inv.subtotal > 0
                 THEN r.raw_return_val * (inv.total_amount::numeric / inv.subtotal::numeric)
               ELSE 0
             END
           )
         ), 0) AS cash_returns
       FROM sales_invoices inv
       INNER JOIN (
         SELECT
           si.invoice_id,
           SUM(si.returned_quantity * si.unit_price) AS raw_return_val
         FROM sales_items si
         WHERE COALESCE(si.returned_quantity, 0) > 0
         GROUP BY si.invoice_id
       ) r ON r.invoice_id = inv.id
       WHERE inv.shift_id = $1
         AND LOWER(inv.payment_method) = 'cash'`,
      [shiftId]
    );

    const summary = salesSummaryRes.rows[0];
    const openingCash = Number(shift.opening_cash || 0);
    const cashSales = Number(summary.cash_sales || 0);
    const cashReturns = Number(cashReturnsRes.rows[0]?.cash_returns || 0);
    const deliveryCashPaid = Number(summary.delivery_cash_paid || 0);
    const creditSales = Number(summary.credit_sales || 0);

    const expectedCash = Number((openingCash + cashSales - cashReturns - deliveryCashPaid).toFixed(2));
    const roundedActualCash = Number(actualCash.toFixed(2));
    const difference = Number((roundedActualCash - expectedCash).toFixed(2));

    const updatedShiftRes = await client.query(
      `UPDATE pos_shifts
       SET status = 'CLOSED',
           expected_cash = $1,
           actual_cash = $2,
           difference = $3,
           notes = CASE
             WHEN NULLIF($4::text, '') IS NOT NULL
               THEN CONCAT_WS(' | ', NULLIF(notes, ''), $4::text)
             ELSE notes
           END,
           closed_at = NOW()
       WHERE id = $5
       RETURNING *`,
      [expectedCash, roundedActualCash, difference, notes, shiftId]
    );

    await client.query('COMMIT');
    await safeAudit(
      userId,
      'CLOSE_SHIFT',
      `إغلاق وردية #${shiftId} | المتوقع: ${expectedCash.toFixed(2)} | الفعلي: ${roundedActualCash.toFixed(2)} | الفرق: ${difference.toFixed(2)} | توصيل من الدرج: ${deliveryCashPaid.toFixed(2)} | آجل: ${creditSales.toFixed(2)}`
    );

    res.json({
      message: 'تم إغلاق الوردية وجرد الدرج بنجاح',
      shift: updatedShiftRes.rows[0],
      summary: {
        opening_cash: openingCash,
        cash_sales: cashSales,
        cash_returns: Number(cashReturns.toFixed(2)),
        delivery_cash_paid: Number(deliveryCashPaid.toFixed(2)),
        expected_cash: expectedCash,
        actual_cash: roundedActualCash,
        difference,
        visa_sales: Number(summary.visa_sales || 0),
        instapay_sales: Number(summary.instapay_sales || 0),
        wallet_sales: Number(summary.wallet_sales || 0),
        credit_sales: Number(creditSales.toFixed(2)),
        total_sales: Number(summary.total_sales || 0),
        invoice_count: Number(summary.invoice_count || 0),
      },
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('CLOSE SHIFT ERROR:', err);
    res.status(500).json({ message: 'خطأ في السيرفر أثناء إغلاق الوردية', error: err.message });
  } finally {
    client.release();
  }
});

// ============================================================
// 2. المنتجات لشاشة الكاشير
// ============================================================

/**
 * GET /api/pos/products?q=...
 * جلب المنتجات النشطة مع إخفاء cost_price عن غير مديري المخزون
 */
router.get('/products', async (req, res) => {
  const search = String(req.query.q ?? '').trim();
  const includeCost = canManageInventory(req);

  try {
    const costColumn = includeCost ? 'cost_price,' : '';
    const result = await pool.query(
      `SELECT id, name, barcode, ${costColumn} sale_price, discount_price, stock_qty, unit, image_url, expiry_date
       FROM products
       WHERE COALESCE(is_active, TRUE) = TRUE
         AND (
           $1::text = ''
           OR name ILIKE '%' || $1::text || '%'
           OR COALESCE(barcode, '') ILIKE '%' || $1::text || '%'
         )
       ORDER BY name ASC
       LIMIT 300`,
      [search]
    );

    const products = result.rows.map((p) => {
      const { effectivePrice, hasValidDiscount } = getEffectivePrice(p);
      return {
        ...p,
        discount_price: hasValidDiscount ? Number(p.discount_price) : null,
        price: effectivePrice,
        stock: Number(p.stock_qty || 0),
      };
    });

    res.json(products);
  } catch (err) {
    console.error('POS PRODUCTS ERROR:', err);
    res.status(500).json({ message: 'خطأ في جلب المنتجات', error: err.message });
  }
});

// ============================================================
// 3. المبيعات والفواتير (Sales Invoices)
// ============================================================

/**
 * GET /api/pos/sales
 * قائمة أحدث الفواتير (مع التصفية بـ shift_id والتأكد من ملكية الوردية لغير الأدمن)
 */
router.get('/sales', async (req, res) => {
  const userId = getUserId(req);
  const shiftId = req.query.shift_id ? Number(req.query.shift_id) : null;
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  const admin = isAdminUser(req);

  try {
    let result;
    if (shiftId && Number.isInteger(shiftId) && shiftId > 0) {
      if (!admin) {
        const shiftCheck = await pool.query('SELECT user_id FROM pos_shifts WHERE id = $1', [shiftId]);
        if (shiftCheck.rows.length > 0 && Number(shiftCheck.rows[0].user_id) !== Number(userId)) {
          return res.status(403).json({ message: 'لا يمكنك عرض فواتير وردية مستخدم آخر' });
        }
      }
      result = await pool.query(
        `SELECT * FROM sales_invoices
         WHERE shift_id = $1
         ORDER BY created_at DESC
         LIMIT $2`,
        [shiftId, limit]
      );
    } else if (admin) {
      result = await pool.query(
        `SELECT * FROM sales_invoices
         ORDER BY created_at DESC
         LIMIT $1`,
        [limit]
      );
    } else {
      result = await pool.query(
        `SELECT * FROM sales_invoices
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT $2`,
        [userId, limit]
      );
    }

    res.json(result.rows.map(formatInvoiceRow));
  } catch (err) {
    console.error('LIST SALES ERROR:', err);
    res.status(500).json({ message: 'خطأ في جلب الفواتير', error: err.message });
  }
});

/**
 * GET /api/pos/sales/:id
 * جلب فاتورة محددة وبنودها — يقبل رقم الفاتورة التسلسلي (id) أو invoice_number
 */
router.get('/sales/:id', async (req, res) => {
  const identifier = String(req.params.id).trim();
  const isNumeric = /^\d+$/.test(identifier);

  try {
    const invRes = await pool.query(
      isNumeric
        ? `SELECT * FROM sales_invoices WHERE id = $1`
        : `SELECT * FROM sales_invoices WHERE invoice_number = $1`,
      [isNumeric ? Number(identifier) : identifier]
    );

    if (invRes.rows.length === 0) {
      return res.status(404).json({ message: 'لم يتم العثور على الفاتورة' });
    }

    const invoice = invRes.rows[0];
    const itemsRes = await pool.query(
      `SELECT * FROM sales_items WHERE invoice_id = $1 ORDER BY id ASC`,
      [invoice.id]
    );

    res.json({
      ...formatInvoiceRow(invoice),
      items: itemsRes.rows.map((item) => ({
        ...item,
        name: item.product_name,
        price: Number(item.unit_price),
        quantity: Number(item.quantity),
        returned_quantity: Number(item.returned_quantity || 0),
      })),
    });
  } catch (err) {
    console.error('GET SALE ERROR:', err);
    res.status(500).json({ message: 'خطأ في جلب تفاصيل الفاتورة', error: err.message });
  }
});

/**
 * POST /api/pos/sales
 * إنشاء فاتورة بيع جديدة (نقدي / فيزا / إنستاباي / محفظة / الأجل / سداد جزئي)
 */
router.post('/sales', async (req, res) => {
  const userId = getUserId(req);
  const {
    shift_id,
    customer_id,
    customerId,
    customer_name = 'عميل نقدي',
    items = [],
    discount = 0,
    delivery_fee = 0,
    delivery_paid_from_drawer = false,
    extra_charge_name = '',
    extra_charge_rate = 0,
    extra_charge_value = 0,
    extra_charge_amount,
    payment_method = 'cash',
    paid_amount,
    is_partial = false,
    partial_method = 'cash',
  } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: 'السلة فارغة، يجب إضافة صنف واحد على الأقل' });
  }

  const rawPayment = String(payment_method).trim().toLowerCase();
  const isPartialSale = is_partial === true || rawPayment === 'partial';
  const isCreditSale = !isPartialSale && rawPayment === 'credit';

  let storedPaymentMethod = rawPayment;
  if (isPartialSale) {
    const candidate = String(
      partial_method ?? (rawPayment !== 'partial' ? rawPayment : 'cash')
    )
      .trim()
      .toLowerCase();
    if (!ALLOWED_SETTLEMENT_METHODS.includes(candidate)) {
      return res.status(400).json({ message: 'طريقة سداد الجزء المدفوع غير مدعومة' });
    }
    storedPaymentMethod = candidate;
  } else if (!ALLOWED_PAYMENT_METHODS.includes(rawPayment)) {
    return res.status(400).json({ message: 'طريقة الدفع غير مدعومة' });
  }

  const cleanedCustomer = String(customer_name || '').trim();
  if ((isCreditSale || isPartialSale) && (!cleanedCustomer || cleanedCustomer === 'عميل نقدي')) {
    return res.status(400).json({
      message: isCreditSale
        ? 'يرجى إدخال اسم العميل عند البيع بالأجل'
        : 'يرجى إدخال اسم العميل لتسجيل الجزء المتبقي (الأجل) على حسابه',
    });
  }
  const finalCustomerName = cleanedCustomer || 'عميل نقدي';

  const discountAmount = discount === '' || discount === null ? 0 : Number(discount);
  if (!Number.isFinite(discountAmount) || discountAmount < 0) {
    return res.status(400).json({ message: 'قيمة الخصم غير صالحة' });
  }

  const deliveryFeeRaw = delivery_fee === '' || delivery_fee === null ? 0 : Number(delivery_fee);
  if (!Number.isFinite(deliveryFeeRaw) || deliveryFeeRaw < 0) {
    return res.status(400).json({ message: 'قيمة مصاريف التوصيل غير صالحة' });
  }
  const deliveryFeeAmount = Number(deliveryFeeRaw.toFixed(2));
  const deliveryPaidDrawer = deliveryFeeAmount > 0 ? Boolean(delivery_paid_from_drawer) : false;

  const extraRateRaw =
    extra_charge_rate === '' || extra_charge_rate === null ? 0 : Number(extra_charge_rate);
  const extraValRaw =
    extra_charge_value === '' || extra_charge_value === null ? 0 : Number(extra_charge_value);
  if (!Number.isFinite(extraRateRaw) || extraRateRaw < 0 || !Number.isFinite(extraValRaw) || extraValRaw < 0) {
    return res.status(400).json({ message: 'نسبة أو قيمة الإضافة غير صالحة' });
  }
  const extraRateAmount = Number(extraRateRaw.toFixed(2));
  const extraValAmount = Number(extraValRaw.toFixed(2));

  // تجميع الكميات حسب product_id لمنع تجاوز المخزون عند تكرار الصنف داخل نفس الطلب
  const aggregatedQty = new Map();
  for (const rawItem of items) {
    const productId = Number(rawItem.product_id ?? rawItem.id);
    const quantity = Number(rawItem.quantity);
    if (!Number.isInteger(productId) || productId <= 0 || !Number.isFinite(quantity) || quantity <= 0) {
      return res.status(400).json({ message: 'بيانات أحد الأصناف أو كميته غير صالحة' });
    }
    aggregatedQty.set(productId, Number(((aggregatedQty.get(productId) || 0) + quantity).toFixed(3)));
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. التحقق من الوردية المفتوحة وملكيتها
    let activeShift = null;
    if (shift_id) {
      const parsedShiftId = Number(shift_id);
      if (!Number.isInteger(parsedShiftId) || parsedShiftId <= 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: 'رقم الوردية غير صالح' });
      }
      const sRes = await client.query(
        `SELECT * FROM pos_shifts WHERE id = $1 FOR UPDATE`,
        [parsedShiftId]
      );
      activeShift = sRes.rows[0] || null;
      if (activeShift && userId && Number(activeShift.user_id) !== Number(userId) && !isAdminUser(req)) {
        await client.query('ROLLBACK');
        return res.status(403).json({ message: 'لا يمكنك تسجيل مبيعات على وردية مستخدم آخر' });
      }
    } else if (userId) {
      const sRes = await client.query(
        `SELECT * FROM pos_shifts
         WHERE user_id = $1 AND status = 'OPEN'
         ORDER BY opened_at DESC
         LIMIT 1
         FOR UPDATE`,
        [userId]
      );
      activeShift = sRes.rows[0] || null;
    }

    if (!activeShift || activeShift.status !== 'OPEN') {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'يجب فتح وردية أولاً قبل إتمام عملية البيع' });
    }

    // 2. التحقق من المنتجات والمخزون وحساب الإجمالي من قاعدة البيانات
    const preparedItems = [];
    let subtotal = 0;

    for (const [productId, quantity] of aggregatedQty.entries()) {
      const prodRes = await client.query(
        `SELECT id, name, sale_price, discount_price, cost_price, stock_qty, is_active
         FROM products
         WHERE id = $1
         FOR UPDATE`,
        [productId]
      );

      if (prodRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ message: `المنتج رقم ${productId} غير موجود` });
      }

      const product = prodRes.rows[0];
      if (product.is_active === false) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: `الصنف "${product.name}" مؤرشف وغير متاح للبيع` });
      }

      const availableQty = Number(product.stock_qty || 0);
      if (availableQty < quantity) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          message: `الكمية غير كافية للصنف "${product.name}" (المتاح: ${availableQty})`,
        });
      }

      const { effectivePrice: unitPrice } = getEffectivePrice(product);
      const costPrice = Number(product.cost_price || 0);
      const lineSubtotal = Number((unitPrice * quantity).toFixed(2));

      subtotal += lineSubtotal;
      preparedItems.push({
        product_id: product.id,
        product_name: product.name,
        quantity,
        unit_price: unitPrice,
        cost_price: costPrice,
        subtotal: lineSubtotal,
      });
    }

    subtotal = Number(subtotal.toFixed(2));
    if (discountAmount > subtotal) {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'قيمة الخصم لا يمكن أن تتجاوز إجمالي الفاتورة' });
    }

    const baseAfterDiscount = Math.max(0, Number((subtotal - discountAmount).toFixed(2)));
    const computedExtraAmount = Number(
      (extraValAmount + (baseAfterDiscount * extraRateAmount) / 100).toFixed(2)
    );
    const extraChargeFinal = computedExtraAmount;
    const extraChargeTitle =
      extraChargeFinal > 0 ? (String(extra_charge_name || '').trim().slice(0, 100) || 'إضافة') : '';
    const totalAmount = Number(
      (baseAfterDiscount + deliveryFeeAmount + extraChargeFinal).toFixed(2)
    );

    // 3. احتساب المسدد والمتبقي والباقي وحالة السداد
    let effectivePaid = totalAmount;
    let remainingAmount = 0;
    let changeAmount = 0;
    let paymentStatus = 'PAID';

    if (isPartialSale) {
      const parsedPaid =
        paid_amount !== undefined && paid_amount !== null && paid_amount !== ''
          ? Number(paid_amount)
          : NaN;

      if (!Number.isFinite(parsedPaid) || parsedPaid <= 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          message: 'يرجى إدخال المبلغ المسدد (أكبر من صفر)، أو اختيار زر "الأجل" إذا لم يُسدد شيء',
        });
      }
      if (parsedPaid >= totalAmount) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          message: 'المبلغ المدفوع يغطي كامل الفاتورة — اختر طريقة الدفع الكاملة بدلاً من "سداد"',
        });
      }

      effectivePaid = Number(parsedPaid.toFixed(2));
      remainingAmount = Number((totalAmount - effectivePaid).toFixed(2));
      changeAmount = 0;
      paymentStatus = 'PARTIAL';
    } else if (isCreditSale) {
      effectivePaid = 0;
      remainingAmount = totalAmount;
      changeAmount = 0;
      paymentStatus = totalAmount > 0 ? 'UNPAID' : 'PAID';
    } else {
      const finalPaid =
        paid_amount !== undefined && paid_amount !== null && paid_amount !== ''
          ? Number(paid_amount)
          : totalAmount;

      if (!Number.isFinite(finalPaid) || finalPaid < 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: 'المبلغ المدفوع غير صالح' });
      }

      if (storedPaymentMethod === 'cash' && finalPaid < totalAmount) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          message: `المبلغ المدفوع (${finalPaid.toFixed(2)}) أقل من صافي الفاتورة (${totalAmount.toFixed(2)}) — استخدم زر "سداد" أو "الأجل"`,
        });
      }

      effectivePaid = storedPaymentMethod === 'cash' ? Number(finalPaid.toFixed(2)) : totalAmount;
      changeAmount =
        storedPaymentMethod === 'cash'
          ? Math.max(0, Number((effectivePaid - totalAmount).toFixed(2)))
          : 0;
      remainingAmount = 0;
      paymentStatus = 'PAID';
    }
    const rawCustomerId = customer_id ?? customerId ?? null;
    let resolvedCustomerId =
      rawCustomerId !== null &&
      rawCustomerId !== '' &&
      Number.isInteger(Number(rawCustomerId)) &&
      Number(rawCustomerId) > 0
        ? Number(rawCustomerId)
        : null;

    if (resolvedCustomerId) {
      const custCheck = await client.query(`SELECT id FROM customers WHERE id = $1`, [resolvedCustomerId]);
      if (custCheck.rows.length === 0) resolvedCustomerId = null;
    }

    if (!resolvedCustomerId && cleanedCustomer && cleanedCustomer !== 'عميل نقدي') {
      const byNameRes = await client.query(
        `SELECT id FROM customers WHERE LOWER(TRIM(name)) = LOWER(TRIM($1)) ORDER BY id ASC LIMIT 1`,
        [cleanedCustomer]
      );
      if (byNameRes.rows.length > 0) {
        resolvedCustomerId = byNameRes.rows[0].id;
      }
    }
    const invoiceNumber = generateInvoiceNumber();

    // 4. حفظ رأس الفاتورة
    const invoiceRes = await client.query(
      `INSERT INTO sales_invoices (
         invoice_number, shift_id, user_id, customer_name, customer_id,
         subtotal, discount, delivery_fee, delivery_paid_from_drawer,
         extra_charge_name, extra_charge_rate, extra_charge_value, extra_charge_amount,
         total_amount, payment_method, paid_amount, remaining_amount,
         change_amount, payment_status, status, created_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, 'COMPLETED', NOW())
       RETURNING *`,
      [
        invoiceNumber,
        activeShift.id,
        userId,
        finalCustomerName,
        resolvedCustomerId,
        subtotal,
        Number(discountAmount.toFixed(2)),
        deliveryFeeAmount,
        deliveryPaidDrawer,
        extraChargeTitle,
        extraRateAmount,
        extraValAmount,
        extraChargeFinal,
        totalAmount,
        storedPaymentMethod,
        effectivePaid,
        remainingAmount,
        changeAmount,
        paymentStatus,
      ]
    );

    const invoice = invoiceRes.rows[0];
    const insertedItems = [];

    // 5. حفظ البنود + الخصم التلقائي من التشغيلة الأقدم / الأقرب انتهاءً (FEFO -> FIFO) + تسجيل حركة المخزون
    for (const item of preparedItems) {
      const { allocations, weighted_unit_cost } = await deductFromOldestBatches(
        client,
        item.product_id,
        item.quantity
      );

      const effectiveCost = weighted_unit_cost > 0 ? weighted_unit_cost : item.cost_price;

      const itemRes = await client.query(
        `INSERT INTO sales_items (
           invoice_id, product_id, product_name, quantity,
           unit_price, cost_price, subtotal, returned_quantity
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, 0)
         RETURNING *`,
        [
          invoice.id,
          item.product_id,
          item.product_name,
          item.quantity,
          item.unit_price,
          effectiveCost,
          item.subtotal,
        ]
      );
      const savedSaleItem = itemRes.rows[0];
      insertedItems.push(savedSaleItem);

      // ربط بند الفاتورة بالتشغيلات التي تم الخصم منها فعلياً لضمان دقة المرتجع
      for (const alloc of allocations) {
        await client.query(
          `INSERT INTO sales_item_batches (sale_item_id, batch_id, quantity, returned_quantity)
           VALUES ($1, $2, $3, 0)`,
          [savedSaleItem.id, alloc.batch_id, alloc.quantity]
        );
      }

      const batchNote = allocations
        .map((a) => {
          const expStr = formatDateOnly(a.expiry_date);
          return `تشغيلة #${a.batch_id} (×${a.quantity}${expStr ? ` / صلاحية: ${expStr}` : ''})`;
        })
        .join('، ');

      await client.query(
        `INSERT INTO stock_movements (
           product_id, change_qty, movement_type, reference_id, notes, user_id, created_at
         )
         VALUES ($1, $2, 'SALE', $3, $4, $5, NOW())`,
        [
          item.product_id,
          -item.quantity,
          invoice.id,
          `فاتورة بيع رقم ${invoice.invoice_number} | ${batchNote}`,
          userId,
        ]
      );
    }

    await client.query('COMMIT');
    await safeAudit(
      userId,
      'CREATE_SALE',
      `فاتورة بيع ${invoice.invoice_number} (${storedPaymentMethod}/${paymentStatus}) للعميل ${finalCustomerName} | الإجمالي: ${totalAmount.toFixed(2)} | توصيل: ${deliveryFeeAmount.toFixed(2)}${deliveryPaidDrawer ? ' (من الدرج)' : ''} | إضافة: ${extraChargeFinal.toFixed(2)} (${extraChargeTitle || '-'}) | المسدد: ${effectivePaid.toFixed(2)} | المتبقي: ${remainingAmount.toFixed(2)}`
    );

    res.status(201).json({
      message: isCreditSale
        ? `تم حفظ الفاتورة الآجلة (${invoice.invoice_number}) على حساب "${finalCustomerName}"`
        : isPartialSale
        ? `تم حفظ الفاتورة (${invoice.invoice_number}) — مسدد ${effectivePaid.toFixed(2)} ج.م ومتبقي ${remainingAmount.toFixed(2)} ج.م`
        : `تم حفظ الفاتورة (${invoice.invoice_number}) وتحديث المخزون بنجاح`,
      invoice: {
        ...formatInvoiceRow(invoice),
        items: insertedItems,
      },
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('CREATE SALE ERROR:', err);
    const status = err.status || 500;
    res.status(status).json({
      message: status === 400 ? err.message : 'حدث خطأ أثناء حفظ الفاتورة',
      error: err.message,
    });
  } finally {
    client.release();
  }
});

// ============================================================
// 4. المرتجعات الجزئية والكلية (Partial / Full Returns)
// ============================================================

/**
 * POST /api/pos/sales/:id/return-items
 * تنفيذ مرتجع جزئي أو كلي لبنود فاتورة مع إرجاع الكميات للمخزون وتسجيل الحركة
 */
router.post('/sales/:id/return-items', async (req, res) => {
  const userId = getUserId(req);
  const identifier = String(req.params.id).trim();
  const isNumeric = /^\d+$/.test(identifier);
  const { items = [], refund_method, reason = 'مرتجع مبيعات' } = req.body || {};

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: 'يرجى تحديد صنف واحد على الأقل للاسترجاع' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. جلب الفاتورة وقفلها لمنع التعديل المتزامن
    const invRes = await client.query(
      isNumeric
        ? `SELECT * FROM sales_invoices WHERE id = $1 FOR UPDATE`
        : `SELECT * FROM sales_invoices WHERE invoice_number = $1 FOR UPDATE`,
      [isNumeric ? Number(identifier) : identifier]
    );

    if (invRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'الفاتورة غير موجودة' });
    }

    const invoice = invRes.rows[0];

    const normalizedRefund = refund_method
      ? String(refund_method).trim().toLowerCase()
      : String(invoice.payment_method || 'cash').trim().toLowerCase();
    if (!ALLOWED_PAYMENT_METHODS.includes(normalizedRefund)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'طريقة رد المبلغ غير مدعومة' });
    }

    const itemsRes = await client.query(
      `SELECT * FROM sales_items WHERE invoice_id = $1 FOR UPDATE`,
      [invoice.id]
    );

    const dbItemsById = new Map();
    const dbItemsByProductId = new Map();
    const remainingById = new Map();

    for (const row of itemsRes.rows) {
      const remaining = Math.max(0, Number(row.quantity) - Number(row.returned_quantity || 0));
      dbItemsById.set(Number(row.id), row);
      dbItemsByProductId.set(Number(row.product_id), row);
      remainingById.set(Number(row.id), remaining);
    }

    // حساب نسبة الخصم المطبقة على الفاتورة الأصلية حتى لا يُرد مبلغ أكبر مما دُفع
    const invoiceSubtotal = Number(invoice.subtotal || 0);
    const invoiceTotal = Number(invoice.total_amount || 0);
    const discountRatio = invoiceSubtotal > 0 ? invoiceTotal / invoiceSubtotal : 1;

    let totalRefund = 0;
    const returnedSummary = [];

    for (const reqItem of items) {
      const qty = Number(reqItem.quantity);
      if (!Number.isFinite(qty) || qty < 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: 'تم إدخال كمية مرتجع غير صالحة' });
      }
      if (qty === 0) continue;

      const saleItem = reqItem.sale_item_id
        ? dbItemsById.get(Number(reqItem.sale_item_id))
        : dbItemsByProductId.get(Number(reqItem.product_id));

      if (!saleItem) {
        await client.query('ROLLBACK');
        return res.status(404).json({ message: 'أحد الأصناف المطلوب إرجاعها غير موجود بهذه الفاتورة' });
      }

      const maxReturnable = remainingById.get(Number(saleItem.id)) || 0;
      if (qty > maxReturnable) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          message: `الكمية المرتجعة للصنف "${saleItem.product_name}" أكبر من المتاح للاسترجاع (${maxReturnable})`,
        });
      }

      remainingById.set(Number(saleItem.id), Number((maxReturnable - qty).toFixed(3)));

      const lineRefund = Number((qty * Number(saleItem.unit_price) * discountRatio).toFixed(2));
      totalRefund += lineRefund;

      await client.query(
        `UPDATE sales_items
         SET returned_quantity = COALESCE(returned_quantity, 0) + $1
         WHERE id = $2`,
        [qty, saleItem.id]
      );

      // إعادة الكمية المرتجعة لنفس التشغيلات التي خُصمت منها الفاتورة الأصلية (ويزامن products تلقائياً)
      await restoreBatchesForSaleReturn(client, saleItem, qty);

      await client.query(
        `INSERT INTO stock_movements (
           product_id, change_qty, movement_type, reference_id, notes, user_id, created_at
         )
         VALUES ($1, $2, 'SALE_RETURN', $3, $4, $5, NOW())`,
        [
          saleItem.product_id,
          qty,
          invoice.id,
          `مرتجع فاتورة ${invoice.invoice_number} (${normalizedRefund}) - ${String(reason || '').trim()}`,
          userId,
        ]
      );

      returnedSummary.push({
        sale_item_id: saleItem.id,
        product_id: saleItem.product_id,
        product_name: saleItem.product_name,
        quantity: qty,
        refund_amount: lineRefund,
      });
    }

    if (returnedSummary.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'لا توجد كميات صالحة للاسترجاع' });
    }

    const allReturned = Array.from(remainingById.values()).every((rem) => rem <= 0);
    const newStatus = allReturned ? 'RETURNED' : 'PARTIAL_RETURN';

    await client.query(
      `UPDATE sales_invoices
       SET status = $1
       WHERE id = $2`,
      [newStatus, invoice.id]
    );

    await client.query('COMMIT');
    await safeAudit(
      userId,
      'RETURN_SALE',
      `مرتجع (${newStatus}) على فاتورة ${invoice.invoice_number} بقيمة ${totalRefund.toFixed(2)} (${normalizedRefund})`
    );

    res.json({
      message: allReturned
        ? 'تم تسجيل مرتجع كامل للفاتورة وتحديث المخزون بنجاح'
        : 'تم تسجيل المرتجع الجزئي وتحديث المخزون بنجاح',
      invoice_id: invoice.id,
      invoice_number: invoice.invoice_number,
      status: newStatus,
      refund_method: normalizedRefund,
      total_refund: Number(totalRefund.toFixed(2)),
      returned_items: returnedSummary,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('RETURN ITEMS ERROR:', err);
    const status = err.status || 500;
    res.status(status).json({
      message: status === 400 ? err.message : 'حدث خطأ أثناء تنفيذ المرتجع',
      error: err.message,
    });
  } finally {
    client.release();
  }
});

module.exports = router;
