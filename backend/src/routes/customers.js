const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { authenticate, authorizeAny } = require('../middleware/auth');
const { createSafeAudit, getUserId, isAdminUser, roundMoney } = require('../utils/routeHelpers');
const { logAudit } = require('../middleware/auth');
const safeAudit = createSafeAudit(logAudit, 'CUSTOMERS_AUDIT');
const { sendCsv, parseCsvRows } = require('../utils/csv');
const { applyTreasuryMovement } = require('../utils/treasuryLedger');

const ALLOWED_PAYMENT_METHODS = new Set(['cash', 'visa', 'instapay', 'wallet']);

router.use(authenticate);
router.use(authorizeAny(['customers.manage', 'customers.edit_address', 'pos.sell', 'users.manage']));

const buildCustomersQueryParams = (req) => ({
  q: String(req.query.q ?? '').trim(),
  creditorsOnly: req.query.creditors_only === 'true',
  debtorsOnly: req.query.debtors_only === 'true',
  inactiveOnly: req.query.inactive_only === 'true',
});

const fetchCustomersWithBalances = async (q) => {
  const result = await pool.query(
    `SELECT
       c.*,
       COALESCE(inv.total_sales, 0) AS invoice_sales,
       COALESCE(inv.total_remaining, 0) AS invoice_debt,
       COALESCE(pay.total_paid, 0) AS manual_payments,
       COALESCE(vch.voucher_in_extra, 0) AS voucher_in_extra,
       COALESCE(vch.voucher_out_total, 0) AS voucher_out_total,
       GREATEST(inv.last_invoice_at, pay.last_payment_at, vch.last_voucher_at, c.created_at) AS last_activity_at,
       inv.last_invoice_at,
       inv.last_invoice_number,
       COALESCE(inv.invoice_count, 0) AS invoice_count
     FROM customers c
     LEFT JOIN (
       SELECT
         customer_key,
         customer_id,
         c_name_key,
         SUM(COALESCE(total_amount, 0)) AS total_sales,
         SUM(COALESCE(remaining_amount, 0)) AS total_remaining,
         MAX(created_at) AS last_invoice_at,
         COUNT(*) AS invoice_count,
         (ARRAY_AGG(invoice_number ORDER BY created_at DESC))[1] AS last_invoice_number
       FROM (
         SELECT
           CASE
             WHEN customer_id IS NOT NULL THEN 'id:' || customer_id::text
             ELSE 'name:' || LOWER(TRIM(customer_name))
           END AS customer_key,
           customer_id,
           LOWER(TRIM(customer_name)) AS c_name_key,
           total_amount,
           remaining_amount,
           invoice_number,
           created_at
         FROM sales_invoices
         WHERE COALESCE(UPPER(status), '') <> 'CANCELLED'
       ) s
       GROUP BY customer_key, customer_id, c_name_key
     ) inv
       ON (inv.customer_id IS NOT NULL AND inv.customer_id = c.id)
       OR (inv.customer_id IS NULL AND inv.c_name_key = LOWER(TRIM(c.name)))
     LEFT JOIN (
       SELECT
         customer_id,
         SUM(amount) AS total_paid,
         MAX(created_at) AS last_payment_at
       FROM customer_payments
       GROUP BY customer_id
     ) pay ON pay.customer_id = c.id
     LEFT JOIN (
       SELECT
         v.party_id AS customer_id,
         COALESCE(SUM(
           CASE
             WHEN v.voucher_type = 'in'
               AND NOT EXISTS (
                 SELECT 1
                 FROM customer_payments cp
                 WHERE cp.customer_id = v.party_id
                   AND cp.amount = v.amount
                   AND ABS(EXTRACT(EPOCH FROM (cp.created_at - v.voucher_datetime))) < 60
               )
             THEN v.amount
             ELSE 0
           END
         ), 0) AS voucher_in_extra,
         COALESCE(SUM(
           CASE WHEN v.voucher_type = 'out' THEN v.amount ELSE 0 END
         ), 0) AS voucher_out_total,
         MAX(v.voucher_datetime) AS last_voucher_at
       FROM treasury_vouchers v
       WHERE v.party_type = 'customer' AND v.party_id IS NOT NULL
       GROUP BY v.party_id
     ) vch ON vch.customer_id = c.id
     WHERE (
       $1::text = ''
       OR c.name ILIKE '%' || $1::text || '%'
       OR CAST(c.id AS text) = $1::text
       OR COALESCE(c.phone1, '') ILIKE '%' || $1::text || '%'
       OR COALESCE(c.phone2, '') ILIKE '%' || $1::text || '%'
     )
     ORDER BY c.id ASC`,
    [q]
  );

  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

  return result.rows.map((r) => {
    const opening = Number(r.opening_balance || 0);
    const invoiceSales = Number(r.invoice_sales || 0);
    const manualPaid = Number(r.manual_payments || 0);
    const voucherInExtra = Number(r.voucher_in_extra || 0);
    const voucherOutTotal = Number(r.voucher_out_total || 0);

    const balance = roundMoney(
      opening + invoiceSales + voucherOutTotal - manualPaid - voucherInExtra
    );
    const lastActivity = r.last_invoice_at || r.last_activity_at || r.created_at;
    const isInactive = !lastActivity || new Date(lastActivity) < sixMonthsAgo;

    return {
      id: r.id,
      name: r.name,
      phone1: r.phone1 || '',
      phone2: r.phone2 || '',
      address: r.address || '',
      category: r.category || 'عادي',
      notes: r.notes || '',
      opening_balance: opening,
      balance,
      invoice_count: Number(r.invoice_count || 0),
      last_invoice_at: r.last_invoice_at || null,
      last_invoice_number: r.last_invoice_number || null,
      last_activity_at: lastActivity,
      is_inactive: isInactive,
      created_at: r.created_at,
    };
  });
};

const applyCustomerFilters = (rows, { creditorsOnly, debtorsOnly, inactiveOnly }) => {
  let filtered = rows;
  if (creditorsOnly && !debtorsOnly) {
    filtered = filtered.filter((r) => r.balance < 0);
  } else if (debtorsOnly && !creditorsOnly) {
    filtered = filtered.filter((r) => r.balance > 0);
  } else if (creditorsOnly && debtorsOnly) {
    filtered = filtered.filter((r) => r.balance !== 0);
  }
  if (inactiveOnly) {
    filtered = filtered.filter((r) => r.is_inactive);
  }
  return filtered;
};

/**
 * GET /api/customers
 */
router.get('/', async (req, res) => {
  const filters = buildCustomersQueryParams(req);
  try {
    const rows = await fetchCustomersWithBalances(filters.q);
    res.json(applyCustomerFilters(rows, filters));
  } catch (err) {
    console.error('LIST CUSTOMERS ERROR:', err);
    res.status(500).json({ message: 'خطأ في السيرفر أثناء جلب العملاء', error: err.message });
  }
});

/**
 * POST /api/customers
 */
router.post('/', async (req, res) => {
  const userId = getUserId(req);
  const {
    name,
    phone1 = '',
    phone2 = '',
    address = '',
    category = 'عادي',
    opening_balance = 0,
    notes = '',
  } = req.body || {};

  const cleanName = String(name || '').trim();
  if (!cleanName) {
    return res.status(400).json({ message: 'اسم العميل مطلوب' });
  }
  const openingNum = opening_balance === '' || opening_balance === null ? 0 : Number(opening_balance);
  if (!Number.isFinite(openingNum)) {
    return res.status(400).json({ message: 'الرصيد الافتتاحي غير صالح' });
  }

  try {
    const result = await pool.query(
      `INSERT INTO customers (name, phone1, phone2, address, category, opening_balance, notes, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
       RETURNING *`,
      [
        cleanName,
        String(phone1 || '').trim(),
        String(phone2 || '').trim(),
        String(address || '').trim(),
        String(category || 'عادي').trim() || 'عادي',
        Number(openingNum.toFixed(2)),
        String(notes || '').trim(),
      ]
    );

    await safeAudit(userId, 'CREATE_CUSTOMER', `إضافة عميل جديد: ${cleanName} (#${result.rows[0].id})`);
    res.status(201).json({ message: 'تم إضافة العميل بنجاح', customer: result.rows[0] });
  } catch (err) {
    console.error('CREATE CUSTOMER ERROR:', err);
    res.status(500).json({ message: 'تعذر إضافة العميل', error: err.message });
  }
});

/**
 * PUT /api/customers/:id
 */
router.put('/:id', async (req, res) => {
  const userId = getUserId(req);
  const id = Number(req.params.id);
  const {
    name,
    phone1 = '',
    phone2 = '',
    address = '',
    category = 'عادي',
    opening_balance = 0,
    notes = '',
  } = req.body || {};

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ message: 'رقم العميل غير صالح' });
  }
  const cleanName = String(name || '').trim();
  if (!cleanName) {
    return res.status(400).json({ message: 'اسم العميل مطلوب' });
  }
  const openingNum = opening_balance === '' || opening_balance === null ? 0 : Number(opening_balance);
  if (!Number.isFinite(openingNum)) {
    return res.status(400).json({ message: 'الرصيد الافتتاحي غير صالح' });
  }

  try {
    const perms = Array.isArray(req.user?.permissions) ? req.user.permissions : [];
    const addressOnly = !isAdminUser(req) && !perms.includes('customers.manage') && perms.includes('customers.edit_address');
    const result = addressOnly
      ? await pool.query(
          `UPDATE customers SET address = $1 WHERE id = $2 RETURNING *`,
          [String(address || '').trim(), id]
        )
      : await pool.query(
          `UPDATE customers
           SET name = $1, phone1 = $2, phone2 = $3, address = $4,
               category = $5, opening_balance = $6, notes = $7
           WHERE id = $8
           RETURNING *`,
          [
            cleanName,
            String(phone1 || '').trim(),
            String(phone2 || '').trim(),
            String(address || '').trim(),
            String(category || 'عادي').trim() || 'عادي',
            Number(openingNum.toFixed(2)),
            String(notes || '').trim(),
            id,
          ]
        );
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'العميل غير موجود' });
    }
    await safeAudit(userId, 'UPDATE_CUSTOMER', `تعديل بيانات العميل #${id} (${cleanName})`);
    res.json({ message: 'تم تحديث بيانات العميل بنجاح', customer: result.rows[0] });
  } catch (err) {
    console.error('UPDATE CUSTOMER ERROR:', err);
    res.status(500).json({ message: 'تعذر تحديث بيانات العميل', error: err.message });
  }
});

/**
 * DELETE /api/customers/:id
 */
router.delete('/:id', async (req, res) => {
  const userId = getUserId(req);
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ message: 'رقم العميل غير صالح' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query(`SELECT * FROM customers WHERE id = $1`, [id]);
    if (existing.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'العميل غير موجود' });
    }

    const invoicesCountRes = await client.query(
      `SELECT COUNT(*)::int AS cnt FROM sales_invoices WHERE customer_id = $1`,
      [id]
    );
    if (Number(invoicesCountRes.rows[0]?.cnt || 0) > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        message: 'لا يمكن حذف العميل لارتباطه بفواتير مبيعات؛ يمكنك تعديل بياناته أو إبقاء سجله',
      });
    }

    const cust = existing.rows[0];
    await client.query(`DELETE FROM customer_payments WHERE customer_id = $1`, [id]);
    await client.query(`DELETE FROM customers WHERE id = $1`, [id]);
    await client.query('COMMIT');

    await safeAudit(userId, 'DELETE_CUSTOMER', `حذف العميل #${id} (${cust.name})`);
    res.json({ message: `تم حذف العميل "${cust.name}" بنجاح` });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('DELETE CUSTOMER ERROR:', err);
    res.status(500).json({ message: 'تعذر حذف العميل', error: err.message });
  } finally {
    client.release();
  }
});

/**
 * POST /api/customers/:id/payments
 */
router.post('/:id/payments', async (req, res) => {
  const userId = getUserId(req);
  const customerId = Number(req.params.id);
  const { amount, payment_method = 'cash', treasury_id = null, notes = '' } = req.body || {};

  const numAmount = Number(amount);
  const normalizedMethod = String(payment_method || 'cash').toLowerCase();

  if (!Number.isInteger(customerId) || customerId <= 0) {
    return res.status(400).json({ message: 'رقم العميل غير صالح' });
  }
  if (!Number.isFinite(numAmount) || numAmount <= 0) {
    return res.status(400).json({ message: 'المبلغ المسدد يجب أن يكون أكبر من صفر' });
  }
  if (!ALLOWED_PAYMENT_METHODS.has(normalizedMethod)) {
    return res.status(400).json({ message: 'طريقة الدفع غير صالحة' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const custRes = await client.query(`SELECT id, name FROM customers WHERE id = $1`, [customerId]);
    if (custRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'العميل غير موجود' });
    }

    const roundedPay = Number(numAmount.toFixed(2));
    const cleanPayNotes = String(notes || '').trim();
    const insertRes = await client.query(
      `INSERT INTO customer_payments (customer_id, amount, payment_method, notes, user_id, created_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       RETURNING *`,
      [customerId, roundedPay, normalizedMethod, cleanPayNotes, userId]
    );
    await applyTreasuryMovement(client, {
      voucherType: 'in',
      amount: roundedPay,
      treasuryId: treasury_id,
      paymentMethod: normalizedMethod,
      partyType: 'customer',
      partyId: customerId,
      notes: cleanPayNotes || `تحصيل من العميل "${custRes.rows[0].name}"`,
      userId,
      enforceSufficientBalance: false,
    });
    await client.query('COMMIT');

    await safeAudit(
      userId,
      'CUSTOMER_PAYMENT',
      `تحصيل ${numAmount.toFixed(2)} من العميل "${custRes.rows[0].name}" (${normalizedMethod})`
    );
    res.status(201).json({ message: 'تم تسجيل الدفعة بنجاح', payment: insertRes.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('CUSTOMER PAYMENT ERROR:', err);
    res.status(500).json({ message: 'تعذر تسجيل الدفعة', error: err.message });
  } finally {
    client.release();
  }
});

/**
 * GET /api/customers/export
 */
router.get('/export', async (req, res) => {
  const filters = buildCustomersQueryParams(req);
  try {
    const allRows = await fetchCustomersWithBalances(filters.q);
    const rows = applyCustomerFilters(allRows, filters);

    const headers = [
      'id',
      'name',
      'phone1',
      'phone2',
      'address',
      'category',
      'opening_balance',
      'notes',
      'balance',
      'last_invoice_number',
      'last_invoice_at',
    ];

    const csvRows = rows.map((r) => [
      r.id,
      r.name,
      r.phone1,
      r.phone2,
      r.address,
      r.category,
      r.opening_balance,
      r.notes,
      r.balance,
      r.last_invoice_number || '',
      r.last_invoice_at ? new Date(r.last_invoice_at).toISOString() : '',
    ]);

    sendCsv(res, 'customers.csv', headers, csvRows);
  } catch (err) {
    console.error('EXPORT CUSTOMERS ERROR:', err);
    res.status(500).json({ message: 'تعذر تصدير العملاء', error: err.message });
  }
});

/**
 * POST /api/customers/import
 */
router.post('/import', async (req, res) => {
  const userId = getUserId(req);
  const dryRun = req.body?.dry_run === true;

  let rawRows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (!rawRows.length && typeof req.body?.csv_text === 'string') {
    const parsed = parseCsvRows(req.body.csv_text);
    if (parsed.length < 2) {
      return res.status(400).json({ message: 'الملف فارغ أو لا يحتوي على صفوف بيانات' });
    }
    const headerMap = parsed[0].map((h) => String(h).trim().toLowerCase());
    rawRows = parsed.slice(1).map((cells, idx) => {
      const obj = { _row: idx + 2 };
      headerMap.forEach((key, cIdx) => {
        obj[key] = cells[cIdx] ?? '';
      });
      return obj;
    });
  }

  if (!rawRows.length) {
    return res.status(400).json({ message: 'لا توجد صفوف صالحة للاستيراد' });
  }

  try {
    const existingRes = await pool.query(`SELECT id, name, phone1 FROM customers`);
    const byId = new Map(existingRes.rows.map((c) => [Number(c.id), c]));
    const byNamePhone = new Map(
      existingRes.rows.map((c) => [
        `${String(c.name || '').trim().toLowerCase()}|${String(c.phone1 || '').trim()}`,
        c,
      ])
    );

    const preview = [];
    const errors = [];

    rawRows.forEach((r, i) => {
      const rowNum = r._row ?? i + 2;
      const name = String(r.name ?? r['الاسم'] ?? r['اسم العميل'] ?? '').trim();
      if (!name) {
        errors.push({ row: rowNum, reason: 'اسم العميل مطلوب' });
        return;
      }

      const rawOpening = r.opening_balance ?? r['رصيد افتتاحي'] ?? 0;
      const openingNum = rawOpening === '' || rawOpening === null ? 0 : Number(rawOpening);
      if (!Number.isFinite(openingNum)) {
        errors.push({ row: rowNum, name, reason: 'الرصيد الافتتاحي غير رقمي' });
        return;
      }

      const phone1 = String(r.phone1 ?? r['تليفون 1'] ?? r['هاتف'] ?? '').trim();
      const phone2 = String(r.phone2 ?? r['تليفون 2'] ?? '').trim();
      const address = String(r.address ?? r['العنوان'] ?? '').trim();
      const category = String(r.category ?? r['التصنيف'] ?? 'عادي').trim() || 'عادي';
      const notes = String(r.notes ?? r['ملاحظات'] ?? '').trim();
      const idNum = Number(r.id ?? r['رقم العميل']);

      let matched = null;
      if (Number.isInteger(idNum) && idNum > 0 && byId.has(idNum)) {
        matched = byId.get(idNum);
      } else {
        const key = `${name.toLowerCase()}|${phone1}`;
        if (byNamePhone.has(key)) matched = byNamePhone.get(key);
      }

      preview.push({
        row: rowNum,
        id: matched ? matched.id : null,
        action: matched ? 'update' : 'insert',
        name,
        phone1,
        phone2,
        address,
        category,
        opening_balance: Number(openingNum.toFixed(2)),
        notes,
      });
    });

    if (dryRun) {
      return res.json({
        dry_run: true,
        summary: {
          total: rawRows.length,
          valid: preview.length,
          inserts: preview.filter((p) => p.action === 'insert').length,
          updates: preview.filter((p) => p.action === 'update').length,
          invalid: errors.length,
        },
        preview,
        errors,
      });
    }

    const client = await pool.connect();
    let inserted = 0;
    let updated = 0;
    try {
      await client.query('BEGIN');
      for (const item of preview) {
        if (item.action === 'update' && item.id) {
          await client.query(
            `UPDATE customers
             SET name = $1, phone1 = $2, phone2 = $3, address = $4,
                 category = $5, opening_balance = $6, notes = $7
             WHERE id = $8`,
            [item.name, item.phone1, item.phone2, item.address, item.category, item.opening_balance, item.notes, item.id]
          );
          updated++;
        } else {
          await client.query(
            `INSERT INTO customers (name, phone1, phone2, address, category, opening_balance, notes, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())`,
            [item.name, item.phone1, item.phone2, item.address, item.category, item.opening_balance, item.notes]
          );
          inserted++;
        }
      }
      await client.query('COMMIT');
      await safeAudit(userId, 'IMPORT_CUSTOMERS', `استيراد عملاء: إضافة ${inserted}، تحديث ${updated}`);
      res.json({ message: `تم الاستيراد (إضافة ${inserted}، تحديث ${updated})`, inserted, updated, errors });
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('IMPORT CUSTOMERS ERROR:', err);
      res.status(500).json({ message: 'تعذر حفظ الاستيراد', error: err.message });
    } finally {
      client.release();
    }
  } catch (err) {
    console.error('IMPORT CUSTOMERS PREVIEW ERROR:', err);
    res.status(500).json({ message: 'تعذر قراءة بيانات العملاء للاستيراد', error: err.message });
  }
});

/**
 * GET /api/customers/:id/statement
 */
router.get('/:id/statement', async (req, res) => {
  const customerId = Number(req.params.id);
  if (!Number.isInteger(customerId) || customerId <= 0) {
    return res.status(400).json({ message: 'رقم العميل غير صالح' });
  }

  try {
    const custRes = await pool.query(`SELECT * FROM customers WHERE id = $1`, [customerId]);
    if (custRes.rows.length === 0) {
      return res.status(404).json({ message: 'العميل غير موجود' });
    }
    const customer = custRes.rows[0];

    const invoicesRes = await pool.query(
      `SELECT * FROM sales_invoices
       WHERE (customer_id IS NOT NULL AND customer_id = $1)
          OR (customer_id IS NULL AND LOWER(TRIM(customer_name)) = LOWER(TRIM($2)))
       ORDER BY created_at DESC`,
      [customer.id, customer.name]
    );

    const invoiceIds = invoicesRes.rows.map((i) => i.id);
    const itemsByInvoice = {};
    if (invoiceIds.length > 0) {
      const itemsRes = await pool.query(
        `SELECT * FROM sales_items
         WHERE invoice_id = ANY($1::int[])
         ORDER BY id ASC`,
        [invoiceIds]
      );
      itemsRes.rows.forEach((it) => {
        if (!itemsByInvoice[it.invoice_id]) itemsByInvoice[it.invoice_id] = [];
        itemsByInvoice[it.invoice_id].push(it);
      });
    }

    const paymentsRes = await pool.query(
      `SELECT * FROM customer_payments
       WHERE customer_id = $1
       ORDER BY created_at DESC`,
      [customerId]
    );
    const vouchersRes = await pool.query(
      `SELECT id, voucher_type, amount, notes, voucher_datetime, created_at
       FROM treasury_vouchers
       WHERE party_type = 'customer' AND party_id = $1
       ORDER BY voucher_datetime DESC, id DESC`,
      [customerId]
    );
    res.json({
      customer,
      invoices: invoicesRes.rows.map((inv) => ({
        ...inv,
        items: itemsByInvoice[inv.id] || [],
      })),
      payments: paymentsRes.rows,
      vouchers: vouchersRes.rows,
    });
  } catch (err) {
    console.error('CUSTOMER STATEMENT ERROR:', err);
    res.status(500).json({ message: 'تعذر جلب كشف الحساب', error: err.message });
  }
});


/**
 * GET /api/customers/:id/discounts
 */
router.get(
  '/:id/discounts',
  authorizeAny(['customers.special_discounts', 'customers.manage', 'pos.sell', 'users.manage']),
  async (req, res) => {
    const customerId = Number(req.params.id);
    if (!Number.isInteger(customerId) || customerId <= 0) {
      return res.status(400).json({ message: 'رقم العميل غير صالح' });
    }
    try {
      const { rows } = await pool.query(
        `SELECT d.id, d.customer_id, d.product_id, d.discount_type, d.discount_value, d.is_active,
                p.name AS product_name, p.sale_price, p.barcode
         FROM customer_product_discounts d
         JOIN products p ON p.id = d.product_id
         WHERE d.customer_id = $1 AND d.is_active = TRUE
         ORDER BY d.id DESC`,
        [customerId]
      );
      res.json(rows);
    } catch (err) {
      console.error('GET CUSTOMER DISCOUNTS ERROR:', err);
      res.status(500).json({ message: 'تعذر جلب خصومات العميل', error: err.message });
    }
  }
);

/**
 * POST /api/customers/:id/discounts
 */
router.post(
  '/:id/discounts',
  authorizeAny(['customers.special_discounts', 'users.manage']),
  async (req, res) => {
    const customerId = Number(req.params.id);
    const productId = Number(req.body?.product_id);
    const discountType = req.body?.discount_type === 'amount' ? 'amount' : 'percent';
    const discountValue = Number(req.body?.discount_value);

    if (!Number.isInteger(customerId) || customerId <= 0 || !Number.isInteger(productId) || productId <= 0) {
      return res.status(400).json({ message: 'العميل أو الصنف غير صالح' });
    }
    if (!Number.isFinite(discountValue) || discountValue < 0) {
      return res.status(400).json({ message: 'قيمة الخصم غير صالحة' });
    }
    if (discountType === 'percent' && discountValue > 100) {
      return res.status(400).json({ message: 'نسبة الخصم لا يمكن أن تتجاوز 100%' });
    }

    try {
      const { rows } = await pool.query(
        `INSERT INTO customer_product_discounts
           (customer_id, product_id, discount_type, discount_value, created_by, is_active, updated_at)
         VALUES ($1, $2, $3, $4, $5, TRUE, NOW())
         ON CONFLICT (customer_id, product_id) DO UPDATE SET
           discount_type = EXCLUDED.discount_type,
           discount_value = EXCLUDED.discount_value,
           is_active = TRUE,
           updated_at = NOW()
         RETURNING *`,
        [customerId, productId, discountType, discountValue, getUserId(req)]
      );
      await safeAudit(
        getUserId(req),
        'SET_CUSTOMER_DISCOUNT',
        `خصم للعميل #${customerId} على الصنف #${productId}: ${discountValue} (${discountType})`
      );
      res.status(201).json({ message: 'تم حفظ الخصم الخاص بنجاح', discount: rows[0] });
    } catch (err) {
      console.error('SET CUSTOMER DISCOUNT ERROR:', err);
      res.status(500).json({ message: 'تعذر حفظ الخصم الخاص', error: err.message });
    }
  }
);

/**
 * DELETE /api/customers/:id/discounts/:discountId
 */
router.delete(
  '/:id/discounts/:discountId',
  authorizeAny(['customers.special_discounts', 'users.manage']),
  async (req, res) => {
    const customerId = Number(req.params.id);
    const discountId = Number(req.params.discountId);
    if (!Number.isInteger(customerId) || customerId <= 0 || !Number.isInteger(discountId) || discountId <= 0) {
      return res.status(400).json({ message: 'معرّف الخصم أو العميل غير صالح' });
    }
    try {
      const { rowCount } = await pool.query(
        'DELETE FROM customer_product_discounts WHERE id = $1 AND customer_id = $2',
        [discountId, customerId]
      );
      if (!rowCount) return res.status(404).json({ message: 'الخصم غير موجود' });
      await safeAudit(getUserId(req), 'DELETE_CUSTOMER_DISCOUNT', `حذف خصم #${discountId} للعميل #${customerId}`);
      res.json({ message: 'تم حذف الخصم الخاص بنجاح' });
    } catch (err) {
      console.error('DELETE CUSTOMER DISCOUNT ERROR:', err);
      res.status(500).json({ message: 'تعذر حذف الخصم', error: err.message });
    }
  }
);

module.exports = router;