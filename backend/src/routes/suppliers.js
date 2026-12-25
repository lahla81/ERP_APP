const express = require('express');
const pool = require('../config/db');
const { authenticate, authorizeAny, logAudit } = require('../middleware/auth');
const { createSafeAudit, getUserId, parsePositiveInt, roundMoney } = require('../utils/routeHelpers');

const router = express.Router();
const safeAudit = createSafeAudit(logAudit, 'SUPPLIERS_AUDIT');

router.use(authenticate);
router.use(authorizeAny(['inventory.manage', 'suppliers.manage', 'purchases.create']));

router.get('/', async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  try {
    const { rows } = await pool.query(
      `SELECT
         s.*,
         COALESCE(inv.invoice_count, 0)::int AS invoice_count,
         COALESCE(inv.total_purchased, 0) AS total_purchased,
         COALESCE(inv.total_remaining, 0) AS open_invoices_balance,
         COALESCE(ret.total_returns, 0) AS total_returns,
         COALESCE(v.unallocated_paid, 0) AS total_vouchers_out,
         inv.last_invoice_at
       FROM suppliers s
       LEFT JOIN (
         SELECT supplier_id, COUNT(*) AS invoice_count, SUM(COALESCE(total_amount, 0)) AS total_purchased,
                SUM(GREATEST(0, COALESCE(total_amount, 0) - COALESCE(paid_amount, 0))) AS total_remaining,
                MAX(created_at) AS last_invoice_at
         FROM purchase_invoices GROUP BY supplier_id
       ) inv ON inv.supplier_id = s.id
       LEFT JOIN (
         SELECT supplier_id, SUM(COALESCE(total_amount, 0)) AS total_returns
         FROM purchase_returns GROUP BY supplier_id
       ) ret ON ret.supplier_id = s.id
       LEFT JOIN (
         SELECT party_id, SUM(COALESCE(amount, 0)) AS unallocated_paid
         FROM treasury_vouchers WHERE party_type = 'supplier' AND voucher_type = 'out' GROUP BY party_id
       ) v ON v.party_id = s.id::bigint
       WHERE ($1::text = '' OR s.name ILIKE '%' || $1::text || '%' OR CAST(s.id AS text) = $1::text OR COALESCE(s.phone, '') ILIKE '%' || $1::text || '%')
       ORDER BY s.id DESC`,
      [q]
    );

    return res.json(rows.map((r) => {
      const openBal = Number(r.open_invoices_balance || 0);
      const returns = Number(r.total_returns || 0);
      return {
        ...r,
        total_purchased: Number(r.total_purchased || 0),
        open_invoices_balance: openBal,
        total_returns: returns,
        total_vouchers_out: Number(r.total_vouchers_out || 0),
        balance: roundMoney(openBal - returns),
      };
    }));
  } catch (err) {
    console.error('LIST SUPPLIERS ERROR:', err);
    return res.status(500).json({ message: 'تعذر جلب قائمة الموردين' });
  }
});

router.post('/', async (req, res) => {
  const { name, phone = '', address = '' } = req.body || {};
  const cleanName = String(name || '').trim();
  if (!cleanName) return res.status(400).json({ message: 'اسم المورد مطلوب' });

  try {
    const { rows } = await pool.query(
      'INSERT INTO suppliers (name, phone, address) VALUES ($1, $2, $3) RETURNING *',
      [cleanName, String(phone || '').trim(), String(address || '').trim()]
    );
    await safeAudit(getUserId(req), 'CREATE_SUPPLIER', `إضافة مورد: ${cleanName} (#${rows[0].id})`);
    return res.status(201).json({ message: 'تم إضافة المورد بنجاح', supplier: rows[0] });
  } catch (err) {
    console.error('CREATE SUPPLIER ERROR:', err);
    return res.status(500).json({ message: 'تعذر إضافة المورد' });
  }
});

router.put('/:id', async (req, res) => {
  const id = parsePositiveInt(req.params.id);
  const { name, phone = '', address = '' } = req.body || {};
  if (!id) return res.status(400).json({ message: 'رقم المورد غير صالح' });
  const cleanName = String(name || '').trim();
  if (!cleanName) return res.status(400).json({ message: 'اسم المورد مطلوب' });

  try {
    const { rows } = await pool.query(
      'UPDATE suppliers SET name = $1, phone = $2, address = $3 WHERE id = $4 RETURNING *',
      [cleanName, String(phone || '').trim(), String(address || '').trim(), id]
    );
    if (!rows.length) return res.status(404).json({ message: 'المورد غير موجود' });
    await safeAudit(getUserId(req), 'UPDATE_SUPPLIER', `تعديل المورد #${id} (${cleanName})`);
    return res.json({ message: 'تم تحديث بيانات المورد بنجاح', supplier: rows[0] });
  } catch (err) {
    console.error('UPDATE SUPPLIER ERROR:', err);
    return res.status(500).json({ message: 'تعذر تحديث بيانات المورد' });
  }
});

router.delete('/:id', async (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ message: 'رقم المورد غير صالح' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query('SELECT * FROM suppliers WHERE id = $1', [id]);
    if (!existing.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'المورد غير موجود' });
    }
    const invCheck = await client.query('SELECT COUNT(*)::int AS cnt FROM purchase_invoices WHERE supplier_id = $1', [id]);
    if (Number(invCheck.rows[0]?.cnt || 0) > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ message: 'لا يمكن حذف المورد لارتباطه بفواتير مشتريات' });
    }
    await client.query('DELETE FROM suppliers WHERE id = $1', [id]);
    await client.query('COMMIT');
    await safeAudit(getUserId(req), 'DELETE_SUPPLIER', `حذف المورد #${id} (${existing.rows[0].name})`);
    return res.json({ message: `تم حذف المورد "${existing.rows[0].name}" بنجاح` });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('DELETE SUPPLIER ERROR:', err);
    return res.status(500).json({ message: 'تعذر حذف المورد' });
  } finally {
    client.release();
  }
});

router.get('/:id/statement', async (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(400).json({ message: 'رقم المورد غير صالح' });

  try {
    const supRes = await pool.query('SELECT * FROM suppliers WHERE id = $1', [id]);
    if (!supRes.rows.length) return res.status(404).json({ message: 'المورد غير موجود' });

    const [invoicesRes, returnsRes, vouchersRes] = await Promise.all([
      pool.query('SELECT * FROM purchase_invoices WHERE supplier_id = $1 ORDER BY created_at DESC', [id]),
      pool.query('SELECT * FROM purchase_returns WHERE supplier_id = $1 ORDER BY created_at DESC', [id]),
      pool.query(
        `SELECT id, voucher_type, amount, notes, voucher_datetime, created_at
         FROM treasury_vouchers WHERE party_type = 'supplier' AND party_id = $1
         ORDER BY voucher_datetime DESC, id DESC`,
        [id]
      ),
    ]);

    return res.json({
      supplier: supRes.rows[0],
      invoices: invoicesRes.rows,
      returns: returnsRes.rows,
      vouchers: vouchersRes.rows,
    });
  } catch (err) {
    console.error('SUPPLIER STATEMENT ERROR:', err);
    return res.status(500).json({ message: 'تعذر جلب كشف حساب المورد' });
  }
});

module.exports = router;
