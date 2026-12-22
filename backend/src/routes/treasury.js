const express = require('express');
const pool = require('../config/db');
const { authenticate, authorize, logAudit } = require('../middleware/auth');

const router = express.Router();

const PAYMENT_METHODS = ['درج النقدية', 'فيزا', 'انستاباي', 'محفظة'];
const uid = (req) => req.user?.id ?? req.user?.userId ?? req.user?.user_id ?? null;

const canEditDatetime = (req) => {
  const role = String(req.user?.role ?? req.user?.role_name ?? '').toLowerCase();
  const perms = Array.isArray(req.user?.permissions) ? req.user.permissions : [];
  return (
    role === 'admin' ||
    role === 'super_admin' ||
    req.user?.is_admin === true ||
    perms.includes('treasury.edit_datetime')
  );
};

router.get('/accounts', authenticate, async (_, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, name, balance
       FROM treasuries
       WHERE is_active = TRUE AND name = ANY($1)
       ORDER BY array_position($1, name), id ASC`,
      [PAYMENT_METHODS]
    );
    res.json(rows);
  } catch (e) {
    res.status(500).json({ message: e.message });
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
    res.status(500).json({ message: e.message });
  }
});

router.post('/categories', authenticate, authorize('treasury.manage'), async (req, res) => {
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
    res.status(e.code === '23505' ? 409 : 500).json({
      message: e.code === '23505' ? 'البند موجود بالفعل' : e.message,
    });
  }
});

router.delete('/categories/:id', authenticate, authorize('treasury.manage'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: 'معرّف البند غير صالح' });
  try {
    const { rowCount } = await pool.query('DELETE FROM voucher_categories WHERE id = $1', [id]);
    if (!rowCount) return res.status(404).json({ message: 'البند غير موجود' });
    res.json({ deleted: true, id });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.get('/open-invoices', authenticate, async (req, res) => {
  const partyType = String(req.query.party_type || '').trim().toLowerCase();
  const partyId = Number(req.query.party_id);
  if (!Number.isInteger(partyId) || partyId <= 0 || !['customer', 'supplier'].includes(partyType)) {
    return res.json([]);
  }
  try {
    if (partyType === 'customer') {
      const custRes = await pool.query('SELECT name FROM customers WHERE id = $1', [partyId]);
      const custName = custRes.rows[0]?.name || '';
      const { rows } = await pool.query(
        `SELECT id, invoice_number, total_amount, paid_amount,
                GREATEST(total_amount - paid_amount, COALESCE(remaining_amount, 0)) AS remaining,
                created_at
         FROM sales_invoices
         WHERE (
           customer_id = $1
           OR (customer_id IS NULL AND $2 <> '' AND LOWER(TRIM(customer_name)) = LOWER(TRIM($2)))
         )
           AND COALESCE(status, 'COMPLETED') <> 'CANCELLED'
           AND GREATEST(total_amount - paid_amount, COALESCE(remaining_amount, 0)) > 0.009
         ORDER BY created_at ASC`,
        [partyId, custName]
      );
      return res.json(rows);
    }

    const { rows } = await pool.query(
      `SELECT id, invoice_number, total_amount, paid_amount,
              (total_amount - paid_amount) AS remaining,
              created_at
       FROM purchase_invoices
       WHERE supplier_id = $1
         AND (total_amount - paid_amount) > 0.009
       ORDER BY created_at ASC`,
      [partyId]
    );
    res.json(rows);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.post('/vouchers', authenticate, authorize('treasury.manage'), async (req, res) => {
  const b = req.body || {};
  const type = b.voucher_type === 'in' ? 'in' : b.voucher_type === 'out' ? 'out' : null;
  const amount = Number(b.amount);
  const treasuryId = Number(b.treasury_id);
  const partyId = b.party_id ? Number(b.party_id) : null;
  const partyType = partyId ? (b.party_type === 'supplier' ? 'supplier' : 'customer') : null;
  const allocations = Array.isArray(b.allocations) ? b.allocations : [];

  if (!type || !Number.isFinite(amount) || amount <= 0 || !Number.isInteger(treasuryId) || treasuryId <= 0) {
    return res.status(400).json({ message: 'المبلغ وطريقة الدفع ونوع المستند مطلوبة' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let voucherDt = new Date();
    if (b.voucher_datetime) {
      const parsed = new Date(b.voucher_datetime);
      if (Number.isNaN(parsed.getTime())) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: 'تاريخ أو وقت غير صالح' });
      }
      if (Math.abs(parsed.getTime() - Date.now()) > 60_000 && !canEditDatetime(req)) {
        await client.query('ROLLBACK');
        return res.status(403).json({ message: 'لا تملك صلاحية تعديل تاريخ ووقت المستند' });
      }
      voucherDt = parsed;
    }

    const trRes = await client.query(
      'SELECT id, name, balance FROM treasuries WHERE id = $1 FOR UPDATE',
      [treasuryId]
    );
    if (!trRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'طريقة الدفع / الخزينة غير موجودة' });
    }
    const curBal = Number(trRes.rows[0].balance || 0);
    if (type === 'out' && curBal < amount) {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'الرصيد غير كافٍ للصرف من هذه الطريقة' });
    }

    const invTable = partyType === 'customer' ? 'sales_invoices' : 'purchase_invoices';
    const partyCol = partyType === 'customer' ? 'customer_id' : 'supplier_id';
    let openInvoices = [];
    if (partyId) {
      openInvoices = (
        await client.query(
          `SELECT id, (total_amount - paid_amount) AS remaining
           FROM ${invTable}
           WHERE ${partyCol} = $1 AND (total_amount - paid_amount) > 0.009
           FOR UPDATE`,
          [partyId]
        )
      ).rows;
    }

    const cleanAllocs = allocations
      .map((a) => ({ invoice_id: Number(a.invoice_id), amount: Number(a.amount || 0) }))
      .filter((a) => Number.isInteger(a.invoice_id) && a.amount > 0);

    const allocSum = Number(cleanAllocs.reduce((s, a) => s + a.amount, 0).toFixed(2));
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
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING *`,
      [
        type,
        amount,
        treasuryId,
        partyType,
        partyId,
        b.category_id ? +b.category_id : null,
        String(b.notes || '').trim(),
        voucherDt,
        uid(req),
      ]
    );
    const voucher = vRes.rows[0];

    for (const al of cleanAllocs) {
      const inv = openInvoices.find((o) => o.id === al.invoice_id);
      if (!inv || al.amount - Number(inv.remaining) > 0.01) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: `مبلغ السداد أكبر من متبقي الفاتورة #${al.invoice_id}` });
      }
      await client.query(
        `UPDATE ${invTable}
         SET paid_amount = paid_amount + $1,
             remaining_amount = GREATEST(0, total_amount - (paid_amount + $1))
         WHERE id = $2`,
        [al.amount, al.invoice_id]
      );
      await client.query(
        'INSERT INTO treasury_voucher_allocations (voucher_id, invoice_id, amount) VALUES ($1,$2,$3)',
        [voucher.id, al.invoice_id, al.amount]
      );
    }

    // ربط سند القبض من عميل بحسابه في customers.js (للدفعات غير الموزعة على فواتير)
    if (type === 'in' && partyType === 'customer' && partyId && cleanAllocs.length === 0) {
      await client.query('SAVEPOINT cust_pay_sp');
      try {
        await client.query(
          `INSERT INTO customer_payments (customer_id, amount, payment_method, notes, user_id, created_at)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            partyId,
            Number(amount.toFixed(2)),
            trRes.rows[0].name,
            String(b.notes || `سند قبض #${voucher.id}`).trim(),
            uid(req),
            voucherDt,
          ]
        );
        await client.query('RELEASE SAVEPOINT cust_pay_sp');
      } catch (err) {
        await client.query('ROLLBACK TO SAVEPOINT cust_pay_sp');
        console.warn('CUSTOMER_PAYMENTS SYNC SKIPPED:', err.message);
      }
    }

    const nextBal = type === 'in' ? curBal + amount : curBal - amount;
    await client.query('UPDATE treasuries SET balance = $1 WHERE id = $2', [nextBal, treasuryId]);

    await client.query('COMMIT');
    if (typeof logAudit === 'function' && uid(req)) {
      try {
        await logAudit(
          uid(req),
          type === 'in' ? 'TREASURY_IN' : 'TREASURY_OUT',
          `مستند #${voucher.id} (${trRes.rows[0].name}) بقيمة ${amount}`
        );
      } catch {}
    }
    res.status(201).json(voucher);
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(500).json({ message: e.message });
  } finally {
    client.release();
  }
});

module.exports = router;