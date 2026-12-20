/**
 * أداة تشغيل عمليات قاعدة البيانات داخل Transaction آمنة
 * المسار: backend/src/utils/db.js
 *
 * تغني عن تكرار: pool.connect / BEGIN / COMMIT / ROLLBACK / client.release
 * في كل مسار يعدّل أكثر من جدول.
 *
 * مثال استخدام:
 *   const invoice = await withTransaction(async (client) => {
 *     const res = await client.query('INSERT INTO ... RETURNING *', [...]);
 *     return res.rows[0];
 *   });
 */

const pool = require('../config/db');

const withTransaction = async (callback, customPool = pool) => {
  const client = await customPool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

module.exports = {
  withTransaction,
};
