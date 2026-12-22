const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { authenticate, authorize, logAudit } = require('../middleware/auth');

const getUserId = (req) =>
  req.user?.id ?? req.user?.userId ?? req.user?.user_id ?? null;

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

const safeAudit = async (userId, action, details) => {
  if (typeof logAudit !== 'function' || !userId) return;
  try {
    await logAudit(userId, action, details);
  } catch (err) {
    console.error('AUDIT LOG ERROR:', err.message);
  }
};

router.use(authenticate);
router.use((req, res, next) => {
  if (isAdminUser(req)) return next();
  if (typeof authorize === 'function') {
    return authorize('pos.sell')(req, res, next);
  }
  return next();
});

/**
 * GET /api/customers
 * جلب جميع العملاء مع حساب الرصيد (مدين / دائن) وآخر فاتورة بيع (بالـ customer_id أولاً ثم بالاسم للفواتير القديمة)
 * query: q, creditors_only, debtors_only, inactive_only
 */
router.get('/', async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  const creditorsOnly = req.query.creditors_only === 'true';
  const debtorsOnly = req.query.debtors_only === 'true';
  const inactiveOnly = req.query.inactive_only === 'true';

  try {
    const result = await pool.query(
      `SELECT
         c.*,
         COALESCE(inv.total_remaining, 0) AS invoice_debt,
         COALESCE(pay.total_paid, 0) AS manual_payments,
         (COALESCE(inv.total_remaining, 0) - COALESCE(pay.total_paid, 0)) AS net_balance,
         GREATEST(inv.last_invoice_at, pay.last_payment_at, c.created_at) AS last_activity_at,
         inv.last_invoice_at,
         inv.last_invoice_number,
         COALESCE(inv.invoice_count, 0) AS invoice_count
       FROM customers c
       LEFT JOIN (
         SELECT
           customer_key,
           customer_id,
           c_name_key,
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
             remaining_amount,
             invoice_number,
             created_at
           FROM sales_invoices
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

    let rows = result.rows.map((r) => {
      const opening = Number(r.opening_balance || 0); // موجب = مدين (عليه)، سالب = دائن (له)
      const invoiceDebt = Number(r.invoice_debt || 0);
      const manualPaid = Number(r.manual_payments || 0);
      const balance = Number((opening + invoiceDebt - manualPaid).toFixed(2));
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
        balance, // > 0 مدين (عليه) | < 0 دائن (له)
        invoice_count: Number(r.invoice_count || 0),
        last_invoice_at: r.last_invoice_at || null,
        last_invoice_number: r.last_invoice_number || null,
        last_activity_at: lastActivity,
        is_inactive: isInactive,
        created_at: r.created_at,
      };
    });

    if (creditorsOnly && !debtorsOnly) {
      rows = rows.filter((r) => r.balance < 0);
    } else if (debtorsOnly && !creditorsOnly) {
      rows = rows.filter((r) => r.balance > 0);
    } else if (creditorsOnly && debtorsOnly) {
      rows = rows.filter((r) => r.balance !== 0);
    }

    if (inactiveOnly) {
      rows = rows.filter((r) => r.is_inactive);
    }

    res.json(rows);
  } catch (err) {
    console.error('LIST CUSTOMERS ERROR:', err);
    res.status(500).json({ message: 'خطأ في السيرفر أثناء جلب العملاء', error: err.message });
  }
});

/**
 * POST /api/customers
 * إضافة عميل جديد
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
 * تعديل بيانات عميل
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
    const result = await pool.query(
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
 * حذف عميل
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
 * تسجيل دفعة تحصيل / سداد من عميل
 */
router.post('/:id/payments', async (req, res) => {
  const userId = getUserId(req);
  const customerId = Number(req.params.id);
  const { amount, payment_method = 'cash', notes = '' } = req.body || {};

  const numAmount = Number(amount);
  if (!Number.isInteger(customerId) || customerId <= 0) {
    return res.status(400).json({ message: 'رقم العميل غير صالح' });
  }
  if (!Number.isFinite(numAmount) || numAmount <= 0) {
    return res.status(400).json({ message: 'المبلغ المسدد يجب أن يكون أكبر من صفر' });
  }

  try {
    const custRes = await pool.query(`SELECT id, name FROM customers WHERE id = $1`, [customerId]);
    if (custRes.rows.length === 0) {
      return res.status(404).json({ message: 'العميل غير موجود' });
    }

    const insertRes = await pool.query(
      `INSERT INTO customer_payments (customer_id, amount, payment_method, notes, user_id, created_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       RETURNING *`,
      [customerId, Number(numAmount.toFixed(2)), String(payment_method || 'cash'), String(notes || '').trim(), userId]
    );

    await safeAudit(
      userId,
      'CUSTOMER_PAYMENT',
      `تحصيل ${numAmount.toFixed(2)} من العميل "${custRes.rows[0].name}" (${payment_method})`
    );
    res.status(201).json({ message: 'تم تسجيل الدفعة بنجاح', payment: insertRes.rows[0] });
  } catch (err) {
    console.error('CUSTOMER PAYMENT ERROR:', err);
    res.status(500).json({ message: 'تعذر تسجيل الدفعة', error: err.message });
  }
});

const csvEscape = (val) => {
  const s = String(val ?? '');
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

const parseCsvRows = (text) => {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const clean = String(text || '').replace(/^\uFEFF/, '');

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && next === '\n') i++;
      row.push(field.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
};

/**
 * GET /api/customers/export
 * تصدير العملاء إلى CSV (UTF-8 BOM) بنفس فلاتر القائمة الحالية
 */
router.get('/export', async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  const creditorsOnly = req.query.creditors_only === 'true';
  const debtorsOnly = req.query.debtors_only === 'true';
  const inactiveOnly = req.query.inactive_only === 'true';

  try {
    const result = await pool.query(
      `SELECT
         c.*,
         COALESCE(inv.total_remaining, 0) AS invoice_debt,
         COALESCE(pay.total_paid, 0) AS manual_payments,
         inv.last_invoice_at,
         inv.last_invoice_number
       FROM customers c
       LEFT JOIN (
         SELECT
           customer_id,
           c_name_key,
           SUM(COALESCE(remaining_amount, 0)) AS total_remaining,
           MAX(created_at) AS last_invoice_at,
           (ARRAY_AGG(invoice_number ORDER BY created_at DESC))[1] AS last_invoice_number
         FROM (
           SELECT
             customer_id,
             LOWER(TRIM(customer_name)) AS c_name_key,
             remaining_amount,
             invoice_number,
             created_at
           FROM sales_invoices
         ) s
         GROUP BY customer_id, c_name_key
       ) inv
         ON (inv.customer_id IS NOT NULL AND inv.customer_id = c.id)
         OR (inv.customer_id IS NULL AND inv.c_name_key = LOWER(TRIM(c.name)))
       LEFT JOIN (
         SELECT customer_id, SUM(amount) AS total_paid
         FROM customer_payments
         GROUP BY customer_id
       ) pay ON pay.customer_id = c.id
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

    let rows = result.rows.map((r) => {
      const opening = Number(r.opening_balance || 0);
      const balance = Number((opening + Number(r.invoice_debt || 0) - Number(r.manual_payments || 0)).toFixed(2));
      const lastAct = r.last_invoice_at || r.created_at;
      const isInactive = !lastAct || new Date(lastAct) < sixMonthsAgo;
      return { ...r, opening, balance, isInactive };
    });

    if (creditorsOnly && !debtorsOnly) rows = rows.filter((r) => r.balance < 0);
    else if (debtorsOnly && !creditorsOnly) rows = rows.filter((r) => r.balance > 0);
    else if (creditorsOnly && debtorsOnly) rows = rows.filter((r) => r.balance !== 0);
    if (inactiveOnly) rows = rows.filter((r) => r.isInactive);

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

    const lines = [
      headers.map(csvEscape).join(','),
      ...rows.map((r) =>
        [
          r.id,
          r.name,
          r.phone1 || '',
          r.phone2 || '',
          r.address || '',
          r.category || 'عادي',
          r.opening,
          r.notes || '',
          r.balance,
          r.last_invoice_number || '',
          r.last_invoice_at ? new Date(r.last_invoice_at).toISOString() : '',
        ]
          .map(csvEscape)
          .join(',')
      ),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="customers.csv"');
    res.send('\uFEFF' + lines.join('\r\n'));
  } catch (err) {
    console.error('EXPORT CUSTOMERS ERROR:', err);
    res.status(500).json({ message: 'تعذر تصدير العملاء', error: err.message });
  }
});

/**
 * POST /api/customers/import
 * معاينة أو استيراد العملاء (تحديث عند التطابق بالـ id أو الاسم+الهاتف، واعتماد opening_balance فقط)
 * body: { csv_text, rows, dry_run }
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
 * كشف حساب تفصيلي بالأصناف للعميل (فواتير المبيعات + بنود كل فاتورة + السدادات + سندات الخزينة)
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
    let itemsByInvoice = {};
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

module.exports = router;