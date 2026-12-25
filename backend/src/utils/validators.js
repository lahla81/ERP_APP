const { HttpError } = require('./http');

const cleanText = (value, maxLength = 500) =>
  String(value ?? '').trim().slice(0, maxLength);

const cleanUrl = (value) => {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return '';
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return null;
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
};

const isValidEmail = (email) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());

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
