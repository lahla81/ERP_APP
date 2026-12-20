/**
 * دوال تحقق وتنظيف المدخلات المشتركة (النصوص، الروابط، البريد، والأرقام)
 * المسار: backend/src/utils/validators.js
 */

const { HttpError } = require('./http');

/** قص المسافات الزائدة وتحديد طول أقصى آمن للنصوص */
const cleanText = (value, maxLength = 500) =>
  String(value ?? '').trim().slice(0, maxLength);

/**
 * تنظيف رابط خارجي ومنع البروتوكولات الخطرة (javascript:, data:, vbscript:)
 * - يُرجِع '' إذا كان الحقل فارغاً
 * - يُرجِع null إذا كان البروتوكول غير آمن
 * - يضيف https:// تلقائياً عند غياب البروتوكول
 */
const cleanUrl = (value) => {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return '';
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return null;
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
};

/** التحقق الأساسي من صحة صيغة البريد الإلكتروني */
const isValidEmail = (email) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());

/** التحقق من رقم موجب تماماً (أكبر من صفر) أو إطلاق HttpError(400) */
const parsePositiveNumber = (value, label = 'القيمة') => {
  if (value === '' || value === null || value === undefined) {
    throw new HttpError(400, `${label} مطلوبة`);
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    throw new HttpError(400, `${label} يجب أن تكون رقماً أكبر من صفر`);
  }
  return num;
};

/** التحقق من رقم غير سالب (صفر أو أكثر) أو إطلاق HttpError(400) */
const parseNonNegativeNumber = (value, label = 'القيمة', defaultValue = null) => {
  if (value === '' || value === null || value === undefined) {
    if (defaultValue !== null) return defaultValue;
    throw new HttpError(400, `${label} مطلوبة`);
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) {
    throw new HttpError(400, `${label} غير صالحة (يجب أن تكون صفراً أو أكثر)`);
  }
  return num;
};

module.exports = {
  cleanText,
  cleanUrl,
  isValidEmail,
  parsePositiveNumber,
  parseNonNegativeNumber,
};
