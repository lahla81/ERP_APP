const cron = require('node-cron');
const pool = require('../config/db');

// يعمل هذا الكود تلقائياً كل ساعة (عند الدقيقة 0)
// يغلق الورديات المفتوحة التي تجاوزت 12 ساعة مع حساب expected_cash الفعلي
// (يستبعد المبيعات الآجلة والأجزاء غير المدفوعة من فواتير "سداد")
const startAutoCloseShiftsJob = () => {
  cron.schedule('0 * * * *', async () => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const staleShiftsRes = await client.query(
        `SELECT id, user_id, opening_cash
         FROM pos_shifts
         WHERE status = 'OPEN'
           AND opened_at <= NOW() - INTERVAL '12 hours'
         FOR UPDATE`
      );

      let closedCount = 0;

      for (const shift of staleShiftsRes.rows) {
        const cashSalesRes = await client.query(
          `SELECT COALESCE(SUM(
             GREATEST(0, COALESCE(paid_amount, total_amount) - COALESCE(change_amount, 0))
           ), 0) AS cash_sales
           FROM sales_invoices
           WHERE shift_id = $1
             AND LOWER(payment_method) = 'cash'`,
          [shift.id]
        );

        const deliveryCashRes = await client.query(
          `SELECT COALESCE(SUM(CASE WHEN COALESCE(delivery_paid_from_drawer, FALSE) = TRUE
             THEN COALESCE(delivery_fee, 0) ELSE 0 END), 0) AS delivery_cash_paid
           FROM sales_invoices
           WHERE shift_id = $1`,
          [shift.id]
        );

        const cashReturnsRes = await client.query(
          `SELECT
             COALESCE(SUM(
               LEAST(
                 GREATEST(0, COALESCE(inv.paid_amount, inv.total_amount) - COALESCE(inv.change_amount, 0)),
                 CASE
                   WHEN inv.subtotal > 0
                     THEN r.raw_return_val * (inv.total_amount::numeric / inv.subtotal::numeric)
                   ELSE 0
                 END
               )
             ), 0) AS cash_returns
           FROM sales_invoices inv
           INNER JOIN (
             SELECT
               si.invoice_id,
               SUM(si.returned_quantity * si.unit_price) AS raw_return_val
             FROM sales_items si
             WHERE COALESCE(si.returned_quantity, 0) > 0
             GROUP BY si.invoice_id
           ) r ON r.invoice_id = inv.id
           WHERE inv.shift_id = $1
             AND LOWER(inv.payment_method) = 'cash'`,
          [shift.id]
        );

        const openingCash = Number(shift.opening_cash || 0);
        const cashSales = Number(cashSalesRes.rows[0]?.cash_sales || 0);
        const cashReturns = Number(cashReturnsRes.rows[0]?.cash_returns || 0);
        const deliveryCashPaid = Number(deliveryCashRes.rows[0]?.delivery_cash_paid || 0);
        const expectedCash = Number((openingCash + cashSales - cashReturns - deliveryCashPaid).toFixed(2));

        await client.query(
          `UPDATE pos_shifts
           SET status = 'AUTO_CLOSED',
               expected_cash = $1,
               closed_at = NOW(),
               notes = CONCAT_WS(
                 ' | ',
                 NULLIF(notes, ''),
                 '[إغلاق تلقائي لتجاوز 12 ساعة دون إغلاق يدوي - يتطلب جرد الدرج]'
               )
           WHERE id = $2`,
          [expectedCash, shift.id]
        );
        closedCount += 1;
      }

      await client.query('COMMIT');

      if (closedCount > 0) {
        console.log(`🔒 تم إغلاق ${closedCount} وردية تلقائياً لتجاوز المدة المسموحة (12 ساعة).`);
      }
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('خطأ في الإغلاق التلقائي للورديات:', err);
    } finally {
      client.release();
    }
  });
};

module.exports = startAutoCloseShiftsJob;
