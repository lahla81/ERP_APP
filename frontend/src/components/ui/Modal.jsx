import { useEffect } from 'react';
import { X } from 'lucide-react';

/**
 * نافذة منبثقة موحدة (تدعم الإغلاق بزر Escape أو بالنقر خارجها)
 * المسار: frontend/src/components/ui/Modal.jsx
 *
 * الأحجام المتاحة: 'sm' (420px) | 'md' (480px) | 'lg' (840px)
 */

export default function Modal({
  isOpen,
  title,
  icon = null,
  size = 'md',
  onClose,
  closeOnBackdrop = true,
  closeOnEsc = true,
  hideCloseButton = false,
  footer = null,
  children,
}) {
  useEffect(() => {
    if (!isOpen || !closeOnEsc || !onClose) return;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, closeOnEsc, onClose]);

  if (!isOpen) return null;

  const sizeClass = size === 'lg' ? 'df-modal-lg' : '';
  const sizeStyle = size === 'sm' ? { maxWidth: 420 } : undefined;

  const handleBackdropClick = (event) => {
    if (closeOnBackdrop && onClose && event.target === event.currentTarget) {
      onClose();
    }
  };

  return (
    <div className="df-overlay" onClick={handleBackdropClick}>
      <div className={`df-modal ${sizeClass}`} style={sizeStyle} role="dialog" aria-modal="true">
        <div className="df-panel-header">
          <h3 className="df-panel-title">
            {icon}
            <span>{title}</span>
          </h3>

          {!hideCloseButton && onClose && (
            <button
              type="button"
              className="df-modal-close"
              onClick={onClose}
              title="إغلاق (Esc)"
              aria-label="إغلاق"
            >
              <X size={18} />
            </button>
          )}
        </div>

        <div className="df-modal-body">{children}</div>

        {footer && <div className="df-modal-footer">{footer}</div>}
      </div>
    </div>
  );
}
