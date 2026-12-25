require('dotenv').config();

const express = require('express');
const cors = require('cors');
const path = require('path');
const multer = require('multer');

const pool = require('./config/db');
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const inventoryRoutes = require('./routes/inventory');
const purchaseRoutes = require('./routes/purchases');
const replenishmentRoutes = require('./routes/replenishment');
const posRoutes = require('./routes/pos');
const purchaseReturnRoutes = require('./routes/purchaseReturns');
const companyRoutes = require('./routes/company');
const customersRoutes = require('./routes/customers');
const treasuryRoutes = require('./routes/treasury');
const suppliersRoutes = require('./routes/suppliers');
const startAutoCloseShiftsJob = require('./jobs/autoCloseShifts');

const app = express();
app.disable('x-powered-by');

const allowedOrigins = String(process.env.CORS_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors(
    allowedOrigins.length
      ? {
          origin: (origin, cb) => {
            if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
            return cb(new Error('غير مسموح بالوصول من هذا المصدر'));
          },
        }
      : undefined
  )
);

app.use(express.json({ limit: '2mb' }));
app.set('etag', false);

app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  next();
});

app.use(
  '/uploads',
  express.static(path.join(__dirname, '../uploads'), {
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
    },
  })
);

app.get('/api/health', async (req, res) => {
  try {
    const result = await pool.query('SELECT NOW() AS server_time');
    return res.json({
      status: 'ok',
      message: 'متصل بقاعدة البيانات',
      db_time: result.rows[0].server_time,
    });
  } catch (error) {
    console.error('HEALTH CHECK ERROR:', error);
    return res.status(500).json({ status: 'error', message: 'تعذر الاتصال بقاعدة البيانات' });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/inventory/replenishment', replenishmentRoutes);
app.use('/api/purchases', purchaseRoutes);
app.use('/api/pos', posRoutes);
app.use('/api/purchase-returns', purchaseReturnRoutes);
app.use('/api/company', companyRoutes);
app.use('/api/customers', customersRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/treasury', treasuryRoutes);
app.use('/api/suppliers', suppliersRoutes);

app.use('/api', (req, res) => {
  return res.status(404).json({ message: 'المسار المطلوب غير موجود' });
});

app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ message: 'حجم الصورة يتجاوز الحد المسموح (5 ميجابايت)' });
    }
    return res.status(400).json({ message: `خطأ في رفع الملف: ${err.message}` });
  }

  if (err?.status === 400 || err?.type === 'entity.parse.failed') {
    return res.status(400).json({
      message: err?.type === 'entity.parse.failed'
        ? 'تنسيق البيانات المرسلة (JSON) غير صالح'
        : err.message,
    });
  }

  const status = Number(err?.status) || 500;
  console.error('SERVER ERROR:', err);
  return res.status(status).json({
    message: status < 500 ? err.message : 'حدث خطأ غير متوقع في السيرفر',
  });
});

const PORT = Number(process.env.PORT) || 5000;
app.listen(PORT, () => {
  console.log(`Backend running on http://localhost:${PORT}`);
  startAutoCloseShiftsJob();
});