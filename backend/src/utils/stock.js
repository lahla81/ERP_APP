const { formatDateOnly } = require('./batches');

const formatBatchAllocationsNote = (allocations = []) => {
  if (!Array.isArray(allocations) || allocations.length === 0) return '';

  return allocations
    .filter((alloc) => alloc && (alloc.batch_id !== undefined || alloc.id !== undefined))
    .map((alloc) => {
      const batchId = alloc.batch_id ?? alloc.id;
      const qty = alloc.quantity ?? alloc.remaining_qty ?? 0;
      const expStr = formatDateOnly(alloc.expiry_date);
      const expPart = expStr ? ` / صلاحية: ${expStr}` : '';
      return `تشغيلة #${batchId} (×${qty}${expPart})`;
    })
    .join('، ');
};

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
