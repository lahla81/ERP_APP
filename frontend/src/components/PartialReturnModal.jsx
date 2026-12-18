import { useEffect, useState, useCallback, useRef } from 'react';
import {
  X,
  RotateCcw,
  Search,
  RefreshCw,
  Check,
  ShieldAlert,
  FileText,
  Plus,
  Minus,
  Banknote,
  CreditCard,
  Smartphone,
  Wallet,
} from 'lucide-react';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const getAuthToken = (propToken) =>
  propToken || localStorage.getItem('token') || localStorage.getItem('accessToken') || '';

const ALLOWED_METHODS = ['cash', 'visa', 'instapay', 'wallet'];

const REFUND_METHODS = [
  { id: 'cash', label: 'نقدي', Icon: Banknote },
  { id: 'visa', label: 'فيزا', Icon: CreditCard },
  { id: 'instapay', label: 'إنستاباي', Icon: Smartphone },
  { id: 'wallet', label: 'محفظة', Icon: Wallet },
];

const PAYMENT_LABELS = {
  cash: 'نقدي',
  visa: 'فيزا',
  instapay: 'إنستاباي',
  wallet: 'محفظة إلكترونية',
};

const STATUS_META = {
  COMPLETED: { text: 'مكتملة', cls: 'df-pr-badge-success' },
  PARTIAL_RETURN: { text: 'مرتجع جزئي', cls: 'df-pr-badge-warning' },
  RETURNED: { text: 'مرتجع كلي', cls: 'df-pr-badge-danger' },
};

const formatMoney = (value) => Number(value || 0).toFixed(2);

const formatDateTime = (value) => {
  if (!value) return '-';
  try {
    return new Date(value).toLocaleString('ar-EG');
  } catch {
    return String(value);
  }
};

const DAFTRA_RETURN_STYLES = `
.df-pr-overlay, .df-pr-overlay *, .df-pr-overlay *::before, .df-pr-overlay *::after {
  box-sizing: border-box;
}
.df-pr-overlay {
  position: fixed;
  inset: 0;
  z-index: 1200;
  direction: rtl;
  font-family: 'Cairo', 'Segoe UI', Tahoma, Arial, sans-serif;
  background: rgba(15, 23, 42, 0.6);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  font-size: 13px;
  line-height: 1.45;
  color: #1e293b;
}
.df-pr-num {
  font-variant-numeric: tabular-nums;
}
.df-pr-modal {
  width: 100%;
  max-width: 780px;
  max-height: 90vh;
  background: #ffffff;
  border: 1px solid #dce3ec;
  border-top: 3px solid #0b74de;
  border-radius: 8px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 22px 45px rgba(15, 23, 42, 0.28);
}
.df-pr-header {
  background: #1b2a4a;
  color: #ffffff;
  padding: 11px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.df-pr-title {
  margin: 0;
  font-size: 14.5px;
  font-weight: 800;
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.df-pr-close-btn {
  background: transparent;
  border: 0;
  color: #cbd5e1;
  cursor: pointer;
  padding: 4px;
  border-radius: 4px;
  display: inline-flex;
}
.df-pr-close-btn:hover:not(:disabled) {
  color: #ffffff;
  background: rgba(255, 255, 255, 0.1);
}
.df-pr-body {
  padding: 16px;
  overflow-y: auto;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.df-pr-search-bar {
  display: flex;
  gap: 8px;
  background: #f8fafc;
  border: 1px solid #dce3ec;
  border-radius: 6px;
  padding: 10px;
}
.df-pr-input-wrap {
  position: relative;
  flex: 1;
}
.df-pr-input-icon {
  position: absolute;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
  color: #94a3b8;
  pointer-events: none;
  display: flex;
}
.df-pr-input {
  width: 100%;
  padding: 7px 10px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  background: #ffffff;
  color: #1e293b;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 600;
  outline: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.df-pr-input:focus {
  border-color: #0b74de;
  box-shadow: 0 0 0 3px rgba(11, 116, 222, 0.12);
}
.df-pr-input-with-icon {
  padding-right: 32px;
}
.df-pr-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 7px 12px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 700;
  font-family: inherit;
  border: 1px solid #dce3ec;
  background: #ffffff;
  color: #1e293b;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 0.15s ease, border-color 0.15s ease;
}
.df-pr-btn:hover:not(:disabled) {
  background: #f1f5f9;
  border-color: #cbd5e1;
}
.df-pr-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.df-pr-btn-primary {
  background: #0b74de;
  border-color: #0b74de;
  color: #ffffff;
}
.df-pr-btn-primary:hover:not(:disabled) {
  background: #085db4;
  border-color: #085db4;
}
.df-pr-btn-soft-primary {
  background: #eaf4ff;
  border-color: #bfdbfe;
  color: #0b74de;
}
.df-pr-btn-soft-primary:hover:not(:disabled) {
  background: #dbeafe;
}
.df-pr-btn-danger {
  background: #dc2626;
  border-color: #dc2626;
  color: #ffffff;
}
.df-pr-btn-danger:hover:not(:disabled) {
  background: #b91c1c;
  border-color: #b91c1c;
}
.df-pr-btn-sm {
  padding: 4px 9px;
  font-size: 11px;
}
.df-pr-alert {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 9px 12px;
  border-radius: 6px;
  border: 1px solid transparent;
  font-size: 12px;
  font-weight: 700;
}
.df-pr-alert-error {
  background: #fef2f2;
  border-color: #fecaca;
  color: #b91c1c;
}
.df-pr-alert-info {
  background: #eaf4ff;
  border-color: #bfdbfe;
  color: #085db4;
}
.df-pr-alert-warning {
  background: #fff7e6;
  border-color: #fcd892;
  color: #92400e;
}
.df-pr-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  border: 1px solid transparent;
  white-space: nowrap;
}
.df-pr-badge-success { background: #e8f8ee; color: #15803d; border-color: #b8e6c9; }
.df-pr-badge-warning { background: #fff7e6; color: #b45309; border-color: #fcd892; }
.df-pr-badge-danger { background: #fef2f2; color: #b91c1c; border-color: #fecaca; }
.df-pr-badge-muted { background: #f1f5f9; color: #475569; border-color: #dce3ec; }
.df-pr-meta-box {
  background: #f4f7fb;
  border: 1px solid #dce3ec;
  border-radius: 6px;
  padding: 10px 12px;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 8px 14px;
  font-size: 12px;
}
.df-pr-meta-label {
  color: #64748b;
  font-size: 11px;
  display: block;
}
.df-pr-meta-val {
  color: #1b2a4a;
  font-weight: 700;
}
.df-pr-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.df-pr-table-wrap {
  border: 1px solid #dce3ec;
  border-radius: 6px;
  overflow: auto;
  max-height: 290px;
}
.df-pr-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
  text-align: right;
}
.df-pr-table thead th {
  position: sticky;
  top: 0;
  z-index: 2;
  background: #f4f7fb;
  color: #334155;
  font-weight: 700;
  padding: 8px 10px;
  border-bottom: 1px solid #dce3ec;
  white-space: nowrap;
}
.df-pr-table tbody td {
  padding: 7px 10px;
  border-bottom: 1px solid #edf2f7;
  vertical-align: middle;
}
.df-pr-table tbody tr:hover {
  background: #f8fbff;
}
.df-pr-table tbody tr.is-done {
  background: #f8fafc;
  opacity: 0.6;
}
.df-pr-text-center { text-align: center !important; }
.df-pr-qty-box {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
}
.df-pr-qty-btn {
  width: 24px;
  height: 24px;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #1e293b;
  border-radius: 4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 0;
}
.df-pr-qty-btn:hover:not(:disabled) {
  background: #eaf4ff;
  border-color: #0b74de;
  color: #0b74de;
}
.df-pr-qty-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.df-pr-qty-input {
  width: 52px;
  height: 24px;
  text-align: center;
  border: 1px solid #cbd5e1;
  border-radius: 4px;
  font-weight: 800;
  font-size: 12px;
  font-family: inherit;
  color: #1e293b;
  outline: none;
  padding: 0 3px;
}
.df-pr-qty-input:focus {
  border-color: #0b74de;
}
.df-pr-label {
  display: block;
  margin-bottom: 4px;
  font-size: 11px;
  font-weight: 700;
  color: #475569;
}
.df-pr-pay-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}
.df-pr-pay-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  padding: 7px 4px;
  border-radius: 6px;
  border: 1px solid #dce3ec;
  background: #ffffff;
  color: #475569;
  font-family: inherit;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}
.df-pr-pay-btn:hover { background: #f8fafc; }
.df-pr-pay-btn.active {
  background: #0b74de;
  border-color: #0b74de;
  color: #ffffff;
}
.df-pr-footer {
  background: #f8fafc;
  border-top: 1px solid #dce3ec;
  padding: 12px 16px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.df-pr-refund-total {
  display: flex;
  flex-direction: column;
}
.df-pr-refund-amount {
  font-size: 19px;
  font-weight: 800;
  color: #dc2626;
}
.df-pr-empty {
  padding: 26px 16px;
  text-align: center;
  color: #64748b;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}
.df-pr-spin {
  animation: dfPrSpin 0.9s linear infinite;
}
@keyframes dfPrSpin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
`;

export default function PartialReturnModal({
  isOpen,
  onClose,
  initialInvoiceId = '',
  shiftId = null,
  onReturnSuccess,
  token: propToken,
}) {
  const [lookupInput, setLookupInput] = useState('');
  const [invoice, setInvoice] = useState(null);
  const [items, setItems] = useState([]);
  const [returnQtys, setReturnQtys] = useState({});
  const [refundMethod, setRefundMethod] = useState('cash');
  const [reason, setReason] = useState('');

  const [recentInvoices, setRecentInvoices] = useState([]);
  const [loadingRecent, setLoadingRecent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const searchInputRef = useRef(null);

  const getHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${getAuthToken(propToken)}`,
    }),
    [propToken]
  );

  // تحميل تفاصيل فاتورة محددة (برقم ID أو invoice_number)
  const loadInvoice = useCallback(
    async (ref) => {
      const cleaned = String(ref ?? '').trim();
      if (!cleaned) {
        setError('يرجى إدخال رقم الفاتورة أولاً');
        return;
      }

      setLoading(true);
      setError('');
      try {
        const res = await fetch(`${API_URL}/pos/sales/${encodeURIComponent(cleaned)}`, {
          headers: getHeaders(),
        });
        const data = await res.json().catch(() => ({}));

        if (res.status === 401) {
          setError('انتهت جلسة تسجيل الدخول، يرجى تسجيل الدخول مرة أخرى.');
          setInvoice(null);
          setItems([]);
          return;
        }
        if (!res.ok) {
          setError(data.message || 'لم يتم العثور على الفاتورة');
          setInvoice(null);
          setItems([]);
          return;
        }

        const loadedItems = Array.isArray(data.items) ? data.items : [];
        const initQtys = {};
        loadedItems.forEach((it) => {
          initQtys[it.id] = 0;
        });

        const origPay = String(data.payment_method || 'cash').toLowerCase();
        setInvoice(data);
        setItems(loadedItems);
        setReturnQtys(initQtys);
        setLookupInput(data.invoice_number || String(data.id));
        setRefundMethod(ALLOWED_METHODS.includes(origPay) ? origPay : 'cash');
      } catch {
        setError('تعذر الاتصال بالسيرفر أثناء جلب بيانات الفاتورة');
        setInvoice(null);
        setItems([]);
      } finally {
        setLoading(false);
      }
    },
    [getHeaders]
  );

  // تحميل قائمة أحدث الفواتير عند فتح النافذة بدون فاتورة محددة مسبقاً
  const loadRecentInvoices = useCallback(async () => {
    setLoadingRecent(true);
    try {
      const params = new URLSearchParams({ limit: '20' });
      if (shiftId) params.set('shift_id', String(shiftId));
      const res = await fetch(`${API_URL}/pos/sales?${params.toString()}`, {
        headers: getHeaders(),
      });
      if (res.ok) {
        const data = await res.json().catch(() => []);
        setRecentInvoices(Array.isArray(data) ? data : []);
      }
    } catch {
      // تجاهل فشل جلب القائمة السريعة والاكتفاء بالبحث اليدوي
    } finally {
      setLoadingRecent(false);
    }
  }, [getHeaders, shiftId]);

  // إعادة تهيئة الحالة عند الفتح أو تغيّر رقم الفاتورة الأولي
  useEffect(() => {
    if (!isOpen) return;

    setError('');
    setReason('');
    setInvoice(null);
    setItems([]);
    setReturnQtys({});
    setLookupInput(initialInvoiceId ? String(initialInvoiceId) : '');

    if (initialInvoiceId) {
      loadInvoice(initialInvoiceId);
    } else {
      loadRecentInvoices();
      setTimeout(() => searchInputRef.current?.focus(), 60);
    }
  }, [isOpen, initialInvoiceId, loadInvoice, loadRecentInvoices]);

  // إغلاق النافذة بزر Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting) {
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, submitting, onClose]);

  // عدم عرض أي عنصر عند كون النافذة مغلقة (إصلاح مشكلة ظهور البوكس العالق)
  if (!isOpen) return null;

  const getReturnedQty = (item) => Number(item.returned_quantity ?? item.returned_qty ?? 0);
  const getRemainingQty = (item) =>
    Math.max(0, Number((Number(item.quantity || 0) - getReturnedQty(item)).toFixed(3)));

  // حساب نسبة الخصم المطبقة على الفاتورة الأصلية لمطابقة حساب السيرفر بدقة
  const invoiceSubtotal = Number(invoice?.subtotal || 0);
  const invoiceTotal = Number(invoice?.total_amount ?? invoice?.total ?? 0);
  const discountRatio = invoiceSubtotal > 0 ? invoiceTotal / invoiceSubtotal : 1;
  const hasInvoiceDiscount = invoiceSubtotal > 0 && Number(invoice?.discount || 0) > 0;

  const rawRefund = items.reduce((sum, it) => {
    const q = Number(returnQtys[it.id]) || 0;
    return sum + q * Number(it.unit_price || 0);
  }, 0);

  const totalRefund = Number((rawRefund * discountRatio).toFixed(2));
  const totalSelectedUnits = Number(
    items.reduce((sum, it) => sum + (Number(returnQtys[it.id]) || 0), 0).toFixed(3)
  );
  const anyReturnableLeft = items.some((it) => getRemainingQty(it) > 0);

  const setItemQty = (item, rawValue) => {
    const remaining = getRemainingQty(item);
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) {
      setReturnQtys((prev) => ({ ...prev, [item.id]: 0 }));
      return;
    }
    const clamped = Math.min(remaining, Math.max(0, Number(parsed.toFixed(3))));
    setReturnQtys((prev) => ({ ...prev, [item.id]: clamped }));
  };

  const selectAllRemaining = () => {
    const next = {};
    items.forEach((it) => {
      next[it.id] = getRemainingQty(it);
    });
    setReturnQtys(next);
  };

  const clearAllQtys = () => {
    const next = {};
    items.forEach((it) => {
      next[it.id] = 0;
    });
    setReturnQtys(next);
  };

  const handleLookupSubmit = (e) => {
    e.preventDefault();
    loadInvoice(lookupInput);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!invoice?.id) return;

    const selected = items
      .map((it) => ({
        sale_item_id: it.id,
        quantity: Number(returnQtys[it.id]) || 0,
      }))
      .filter((x) => x.quantity > 0);

    if (selected.length === 0) {
      setError('حدد كمية لصنف واحد على الأقل للاسترجاع');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      const targetId = invoice.id;
      const res = await fetch(`${API_URL}/pos/sales/${encodeURIComponent(targetId)}/return-items`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          items: selected,
          refund_method: refundMethod,
          reason: reason.trim() || 'مرتجع مبيعات',
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 401) {
        setError('انتهت جلسة تسجيل الدخول، يرجى تسجيل الدخول مرة أخرى.');
        return;
      }
      if (!res.ok) {
        setError(data.message || 'تعذر تنفيذ المرتجع');
        return;
      }

      if (typeof onReturnSuccess === 'function') {
        onReturnSuccess(data);
      }
      onClose?.();
    } catch {
      setError('تعذر الاتصال بالسيرفر أثناء تسجيل المرتجع');
    } finally {
      setSubmitting(false);
    }
  };

  const invoiceStatusMeta = invoice
    ? STATUS_META[invoice.status] || { text: invoice.status, cls: 'df-pr-badge-muted' }
    : null;

  return (
    <div
      className="df-pr-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose?.();
      }}
    >
      <style>{DAFTRA_RETURN_STYLES}</style>

      <div className="df-pr-modal" role="dialog" aria-modal="true">
        {/* الترويسة الكحلية بأسلوب دفترة */}
        <div className="df-pr-header">
          <h3 className="df-pr-title">
            <RotateCcw size={17} color="#38bdf8" />
            {invoice
              ? `مرتجع فاتورة: ${invoice.invoice_number || `#${invoice.id}`}`
              : 'مرتجع فاتورة مبيعات (جزئي / كلي)'}
          </h3>
          <button
            type="button"
            className="df-pr-close-btn"
            disabled={submitting}
            onClick={() => onClose?.()}
            title="إغلاق (Esc)"
          >
            <X size={18} />
          </button>
        </div>

        {/* جسم النافذة */}
        <div className="df-pr-body">
          {/* شريط البحث برقم الفاتورة */}
          <form onSubmit={handleLookupSubmit} className="df-pr-search-bar">
            <div className="df-pr-input-wrap">
              <span className="df-pr-input-icon">
                <Search size={15} />
              </span>
              <input
                ref={searchInputRef}
                type="text"
                className="df-pr-input df-pr-input-with-icon"
                placeholder="أدخل رقم الفاتورة (مثال: INV-2026... أو رقم تسلسلي)"
                value={lookupInput}
                onChange={(e) => setLookupInput(e.target.value)}
              />
            </div>
            <button type="submit" className="df-pr-btn df-pr-btn-primary" disabled={loading}>
              {loading ? <RefreshCw size={14} className="df-pr-spin" /> : <Search size={14} />}
              بحث
            </button>
            {invoice && (
              <button
                type="button"
                className="df-pr-btn"
                onClick={() => {
                  setInvoice(null);
                  setItems([]);
                  setReturnQtys({});
                  setError('');
                  setLookupInput('');
                  loadRecentInvoices();
                }}
              >
                اختيار فاتورة أخرى
              </button>
            )}
          </form>

          {/* رسالة الخطأ إن وجدت */}
          {error && (
            <div className="df-pr-alert df-pr-alert-error">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <ShieldAlert size={15} />
                {error}
              </span>
              <button
                type="button"
                style={{ background: 'transparent', border: 0, color: 'inherit', cursor: 'pointer', display: 'inline-flex' }}
                onClick={() => setError('')}
              >
                <X size={15} />
              </button>
            </div>
          )}

          {/* حالة التحميل */}
          {loading ? (
            <div className="df-pr-empty">
              <RefreshCw size={22} color="#0b74de" className="df-pr-spin" />
              <span>جاري تحميل أصناف الفاتورة...</span>
            </div>
          ) : !invoice ? (
            /* اختيار سريع من أحدث الفواتير عندما لا تكون هناك فاتورة محملة */
            <div>
              <div className="df-pr-toolbar" style={{ marginBottom: 8 }}>
                <strong style={{ fontSize: 12.5, color: '#1b2a4a', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <FileText size={15} color="#0b74de" />
                  {shiftId ? `فواتير الوردية الحالية #${shiftId}` : 'أحدث الفواتير المسجلة'}
                </strong>
                <button
                  type="button"
                  className="df-pr-btn df-pr-btn-sm"
                  onClick={loadRecentInvoices}
                  disabled={loadingRecent}
                >
                  <RefreshCw size={12} className={loadingRecent ? 'df-pr-spin' : ''} />
                  تحديث
                </button>
              </div>

              {loadingRecent ? (
                <div className="df-pr-empty">جاري جلب الفواتير...</div>
              ) : recentInvoices.length === 0 ? (
                <div className="df-pr-empty">
                  <FileText size={28} />
                  <span>ابحث برقم الفاتورة بالأعلى لبدء المرتجع</span>
                </div>
              ) : (
                <div className="df-pr-table-wrap">
                  <table className="df-pr-table">
                    <thead>
                      <tr>
                        <th>رقم الفاتورة</th>
                        <th>التاريخ</th>
                        <th className="df-pr-text-center">الدفع</th>
                        <th className="df-pr-text-center">الحالة</th>
                        <th className="df-pr-text-center">الإجمالي</th>
                        <th className="df-pr-text-center">إجراء</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentInvoices.map((inv) => {
                        const meta = STATUS_META[inv.status] || {
                          text: inv.status,
                          cls: 'df-pr-badge-muted',
                        };
                        return (
                          <tr key={inv.id}>
                            <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>
                              {inv.invoice_number || `#${inv.id}`}
                            </td>
                            <td style={{ color: '#64748b' }}>{formatDateTime(inv.created_at)}</td>
                            <td className="df-pr-text-center">
                              {PAYMENT_LABELS[String(inv.payment_method).toLowerCase()] ||
                                inv.payment_method}
                            </td>
                            <td className="df-pr-text-center">
                              <span className={`df-pr-badge ${meta.cls}`}>{meta.text}</span>
                            </td>
                            <td className="df-pr-text-center df-pr-num">
                              <strong style={{ color: '#0b74de' }}>
                                {formatMoney(inv.total_amount ?? inv.total)} ج.م
                              </strong>
                            </td>
                            <td className="df-pr-text-center">
                              <button
                                type="button"
                                disabled={inv.status === 'RETURNED'}
                                onClick={() => loadInvoice(inv.invoice_number || inv.id)}
                                className="df-pr-btn df-pr-btn-soft-primary df-pr-btn-sm"
                              >
                                <RotateCcw size={12} />
                                {inv.status === 'RETURNED' ? 'مسترجعة بالكامل' : 'اختيار'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            /* تفاصيل الفاتورة وجدول المرتجع */
            <form id="df-partial-return-form" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="df-pr-meta-box df-pr-num">
                <div>
                  <span className="df-pr-meta-label">رقم الفاتورة</span>
                  <span className="df-pr-meta-val" style={{ fontFamily: 'monospace' }}>
                    {invoice.invoice_number || `#${invoice.id}`}
                  </span>
                </div>
                <div>
                  <span className="df-pr-meta-label">العميل</span>
                  <span className="df-pr-meta-val">{invoice.customer_name || 'عميل نقدي'}</span>
                </div>
                <div>
                  <span className="df-pr-meta-label">الدفع الأصلي</span>
                  <span className="df-pr-meta-val">
                    {PAYMENT_LABELS[String(invoice.payment_method).toLowerCase()] ||
                      invoice.payment_method}
                  </span>
                </div>
                <div>
                  <span className="df-pr-meta-label">صافي الفاتورة</span>
                  <span className="df-pr-meta-val" style={{ color: '#0b74de' }}>
                    {formatMoney(invoiceTotal)} ج.م
                  </span>
                </div>
                <div>
                  <span className="df-pr-meta-label">الحالة</span>
                  <span className={`df-pr-badge ${invoiceStatusMeta.cls}`}>
                    {invoiceStatusMeta.text}
                  </span>
                </div>
              </div>

              {!anyReturnableLeft && (
                <div className="df-pr-alert df-pr-alert-warning">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <ShieldAlert size={15} />
                    تم إرجاع جميع أصناف هذه الفاتورة بالكامل مسبقاً.
                  </span>
                </div>
              )}

              {hasInvoiceDiscount && (
                <div className="df-pr-alert df-pr-alert-info">
                  <span>
                    تحتوي الفاتورة على خصم ({formatMoney(invoice.discount)} ج.م)؛ تم احتساب صافي
                    المبلغ المسترد تلقائياً بنسبة الخصم لتجنب رد مبلغ أكبر من المدفوع فعلياً.
                  </span>
                </div>
              )}

              <div className="df-pr-toolbar">
                <span style={{ color: '#64748b', fontSize: 12 }}>
                  حدد الكمية المراد إرجاعها لكل صنف:
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="df-pr-btn df-pr-btn-sm"
                    onClick={clearAllQtys}
                    disabled={totalSelectedUnits <= 0}
                  >
                    تصفير الكل
                  </button>
                  <button
                    type="button"
                    className="df-pr-btn df-pr-btn-soft-primary df-pr-btn-sm"
                    onClick={selectAllRemaining}
                    disabled={!anyReturnableLeft}
                  >
                    <Check size={12} />
                    تحديد كل المتبقي
                  </button>
                </div>
              </div>

              <div className="df-pr-table-wrap">
                <table className="df-pr-table">
                  <thead>
                    <tr>
                      <th>الصنف</th>
                      <th className="df-pr-text-center">السعر</th>
                      <th className="df-pr-text-center">المباع</th>
                      <th className="df-pr-text-center">سبق إرجاعه</th>
                      <th className="df-pr-text-center">المتاح</th>
                      <th className="df-pr-text-center">كمية المرتجع الآن</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((it) => {
                      const returned = getReturnedQty(it);
                      const remaining = getRemainingQty(it);
                      const qtyNow = Number(returnQtys[it.id]) || 0;

                      return (
                        <tr key={it.id} className={remaining <= 0 ? 'is-done' : ''}>
                          <td>
                            <strong>{it.product_name || it.name}</strong>
                          </td>
                          <td className="df-pr-text-center df-pr-num">
                            {formatMoney(it.unit_price ?? it.price)} ج.م
                          </td>
                          <td className="df-pr-text-center df-pr-num">{Number(it.quantity)}</td>
                          <td className="df-pr-text-center df-pr-num" style={{ color: '#64748b' }}>
                            {returned}
                          </td>
                          <td className="df-pr-text-center df-pr-num">
                            <span
                              className={`df-pr-badge ${
                                remaining > 0 ? 'df-pr-badge-success' : 'df-pr-badge-muted'
                              }`}
                            >
                              {remaining}
                            </span>
                          </td>
                          <td className="df-pr-text-center">
                            <div className="df-pr-qty-box">
                              <button
                                type="button"
                                className="df-pr-qty-btn"
                                disabled={remaining <= 0 || qtyNow <= 0}
                                onClick={() => setItemQty(it, qtyNow - 1)}
                              >
                                <Minus size={12} />
                              </button>
                              <input
                                type="number"
                                step="0.5"
                                min="0"
                                max={remaining}
                                disabled={remaining <= 0}
                                className="df-pr-qty-input df-pr-num"
                                value={qtyNow}
                                onChange={(e) => setItemQty(it, e.target.value)}
                              />
                              <button
                                type="button"
                                className="df-pr-qty-btn"
                                disabled={remaining <= 0 || qtyNow >= remaining}
                                onClick={() => setItemQty(it, qtyNow + 1)}
                              >
                                <Plus size={12} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div>
                <label className="df-pr-label">طريقة رد المبلغ للعميل</label>
                <div className="df-pr-pay-grid">
                  {REFUND_METHODS.map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setRefundMethod(id)}
                      className={`df-pr-pay-btn ${refundMethod === id ? 'active' : ''}`}
                    >
                      <Icon size={15} />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="df-pr-label">سبب المرتجع (اختياري)</label>
                <input
                  type="text"
                  className="df-pr-input"
                  placeholder="مثال: تبديل صنف / عدم مطابقة / تلف عبوة"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>
            </form>
          )}
        </div>

        {/* الشريط السفلي للإجراء */}
        {invoice && (
          <div className="df-pr-footer">
            <div className="df-pr-refund-total df-pr-num">
              <span style={{ fontSize: 11, color: '#64748b', fontWeight: 700 }}>
                إجمالي المبلغ المسترد ({totalSelectedUnits} وحدة)
              </span>
              <span className="df-pr-refund-amount">{formatMoney(totalRefund)} ج.م</span>
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="df-pr-btn"
                disabled={submitting}
                onClick={() => onClose?.()}
              >
                إلغاء
              </button>
              <button
                type="submit"
                form="df-partial-return-form"
                className="df-pr-btn df-pr-btn-danger"
                disabled={submitting || totalSelectedUnits <= 0 || !anyReturnableLeft}
              >
                {submitting ? (
                  <>
                    <RefreshCw size={15} className="df-pr-spin" />
                    جاري الحفظ...
                  </>
                ) : (
                  <>
                    <RotateCcw size={15} />
                    تأكيد المرتجع
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
