import { AlertTriangle, RefreshCw } from 'lucide-react';
import Modal from './Modal';

/**
 * نافذة تأكيد الإجراءات الحساسة (بديل أنيق لمربع window.confirm)
 * المسار: frontend/src/components/ui/ConfirmDialog.jsx
 */

const CONFIRM_BTN_CLASS = {
  danger: 'df-btn-danger',
  warning: 'df-btn-warning',
  primary: 'df-btn-primary',
  success: 'df-btn-success',
};

export default function ConfirmDialog({
  isOpen,
  title = 'تأكيد الإجراء',
  message = 'هل أنت متأكد من تنفيذ هذا الإجراء؟',
  confirmLabel = 'تأكيد',
  cancelLabel = 'إلغاء',
  tone = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}) {
  const confirmBtnCls = CONFIRM_BTN_CLASS[tone] || CONFIRM_BTN_CLASS.danger;
  const iconColor = tone === 'danger' ? '#f87171' : tone === 'warning' ? '#fbbf24' : '#38bdf8';

  return (
    <Modal
      isOpen={isOpen}
      title={title}
      size="sm"
      icon={<AlertTriangle size={16} color={iconColor} />}
      onClose={loading ? undefined : onCancel}
      closeOnBackdrop={!loading}
      closeOnEsc={!loading}
      hideCloseButton={loading}
      footer={
        <>
          <button type="button" className="df-btn" onClick={onCancel} disabled={loading}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`df-btn ${confirmBtnCls}`}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading && <RefreshCw size={14} className="df-spin" />}
            {confirmLabel}
          </button>
        </>
      }
    >
      <p style={{ margin: 0, fontSize: 13, color: '#334155', lineHeight: 1.6 }}>{message}</p>
    </Modal>
  );
}
