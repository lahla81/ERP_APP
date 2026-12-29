const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const pool = require('../config/db');
const { authenticate, authorizeAny, logAudit } = require('../middleware/auth');
const { createSafeAudit, getUserId, isAdminUser, hasPermission, roundMoney } = require('../utils/routeHelpers');
const { applyTreasuryMovement } = require('../utils/treasuryLedger');
const {
  formatDateOnly,
  deductFromOldestBatches,
  restoreBatchesForSaleReturn,
  syncProductFromBatches,
} = require('../utils/batches');

const ALLOWED_PAYMENT_METHODS = ['cash', 'visa', 'instapay', 'wallet', 'credit'];
const ALLOWED_SETTLEMENT_METHODS = ['cash', 'visa', 'instapay', 'wallet'];

const PAYMENT_LABELS_AR = {
  cash: 'نقدي',
  visa: 'فيزا',
  instapay: 'إنستاباي',
  wallet: 'محفظة',
  credit: 'آجل',
};

const canManageInventory = (req) => hasPermission(req, 'inventory.manage');
const safeAudit = createSafeAudit(logAudit, 'POS_AUDIT');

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

router.use(authenticate);
router.use(authorizeAny(['pos.sell', 'pos.view_all_shifts', 'pos.view_today_invoices', 'users.manage']));

// ============================================================
// 1. إدارة الورديات (POS Shifts)
// ============================================================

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

    if (userId && Number(shift.user_id) !== Number(userId) && !isAdminUser(req)) {
      await client.query('ROLLBACK');
      return res.status(403).json({ message: 'لا يمكنك إغلاق وردية مفتوحة بواسطة مستخدم آخر' });
    }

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

router.get('/sales', async (req, res) => {
  const userId = getUserId(req);
  const shiftId = req.query.shift_id ? Number(req.query.shift_id) : null;
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  const admin = isAdminUser(req);
  const q = String(req.query.q ?? '').trim();

  const searchClause = `
    AND (
      $search::text = ''
      OR invoice_number ILIKE '%' || $search::text || '%'
      OR COALESCE(customer_name, '') ILIKE '%' || $search::text || '%'
      OR CAST(id AS text) = $search::text
    )
  `;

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
         ${searchClause.replaceAll('$search', '$3')}
         ORDER BY created_at DESC
         LIMIT $2`,
        [shiftId, limit, q]
      );
    } else {
      const perms = Array.isArray(req.user?.permissions) ? req.user.permissions : [];
      const viewAll = admin || perms.includes('pos.view_all_shifts');
      const todayOnly = !viewAll && perms.includes('pos.view_today_invoices');
      if (viewAll) {
        result = await pool.query(
          `SELECT * FROM sales_invoices
           WHERE TRUE
           ${searchClause.replaceAll('$search', '$2')}
           ORDER BY created_at DESC
           LIMIT $1`,
          [limit, q]
        );
      } else if (todayOnly) {
        result = await pool.query(
          `SELECT * FROM sales_invoices
           WHERE created_at::date = CURRENT_DATE
           ${searchClause.replaceAll('$search', '$2')}
           ORDER BY created_at DESC
           LIMIT $1`,
          [limit, q]
        );
      } else {
        result = await pool.query(
          `SELECT * FROM sales_invoices
           WHERE user_id = $1
           ${searchClause.replaceAll('$search', '$3')}
           ORDER BY created_at DESC
           LIMIT $2`,
          [userId, limit, q]
        );
      }
    }

    res.json(result.rows.map(formatInvoiceRow));
  } catch (err) {
    console.error('LIST SALES ERROR:', err);
    res.status(500).json({ message: 'خطأ في جلب الفواتير', error: err.message });
  }
});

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
    payment_method = 'cash',
    paid_amount,
    is_partial = false,
    partial_method = 'cash',
    treasury_id = null,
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
      if (byNameRes.rows.length > 0) resolvedCustomerId = byNameRes.rows[0].id;
    }

    const specialDiscountMap = new Map();
    if (resolvedCustomerId && aggregatedQty.size > 0) {
      const productIds = Array.from(aggregatedQty.keys());
      const discRows = await client.query(
        `SELECT product_id, discount_type, discount_value
         FROM customer_product_discounts
         WHERE customer_id = $1 AND product_id = ANY($2::int[]) AND is_active = TRUE`,
        [resolvedCustomerId, productIds]
      );
      for (const row of discRows.rows) {
        specialDiscountMap.set(Number(row.product_id), row);
      }
    }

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

      const { effectivePrice: baseUnitPrice } = getEffectivePrice(product);
      let unitPrice = baseUnitPrice;
      const d = specialDiscountMap.get(Number(product.id));
      if (d) {
        const val = Number(d.discount_value || 0);
        unitPrice =
          d.discount_type === 'amount'
            ? Math.max(0, roundMoney(baseUnitPrice - val))
            : Math.max(0, roundMoney(baseUnitPrice * (1 - val / 100)));
      }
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
    const extraChargeFinal = Number(
      (extraValAmount + (baseAfterDiscount * extraRateAmount) / 100).toFixed(2)
    );
    const extraChargeTitle =
      extraChargeFinal > 0 ? (String(extra_charge_name || '').trim().slice(0, 100) || 'إضافة') : '';
    const totalAmount = Number(
      (baseAfterDiscount + deliveryFeeAmount + extraChargeFinal).toFixed(2)
    );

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

    const invoiceNumber = generateInvoiceNumber();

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

    const collectedAmount = roundMoney(Math.max(0, effectivePaid - changeAmount));
    if (collectedAmount > 0 && !isCreditSale) {
      await applyTreasuryMovement(client, {
        voucherType: 'in',
        amount: collectedAmount,
        treasuryId: treasury_id,
        paymentMethod: storedPaymentMethod,
        partyType: resolvedCustomerId ? 'customer' : null,
        partyId: resolvedCustomerId,
        notes: `تحصيل فاتورة بيع ${invoice.invoice_number} - ${finalCustomerName}`,
        userId,
        enforceSufficientBalance: false,
      });
    }

    if (deliveryPaidDrawer && deliveryFeeAmount > 0) {
      await applyTreasuryMovement(client, {
        voucherType: 'out',
        amount: deliveryFeeAmount,
        treasuryId: treasury_id,
        paymentMethod: 'cash',
        partyType: null,
        partyId: null,
        notes: `مصاريف توصيل من الدرج - فاتورة ${invoice.invoice_number}`,
        userId,
        enforceSufficientBalance: false,
      });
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

router.post('/sales/:id/return-items', async (req, res) => {
  const userId = getUserId(req);
  const identifier = String(req.params.id).trim();
  const isNumeric = /^\d+$/.test(identifier);
  const { items = [], refund_method, treasury_id = null, reason = 'مرتجع مبيعات' } = req.body || {};

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: 'يرجى تحديد صنف واحد على الأقل للاسترجاع' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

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

    const refundLabelAr = PAYMENT_LABELS_AR[normalizedRefund] || normalizedRefund;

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
          `مرتجع فاتورة ${invoice.invoice_number} (${refundLabelAr}) - ${String(reason || '').trim()}`,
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
    const roundedRefund = Number(totalRefund.toFixed(2));

    const currentRemaining = Number(invoice.remaining_amount || 0);
    const nextRemaining =
      currentRemaining > 0 ? Math.max(0, Number((currentRemaining - roundedRefund).toFixed(2))) : 0;
    const nextPaymentStatus =
      currentRemaining > 0 ? (nextRemaining === 0 ? 'PAID' : 'PARTIAL') : invoice.payment_status || 'PAID';

    await client.query(
      `UPDATE sales_invoices
       SET status = $1,
           remaining_amount = $2,
           payment_status = $3
       WHERE id = $4`,
      [newStatus, nextRemaining, nextPaymentStatus, invoice.id]
    );

    if (roundedRefund > 0 && normalizedRefund !== 'credit') {
      await applyTreasuryMovement(client, {
        voucherType: 'out',
        amount: roundedRefund,
        treasuryId: treasury_id,
        paymentMethod: normalizedRefund,
        partyType: invoice.customer_id ? 'customer' : null,
        partyId: invoice.customer_id || null,
        notes: `مرتجع فاتورة ${invoice.invoice_number} - ${String(reason || '').trim()}`,
        userId,
        enforceSufficientBalance: true,
      });
    } else if (roundedRefund > 0 && normalizedRefund === 'credit' && invoice.customer_id) {
      await client.query('SAVEPOINT cust_ret_sp');
      try {
        await client.query(
          `INSERT INTO customer_payments (customer_id, amount, payment_method, notes, user_id, created_at)
           VALUES ($1, $2, 'credit_return', $3, $4, NOW())`,
          [
            invoice.customer_id,
            roundedRefund,
            `مرتجع آجل فاتورة ${invoice.invoice_number} - ${String(reason || '').trim()}`,
            userId,
          ]
        );
        await client.query('RELEASE SAVEPOINT cust_ret_sp');
      } catch (payErr) {
        await client.query('ROLLBACK TO SAVEPOINT cust_ret_sp');
        console.warn('CUSTOMER_CREDIT_RETURN_SYNC_SKIPPED:', payErr.message);
      }
    }

    await client.query('COMMIT');
    await safeAudit(
      userId,
      'RETURN_SALE',
      `مرتجع (${newStatus}) على فاتورة ${invoice.invoice_number} بقيمة ${roundedRefund.toFixed(2)} (${refundLabelAr}) | المتبقي: ${nextRemaining.toFixed(2)}`
    );

    res.json({
      message: allReturned
        ? 'تم تسجيل مرتجع كامل للفاتورة وتحديث المخزون بنجاح'
        : 'تم تسجيل المرتجع الجزئي وتحديث المخزون بنجاح',
      invoice_id: invoice.id,
      invoice_number: invoice.invoice_number,
      status: newStatus,
      remaining_amount: nextRemaining,
      payment_status: nextPaymentStatus,
      refund_method: normalizedRefund,
      total_refund: roundedRefund,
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

router.post('/returns/direct', async (req, res) => {
  const userId = getUserId(req);
  const {
    items = [],
    refund_method = 'cash',
    treasury_id = null,
    customer_id = null,
    customer_name = '',
    reason = 'مرتجع بيع مباشر (بدون فاتورة)',
  } = req.body || {};

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: 'يرجى اختيار صنف واحد على الأقل للاسترجاع' });
  }

  const normalizedRefund = String(refund_method || 'cash').trim().toLowerCase();
  if (!ALLOWED_PAYMENT_METHODS.includes(normalizedRefund)) {
    return res.status(400).json({ message: 'طريقة رد المبلغ غير مدعومة' });
  }

  const refundLabelAr = PAYMENT_LABELS_AR[normalizedRefund] || normalizedRefund;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let totalRefund = 0;
    const returnedSummary = [];
    const cleanReason = String(reason || '').trim() || 'مرتجع بيع مباشر (بدون فاتورة)';

    for (const rawItem of items) {
      const productId = Number(rawItem.product_id ?? rawItem.id);
      const qty = Number(rawItem.quantity);
      if (!Number.isInteger(productId) || productId <= 0 || !Number.isFinite(qty) || qty <= 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: 'بيانات أحد الأصناف أو كميته غير صالحة' });
      }

      const prodRes = await client.query(
        `SELECT id, name, sale_price, discount_price, cost_price
         FROM products WHERE id = $1 FOR UPDATE`,
        [productId]
      );
      if (prodRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ message: `الصنف رقم ${productId} غير موجود` });
      }

      const product = prodRes.rows[0];
      const unitPrice = roundMoney(
        rawItem.unit_price !== undefined && rawItem.unit_price !== ''
          ? Number(rawItem.unit_price)
          : getEffectivePrice(product).effectivePrice
      );
      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: `سعر الإرجاع غير صالح للصنف "${product.name}"` });
      }

      const lineRefund = roundMoney(qty * unitPrice);
      totalRefund = roundMoney(totalRefund + lineRefund);

      await client.query(
        `INSERT INTO product_batches (
           product_id, expiry_date, received_qty, remaining_qty, unit_cost, received_at, notes
         )
         VALUES ($1, NULL, $2, $2, $3, NOW(), $4)`,
        [product.id, qty, Number(product.cost_price || 0), `${cleanReason} (مرتجع مباشر)`]
      );
      await syncProductFromBatches(client, product.id);

      await client.query(
        `INSERT INTO stock_movements (product_id, change_qty, movement_type, reference_id, notes, user_id, created_at)
         VALUES ($1, $2, 'SALE_RETURN', NULL, $3, $4, NOW())`,
        [product.id, qty, `${cleanReason} (${refundLabelAr})`, userId]
      );

      returnedSummary.push({
        product_id: product.id,
        product_name: product.name,
        quantity: qty,
        unit_price: unitPrice,
        refund_amount: lineRefund,
      });
    }

    if (totalRefund > 0 && normalizedRefund !== 'credit') {
      await applyTreasuryMovement(client, {
        voucherType: 'out',
        amount: totalRefund,
        treasuryId: treasury_id,
        paymentMethod: normalizedRefund,
        partyType: customer_id ? 'customer' : null,
        partyId: customer_id ? Number(customer_id) : null,
        notes: `${cleanReason}${customer_name ? ` - عميل: ${customer_name}` : ''}`,
        userId,
        enforceSufficientBalance: true,
      });
    }

    await client.query('COMMIT');
    await safeAudit(
      userId,
      'DIRECT_RETURN_SALE',
      `مرتجع مباشر بدون فاتورة بقيمة ${totalRefund.toFixed(2)} (${refundLabelAr})`
    );
    res.status(201).json({
      message: 'تم تسجيل المرتجع المباشر بنجاح',
      refund_method: normalizedRefund,
      total_refund: totalRefund,
      returned_items: returnedSummary,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(err.status || 500).json({
      message: err.status === 400 ? err.message : 'حدث خطأ أثناء تنفيذ المرتجع المباشر',
    });
  } finally {
    client.release();
  }
});

module.exports = router;