const express = require('express');
const pool = require('../config/db');
const { authenticate, authorizeAny, logAudit } = require('../middleware/auth');
const { createSafeAudit, getUserId, parsePositiveInt, roundMoney } = require('../utils/routeHelpers');

const router = express.Router();
const safeAudit = createSafeAudit(logAudit, 'REPLENISHMENT_AUDIT');

const toNumberOrDefault = (val, fallback) => {
  if (val === null || val === undefined || val === '') return fallback;
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
};

const buildReplenishmentItem = (row) => {
  const stockQty = toNumberOrDefault(row.stock_qty, 0);
  const costPrice = toNumberOrDefault(row.cost_price, 0);
  const leadTime = Math.max(0, toNumberOrDefault(row.lead_time_days, 3));
  const safetyDays = Math.max(0, toNumberOrDefault(row.safety_days, 2));
  const fallbackMinAlert = Math.max(0, toNumberOrDefault(row.min_stock_alert, 5));
  const soldRecent = toNumberOrDefault(row.sold_recent_30d, 0);
  const soldLastYear = toNumberOrDefault(row.sold_last_year_30d, 0);

  const recentDailyRate = soldRecent / 30;
  const lastYearDailyRate = soldLastYear / 30;

  let effectiveDailyRate = 0;
  let forecastBasis = 'لا توجد مبيعات صافية مسجلة';
  if (recentDailyRate > 0 && lastYearDailyRate > 0) {
    effectiveDailyRate = lastYearDailyRate * 0.6 + recentDailyRate * 0.4;
    forecastBasis = 'موسمي (60% العام السابق + 40% الحالي)';
  } else if (lastYearDailyRate > 0) {
    effectiveDailyRate = lastYearDailyRate;
    forecastBasis = 'نفس الفترة من العام السابق';
  } else if (recentDailyRate > 0) {
    effectiveDailyRate = recentDailyRate;
    forecastBasis = 'صافي مبيعات آخر 30 يوماً';
  }

  const dynamicMinStock =
    effectiveDailyRate > 0 ? Math.ceil(effectiveDailyRate * (leadTime + safetyDays)) : fallbackMinAlert;
  const recommendedOrderQty =
    effectiveDailyRate > 0
      ? Math.max(0, Math.ceil(effectiveDailyRate * (30 + leadTime + safetyDays) - stockQty))
      : 0;

  return {
    id: row.id, name: row.name, barcode: row.barcode, unit: row.unit,
    supplier_name: row.supplier_name || 'غير محدد', stock_qty: stockQty, cost_price: costPrice,
    lead_time_days: leadTime, safety_days: safetyDays,
    sold_recent_30d: Number(soldRecent.toFixed(3)), sold_last_year_30d: Number(soldLastYear.toFixed(3)),
    recent_daily_rate: Number(recentDailyRate.toFixed(2)),
    last_year_daily_rate: Number(lastYearDailyRate.toFixed(2)),
    effective_daily_rate: Number(effectiveDailyRate.toFixed(2)),
    forecast_basis: forecastBasis, dynamic_min_stock: dynamicMinStock,
    recommended_order_qty: recommendedOrderQty,
    estimated_order_cost: roundMoney(recommendedOrderQty * costPrice),
    days_until_stockout: effectiveDailyRate > 0 ? Math.floor(stockQty / effectiveDailyRate) : null,
    needs_reorder: stockQty <= dynamicMinStock,
  };
};

router.get('/', authenticate, authorizeAny(['inventory.manage', 'reports.view']), async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        p.id, p.name, p.barcode, p.unit, p.stock_qty, p.cost_price, p.min_stock_alert,
        COALESCE(p.lead_time_days, 3) AS lead_time_days, COALESCE(p.safety_days, 2) AS safety_days,
        s.name AS supplier_name,
        COALESCE(r.sold_recent_30d, 0) AS sold_recent_30d,
        COALESCE(ly.sold_last_year_30d, 0) AS sold_last_year_30d
      FROM products p
      LEFT JOIN suppliers s ON p.supplier_id = s.id
      LEFT JOIN (
        SELECT product_id, GREATEST(0, COALESCE(SUM(CASE WHEN movement_type='SALE' THEN ABS(change_qty) WHEN movement_type='SALE_RETURN' THEN -ABS(change_qty) ELSE 0 END), 0)) AS sold_recent_30d
        FROM stock_movements WHERE movement_type IN ('SALE','SALE_RETURN') AND created_at >= CURRENT_DATE - INTERVAL '30 days' GROUP BY product_id
      ) r ON p.id = r.product_id
      LEFT JOIN (
        SELECT product_id, GREATEST(0, COALESCE(SUM(CASE WHEN movement_type='SALE' THEN ABS(change_qty) WHEN movement_type='SALE_RETURN' THEN -ABS(change_qty) ELSE 0 END), 0)) AS sold_last_year_30d
        FROM stock_movements WHERE movement_type IN ('SALE','SALE_RETURN') AND created_at >= (CURRENT_DATE - INTERVAL '1 year') AND created_at < (CURRENT_DATE - INTERVAL '1 year' + INTERVAL '30 days') GROUP BY product_id
      ) ly ON p.id = ly.product_id
      WHERE p.is_active = TRUE ORDER BY p.id DESC
    `);

    const items = result.rows.map(buildReplenishmentItem).sort((a, b) => {
      if (b.needs_reorder !== a.needs_reorder) return Number(b.needs_reorder) - Number(a.needs_reorder);
      const aDays = a.days_until_stockout ?? Infinity;
      const bDays = b.days_until_stockout ?? Infinity;
      return aDays !== bDays ? aDays - bDays : a.stock_qty - b.stock_qty;
    });
    return res.json(items);
  } catch (err) {
    console.error('REPLENISHMENT ERROR:', err);
    return res.status(500).json({ message: 'خطأ في حساب معدلات البيع' });
  }
});

router.patch('/:id/settings', authenticate, authorizeAny(['inventory.manage', 'inventory.adjust']), async (req, res) => {
  const productId = parsePositiveInt(req.params.id);
  if (!productId) return res.status(400).json({ message: 'معرّف الصنف غير صالح' });
  const leadNum = Number(req.body?.lead_time_days);
  const safetyNum = Number(req.body?.safety_days);
  if (req.body?.lead_time_days === '' || req.body?.lead_time_days == null || !Number.isInteger(leadNum) || leadNum < 0) {
    return res.status(400).json({ message: 'مدة التوريد يجب أن تكون رقماً صحيحاً (0 أو أكثر)' });
  }
  if (req.body?.safety_days === '' || req.body?.safety_days == null || !Number.isInteger(safetyNum) || safetyNum < 0) {
    return res.status(400).json({ message: 'أيام الأمان يجب أن تكون رقماً صحيحاً (0 أو أكثر)' });
  }
  try {
    const result = await pool.query(
      'UPDATE products SET lead_time_days=$1, safety_days=$2 WHERE id=$3 RETURNING id, name, lead_time_days, safety_days',
      [leadNum, safetyNum, productId]
    );
    if (!result.rows.length) return res.status(404).json({ message: 'الصنف غير موجود' });
    await safeAudit(getUserId(req), 'UPDATE_REPLENISHMENT_SETTINGS', `تحديث مدة التوريد للصنف ${result.rows[0].name}: توريد ${leadNum} يوم، أمان ${safetyNum} يوم`);
    return res.json(result.rows[0]);
  } catch (err) {
    console.error('UPDATE REPLENISHMENT SETTINGS ERROR:', err);
    return res.status(500).json({ message: 'تعذر تحديث إعدادات إعادة الطلب' });
  }
});

module.exports = router;
