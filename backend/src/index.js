const express = require('express');
const cors = require('cors');
const path = require('path');
const multer = require('multer');
require('dotenv').config();

const pool = require('./config/db');
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const inventoryRoutes = require('./routes/inventory');
const purchaseRoutes = require('./routes/purchases');
const replenishmentRoutes = require('./routes/replenishment');
const posRoutes = require('./routes/pos');
const purchaseReturnRoutes = require('./routes/purchaseReturns');
const companyRoutes = require('./routes/company');
const startAutoCloseShiftsJob = require('./jobs/autoCloseShifts');
const customersRoutes = require('./routes/customers');
const treasuryRoutes = require('./routes/treasury');

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

app.set('etag', false);
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  next();
});

// تقديم صور المنتجات الثابتة مع منع تنفيذ أي محتوى غير متوقع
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
    res.json({
      status: 'ok',
      message: 'متصل بقاعدة البيانات',
      db_time: result.rows[0].server_time,
    });
  } catch (error) {
    res.status(500).json({ status: 'error', error: error.message });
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

// معالجة المسارات غير الموجودة
app.use('/api', (req, res) => {
  res.status(404).json({ message: 'المسار المطلوب غير موجود' });
});

// معالجة أخطاء رفع الملفات والأخطاء العامة كـ JSON منظم
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ message: 'حجم الصورة يتجاوز الحد المسموح (5 ميجابايت)' });
    }
    return res.status(400).json({ message: `خطأ في رفع الملف: ${err.message}` });
  }

  if (err && err.status === 400) {
    return res.status(400).json({ message: err.message });
  }

  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'تنسيق البيانات المرسلة (JSON) غير صالح' });
  }

  console.error('SERVER ERROR:', err);
  res.status(err?.status || 500).json({
    message: err?.message || 'حدث خطأ غير متوقع في السيرفر',
  });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Backend running on http://localhost:${PORT}`);
  // تشغيل مهمة الإغلاق التلقائي للورديات بعد بدء تشغيل السيرفر بنجاح
  startAutoCloseShiftsJob();
});
