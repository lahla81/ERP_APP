import { DEFAULT_EXPIRING_SOON_DAYS, getExpiryBadge } from '../../utils/expiry';

/**
 * شارة ملوّنة لحالة تاريخ انتهاء الصلاحية (منتهي / قريب الانتهاء / صالح / بدون صلاحية)
 * المسار: frontend/src/components/ui/ExpiryBadge.jsx
 */

export default function ExpiryBadge({ date, soonDays = DEFAULT_EXPIRING_SOON_DAYS }) {
  const badge = getExpiryBadge(date, soonDays);

  return <span className={`df-badge df-num ${badge.cls}`}>{badge.text}</span>;
}
