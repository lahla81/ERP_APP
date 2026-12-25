const { Pool } = require('pg');

if (!process.env.DATABASE_URL) {
  console.warn('⚠️ DATABASE_URL غير مضبوط في متغيرات البيئة');
}

const isSslEnabled = String(process.env.DB_SSL || '').toLowerCase() === 'true';
const rejectUnauthorized =
  String(process.env.DB_SSL_REJECT_UNAUTHORIZED || '').toLowerCase() === 'true';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.DB_POOL_MAX) || 20,
  idleTimeoutMillis: Number(process.env.DB_IDLE_TIMEOUT_MS) || 30000,
  connectionTimeoutMillis: Number(process.env.DB_CONNECT_TIMEOUT_MS) || 5000,
  ssl: isSslEnabled ? { rejectUnauthorized } : false,
});

pool.on('error', (err) => {
  console.error('❌ خطأ غير متوقع في مسبح اتصالات PostgreSQL:', err.message);
});

module.exports = pool;