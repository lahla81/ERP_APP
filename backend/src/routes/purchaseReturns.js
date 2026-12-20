const express = require('express');
const crypto = require('crypto');
const pool = require('../config/db');
const { authenticate, authorize, logAudit } = require('../middleware/auth');
const { formatDateOnly, deductFromOldestBatches } = require('../utils/batches');

const router = express.Router();

const getUserId = (req) =>
  req.user?.id ?? req.user?.userId ?? req.user?.user_id ?? null;

const safeAudit = async (userId, action, details) => {
  if (typeof logAudit !== 'function' || !userId) return;
  try {
    await logAudit(userId, action, details);
  } catch (err) {
    console.error('AUDIT LOG ERROR:', err.message);
  }
};

const generateReturnNumber = () => {
  const now = new Date();
  const datePart = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('');
  return `PRET-${datePart}-${Date.now().toString().slice(-4)}${crypto.randomInt(1000, 9999)}`;
};

// 1. جلب سجل مرتجعات المشتريات للموردين
router.get('/', authenticate, authorize('inventory.manage'), async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT pr.*,
             s.name AS supplier_name,
             u.full_name AS user_name,
             COALESCE(
               JSON_AGG(
                 jsonb_build_object(
                   'product_name', pri.product_name,
                   'quantity', pri.quantity,
                   'unit_cost', pri.unit_cost,
                   'subtotal', pri.subtotal
                 )
               ) FILTER (WHERE pri.id IS NOT NULL),
               '[]'
             ) AS items
      FROM purchase_returns pr
      LEFT JOIN suppliers s ON pr.supplier_id = s.id
      LEFT JOIN users u ON pr.user_id = u.id
      LEFT JOIN purchase_return_items pri ON pr.id = pri.return_id
      GROUP BY pr.id, s.name, u.full_name
      ORDER BY pr.created_at DESC
      LIMIT 50
    `);
    res.json(result.rows);
  } catch (err) {
    console.error('GET PURCHASE RETURNS ERROR:', err);
    res.status(500).json({ message: err.message });
  }
});

// 2. إنشاء مرتجع مشتريات لمورد (يخصم من المخزون تلقائياً مع حماية ضد تكرار الصنف)
router.post('/', authenticate, authorize('inventory.manage'), async (req, res) => {
  const { supplier_id, reason = '', items = [] } = req.body || {};
  const supplierId = Number(supplier_id);
  const cleanReason = String(reason || '').trim();
  const userId = getUserId(req);

  if (!Number.isInteger(supplierId) || supplierId <= 0) {
    return res.status(400).json({ message: 'يرجى اختيار مورد صحيح' });
  }
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: 'يرجى إضافة صنف واحد على الأقل للمرتجع' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // التأكد من وجود المورد فعلياً
    const supRes = await client.query('SELECT id, name FROM suppliers WHERE id = $1', [supplierId]);
    if (supRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'المورد المختار غير موجود' });
    }

    let totalAmount = 0;
    const validatedItems = [];
    const remainingStockByProduct = new Map();

    for (const item of items) {
      const productId = Number(item?.product_id);
      const qty = Number(item?.quantity);
      const rawBatchId = item?.batch_id;
      const batchId =
        rawBatchId === '' || rawBatchId === null || rawBatchId === undefined
          ? null
          : Number(rawBatchId);

      if (!Number.isInteger(productId) || productId <= 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: 'معرّف أحد الأصناف غير صالح' });
      }
      if (!Number.isFinite(qty) || qty <= 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: 'كمية كل صنف في المرتجع يجب أن تكون أكبر من صفر' });
      }
      if (batchId !== null && (!Number.isInteger(batchId) || batchId <= 0)) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: 'معرّف التشغيلة (batch_id) غير صالح' });
      }

      const prodRes = await client.query(
        'SELECT id, name, stock_qty, cost_price FROM products WHERE id = $1 FOR UPDATE',
        [productId]
      );
      if (prodRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ message: `الصنف #${productId} غير موجود` });
      }

      const prod = prodRes.rows[0];
      const available = remainingStockByProduct.has(prod.id)
        ? remainingStockByProduct.get(prod.id)
        : Number(prod.stock_qty || 0);

      if (available < qty) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          message: `الرصيد المتاح للصنف "${prod.name}" (${available}) أقل من كمية المرتجع المطلوبة (${qty})`,
        });
      }

      remainingStockByProduct.set(prod.id, Number((available - qty).toFixed(3)));

      // عدم تحويل النص الفارغ إلى 0؛ الرجوع لسعر تكلفة الصنف عند غياب القيمة
      let cost;
      const rawCost = item?.unit_cost;
      if (rawCost === '' || rawCost === null || rawCost === undefined) {
        cost = Number(prod.cost_price) || 0;
      } else {
        const parsedCost = Number(rawCost);
        if (!Number.isFinite(parsedCost) || parsedCost < 0) {
          await client.query('ROLLBACK');
          return res.status(400).json({ message: `سعر تكلفة الصنف "${prod.name}" غير صالح` });
        }
        cost = Number(parsedCost.toFixed(2));
      }

      const subtotal = Number((cost * qty).toFixed(2));
      totalAmount = Number((totalAmount + subtotal).toFixed(2));

      validatedItems.push({
        product_id: prod.id,
        product_name: prod.name,
        quantity: qty,
        unit_cost: cost,
        subtotal,
        batch_id: batchId,
      });
    }

    if (validatedItems.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'لم يتم إدخال كميات صحيحة' });
    }

    const returnNumber = generateReturnNumber();
    const retRes = await client.query(
      `INSERT INTO purchase_returns (return_number, supplier_id, user_id, total_amount, reason)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [returnNumber, supplierId, userId, totalAmount, cleanReason]
    );
    const ret = retRes.rows[0];

    for (const vi of validatedItems) {
      await client.query(
        `INSERT INTO purchase_return_items (return_id, product_id, product_name, quantity, unit_cost, subtotal)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [ret.id, vi.product_id, vi.product_name, vi.quantity, vi.unit_cost, vi.subtotal]
      );

      // خصم الكمية من التشغيلة المحددة أو تلقائياً من الأقرب انتهاءً / الأقدم (FEFO -> FIFO)
      const { allocations } = await deductFromOldestBatches(
        client,
        vi.product_id,
        vi.quantity,
        vi.batch_id || null
      );

      const batchNote = allocations
        .map((a) => {
          const expStr = formatDateOnly(a.expiry_date);
          return `تشغيلة #${a.batch_id} (×${a.quantity}${expStr ? ` / صلاحية: ${expStr}` : ''})`;
        })
        .join('، ');

      await client.query(
        `INSERT INTO stock_movements (product_id, change_qty, movement_type, reference_id, notes, user_id)
         VALUES ($1, $2, 'PURCHASE_RETURN', $3, $4, $5)`,
        [
          vi.product_id,
          -vi.quantity,
          ret.id,
          `مرتجع مشتريات ${returnNumber}${cleanReason ? ` - ${cleanReason}` : ''} | ${batchNote}`,
          userId,
        ]
      );
    }

    await client.query('COMMIT');
    await safeAudit(
      userId,
      'CREATE_PURCHASE_RETURN',
      `مرتجع مشتريات ${returnNumber} للمورد ${supRes.rows[0].name} بقيمة ${totalAmount.toFixed(2)}`
    );

    res.status(201).json({
      message: 'تم تسجيل مرتجع المشتريات وخصمه من المخزون بنجاح',
      data: ret,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('CREATE PURCHASE RETURN ERROR:', err);
    res.status(err.status || 500).json({ message: err.message });
  } finally {
    client.release();
  }
});

module.exports = router;
