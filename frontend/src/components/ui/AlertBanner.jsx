import { AlertTriangle, Check, Info, ShieldAlert, X } from 'lucide-react';

/**
 * شريط التنبيه الموحد (نجاح / خطأ / تحذير / معلومة)
 * المسار: frontend/src/components/ui/AlertBanner.jsx
 */

const ALERT_META = {
  success: { cls: 'df-alert-success', Icon: Check },
  error: { cls: 'df-alert-error', Icon: ShieldAlert },
  warning: { cls: 'df-alert-warning', Icon: AlertTriangle },
  info: { cls: 'df-alert-info', Icon: Info },
};

export default function AlertBanner({ type = 'info', text = '', onClose, style }) {
  if (!text) return null;

  const { cls, Icon } = ALERT_META[type] || ALERT_META.info;

  return (
    <div className={`df-alert ${cls}`} role={type === 'error' ? 'alert' : 'status'} style={style}>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
        <Icon size={16} style={{ flexShrink: 0 }} />
        <span>{text}</span>
      </span>

      {onClose && (
        <button
          type="button"
          className="df-alert-close"
          onClick={onClose}
          title="إغلاق التنبيه"
          aria-label="إغلاق التنبيه"
        >
          <X size={16} />
        </button>
      )}
    </div>
  );
}
