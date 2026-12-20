/**
 * بطاقة مؤشر/إحصائية سريعة بأسلوب دفترة
 * المسار: frontend/src/components/ui/StatCard.jsx
 *
 * الألوان المتاحة (tone): 'primary' | 'navy' | 'success' | 'warning' | 'danger'
 */

const TONE_CLASS = {
  primary: '',
  navy: 'is-navy',
  success: 'is-success',
  warning: 'is-warning',
  danger: 'is-danger',
};

export default function StatCard({ label, value, hint = '', tone = 'primary' }) {
  const toneCls = TONE_CLASS[tone] || '';

  return (
    <div className={`df-stat-card ${toneCls}`}>
      <div className="df-stat-label">{label}</div>
      <div className="df-stat-value df-num">{value}</div>
      {hint && <div className="df-hint">{hint}</div>}
    </div>
  );
}
