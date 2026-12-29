const cron = require('node-cron');
const pool = require('../config/db');

const CRON_SCHEDULE = '0 * * * *';
const STALE_SHIFT_HOURS = 9;
const AUTO_CLOSE_NOTE = `[إغلاق تلقائي لتجاوز ${STALE_SHIFT_HOURS} ساعات دون إغلاق يدوي - يتطلب جرد الدرج]`;

const SHIFT_CASH_SUMMARY_QUERY = `
  SELECT
    COALESCE(SUM(CASE WHEN LOWER(COALESCE(inv.payment_method, '')) = 'cash'
      THEN GREATEST(0::numeric, COALESCE(inv.paid_amount, inv.total_amount, 0)::numeric - COALESCE(inv.change_amount, 0)::numeric)
      ELSE 0::numeric END), 0::numeric) AS cash_sales,
    COALESCE(SUM(CASE WHEN COALESCE(inv.delivery_paid_from_drawer, FALSE) = TRUE
      THEN COALESCE(inv.delivery_fee, 0)::numeric ELSE 0::numeric END), 0::numeric) AS delivery_cash_paid,
    COALESCE(SUM(
      CASE WHEN LOWER(COALESCE(inv.payment_method, '')) = 'cash' THEN
        LEAST(
          GREATEST(0::numeric, COALESCE(inv.paid_amount, inv.total_amount, 0)::numeric - COALESCE(inv.change_amount, 0)::numeric),
          CASE
            WHEN COALESCE(inv.subtotal, 0)::numeric > 0
              THEN COALESCE(r.raw_return_val, 0::numeric) * (COALESCE(inv.total_amount, 0)::numeric / inv.subtotal::numeric)
            ELSE 0::numeric
          END
        )
      ELSE 0::numeric END
    ), 0::numeric) AS cash_returns
  FROM sales_invoices inv
  LEFT JOIN (
    SELECT
      si.invoice_id,
      SUM(COALESCE(si.returned_quantity, 0)::numeric * COALESCE(si.unit_price, 0)::numeric) AS raw_return_val
    FROM sales_items si
    WHERE COALESCE(si.returned_quantity, 0) > 0
    GROUP BY si.invoice_id
  ) r ON r.invoice_id = inv.id
  WHERE inv.shift_id = $1::int
    AND COALESCE(UPPER(inv.status), 'COMPLETED') <> 'CANCELLED'
`;

const calculateShiftExpectedCash = async (client, shift) => {
  const shiftId = Number(shift.id);
  const { rows } = await client.query(SHIFT_CASH_SUMMARY_QUERY, [shiftId]);
  const summary = rows[0] || {};
  const openingCash = Number(shift.opening_cash || 0);
  const cashSales = Number(summary.cash_sales || 0);
  const cashReturns = Number(summary.cash_returns || 0);
  const deliveryCashPaid = Number(summary.delivery_cash_paid || 0);

  return Number((openingCash + cashSales - cashReturns - deliveryCashPaid).toFixed(2));
};

const closeStaleShiftsOnce = async () => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const staleShiftsRes = await client.query(
      `SELECT id, user_id, opening_cash
       FROM pos_shifts
       WHERE status = 'OPEN'
         AND opened_at <= NOW() - ($1::int * INTERVAL '1 hour')
       FOR UPDATE`,
      [Number(STALE_SHIFT_HOURS)]
    );

    for (const shift of staleShiftsRes.rows) {
      const expectedCash = await calculateShiftExpectedCash(client, shift);
      await client.query(
        `UPDATE pos_shifts
         SET status = 'AUTO_CLOSED',
             expected_cash = $1::numeric,
             closed_at = NOW(),
             notes = CONCAT_WS(' | ', NULLIF(notes, ''), $2::text)
         WHERE id = $3::int`,
        [expectedCash, AUTO_CLOSE_NOTE, Number(shift.id)]
      );
    }

    await client.query('COMMIT');

    if (staleShiftsRes.rows.length > 0) {
      console.log(
        `🔒 تم إغلاق ${staleShiftsRes.rows.length} وردية تلقائياً لتجاوز المدة المسموحة (${STALE_SHIFT_HOURS} ساعات).`
      );
    }
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('خطأ في الإغلاق التلقائي للورديات:', err);
  } finally {
    client.release();
  }
};

const startAutoCloseShiftsJob = () => {
  let isRunning = false;

  cron.schedule(CRON_SCHEDULE, async () => {
    if (isRunning) return;
    isRunning = true;
    try {
      await closeStaleShiftsOnce();
    } catch (err) {
      console.error('خطأ غير متوقع في جدولة إغلاق الورديات:', err);
    } finally {
      isRunning = false;
    }
  });
};

module.exports = startAutoCloseShiftsJob;