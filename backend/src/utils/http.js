/**
 * أدوات التعامل الموحد مع أخطاء HTTP والمدخلات الرقمية البسيطة
 * المسار: backend/src/utils/http.js
 *
 * يتكامل هذا الملف مباشرةً مع معالج الأخطاء العام في backend/src/index.js
 * الذي يقرأ err.status و err.message تلقائياً.
 */

class HttpError extends Error {
  constructor(status, message, extra = null) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    if (extra && typeof extra === 'object') {
      this.extra = extra;
    }
  }
}

/**
 * غلاف للدوال غير المتزامنة (async) في مسارات Express
 * يمنع تكرار try/catch في كل مسار ويمرّر أي خطأ مباشرةً إلى معالج الأخطاء العام.
 *
 * مثال:
 *   router.get('/items', asyncHandler(async (req, res) => {
 *     const rows = await ...;
 *     res.json(rows);
 *   }));
 */
const asyncHandler = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

/**
 * تحويل قيمة إلى رقم صحيح موجب (مثل id من الرابط أو الجسم)
 * أو إطلاق HttpError(400) برسالة عربية واضحة.
 */
const parsePositiveInt = (value, label = 'المعرّف') => {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    throw new HttpError(400, `${label} غير صالح`);
  }
  return num;
};

/** تقريب المبالغ المالية إلى خانتين عشريتين */
const round2 = (value) => Number(Number(value || 0).toFixed(2));

/** تقريب الكميات إلى 3 خانات عشرية */
const round3 = (value) => Number(Number(value || 0).toFixed(3));

module.exports = {
  HttpError,
  asyncHandler,
  parsePositiveInt,
  round2,
  round3,
};
