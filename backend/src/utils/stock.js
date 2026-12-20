/**
 * أدوات مشتركة لتسجيل حركات المخزون وتنسيق ملاحظات التشغيلات
 * المسار: backend/src/utils/stock.js
 */

const { formatDateOnly } = require('./batches');

/**
 * تنسيق قائمة التشغيلات المخصومة أو المضافة في نص عربي واضح لسجل الحركات
 * مثال: "تشغيلة #12 (×3 / صلاحية: 2026-12-30)، تشغيلة #15 (×1)"
 */
const formatBatchAllocationsNote = (allocations = []) => {
  if (!Array.isArray(allocations) || allocations.length === 0) return '';

  return allocations
    .map((alloc) => {
      const batchId = alloc.batch_id ?? alloc.id;
      const qty = alloc.quantity ?? alloc.remaining_qty ?? 0;
      const expStr = formatDateOnly(alloc.expiry_date);
      const expPart = expStr ? ` / صلاحية: ${expStr}` : '';
      return `تشغيلة #${batchId} (×${qty}${expPart})`;
    })
    .join('، ');
};

/**
 * إدراج سجل حركة في جدول stock_movements داخل Transaction قائمة
 */
const recordStockMovement = async (
  client,
  { productId, changeQty, movementType, referenceId = null, notes = '', userId = null }
) => {
  await client.query(
    `INSERT INTO stock_movements (
       product_id, change_qty, movement_type, reference_id, notes, user_id, created_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, NOW())`,
    [productId, changeQty, movementType, referenceId, String(notes || '').trim(), userId]
  );
};

module.exports = {
  formatBatchAllocationsNote,
  recordStockMovement,
};
