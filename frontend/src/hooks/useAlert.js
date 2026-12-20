import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * هوك مشترك لإدارة رسائل التنبيه (نجاح / خطأ / تحذير / معلومة)
 * المسار: frontend/src/hooks/useAlert.js
 *
 * مثال استخدام:
 *   const { alert, showAlert, clearAlert } = useAlert({ autoClearMs: 4500 });
 *   showAlert('success', 'تم الحفظ بنجاح');
 *   <AlertBanner type={alert.type} text={alert.text} onClose={clearAlert} />
 */

const EMPTY_ALERT = { type: '', text: '' };

export function useAlert({ autoClearMs = 4500, scrollOnError = false } = {}) {
  const [alert, setAlert] = useState(EMPTY_ALERT);
  const timerRef = useRef(null);

  const clearAlert = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setAlert(EMPTY_ALERT);
  }, []);

  const showAlert = useCallback(
    (type, text) => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }

      setAlert({ type, text });

      if (scrollOnError && type === 'error') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }

      if (autoClearMs > 0) {
        timerRef.current = setTimeout(() => {
          setAlert(EMPTY_ALERT);
          timerRef.current = null;
        }, autoClearMs);
      }
    },
    [autoClearMs, scrollOnError]
  );

  // تنظيف المؤقت تلقائياً عند مغادرة الصفحة لتجنب تسرب الذاكرة
  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  return { alert, showAlert, clearAlert };
}
