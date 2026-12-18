const express = require('express');
const crypto = require('crypto');
const pool = require('../config/db');
const { authenticate, authorize, logAudit } = require('../middleware/auth');

const router = express.Router();

const safeAudit = async (userId, action, details) => {
  if (typeof logAudit !== 'function' || !userId) return;
  try {
    await logAudit(userId, action, details);
  } catch (err) {
    console.error('AUDIT LOG ERROR:', err.message);
  }
};

const generatePurchaseNumber = () => {
  const now = new Date();
  const datePart = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('');
  return `PUR-${datePart}-${Date.now().toString().slice(-4)}${crypto.randomInt(1000, 9999)}`;
};

// جلب الموردين
router.get('/suppliers', authenticate, authorize('inventory.manage'), async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM suppliers ORDER BY id DESC');
    res.json(result.rows);
  } catch (err) {
    console.error('GET SUPPLIERS ERROR:', err);
    res.status(500).json({ message: 'خطأ في جلب قائمة الموردين', error: err.message });
  }
});

// إضافة مورد جديد
router.post('/suppliers', authenticate, authorize('inventory.manage'), async (req, res) => {
  const { name, phone, address } = req.body || {};
  if (!name?.trim()) return res.status(400).json({ message: 'اسم المورد مطلوب' });

  try {
    const result = await pool.query(
      'INSERT INTO suppliers (name, phone, address) VALUES ($1, $2, $3) RETURNING *',
      [name.trim(), String(phone || '').trim(), String(address || '').trim()]
    );
    await safeAudit(req.user.id, 'CREATE_SUPPLIER', `إضافة مورد: ${name.trim()}`);
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('CREATE SUPPLIER ERROR:', err);
    res.status(500).json({ message: 'خطأ في إضافة المورد', error: err.message });
  }
});

// جلب فواتير الشراء
router.get('/invoices', authenticate, authorize('inventory.manage'), async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT pi.*, s.name AS supplier_name, u.full_name AS created_by
       FROM purchase_invoices pi
       LEFT JOIN suppliers s ON pi.supplier_id = s.id
       LEFT JOIN users u ON pi.user_id = u.id
       ORDER BY pi.created_at DESC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error('GET PURCHASE INVOICES ERROR:', err);
    res.status(500).json({ message: 'خطأ في جلب فواتير الشراء', error: err.message });
  }
});

// إنشاء فاتورة شراء جديدة + زيادة المخزون وتسجيل user_id في حركات المخزون
router.post('/invoices', authenticate, authorize('inventory.manage'), async (req, res) => {
  const { supplier_id, notes, items } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: 'يجب إضافة صنف واحد على الأقل للفاتورة' });
  }

  let supplierId = null;
  if (supplier_id !== undefined && supplier_id !== null && supplier_id !== '') {
    supplierId = Number(supplier_id);
    if (!Number.isInteger(supplierId) || supplierId <= 0) {
      return res.status(400).json({ message: 'معرّف المورد غير صالح' });
    }
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    if (supplierId) {
      const supRes = await client.query('SELECT id FROM suppliers WHERE id = $1', [supplierId]);
      if (supRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ message: 'المورد المختار غير موجود' });
      }
    }

    const validatedItems = [];
    let totalAmount = 0;

    for (const item of items) {
      const productId = Number(item?.product_id);
      const qty = Number(item?.quantity);
      const rawCost = item?.unit_cost;

      if (!Number.isInteger(productId) || productId <= 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: 'معرّف أحد الأصناف غير صالح' });
      }
      if (!Number.isFinite(qty) || qty <= 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: 'كمية الشراء يجب أن تكون رقماً أكبر من صفر' });
      }
      if (rawCost === '' || rawCost === null || rawCost === undefined || !Number.isFinite(Number(rawCost)) || Number(rawCost) < 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: 'سعر التكلفة لأحد الأصناف غير صالح' });
      }

      const prodRes = await client.query(
        'SELECT id, name FROM products WHERE id = $1 FOR UPDATE',
        [productId]
      );
      if (prodRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ message: `الصنف #${productId} غير موجود` });
      }

      const cost = Number(Number(rawCost).toFixed(2));
      const subtotal = Number((qty * cost).toFixed(2));
      totalAmount = Number((totalAmount + subtotal).toFixed(2));

      validatedItems.push({
        product_id: productId,
        quantity: qty,
        unit_cost: cost,
        subtotal,
      });
    }

    const invoiceNumber = generatePurchaseNumber();
    const invRes = await client.query(
      `INSERT INTO purchase_invoices (invoice_number, supplier_id, user_id, total_amount, notes)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [invoiceNumber, supplierId, req.user.id, totalAmount, String(notes || '').trim()]
    );
    const purchaseId = invRes.rows[0].id;

    for (const vi of validatedItems) {
      await client.query(
        `INSERT INTO purchase_items (purchase_id, product_id, quantity, unit_cost, subtotal)
         VALUES ($1, $2, $3, $4, $5)`,
        [purchaseId, vi.product_id, vi.quantity, vi.unit_cost, vi.subtotal]
      );

      // زيادة رصيد الصنف وتحديث سعر التكلفة إلى آخر سعر شراء
      // (ملاحظة اختيارية: يمكن تحويلها لاحقاً إلى المتوسط المرجح للتكلفة عند الحاجة)
      await client.query(
        `UPDATE products
         SET stock_qty = stock_qty + $1, cost_price = $2
         WHERE id = $3`,
        [vi.quantity, vi.unit_cost, vi.product_id]
      );

      // تسجيل حركة المخزون مع user_id الفعلي
      await client.query(
        `INSERT INTO stock_movements (product_id, change_qty, movement_type, reference_id, notes, user_id)
         VALUES ($1, $2, 'PURCHASE', $3, $4, $5)`,
        [vi.product_id, vi.quantity, purchaseId, `فاتورة شراء رقم ${invoiceNumber}`, req.user.id]
      );
    }

    await client.query('COMMIT');
    await safeAudit(req.user.id, 'CREATE_PURCHASE', `فاتورة شراء ${invoiceNumber} بإجمالي ${totalAmount.toFixed(2)}`);

    res.status(201).json({
      message: 'تم حفظ فاتورة الشراء وتحديث المخزون بنجاح',
      invoice: invRes.rows[0],
    });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ message: 'فشل حفظ الفاتورة', error: err.message });
  } finally {
    client.release();
  }
});

module.exports = router;
