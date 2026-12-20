/**
 * دوال التنسيق والترجمات الثابتة المشتركة بين جميع شاشات النظام
 * المسار المقترح: frontend/src/utils/format.js
 */

import { SERVER_URL } from '../api/client';

/* --------------------------------------------------------------------------
   1. الثوابت الموحدة لحالات الدفع والفواتير
   -------------------------------------------------------------------------- */

/** أسماء طرق الدفع بالعربية (تُستخدم في الكاشير، السجلات، والطباعة) */
export const PAYMENT_LABELS = {
  cash: 'نقدي',
  visa: 'فيزا',
  instapay: 'إنستاباي',
  wallet: 'محفظة إلكترونية',
  credit: 'آجل',
};

/** شارات حالة السداد (متوافقة مع كلاسات daftra.css) */
export const PAYMENT_STATUS_META = {
  PAID: { text: 'مدفوعة', cls: 'df-badge-success' },
  PARTIAL: { text: 'سداد جزئي', cls: 'df-badge-warning' },
  UNPAID: { text: 'آجل', cls: 'df-badge-danger' },
};

/** شارات حالة فاتورة البيع */
export const INVOICE_STATUS_META = {
  COMPLETED: { text: 'مكتملة', cls: 'df-badge-success' },
  PARTIAL_RETURN: { text: 'مرتجع جزئي', cls: 'df-badge-warning' },
  RETURNED: { text: 'مرتجع كلي', cls: 'df-badge-danger' },
};

/* --------------------------------------------------------------------------
   2. تنسيق الأرقام والمبالغ
   -------------------------------------------------------------------------- */

/**
 * تنسيق المبلغ المالي بخانتين عشريتين
 * مثال: formatMoney(150) -> "150.00" | formatMoney(150, 'ج.م') -> "150.00 ج.م"
 */
export function formatMoney(value, currency = '') {
  const numericValue = Number(value || 0);
  const formatted = Number.isFinite(numericValue) ? numericValue.toFixed(2) : '0.00';
  return currency ? `${formatted} ${currency}` : formatted;
}

/**
 * تنسيق الكميات حتى 3 خانات عشرية دون إظهار أصفار زائدة
 * مثال: formatQty(2.000) -> "2" | formatQty(1.500) -> "1.5"
 */
export function formatQty(value) {
  const numericValue = Number(value || 0);
  if (!Number.isFinite(numericValue)) return '0';
  return String(Number(numericValue.toFixed(3)));
}

/* --------------------------------------------------------------------------
   3. تنسيق التواريخ
   -------------------------------------------------------------------------- */

/**
 * استخراج التاريخ بصيغة YYYY-MM-DD بتوقيت الجهاز المحلي (لتجنب فرق اليوم بسبب UTC)
 */
export function formatDateOnly(value) {
  if (!value) return '';

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  return String(value).slice(0, 10);
}

/**
 * تنسيق التاريخ والوقت بصيغة عربية واضحة
 */
export function formatDateTime(value) {
  if (!value) return '-';
  try {
    return new Date(value).toLocaleString('ar-EG');
  } catch {
    return String(value);
  }
}

/* --------------------------------------------------------------------------
   4. الأمان وتنسيق الروابط
   -------------------------------------------------------------------------- */

/**
 * تعقيم النصوص قبل إدراجها داخل HTML الطباعة لمنع حقن الأكواد (XSS)
 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * التحقق من أمان الرابط الخارجي وإضافة https:// عند غياب البروتوكول
 */
export function safeExternalUrl(url) {
  const trimmed = String(url || '').trim();
  if (!trimmed) return '';
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

/**
 * تحويل مسار صورة نسبي مثل /uploads/products/a.jpg إلى رابط كامل من السيرفر
 */
export function resolveAssetUrl(pathOrUrl) {
  const trimmed = String(pathOrUrl || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `${SERVER_URL}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
}
