/**
 * دوال حساب وعرض حالة تاريخ انتهاء الصلاحية للأصناف والتشغيلات
 * المسار المقترح: frontend/src/utils/expiry.js
 */

import { formatDateOnly } from './format';

/** عدد الأيام التي يُعدّ فيها الصنف "قريب الانتهاء" */
export const DEFAULT_EXPIRING_SOON_DAYS = 30;

const MS_PER_DAY = 1000 * 60 * 60 * 24;

/**
 * التحقق من أن النص يمثل تاريخاً حقيقياً بصيغة YYYY-MM-DD
 * مثال: isValidDateString('2026-02-30') -> false
 */
export function isValidDateString(dateValue) {
  const clean = formatDateOnly(dateValue);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(year, month - 1, day);

  return (
    parsed.getFullYear() === year &&
    parsed.getMonth() === month - 1 &&
    parsed.getDate() === day
  );
}

/**
 * حساب عدد الأيام المتبقية حتى تاريخ الصلاحية
 * - رقم سالب: منتهي الصلاحية
 * - صفر: ينتهي اليوم
 * - رقم موجب: أيام متبقية
 * - null: لا يوجد تاريخ صالح
 */
export function getDaysUntilExpiry(dateValue) {
  const clean = formatDateOnly(dateValue);
  if (!isValidDateString(clean)) return null;

  const [year, month, day] = clean.split('-').map(Number);
  const now = new Date();

  // المقارنة باستخدام منتصف الليل UTC لتفادي خطأ فرق التوقيت الصيفي
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const expiryUtc = Date.UTC(year, month - 1, day);

  return Math.round((expiryUtc - todayUtc) / MS_PER_DAY);
}

/**
 * إرجاع حالة الصلاحية كنص بسيط يمكن الاعتماد عليه في الشروط والألوان
 * @returns {'none' | 'expired' | 'soon' | 'ok'}
 */
export function getExpiryStatus(dateValue, soonDays = DEFAULT_EXPIRING_SOON_DAYS) {
  const days = getDaysUntilExpiry(dateValue);
  if (days === null) return 'none';
  if (days < 0) return 'expired';
  if (days <= soonDays) return 'soon';
  return 'ok';
}

/**
 * إرجاع بيانات الشارة الجاهزة للعرض داخل الجداول (متوافقة مع daftra.css)
 * مثال:
 *   const badge = getExpiryBadge(row.expiry_date);
 *   return <span className={`df-badge ${badge.cls}`}>{badge.text}</span>;
 */
export function getExpiryBadge(dateValue, soonDays = DEFAULT_EXPIRING_SOON_DAYS) {
  const clean = formatDateOnly(dateValue);
  if (!clean) {
    return { status: 'none', text: 'بدون صلاحية', cls: 'df-badge-muted', days: null };
  }

  const days = getDaysUntilExpiry(clean);
  if (days === null) {
    return { status: 'none', text: clean, cls: 'df-badge-muted', days: null };
  }

  if (days < 0) {
    return {
      status: 'expired',
      text: `${clean} (منتهي)`,
      cls: 'df-badge-danger',
      days,
    };
  }

  if (days <= soonDays) {
    const dayLabel = days === 0 ? 'اليوم' : `${days} يوم`;
    return {
      status: 'soon',
      text: `${clean} (${dayLabel})`,
      cls: 'df-badge-warning',
      days,
    };
  }

  return {
    status: 'ok',
    text: clean,
    cls: 'df-badge-success',
    days,
  };
}
