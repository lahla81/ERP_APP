import { forwardRef, useEffect, useRef } from 'react';
import { Barcode, Plus, X } from 'lucide-react';

/**
 * حقل إدخال الباركود أو البحث السريع (مع دعم اختصار F2 ومسح النص بضغطة واحدة)
 * المسار: frontend/src/components/ui/BarcodeInput.jsx
 */

const CLEAR_BUTTON_STYLE = {
  position: 'absolute',
  left: 8,
  top: '50%',
  transform: 'translateY(-50%)',
  border: 0,
  background: 'transparent',
  color: '#94a3b8',
  cursor: 'pointer',
  display: 'inline-flex',
  padding: 2,
};

const BarcodeInput = forwardRef(function BarcodeInput(
  {
    value,
    onChange,
    onSubmit,
    placeholder = 'امسح الباركود أو ابحث باسم الصنف...',
    submitLabel = 'إضافة',
    disabled = false,
    autoFocus = false,
    shortcutKey = 'F2',
    icon = null,
    className = '',
    extraActions = null,
  },
  forwardedRef
) {
  const internalRef = useRef(null);
  const inputRef = forwardedRef || internalRef;

  useEffect(() => {
    if (autoFocus && !disabled) {
      inputRef.current?.focus();
    }
  }, [autoFocus, disabled, inputRef]);

  useEffect(() => {
    if (!shortcutKey || disabled) return;

    const handleKeyDown = (event) => {
      if (event.key === shortcutKey) {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [shortcutKey, disabled, inputRef]);

  const handleFormSubmit = (event) => {
    event.preventDefault();
    if (!disabled && onSubmit) {
      onSubmit(value);
    }
  };

  const handleClear = () => {
    onChange('');
    inputRef.current?.focus();
  };

  return (
    <form
      onSubmit={handleFormSubmit}
      className={className}
      style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'stretch' }}
    >
      <div className="df-input-wrap">
        <span className="df-input-icon">
          {icon || <Barcode size={16} color={disabled ? '#94a3b8' : '#0b74de'} />}
        </span>
        <input
          ref={inputRef}
          type="text"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="df-input df-input-with-icon"
          style={value ? { paddingLeft: 30 } : undefined}
        />
        {value && !disabled && (
          <button
            type="button"
            style={CLEAR_BUTTON_STYLE}
            onClick={handleClear}
            title="مسح النص"
            aria-label="مسح النص"
          >
            <X size={15} />
          </button>
        )}
      </div>

      {onSubmit && (
        <button type="submit" disabled={disabled} className="df-btn df-btn-primary">
          <Plus size={15} />
          {submitLabel}
        </button>
      )}

      {extraActions}
    </form>
  );
});

export default BarcodeInput;
