const express = require('express');
const crypto = require('crypto');
const pool = require('../config/db');
const { authenticate, authorizeAny, logAudit } = require('../middleware/auth');
const { createSafeAudit, getUserId, parsePositiveInt, roundMoney } = require('../utils/routeHelpers');
const {
  formatDateOnly,
  parseExpiryDate,
  addPurchaseBatch,
} = require('../utils/batches');
const { calcWeightedAvgOnBuy } = require('../utils/costing');

const router = express.Router();

const safeAudit = createSafeAudit(logAudit, 'PURCHASES_AUDIT');

const generatePurchaseNumber = () => {
  const now = new Date();
  const datePart = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('');
  return `PUR-${datePart}-${Date.now().toString().slice(-4)}${crypto.randomInt(1000, 9999)}`;
};

router.get('/suppliers', authenticate, authorizeAny(['inventory.manage', 'purchases.create']), async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM suppliers ORDER BY id DESC');
    res.json(result.rows);
  } catch (err) {
    console.error('GET SUPPLIERS ERROR:', err);
    res.status(500).json({ message: 'خطأ في جلب قائمة الموردين', error: err.message });
  }
});

router.post('/suppliers', authenticate, authorizeAny(['inventory.manage', 'purchases.create']), async (req, res) => {
  const { name, phone, address } = req.body || {};
  const userId = getUserId(req);
  if (!name?.trim()) return res.status(400).json({ message: 'اسم المورد مطلوب' });

  try {
    const result = await pool.query(
      'INSERT INTO suppliers (name, phone, address) VALUES ($1, $2, $3) RETURNING *',
      [name.trim(), String(phone || '').trim(), String(address || '').trim()]
    );
    await safeAudit(userId, 'CREATE_SUPPLIER', `إضافة مورد: ${name.trim()}`);
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('CREATE SUPPLIER ERROR:', err);
    res.status(500).json({ message: 'خطأ في إضافة المورد', error: err.message });
  }
});

router.get('/invoices', authenticate, authorizeAny(['inventory.manage', 'purchases.create']), async (req, res) => {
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

router.get('/invoices/:id/items', authenticate, authorizeAny(['inventory.manage', 'purchases.create']), async (req, res) => {
  const invoiceId = Number(req.params.id);
  if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
    return res.status(400).json({ message: 'معرّف الفاتورة غير صالح' });
  }

  try {
    const invCheck = await pool.query('SELECT id FROM purchase_invoices WHERE id = $1', [invoiceId]);
    if (invCheck.rows.length === 0) {
      return res.status(404).json({ message: 'فاتورة الشراء غير موجودة' });
    }

    const result = await pool.query(
      `SELECT pii.*, p.name AS product_name, p.unit, p.barcode
       FROM purchase_items pii
       LEFT JOIN products p ON pii.product_id = p.id
       WHERE pii.purchase_id = $1
       ORDER BY pii.id ASC`,
      [invoiceId]
    );
    res.json(
      result.rows.map((row) => ({
        ...row,
        expiry_date: row.expiry_date ? formatDateOnly(row.expiry_date) : null,
      }))
    );
  } catch (err) {
    console.error('GET PURCHASE INVOICE ITEMS ERROR:', err);
    res.status(500).json({ message: 'خطأ في جلب أصناف الفاتورة', error: err.message });
  }
});

router.post('/invoices', authenticate, authorizeAny(['inventory.manage', 'purchases.create']), async (req, res) => {
  const {
    supplier_id,
    treasury_id,
    notes,
    items,
    payment_method = 'cash',
    paid_amount,
    discount_rate = 0,
    discount_value = 0,
    discount_amount = 0,
    extra_charge_name = '',
    extra_charge_rate = 0,
    extra_charge_value = 0,
    extra_charge_amount = 0,
  } = req.body || {};
  const userId = getUserId(req);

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
      if (
        rawCost === '' ||
        rawCost === null ||
        rawCost === undefined ||
        !Number.isFinite(Number(rawCost)) ||
        Number(rawCost) < 0
      ) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: 'سعر التكلفة لأحد الأصناف غير صالح' });
      }

      const prodRes = await client.query(
        'SELECT id, name, stock_qty, cost_price FROM products WHERE id = $1 FOR UPDATE',
        [productId]
      );
      if (prodRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ message: `الصنف #${productId} غير موجود` });
      }

      const expiryDate = parseExpiryDate(item?.expiry_date);
      const batchCode = String(item?.batch_code || '').trim();
      const cost = Number(Number(rawCost).toFixed(2));
      const subtotal = Number((qty * cost).toFixed(2));
      totalAmount = Number((totalAmount + subtotal).toFixed(2));

      validatedItems.push({
        product_id: productId,
        product_name: prodRes.rows[0].name,
        prev_stock_qty: Number(prodRes.rows[0].stock_qty || 0),
        prev_cost_price: Number(prodRes.rows[0].cost_price || 0),
        quantity: qty,
        unit_cost: cost,
        subtotal,
        expiry_date: expiryDate,
        batch_code: batchCode,
      });
    }

    const ALLOWED_METHODS = new Set(['cash', 'visa', 'instapay', 'wallet', 'credit', 'partial']);
    const normalizedMethod = ALLOWED_METHODS.has(String(payment_method || '').toLowerCase())
      ? String(payment_method).toLowerCase()
      : 'cash';

    const subtotal = Number(totalAmount.toFixed(2));
    const safeDiscRate = Math.max(0, Number(discount_rate) || 0);
    const safeDiscVal = Math.max(0, Number(discount_value) || 0);
    const computedDisc = Math.min(subtotal, Number((safeDiscVal + (subtotal * safeDiscRate) / 100).toFixed(2)));
    const finalDiscAmount = Number.isFinite(Number(discount_amount)) && Number(discount_amount) >= 0
      ? Math.min(subtotal, Number(Number(discount_amount).toFixed(2)))
      : computedDisc;

    const baseAfterDiscount = Math.max(0, Number((subtotal - finalDiscAmount).toFixed(2)));
    const safeExtraRate = Math.max(0, Number(extra_charge_rate) || 0);
    const safeExtraVal = Math.max(0, Number(extra_charge_value) || 0);
    const computedExtra = Number((safeExtraVal + (baseAfterDiscount * safeExtraRate) / 100).toFixed(2));
    const finalExtraAmount = Number.isFinite(Number(extra_charge_amount)) && Number(extra_charge_amount) >= 0
      ? Number(Number(extra_charge_amount).toFixed(2))
      : computedExtra;
    const finalExtraName = finalExtraAmount > 0 ? (String(extra_charge_name || '').trim().slice(0, 100) || 'إضافة') : '';

    const netTotal = Math.max(0, Number((baseAfterDiscount + finalExtraAmount).toFixed(2)));

    let effectivePaid = netTotal;
    let remainingAmount = 0;
    let paymentStatus = 'PAID';

    if (normalizedMethod === 'credit') {
      effectivePaid = 0;
      remainingAmount = netTotal;
      paymentStatus = netTotal > 0 ? 'UNPAID' : 'PAID';
    } else if (normalizedMethod === 'partial') {
      const parsedPaid = paid_amount === '' || paid_amount === null || paid_amount === undefined ? NaN : Number(paid_amount);
      if (!Number.isFinite(parsedPaid) || parsedPaid <= 0 || parsedPaid >= netTotal) {
        await client.query('ROLLBACK');
        return res.status(400).json({ message: 'المبلغ المسدد جزئياً يجب أن يكون أكبر من صفر وأقل من الصافي' });
      }
      effectivePaid = Number(parsedPaid.toFixed(2));
      remainingAmount = Number((netTotal - effectivePaid).toFixed(2));
      paymentStatus = 'PARTIAL';
    }

    const invoiceNumber = generatePurchaseNumber();
    const invRes = await client.query(
      `INSERT INTO purchase_invoices (
         invoice_number, supplier_id, user_id, subtotal,
         discount_rate, discount_value, discount_amount,
         extra_charge_name, extra_charge_rate, extra_charge_value, extra_charge_amount,
         total_amount, payment_method, paid_amount, remaining_amount, payment_status, notes
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
       RETURNING *`,
      [
        invoiceNumber,
        supplierId,
        userId,
        subtotal,
        safeDiscRate,
        safeDiscVal,
        finalDiscAmount,
        finalExtraName,
        safeExtraRate,
        safeExtraVal,
        finalExtraAmount,
        netTotal,
        normalizedMethod,
        effectivePaid,
        remainingAmount,
        paymentStatus,
        String(notes || '').trim(),
      ]
    );
    const purchaseId = invRes.rows[0].id;

    // خصم المبلغ المدفوع من الخزينة المختارة فقط (ولا خصم في الأجل)
    if (effectivePaid > 0 && normalizedMethod !== 'credit') {
      const requestedTreasuryId = parsePositiveInt(treasury_id);
      const treasuryRes = requestedTreasuryId
        ? await client.query(
            'SELECT id, balance FROM treasuries WHERE id = $1 AND is_active = true FOR UPDATE',
            [requestedTreasuryId]
          )
        : await client.query(
            `SELECT id, balance
             FROM treasuries
             WHERE is_active = true
             ORDER BY id ASC
             LIMIT 1
             FOR UPDATE`
          );

      if (requestedTreasuryId && treasuryRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ message: 'الخزينة المختارة غير موجودة أو غير نشطة' });
      }

      if (treasuryRes.rows.length > 0) {
        const treasury = treasuryRes.rows[0];
        const currentBal = Number(treasury.balance || 0);
        if (currentBal < effectivePaid) {
          await client.query('ROLLBACK');
          return res.status(400).json({ message: 'رصيد الخزينة المختارة غير كافٍ لسداد الفاتورة' });
        }

        await client.query(
          'UPDATE treasuries SET balance = $1 WHERE id = $2',
          [roundMoney(currentBal - effectivePaid), treasury.id]
        );

        await client.query(
          `INSERT INTO treasury_vouchers (
             voucher_type, amount, treasury_id, party_type, party_id, notes, voucher_datetime, user_id
           )
           VALUES ('out', $1, $2, 'supplier', $3, $4, NOW(), $5)`,
          [
            effectivePaid,
            treasury.id,
            supplierId,
            `سداد فاتورة شراء رقم ${invoiceNumber} (${normalizedMethod})`,
            userId,
          ]
        );
      }
    }

    const createdBatches = [];
    for (const vi of validatedItems) {
      await client.query(
        `INSERT INTO purchase_items (purchase_id, product_id, quantity, unit_cost, subtotal, expiry_date)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [purchaseId, vi.product_id, vi.quantity, vi.unit_cost, vi.subtotal, vi.expiry_date]
      );

      const batch = await addPurchaseBatch(client, {
        productId: vi.product_id,
        purchaseInvoiceId: purchaseId,
        supplierId,
        expiryDate: vi.expiry_date,
        quantity: vi.quantity,
        unitCost: vi.unit_cost,
        batchCode: vi.batch_code,
        notes: `فاتورة شراء رقم ${invoiceNumber}`,
      });
      createdBatches.push({
        id: batch.id,
        product_id: batch.product_id,
        expiry_date: batch.expiry_date ? formatDateOnly(batch.expiry_date) : null,
        received_qty: Number(batch.received_qty),
        remaining_qty: Number(batch.remaining_qty),
      });

      const nextAvgCost = calcWeightedAvgOnBuy(
        vi.prev_stock_qty,
        vi.prev_cost_price,
        vi.quantity,
        vi.unit_cost
      );
      await client.query(
        'UPDATE products SET cost_price = $1 WHERE id = $2',
        [nextAvgCost, vi.product_id]
      );

      const expNote = vi.expiry_date ? ` | صلاحية: ${vi.expiry_date}` : '';
      await client.query(
        `INSERT INTO stock_movements (product_id, change_qty, movement_type, reference_id, notes, user_id)
         VALUES ($1, $2, 'PURCHASE', $3, $4, $5)`,
        [
          vi.product_id,
          vi.quantity,
          purchaseId,
          `فاتورة شراء رقم ${invoiceNumber} | تشغيلة #${batch.id}${expNote}`,
          userId,
        ]
      );
    }

    await client.query('COMMIT');
    await safeAudit(
      userId,
      'CREATE_PURCHASE',
      `فاتورة شراء ${invoiceNumber} بإجمالي ${totalAmount.toFixed(2)}`
    );

    res.status(201).json({
      message: 'تم حفظ فاتورة الشراء وتسجيل التشغيلات وتحديث المخزون بنجاح',
      invoice: invRes.rows[0],
      batches: createdBatches,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('CREATE PURCHASE INVOICE ERROR:', err);
    const status = err.status || 500;
    res.status(status).json({
      message: status === 400 ? err.message : 'فشل حفظ الفاتورة',
      error: err.message,
    });
  } finally {
    client.release();
  }
});

module.exports = router;