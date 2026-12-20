SELECT
    p.id,
    p.name,
    COALESCE(p.stock_qty, 0) AS product_stock,
    COALESCE(SUM(pb.remaining_qty), 0) AS batches_total,
    COALESCE(p.stock_qty, 0) - COALESCE(SUM(pb.remaining_qty), 0) AS difference,
    COUNT(pb.id) AS active_batches
FROM products p
LEFT JOIN product_batches pb
       ON pb.product_id = p.id
      AND pb.remaining_qty > 0
GROUP BY p.id, p.name, p.stock_qty
ORDER BY ABS(COALESCE(p.stock_qty, 0) - COALESCE(SUM(pb.remaining_qty), 0)) DESC, p.id ASC;