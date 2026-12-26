const express = require('express');
const crypto = require('crypto');
const pool = require('../config/db');
const { authenticate, authorizeAny, logAudit } = require('../middleware/auth');
const { formatDateOnly, deductFromOldestBatches } = require('../utils/batches');
const { createSafeAudit, getUserId, parsePositiveInt, roundMoney } = require('../utils/routeHelpers');
const { applyTreasuryMovement } = require('../utils/treasuryLedger');
const { calcWeightedAvgOnPurchaseReturn } = require('../utils/costing');

const router = express.Router();
const safeAudit = createSafeAudit(logAudit, 'PURCHASE_RETURNS_AUDIT');
const guard = [authenticate, authorizeAny(['inventory.manage', 'purchases.return'])];

const generateReturnNumber = () => {
  const now = new Date();
  const datePart = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('');
  return `PRET-${datePart}-${Date.now().toString().slice(-4)}${crypto.randomInt(1000, 9999)}`;
};

router.get('/', ...guard, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT pr.*, s.name AS supplier_name, u.full_name AS user_name,
        COALESCE(JSON_AGG(jsonb_build_object('product_name', pri.product_name, 'quantity', pri.quantity, 'unit_cost', pri.unit_cost, 'subtotal', pri.subtotal)) FILTER (WHERE pri.id IS NOT NULL), '[]') AS items
      FROM purchase_returns pr
      LEFT JOIN suppliers s ON pr.supplier_id = s.id
      LEFT JOIN users u ON pr.user_id = u.id
      LEFT JOIN purchase_return_items pri ON pr.id = pri.return_id
      GROUP BY pr.id, s.name, u.full_name ORDER BY pr.created_at DESC LIMIT 50
    `);
    return res.json(result.rows);
  } catch (err) {
    console.error('GET PURCHASE RETURNS ERROR:', err);
    return res.status(500).json({ message: 'تعذر جلب مرتجعات المشتريات' });
  }
});

router.post('/', ...guard, async (req, res) => {
  const { supplier_id, reason = '', items = [], treasury_id = null, refund_to_treasury = false } = req.body || {};
  const supplierId = parsePositiveInt(supplier_id);
  const cleanReason = String(reason || '').trim();
  const userId = getUserId(req);

  if (!supplierId) return res.status(400).json({ message: 'يرجى اختيار مورد صحيح' });
  if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ message: 'يرجى إضافة صنف واحد على الأقل للمرتجع' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const supRes = await client.query('SELECT id, name FROM suppliers WHERE id = $1', [supplierId]);
    if (!supRes.rows.length) { await client.query('ROLLBACK'); return res.status(404).json({ message: 'المورد المختار غير موجود' }); }

    let totalAmount = 0;
    const validatedItems = [];
    const remainingStockByProduct = new Map();

    for (const item of items) {
      const productId = parsePositiveInt(item?.product_id);
      const qty = Number(item?.quantity);
      const batchId = item?.batch_id === '' || item?.batch_id == null ? null : parsePositiveInt(item.batch_id);
      if (!productId) { await client.query('ROLLBACK'); return res.status(400).json({ message: 'معرّف أحد الأصناف غير صالح' }); }
      if (!Number.isFinite(qty) || qty <= 0) { await client.query('ROLLBACK'); return res.status(400).json({ message: 'كمية كل صنف في المرتجع يجب أن تكون أكبر من صفر' }); }
      if (item?.batch_id !== '' && item?.batch_id != null && !batchId) { await client.query('ROLLBACK'); return res.status(400).json({ message: 'معرّف التشغيلة (batch_id) غير صالح' }); }

      const prodRes = await client.query('SELECT id, name, stock_qty, cost_price FROM products WHERE id=$1 FOR UPDATE', [productId]);
      if (!prodRes.rows.length) { await client.query('ROLLBACK'); return res.status(404).json({ message: `الصنف #${productId} غير موجود` }); }
      const prod = prodRes.rows[0];
      const available = remainingStockByProduct.has(prod.id) ? remainingStockByProduct.get(prod.id) : Number(prod.stock_qty || 0);
      if (available < qty) { await client.query('ROLLBACK'); return res.status(400).json({ message: `الرصيد المتاح للصنف "${prod.name}" (${available}) أقل من كمية المرتجع المطلوبة (${qty})` }); }
      remainingStockByProduct.set(prod.id, Number((available - qty).toFixed(3)));

      const rawCost = item?.unit_cost;
      const cost = rawCost === '' || rawCost === null || rawCost === undefined ? roundMoney(prod.cost_price) : Number(rawCost);
      if (!Number.isFinite(cost) || cost < 0) { await client.query('ROLLBACK'); return res.status(400).json({ message: `سعر تكلفة الصنف "${prod.name}" غير صالح` }); }

      const subtotal = roundMoney(cost * qty);
      totalAmount = roundMoney(totalAmount + subtotal);
      validatedItems.push({
        product_id: prod.id,
        product_name: prod.name,
        prev_stock_qty: Number(prod.stock_qty || 0),
        prev_cost_price: Number(prod.cost_price || 0),
        quantity: qty,
        unit_cost: roundMoney(cost),
        subtotal,
        batch_id: batchId,
      });
    }

    const returnNumber = generateReturnNumber();
    const retRes = await client.query(
      'INSERT INTO purchase_returns (return_number, supplier_id, user_id, total_amount, reason) VALUES ($1,$2,$3,$4,$5) RETURNING *',
      [returnNumber, supplierId, userId, totalAmount, cleanReason]
    );
    const ret = retRes.rows[0];

    for (const vi of validatedItems) {
      await client.query('INSERT INTO purchase_return_items (return_id, product_id, product_name, quantity, unit_cost, subtotal) VALUES ($1,$2,$3,$4,$5,$6)', [ret.id, vi.product_id, vi.product_name, vi.quantity, vi.unit_cost, vi.subtotal]);
      const { allocations } = await deductFromOldestBatches(client, vi.product_id, vi.quantity, vi.batch_id);
      const nextAvgCost = calcWeightedAvgOnPurchaseReturn(
        vi.prev_stock_qty,
        vi.prev_cost_price,
        vi.quantity,
        vi.unit_cost
      );
      await client.query('UPDATE products SET cost_price = $1 WHERE id = $2', [nextAvgCost, vi.product_id]);
      const batchNote = allocations.map((a) => `تشغيلة #${a.batch_id} (×${a.quantity}${formatDateOnly(a.expiry_date) ? ` / صلاحية: ${formatDateOnly(a.expiry_date)}` : ''})`).join('، ');
      await client.query(
        "INSERT INTO stock_movements (product_id, change_qty, movement_type, reference_id, notes, user_id) VALUES ($1,$2,'PURCHASE_RETURN',$3,$4,$5)",
        [vi.product_id, -vi.quantity, ret.id, `مرتجع مشتريات ${returnNumber}${cleanReason ? ` - ${cleanReason}` : ''} | ${batchNote}`, userId]
      );
    }

    if (refund_to_treasury && totalAmount > 0) {
      await applyTreasuryMovement(client, {
        voucherType: 'in',
        amount: totalAmount,
        treasuryId: treasury_id,
        paymentMethod: 'cash',
        partyType: 'supplier',
        partyId: supplierId,
        notes: `استرداد مرتجع مشتريات ${returnNumber}`,
        userId,
        enforceSufficientBalance: false,
      });
    }

    await client.query('COMMIT');
    await safeAudit(userId, 'CREATE_PURCHASE_RETURN', `مرتجع مشتريات ${returnNumber} للمورد ${supRes.rows[0].name} بقيمة ${totalAmount.toFixed(2)}`);
    return res.status(201).json({ message: 'تم تسجيل مرتجع المشتريات وخصمه من المخزون بنجاح', data: ret });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('CREATE PURCHASE RETURN ERROR:', err);
    return res.status(err.status || 500).json({ message: err.message || 'تعذر تسجيل المرتجع' });
  } finally {
    client.release();
  }
});

module.exports = router;
