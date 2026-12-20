const round3 = (v) => Number(Number(v || 0).toFixed(3));
const round2 = (v) => Number(Number(v || 0).toFixed(2));

/**
 * تنسيق التاريخ كـ YYYY-MM-DD بتوقيت السيرفر المحلي (لتجنب إزاحة UTC مع كائنات Date من pg)
 */
const formatDateOnly = (val) => {
  if (!val) return '';
  if (val instanceof Date) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(val).slice(0, 10);
};

/**
 * التحقق من صحة تاريخ الصلاحية بصيغة YYYY-MM-DD (يسمح بالفارغ للأصناف بدون صلاحية)
 */
const parseExpiryDate = (raw) => {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!match) {
    const err = new Error(`تاريخ الصلاحية "${s}" غير صالح (الصيغة المطلوبة: YYYY-MM-DD)`);
    err.status = 400;
    throw err;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(year, month - 1, day);
  if (
    dt.getFullYear() !== year ||
    dt.getMonth() !== month - 1 ||
    dt.getDate() !== day
  ) {
    const err = new Error(`تاريخ الصلاحية "${s}" غير موجود في التقويم`);
    err.status = 400;
    throw err;
  }
  return s;
};

/**
 * مزامنة إجمالي الرصيد وأقرب تاريخ صلاحية في جدول products بناءً على التشغيلات النشطة
 */
const syncProductFromBatches = async (client, productId) => {
  await client.query(
    `UPDATE products
     SET stock_qty = COALESCE((
           SELECT SUM(remaining_qty)
           FROM product_batches
           WHERE product_id = $1 AND remaining_qty > 0
         ), 0),
         expiry_date = (
           SELECT MIN(expiry_date)
           FROM product_batches
           WHERE product_id = $1 AND remaining_qty > 0 AND expiry_date IS NOT NULL
         )
     WHERE id = $1`,
    [productId]
  );
};

/**
 * إضافة تشغيلة جديدة عند اعتماد فاتورة شراء
 */
const addPurchaseBatch = async (
  client,
  {
    productId,
    purchaseInvoiceId = null,
    supplierId = null,
    expiryDate = null,
    quantity,
    unitCost = 0,
    batchCode = '',
    notes = '',
  }
) => {
  const qty = round3(quantity);
  if (!Number.isFinite(qty) || qty <= 0) {
    const err = new Error('الكمية المضافة للتشغيلة يجب أن تكون أكبر من صفر');
    err.status = 400;
    throw err;
  }

  const cost = round2(unitCost);
  if (!Number.isFinite(cost) || cost < 0) {
    const err = new Error('سعر تكلفة التشغيلة غير صالح');
    err.status = 400;
    throw err;
  }

  const validExpiry = parseExpiryDate(expiryDate);

  const res = await client.query(
    `INSERT INTO product_batches (
       product_id, purchase_invoice_id, supplier_id, batch_code,
       expiry_date, received_qty, remaining_qty, unit_cost, received_at, notes
     )
     VALUES ($1, $2, $3, $4, $5, $6, $6, $7, NOW(), $8)
     RETURNING *`,
    [
      productId,
      purchaseInvoiceId,
      supplierId,
      String(batchCode || '').trim(),
      validExpiry,
      qty,
      cost,
      String(notes || '').trim(),
    ]
  );

  await syncProductFromBatches(client, productId);
  return res.rows[0];
};

/**
 * الخصم التلقائي من التشغيلة الأقرب انتهاءً للصلاحية ثم الأقدم شراءً (FEFO -> FIFO)
 * يمكن تمرير preferredBatchId في حالة مرتجع شراء من تشغيلة محددة بعينها
 */
const deductFromOldestBatches = async (client, productId, neededQty, preferredBatchId = null) => {
  const qtyToDeduct = round3(neededQty);
  if (!Number.isFinite(qtyToDeduct) || qtyToDeduct <= 0) {
    const err = new Error('الكمية المطلوب خصمها غير صالحة');
    err.status = 400;
    throw err;
  }

  const batchesRes = preferredBatchId
    ? await client.query(
        `SELECT id, expiry_date, remaining_qty, unit_cost, received_at
         FROM product_batches
         WHERE product_id = $1 AND id = $2 AND remaining_qty > 0
         FOR UPDATE`,
        [productId, Number(preferredBatchId)]
      )
    : await client.query(
        `SELECT id, expiry_date, remaining_qty, unit_cost, received_at
         FROM product_batches
         WHERE product_id = $1 AND remaining_qty > 0
         ORDER BY expiry_date ASC NULLS LAST, received_at ASC, id ASC
         FOR UPDATE`,
        [productId]
      );

  const totalAvailable = round3(
    batchesRes.rows.reduce((sum, b) => sum + Number(b.remaining_qty || 0), 0)
  );

  if (totalAvailable < qtyToDeduct) {
    const err = new Error(
      preferredBatchId
        ? `الكمية المتاحة في التشغيلة المحددة (${totalAvailable}) أقل من المطلوب (${qtyToDeduct})`
        : `رصيد التشغيلات المتاح (${totalAvailable}) أقل من الكمية المطلوبة (${qtyToDeduct})`
    );
    err.status = 400;
    throw err;
  }

  let remainingToTake = qtyToDeduct;
  let totalCost = 0;
  const allocations = [];

  for (const batch of batchesRes.rows) {
    if (remainingToTake <= 0) break;
    const batchAvail = Number(batch.remaining_qty || 0);
    const takeQty = round3(Math.min(batchAvail, remainingToTake));
    if (takeQty <= 0) continue;

    await client.query(
      `UPDATE product_batches
       SET remaining_qty = GREATEST(0, remaining_qty - $1)
       WHERE id = $2`,
      [takeQty, batch.id]
    );

    totalCost += takeQty * Number(batch.unit_cost || 0);
    allocations.push({
      batch_id: batch.id,
      expiry_date: batch.expiry_date,
      quantity: takeQty,
      unit_cost: Number(batch.unit_cost || 0),
    });

    remainingToTake = round3(remainingToTake - takeQty);
  }

  await syncProductFromBatches(client, productId);

  return {
    allocations,
    weighted_unit_cost: qtyToDeduct > 0 ? round2(totalCost / qtyToDeduct) : 0,
  };
};

/**
 * إعادة كمية مرتجع البيع إلى نفس التشغيلات التي خُصمت منها الفاتورة
 */
const restoreBatchesForSaleReturn = async (client, saleItem, returnQty) => {
  let remainingToRestore = round3(returnQty);

  const allocRes = await client.query(
    `SELECT sib.id, sib.batch_id, sib.quantity, sib.returned_quantity
     FROM sales_item_batches sib
     INNER JOIN product_batches pb ON pb.id = sib.batch_id
     WHERE sib.sale_item_id = $1
       AND (sib.quantity - COALESCE(sib.returned_quantity, 0)) > 0
     ORDER BY pb.expiry_date DESC NULLS FIRST, sib.id DESC
     FOR UPDATE OF pb, sib`,
    [saleItem.id]
  );

  for (const row of allocRes.rows) {
    if (remainingToRestore <= 0) break;
    const canRestore = round3(Number(row.quantity) - Number(row.returned_quantity || 0));
    const restoreQty = round3(Math.min(canRestore, remainingToRestore));
    if (restoreQty <= 0) continue;

    await client.query(
      `UPDATE product_batches
       SET remaining_qty = remaining_qty + $1
       WHERE id = $2`,
      [restoreQty, row.batch_id]
    );

    await client.query(
      `UPDATE sales_item_batches
       SET returned_quantity = COALESCE(returned_quantity, 0) + $1
       WHERE id = $2`,
      [restoreQty, row.id]
    );

    remainingToRestore = round3(remainingToRestore - restoreQty);
  }

  // الفواتير القديمة المسجلة قبل تفعيل نظام التشغيلات
  if (remainingToRestore > 0) {
    await client.query(
      `INSERT INTO product_batches (
         product_id, expiry_date, received_qty, remaining_qty, unit_cost, received_at, notes
       )
       VALUES ($1, NULL, $2, $2, $3, NOW(), $4)`,
      [
        saleItem.product_id,
        remainingToRestore,
        Number(saleItem.cost_price || 0),
        `مرتجع فاتورة بيع قديمة (بند #${saleItem.id})`,
      ]
    );
  }

  await syncProductFromBatches(client, saleItem.product_id);
};

module.exports = {
  formatDateOnly,
  parseExpiryDate,
  syncProductFromBatches,
  addPurchaseBatch,
  deductFromOldestBatches,
  restoreBatchesForSaleReturn,
};
