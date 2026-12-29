const crypto = require('crypto');
const express = require('express');
const pool = require('../config/db');
const { authenticate, authorizeAny, logAudit } = require('../middleware/auth');
const { createSafeAudit, getUserId, hasPermission, parsePositiveInt, roundMoney } = require('../utils/routeHelpers');

const router = express.Router();

const PAYMENT_METHODS = ['درج النقدية', 'فيزا', 'انستاباي', 'محفظة'];
const TREASURY_TO_PAYMENT_KEY = {
  'درج النقدية': 'cash',
  'فيزا': 'visa',
  'انستاباي': 'instapay',
  'إنستاباي': 'instapay',
  'محفظة': 'wallet',
};

const canManageTreasury = (req) => hasPermission(req, 'treasury.manage');
const canEditDatetime = (req) => hasPermission(req, 'treasury.edit_datetime');
const parsePositiveAmount = (value) => {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? roundMoney(num) : null;
};

const resolveVoucherDate = (rawDate, req, fallbackDate = new Date()) => {
  if (!rawDate) return { date: fallbackDate };

  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) {
    return { status: 400, message: 'تاريخ أو وقت غير صالح' };
  }

  const changed = Math.abs(parsed.getTime() - fallbackDate.getTime()) > 60_000;
  if (changed && !canEditDatetime(req)) {
    return { status: 403, message: 'لا تملك صلاحية تعديل تاريخ ووقت المستند' };
  }

  return { date: parsed };
};

const safeLogAudit = createSafeAudit(logAudit, 'TREASURY_AUDIT');

const fetchOpenInvoices = async (clientOrPool, partyType, partyId, lockForUpdate = false) => {
  const lockClause = lockForUpdate ? 'FOR UPDATE' : '';

  if (partyType === 'customer') {
    const custRes = await clientOrPool.query('SELECT name FROM customers WHERE id = $1', [partyId]);
    const custName = custRes.rows[0]?.name || '';
    const { rows } = await clientOrPool.query(
      `SELECT id, invoice_number, total_amount, paid_amount,
              GREATEST(total_amount - paid_amount, COALESCE(remaining_amount, 0)) AS remaining,
              created_at
       FROM sales_invoices
       WHERE (
         customer_id = $1
         OR (customer_id IS NULL AND $2 <> '' AND LOWER(TRIM(customer_name)) = LOWER(TRIM($2)))
       )
         AND COALESCE(UPPER(status), 'COMPLETED') <> 'CANCELLED'
         AND GREATEST(total_amount - paid_amount, COALESCE(remaining_amount, 0)) > 0.009
       ORDER BY created_at ASC
       ${lockClause}`,
      [partyId, custName]
    );
    return rows;
  }

  const { rows } = await clientOrPool.query(
    `SELECT id, invoice_number, total_amount, paid_amount,
            (total_amount - paid_amount) AS remaining,
            created_at
     FROM purchase_invoices
     WHERE supplier_id = $1
       AND (total_amount - paid_amount) > 0.009
     ORDER BY created_at ASC
     ${lockClause}`,
    [partyId]
  );
  return rows;
};

const calculateOpeningBalance = async (treasuryId, currentBalance, fromDate) => {
  const query = fromDate
    ? `SELECT COALESCE(SUM(CASE WHEN voucher_type = 'in' THEN amount ELSE -amount END), 0) AS net
       FROM treasury_vouchers
       WHERE treasury_id = $1 AND voucher_datetime >= $2::timestamptz`
    : `SELECT COALESCE(SUM(CASE WHEN voucher_type = 'in' THEN amount ELSE -amount END), 0) AS net
       FROM treasury_vouchers
       WHERE treasury_id = $1`;

  const params = fromDate ? [treasuryId, `${fromDate}T00:00:00`] : [treasuryId];
  const { rows } = await pool.query(query, params);
  return roundMoney(currentBalance - Number(rows[0]?.net || 0));
};

const revertVoucherAllocations = async (client, voucher) => {
  const { rows: allocs } = await client.query(
    'SELECT invoice_id, amount FROM treasury_voucher_allocations WHERE voucher_id = $1',
    [voucher.id]
  );
  if (!allocs.length) return;

  const invTable = voucher.party_type === 'supplier' ? 'purchase_invoices' : 'sales_invoices';
  for (const al of allocs) {
    await client.query(
      `UPDATE ${invTable}
       SET paid_amount = GREATEST(0, paid_amount - $1),
           remaining_amount = total_amount - GREATEST(0, paid_amount - $1),
           payment_status = CASE
             WHEN GREATEST(0, paid_amount - $1) = 0 THEN 'UNPAID'
             ELSE 'PARTIAL'
           END
       WHERE id = $2`,
      [al.amount, al.invoice_id]
    );
  }
};

router.get('/accounts', authenticate, async (req, res) => {
  const includeInactive = String(req.query.include_inactive || '').toLowerCase() === 'true';
  try {
    const whereClause = includeInactive && canManageTreasury(req) ? '' : 'WHERE is_active = TRUE';
    const { rows } = await pool.query(
      `SELECT id, name, balance, is_active, COALESCE(is_system_default, FALSE) AS is_system_default
       FROM treasuries
       ${whereClause}
       ORDER BY COALESCE(is_system_default, FALSE) DESC, id ASC`
    );
    res.json(rows);
  } catch (e) {
    console.error('TREASURY_ACCOUNTS_ERROR:', e);
    res.status(500).json({ message: 'تعذر تحميل حسابات الخزينة' });
  }
});

router.post('/accounts', authenticate, async (req, res) => {
  if (!canManageTreasury(req)) {
    return res.status(403).json({ message: 'إضافة الخزائن متاحة للأدمن فقط' });
  }
  const name = String(req.body?.name || '').trim();
  const openingBal = req.body?.opening_balance === '' || req.body?.opening_balance === undefined
    ? 0
    : Number(req.body.opening_balance);
  if (!name) {
    return res.status(400).json({ message: 'اسم الخزينة مطلوب' });
  }
  if (!Number.isFinite(openingBal) || openingBal < 0) {
    return res.status(400).json({ message: 'الرصيد الافتتاحي غير صالح' });
  }
  try {
    const { rows } = await pool.query(
      `INSERT INTO treasuries (name, balance, is_active, is_system_default)
       VALUES ($1, $2, TRUE, FALSE)
       RETURNING id, name, balance, is_active, COALESCE(is_system_default, FALSE) AS is_system_default`,
      [name, roundMoney(openingBal)]
    );
    await safeLogAudit(req, 'CREATE_TREASURY_ACCOUNT', `إضافة خزينة: ${name}`);
    res.status(201).json(rows[0]);
  } catch (e) {
    if (e.code === '23505') {
      return res.status(409).json({ message: 'اسم الخزينة موجود بالفعل' });
    }
    console.error('CREATE_TREASURY_ACCOUNT_ERROR:', e);
    res.status(500).json({ message: 'تعذر إضافة الخزينة' });
  }
});

router.patch('/accounts/:id/toggle-active', authenticate, async (req, res) => {
  if (!canManageTreasury(req)) {
    return res.status(403).json({ message: 'تعديل حالة الخزائن متاح للأدمن فقط' });
  }
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ message: 'معرّف الخزينة غير صالح' });
  try {
    const curRes = await pool.query(
      'SELECT id, name, is_active, COALESCE(is_system_default, FALSE) AS is_system_default FROM treasuries WHERE id = $1',
      [id]
    );
    if (!curRes.rows.length) return res.status(404).json({ message: 'الخزينة غير موجودة' });
    const acc = curRes.rows[0];
    if (acc.is_system_default) {
      return res.status(400).json({ message: 'لا يمكن تعطيل الخزينة الافتراضية الثابتة (درج النقدية)' });
    }
    const nextActive = !acc.is_active;
    const { rows } = await pool.query(
      `UPDATE treasuries SET is_active = $1 WHERE id = $2
       RETURNING id, name, balance, is_active, COALESCE(is_system_default, FALSE) AS is_system_default`,
      [nextActive, id]
    );
    await safeLogAudit(req, 'TOGGLE_TREASURY_ACCOUNT', `${nextActive ? 'تفعيل' : 'تعطيل'} خزينة: ${acc.name}`);
    res.json(rows[0]);
  } catch (e) {
    console.error('TOGGLE_TREASURY_ACCOUNT_ERROR:', e);
    res.status(500).json({ message: 'تعذر تحديث حالة الخزينة' });
  }
});

router.get('/accounts/:id/movements', authenticate, async (req, res) => {
  if (!canManageTreasury(req)) {
    return res.status(403).json({ message: 'ليس لديك صلاحية لعرض حركة الخزينة' });
  }

  const treasuryId = parsePositiveInt(req.params.id);
  if (!treasuryId) {
    return res.status(400).json({ message: 'معرّف الخزينة غير صالح' });
  }

  const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 200));
  const fromDate = req.query.from ? String(req.query.from).trim() : '';
  const toDate = req.query.to ? String(req.query.to).trim() : '';

  try {
    const accRes = await pool.query(
      'SELECT id, name, balance, is_active FROM treasuries WHERE id = $1',
      [treasuryId]
    );
    if (!accRes.rows.length) {
      return res.status(404).json({ message: 'الخزينة غير موجودة' });
    }

    const account = accRes.rows[0];
    const currentBalance = roundMoney(account.balance);
    const conditions = ['v.treasury_id = $1'];
    const params = [treasuryId];

    if (fromDate) {
      params.push(`${fromDate}T00:00:00`);
      conditions.push(`v.voucher_datetime >= $${params.length}::timestamptz`);
    }
    if (toDate) {
      params.push(`${toDate}T23:59:59.999`);
      conditions.push(`v.voucher_datetime <= $${params.length}::timestamptz`);
    }

    params.push(limit);

    const [{ rows }, openingBalance] = await Promise.all([
      pool.query(
        `SELECT
           v.id,
           v.voucher_type,
           v.amount,
           v.party_type,
           v.party_id,
           v.notes,
           v.voucher_datetime,
           v.created_at,
           v.transfer_group_id,
           vc.name AS category_name,
           CASE
             WHEN v.party_type = 'customer' THEN c.name
             WHEN v.party_type = 'supplier' THEN s.name
             ELSE NULL
           END AS party_name
         FROM treasury_vouchers v
         LEFT JOIN voucher_categories vc ON vc.id = v.category_id
         LEFT JOIN customers c ON v.party_type = 'customer' AND c.id::bigint = v.party_id
         LEFT JOIN suppliers s ON v.party_type = 'supplier' AND s.id::bigint = v.party_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY v.voucher_datetime DESC, v.id DESC
         LIMIT $${params.length}`,
        params
      ),
      calculateOpeningBalance(treasuryId, currentBalance, fromDate),
    ]);

    res.json({
      account,
      opening_balance: openingBalance,
      movements: rows,
    });
  } catch (e) {
    console.error('TREASURY_MOVEMENTS_ERROR:', e);
    res.status(500).json({ message: 'تعذر جلب حركة الخزينة' });
  }
});

router.get('/vouchers', authenticate, async (req, res) => {
  if (!canManageTreasury(req)) {
    return res.status(403).json({ message: 'ليس لديك صلاحية لعرض سجل الخزينة' });
  }

  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  const type = req.query.type === 'in' || req.query.type === 'out' ? req.query.type : null;
  const treasuryId = parsePositiveInt(req.query.treasury_id);
  const fromDate = req.query.from ? String(req.query.from).trim() : '';
  const toDate = req.query.to ? String(req.query.to).trim() : '';

  const conditions = [];
  const params = [];

  if (type) {
    params.push(type);
    conditions.push(`v.voucher_type = $${params.length}`);
  }
  if (treasuryId) {
    params.push(treasuryId);
    conditions.push(`v.treasury_id = $${params.length}`);
  }
  if (fromDate) {
    params.push(`${fromDate}T00:00:00`);
    conditions.push(`v.voucher_datetime >= $${params.length}::timestamptz`);
  }
  if (toDate) {
    params.push(`${toDate}T23:59:59.999`);
    conditions.push(`v.voucher_datetime <= $${params.length}::timestamptz`);
  }

  params.push(limit);
  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  try {
    const { rows } = await pool.query(
      `SELECT
         v.*,
         t.name AS treasury_name,
         vc.name AS category_name,
         CASE
           WHEN v.party_type = 'customer' THEN c.name
           WHEN v.party_type = 'supplier' THEN s.name
           ELSE NULL
         END AS party_name
       FROM treasury_vouchers v
       LEFT JOIN treasuries t ON t.id = v.treasury_id
       LEFT JOIN voucher_categories vc ON vc.id = v.category_id
       LEFT JOIN customers c ON v.party_type = 'customer' AND c.id::bigint = v.party_id
       LEFT JOIN suppliers s ON v.party_type = 'supplier' AND s.id::bigint = v.party_id
       ${whereClause}
       ORDER BY v.voucher_datetime DESC, v.id DESC
       LIMIT $${params.length}`,
      params
    );
    res.json(rows);
  } catch (e) {
    console.error('TREASURY_VOUCHERS_ERROR:', e);
    res.status(500).json({ message: 'تعذر جلب سجل السندات' });
  }
});

router.get('/categories', authenticate, async (req, res) => {
  try {
    const type = req.query.type === 'in' ? 'in' : 'out';
    const { rows } = await pool.query(
      'SELECT id, voucher_type, name FROM voucher_categories WHERE voucher_type = $1 ORDER BY id ASC',
      [type]
    );
    res.json(rows);
  } catch (e) {
    console.error('TREASURY_CATEGORIES_ERROR:', e);
    res.status(500).json({ message: 'تعذر تحميل البنود' });
  }
});

router.post('/categories', authenticate, authorizeAny(['treasury.manage', 'users.manage']), async (req, res) => {
  const name = String(req.body?.name || '').trim();
  const type = req.body?.voucher_type === 'in' ? 'in' : 'out';
  if (!name) return res.status(400).json({ message: 'اسم البند مطلوب' });

  try {
    const { rows } = await pool.query(
      'INSERT INTO voucher_categories (voucher_type, name) VALUES ($1, $2) RETURNING *',
      [type, name]
    );
    res.status(201).json(rows[0]);
  } catch (e) {
    if (e.code === '23505') {
      return res.status(409).json({ message: 'البند موجود بالفعل' });
    }
    console.error('CREATE_CATEGORY_ERROR:', e);
    res.status(500).json({ message: 'تعذر إضافة البند' });
  }
});

router.delete('/categories/:id', authenticate, authorizeAny(['treasury.manage', 'users.manage']), async (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ message: 'معرّف البند غير صالح' });

  try {
    const { rowCount } = await pool.query('DELETE FROM voucher_categories WHERE id = $1', [id]);
    if (!rowCount) return res.status(404).json({ message: 'البند غير موجود' });
    res.json({ deleted: true, id });
  } catch (e) {
    console.error('DELETE_CATEGORY_ERROR:', e);
    res.status(500).json({ message: 'تعذر حذف البند' });
  }
});

router.get('/open-invoices', authenticate, async (req, res) => {
  const partyType = String(req.query.party_type || '').trim().toLowerCase();
  const partyId = parsePositiveInt(req.query.party_id);
  if (!partyId || !['customer', 'supplier'].includes(partyType)) {
    return res.json([]);
  }

  try {
    const rows = await fetchOpenInvoices(pool, partyType, partyId, false);
    res.json(rows);
  } catch (e) {
    console.error('OPEN_INVOICES_ERROR:', e);
    res.status(500).json({ message: 'تعذر جلب الفواتير المفتوحة' });
  }
});

router.post('/vouchers', authenticate, authorizeAny(['treasury.manage', 'users.manage']), async (req, res) => {
  const body = req.body || {};
  const type = body.voucher_type === 'in' ? 'in' : body.voucher_type === 'out' ? 'out' : null;
  const amount = parsePositiveAmount(body.amount);
  const treasuryId = parsePositiveInt(body.treasury_id);
  const partyId = parsePositiveInt(body.party_id);
  const partyType = partyId ? (body.party_type === 'supplier' ? 'supplier' : 'customer') : null;
  const categoryId = parsePositiveInt(body.category_id);
  const notes = String(body.notes || '').trim();
  const allocations = Array.isArray(body.allocations) ? body.allocations : [];

  if (!type || !amount || !treasuryId) {
    return res.status(400).json({ message: 'المبلغ وطريقة الدفع ونوع المستند مطلوبة' });
  }

  const dtResult = resolveVoucherDate(body.voucher_datetime, req);
  if (dtResult.status) {
    return res.status(dtResult.status).json({ message: dtResult.message });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const trRes = await client.query(
      'SELECT id, name, balance FROM treasuries WHERE id = $1 FOR UPDATE',
      [treasuryId]
    );
    if (!trRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'طريقة الدفع / الخزينة غير موجودة' });
    }

    const curBal = roundMoney(trRes.rows[0].balance);
    if (type === 'out' && curBal < amount) {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'الرصيد غير كافٍ للصرف من هذه الطريقة' });
    }

    const openInvoices = partyId ? await fetchOpenInvoices(client, partyType, partyId, true) : [];
    const cleanAllocs = allocations
      .map((a) => ({ invoice_id: parsePositiveInt(a.invoice_id), amount: parsePositiveAmount(a.amount) }))
      .filter((a) => a.invoice_id && a.amount);

    const allocSum = roundMoney(cleanAllocs.reduce((sum, a) => sum + a.amount, 0));
    if (partyId && openInvoices.length > 0 && allocSum <= 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'يجب تحديد الفواتير المسددة وتوزيع المبلغ عليها' });
    }
    if (allocSum - amount > 0.01) {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'مجموع التوزيع على الفواتير يتجاوز مبلغ المستند' });
    }

    const vRes = await client.query(
      `INSERT INTO treasury_vouchers
         (voucher_type, amount, treasury_id, party_type, party_id, category_id, notes, voucher_datetime, user_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [type, amount, treasuryId, partyType, partyId, categoryId, notes, dtResult.date, getUserId(req)]
    );
    const voucher = vRes.rows[0];

    const invTable = partyType === 'customer' ? 'sales_invoices' : 'purchase_invoices';
    for (const al of cleanAllocs) {
      const inv = openInvoices.find((o) => Number(o.id) === al.invoice_id);
      if (!inv || al.amount - Number(inv.remaining) > 0.01) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: `مبلغ السداد أكبر من متبقي الفاتورة #${al.invoice_id}` });
      }
      await client.query(
        `UPDATE ${invTable}
         SET paid_amount = paid_amount + $1,
             remaining_amount = GREATEST(0, total_amount - (paid_amount + $1)),
             payment_status = CASE
               WHEN GREATEST(0, total_amount - (paid_amount + $1)) = 0 THEN 'PAID'
               ELSE 'PARTIAL'
             END
         WHERE id = $2`,
        [al.amount, al.invoice_id]
      );
      await client.query(
        'INSERT INTO treasury_voucher_allocations (voucher_id, invoice_id, amount) VALUES ($1, $2, $3)',
        [voucher.id, al.invoice_id, al.amount]
      );
    }

    if (type === 'in' && partyType === 'customer' && partyId && cleanAllocs.length === 0) {
      await client.query('SAVEPOINT cust_pay_sp');
      try {
        const mappedMethod = TREASURY_TO_PAYMENT_KEY[trRes.rows[0].name] || 'cash';
        await client.query(
          `INSERT INTO customer_payments (customer_id, amount, payment_method, notes, user_id, created_at)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [partyId, amount, mappedMethod, notes || `سند قبض #${voucher.id}`, getUserId(req), dtResult.date]
        );
        await client.query('RELEASE SAVEPOINT cust_pay_sp');
      } catch (syncErr) {
        await client.query('ROLLBACK TO SAVEPOINT cust_pay_sp');
        console.warn('CUSTOMER_PAYMENTS_SYNC_SKIPPED:', syncErr.message);
      }
    }

    const nextBal = roundMoney(type === 'in' ? curBal + amount : curBal - amount);
    await client.query('UPDATE treasuries SET balance = $1 WHERE id = $2', [nextBal, treasuryId]);

    await client.query('COMMIT');
    await safeLogAudit(
      req,
      type === 'in' ? 'TREASURY_IN' : 'TREASURY_OUT',
      `مستند #${voucher.id} (${trRes.rows[0].name}) بقيمة ${amount}`
    );

    res.status(201).json(voucher);
  } catch (e) {
    await client.query('ROLLBACK');
    console.error('CREATE_VOUCHER_ERROR:', e);
    res.status(500).json({ message: 'تعذر حفظ السند' });
  } finally {
    client.release();
  }
});

router.post('/transfers', authenticate, authorizeAny(['treasury.manage', 'treasury.transfer']), async (req, res) => {
  const body = req.body || {};
  const fromTreasuryId = parsePositiveInt(body.from_treasury_id);
  const toTreasuryId = parsePositiveInt(body.to_treasury_id);
  const amount = parsePositiveAmount(body.amount);
  const notes = String(body.notes || '').trim();

  if (!fromTreasuryId || !toTreasuryId || fromTreasuryId === toTreasuryId || !amount) {
    return res.status(400).json({ message: 'يرجى اختيار خزينتين مختلفتين ومبلغ تحويل صحيح' });
  }

  const dtResult = resolveVoucherDate(body.voucher_datetime, req);
  if (dtResult.status) {
    return res.status(dtResult.status).json({ message: dtResult.message });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const ids = [fromTreasuryId, toTreasuryId].sort((a, b) => a - b);
    const trRes = await client.query(
      'SELECT id, name, balance FROM treasuries WHERE id = ANY($1) FOR UPDATE',
      [ids]
    );
    const fromTr = trRes.rows.find((r) => Number(r.id) === fromTreasuryId);
    const toTr = trRes.rows.find((r) => Number(r.id) === toTreasuryId);

    if (!fromTr || !toTr) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'إحدى الخزينتين غير موجودة' });
    }

    const fromBal = roundMoney(fromTr.balance);
    const toBal = roundMoney(toTr.balance);
    if (fromBal < amount) {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'رصيد الخزينة المحوَّل منها غير كافٍ' });
    }

    const groupId = crypto.randomUUID();
    const outRes = await client.query(
      `INSERT INTO treasury_vouchers
         (voucher_type, amount, treasury_id, notes, voucher_datetime, user_id, transfer_group_id)
       VALUES ('out', $1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [amount, fromTreasuryId, notes || `تحويل إلى ${toTr.name}`, dtResult.date, getUserId(req), groupId]
    );
    const inRes = await client.query(
      `INSERT INTO treasury_vouchers
         (voucher_type, amount, treasury_id, notes, voucher_datetime, user_id, transfer_group_id)
       VALUES ('in', $1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [amount, toTreasuryId, notes || `تحويل من ${fromTr.name}`, dtResult.date, getUserId(req), groupId]
    );

    await client.query('UPDATE treasuries SET balance = $1 WHERE id = $2', [roundMoney(fromBal - amount), fromTreasuryId]);
    await client.query('UPDATE treasuries SET balance = $1 WHERE id = $2', [roundMoney(toBal + amount), toTreasuryId]);

    await client.query('COMMIT');
    await safeLogAudit(req, 'TREASURY_TRANSFER', `تحويل ${amount} من (${fromTr.name}) إلى (${toTr.name})`);

    res.status(201).json({
      transfer_group_id: groupId,
      out_voucher: outRes.rows[0],
      in_voucher: inRes.rows[0],
    });
  } catch (e) {
    await client.query('ROLLBACK');
    console.error('CREATE_TRANSFER_ERROR:', e);
    res.status(500).json({ message: 'تعذر تنفيذ التحويل بين الخزائن' });
  } finally {
    client.release();
  }
});

router.put('/vouchers/:id', authenticate, authorizeAny(['treasury.manage', 'users.manage']), async (req, res) => {
  const id = parsePositiveInt(req.params.id);
  const body = req.body || {};
  const nextAmount = parsePositiveAmount(body.amount);
  const nextTreasuryId = parsePositiveInt(body.treasury_id);
  const nextCategoryId = parsePositiveInt(body.category_id);
  const nextNotes = String(body.notes || '').trim();

  if (!id || !nextAmount || !nextTreasuryId) {
    return res.status(400).json({ message: 'المبلغ والخزينة ورقم السند مطلوبة' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const oldRes = await client.query('SELECT * FROM treasury_vouchers WHERE id = $1 FOR UPDATE', [id]);
    if (!oldRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'السند غير موجود' });
    }

    const oldVoucher = oldRes.rows[0];
    if (oldVoucher.transfer_group_id) {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'لا يمكن تعديل سند تحويل مباشرة؛ احذف التحويل وأعد إنشاؤه' });
    }

    const oldDate = new Date(oldVoucher.voucher_datetime || oldVoucher.created_at);
    const dtResult = resolveVoucherDate(body.voucher_datetime, req, oldDate);
    if (dtResult.status) {
      await client.query('ROLLBACK');
      return res.status(dtResult.status).json({ message: dtResult.message });
    }

    const oldTreasuryId = Number(oldVoucher.treasury_id);
    const lockIds = Array.from(new Set([oldTreasuryId, nextTreasuryId])).sort((a, b) => a - b);
    const trRes = await client.query('SELECT id, balance FROM treasuries WHERE id = ANY($1) FOR UPDATE', [lockIds]);
    const balMap = new Map(trRes.rows.map((r) => [Number(r.id), roundMoney(r.balance)]));

    if (!balMap.has(nextTreasuryId)) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'الخزينة الجديدة غير موجودة' });
    }

    const oldAmount = roundMoney(oldVoucher.amount);
    const oldDelta = oldVoucher.voucher_type === 'in' ? -oldAmount : oldAmount;
    balMap.set(oldTreasuryId, roundMoney(balMap.get(oldTreasuryId) + oldDelta));

    const newDelta = oldVoucher.voucher_type === 'in' ? nextAmount : -nextAmount;
    const nextBal = roundMoney(balMap.get(nextTreasuryId) + newDelta);
    if (nextBal < 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'الرصيد غير كافٍ بعد التعديل' });
    }
    balMap.set(nextTreasuryId, nextBal);

    for (const [trId, newBal] of balMap.entries()) {
      await client.query('UPDATE treasuries SET balance = $1 WHERE id = $2', [newBal, trId]);
    }

    const updRes = await client.query(
      `UPDATE treasury_vouchers
       SET amount = $1, treasury_id = $2, category_id = $3, notes = $4, voucher_datetime = $5
       WHERE id = $6
       RETURNING *`,
      [nextAmount, nextTreasuryId, nextCategoryId, nextNotes, dtResult.date, id]
    );

    await client.query('COMMIT');
    await safeLogAudit(req, 'TREASURY_UPDATE', `تعديل سند #${id} إلى ${nextAmount}`);

    res.json(updRes.rows[0]);
  } catch (e) {
    await client.query('ROLLBACK');
    console.error('UPDATE_VOUCHER_ERROR:', e);
    res.status(500).json({ message: 'تعذر تعديل السند' });
  } finally {
    client.release();
  }
});

router.delete('/vouchers/:id', authenticate, authorizeAny(['treasury.manage', 'treasury.delete_voucher']), async (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ message: 'رقم السند غير صالح' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const vRes = await client.query('SELECT * FROM treasury_vouchers WHERE id = $1 FOR UPDATE', [id]);
    if (!vRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'السند غير موجود' });
    }

    const voucher = vRes.rows[0];
    const targets = voucher.transfer_group_id
      ? (await client.query('SELECT * FROM treasury_vouchers WHERE transfer_group_id = $1 FOR UPDATE', [voucher.transfer_group_id])).rows
      : [voucher];

    for (const row of targets) {
      await revertVoucherAllocations(client, row);

      const trRes = await client.query('SELECT balance FROM treasuries WHERE id = $1 FOR UPDATE', [row.treasury_id]);
      const curBal = roundMoney(trRes.rows[0]?.balance);
      const delta = row.voucher_type === 'in' ? -roundMoney(row.amount) : roundMoney(row.amount);
      const nextBal = roundMoney(curBal + delta);
      if (nextBal < 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: 'لا يمكن حذف السند لأن ذلك سيجعل رصيد الخزينة سالباً' });
      }

      await client.query('UPDATE treasuries SET balance = $1 WHERE id = $2', [nextBal, row.treasury_id]);
      await client.query('DELETE FROM treasury_vouchers WHERE id = $1', [row.id]);
    }

    await client.query('COMMIT');
    const deletedIds = targets.map((t) => t.id);
    await safeLogAudit(req, 'TREASURY_DELETE', `حذف سندات: ${deletedIds.join(', ')}`);

    res.json({ deleted: true, ids: deletedIds });
  } catch (e) {
    await client.query('ROLLBACK');
    console.error('DELETE_VOUCHER_ERROR:', e);
    res.status(500).json({ message: 'تعذر حذف السند' });
  } finally {
    client.release();
  }
});

module.exports = router;