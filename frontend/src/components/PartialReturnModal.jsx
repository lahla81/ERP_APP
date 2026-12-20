import { useEffect, useState, useCallback, useRef } from 'react';
import {
  RotateCcw,
  Search,
  RefreshCw,
  Check,
  FileText,
  Plus,
  Minus,
  Banknote,
  CreditCard,
  Smartphone,
  Wallet,
} from 'lucide-react';
import { api } from '../api/client';
import {
  INVOICE_STATUS_META,
  PAYMENT_LABELS,
  formatDateTime,
  formatMoney,
  formatQty,
} from '../utils/format';
import { useCompany } from '../context/CompanyContext';
import { AlertBanner, Modal } from './ui';

/* --------------------------------------------------------------------------
   1. الثوابت المشتركة لنافذة المرتجع الجزئي والكلي
   -------------------------------------------------------------------------- */
const ALLOWED_METHODS = ['cash', 'visa', 'instapay', 'wallet'];

const REFUND_METHODS = [
  { id: 'cash', label: 'نقدي', Icon: Banknote },
  { id: 'visa', label: 'فيزا', Icon: CreditCard },
  { id: 'instapay', label: 'إنستاباي', Icon: Smartphone },
  { id: 'wallet', label: 'محفظة', Icon: Wallet },
];

const getReturnedQty = (item) => Number(item.returned_quantity ?? item.returned_qty ?? 0);
const getRemainingQty = (item) =>
  Math.max(0, Number((Number(item.quantity || 0) - getReturnedQty(item)).toFixed(3)));

/* --------------------------------------------------------------------------
   2. تنسيقات خاصة بالنافذة فقط (باقي الأزرار والجداول والشارات من daftra.css)
   -------------------------------------------------------------------------- */
const PARTIAL_RETURN_STYLES = `
.df-pr-search-bar {
  display: flex;
  gap: 8px;
  background: var(--df-bg-subtle);
  border: 1px solid var(--df-border);
  border-radius: var(--df-radius-md);
  padding: 10px;
}
.df-pr-meta-box {
  background: var(--df-bg-subtle);
  border: 1px solid var(--df-border);
  border-radius: var(--df-radius-md);
  padding: 10px 12px;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 8px 14px;
  font-size: 12px;
}
.df-pr-meta-label {
  color: var(--df-text-muted);
  font-size: 11px;
  display: block;
}
.df-pr-meta-val {
  color: var(--df-navy);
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
  max-height: 290px;
}
.df-pr-row-done {
  background: #f8fafc;
  opacity: 0.6;
}
.df-pr-qty-box {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
}
.df-pr-qty-btn {
  width: 24px;
  height: 24px;
  border: 1px solid var(--df-border-strong);
  background: var(--df-bg-surface);
  color: var(--df-text);
  border-radius: var(--df-radius-sm);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 0;
}
.df-pr-qty-btn:hover:not(:disabled) {
  background: var(--df-primary-soft);
  border-color: var(--df-primary);
  color: var(--df-primary);
}
.df-pr-qty-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.df-pr-qty-input {
  width: 52px;
  height: 24px;
  text-align: center;
  border: 1px solid var(--df-border-strong);
  border-radius: var(--df-radius-sm);
  font-weight: 800;
  font-size: 12px;
  font-family: inherit;
  color: var(--df-text);
  outline: none;
  padding: 0 3px;
}
.df-pr-qty-input:focus {
  border-color: var(--df-primary);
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
  border-radius: var(--df-radius-md);
  border: 1px solid var(--df-border);
  background: var(--df-bg-surface);
  color: var(--df-text-secondary);
  font-family: inherit;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
}
.df-pr-pay-btn:hover { background: #f8fafc; }
.df-pr-pay-btn.active {
  background: var(--df-primary);
  border-color: var(--df-primary);
  color: #ffffff;
}
.df-pr-footer-row {
  width: 100%;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.df-pr-refund-amount {
  font-size: 19px;
  font-weight: 800;
  color: var(--df-danger);
}
`;

/* --------------------------------------------------------------------------
   3. جدول اختيار سريع من أحدث الفواتير عند فتح النافذة دون رقم فاتورة
   -------------------------------------------------------------------------- */
function RecentInvoicesPicker({ shiftId, invoices, loading, currency, onRefresh, onSelect }) {
  return (
    <div>
      <div className="df-pr-toolbar" style={{ marginBottom: 8 }}>
        <strong style={{ fontSize: 12.5, color: 'var(--df-navy)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <FileText size={15} color="var(--df-primary)" />
          {shiftId ? `فواتير الوردية الحالية #${shiftId}` : 'أحدث الفواتير المسجلة'}
        </strong>
        <button type="button" className="df-btn df-btn-sm" onClick={onRefresh} disabled={loading}>
          <RefreshCw size={12} className={loading ? 'df-spin' : ''} /> تحديث
        </button>
      </div>

      {loading ? (
        <div className="df-empty">
          <RefreshCw size={18} className="df-spin" />
          <span>جاري جلب الفواتير...</span>
        </div>
      ) : invoices.length === 0 ? (
        <div className="df-empty">
          <FileText size={28} />
          <span>ابحث برقم الفاتورة بالأعلى لبدء المرتجع</span>
        </div>
      ) : (
        <div className="df-table-wrap df-pr-table-wrap">
          <table className="df-table df-table-light">
            <thead>
              <tr>
                <th>رقم الفاتورة</th>
                <th>التاريخ</th>
                <th className="df-text-center">الدفع</th>
                <th className="df-text-center">الحالة</th>
                <th className="df-text-center">الإجمالي</th>
                <th className="df-text-center">إجراء</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv) => {
                const meta = INVOICE_STATUS_META[inv.status] || {
                  text: inv.status,
                  cls: 'df-badge-muted',
                };
                const payKey = String(inv.payment_method || '').toLowerCase();

                return (
                  <tr key={inv.id}>
                    <td className="df-mono" style={{ fontWeight: 700 }}>
                      {inv.invoice_number || `#${inv.id}`}
                    </td>
                    <td style={{ color: 'var(--df-text-muted)' }}>{formatDateTime(inv.created_at)}</td>
                    <td className="df-text-center">
                      {PAYMENT_LABELS[payKey] || inv.payment_method}
                    </td>
                    <td className="df-text-center">
                      <span className={`df-badge ${meta.cls}`}>{meta.text}</span>
                    </td>
                    <td className="df-text-center df-num">
                      <strong style={{ color: 'var(--df-primary)' }}>
                        {formatMoney(inv.total_amount ?? inv.total, currency)}
                      </strong>
                    </td>
                    <td className="df-text-center">
                      <button
                        type="button"
                        disabled={inv.status === 'RETURNED'}
                        onClick={() => onSelect(inv.invoice_number || inv.id)}
                        className="df-btn df-btn-soft-primary df-btn-sm"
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
  );
}

/* --------------------------------------------------------------------------
   4. المكوّن الرئيسي: نافذة المرتجع الجزئي والكلي لفواتير المبيعات
   -------------------------------------------------------------------------- */
export default function PartialReturnModal({
  isOpen,
  onClose,
  initialInvoiceId = '',
  shiftId = null,
  onReturnSuccess,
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
  const { currency } = useCompany();

  // تحميل تفاصيل فاتورة محددة (برقم ID أو invoice_number)
  const loadInvoice = useCallback(async (ref) => {
    const cleaned = String(ref ?? '').trim();
    if (!cleaned) {
      setError('يرجى إدخال رقم الفاتورة أولاً');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const data = await api.get(`/pos/sales/${encodeURIComponent(cleaned)}`);
      const loadedItems = Array.isArray(data?.items) ? data.items : [];
      const initQtys = {};
      loadedItems.forEach((it) => {
        initQtys[it.id] = 0;
      });

      const origPay = String(data?.payment_method || 'cash').toLowerCase();
      setInvoice(data);
      setItems(loadedItems);
      setReturnQtys(initQtys);
      setLookupInput(data?.invoice_number || String(data?.id || cleaned));
      setRefundMethod(ALLOWED_METHODS.includes(origPay) ? origPay : 'cash');
    } catch (err) {
      setInvoice(null);
      setItems([]);
      if (err.status !== 401) {
        setError(err.message || 'لم يتم العثور على الفاتورة');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  // تحميل قائمة أحدث الفواتير عند فتح النافذة دون فاتورة محددة
  const loadRecentInvoices = useCallback(async () => {
    setLoadingRecent(true);
    try {
      const data = await api.get('/pos/sales', {
        params: { limit: 20, ...(shiftId ? { shift_id: shiftId } : {}) },
      });
      setRecentInvoices(Array.isArray(data) ? data : []);
    } catch {
      // تجاهل فشل القائمة السريعة والاكتفاء بالبحث اليدوي برقم الفاتورة
    } finally {
      setLoadingRecent(false);
    }
  }, [shiftId]);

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

  if (!isOpen) return null;

  // حساب نسبة الخصم المطبقة على الفاتورة الأصلية لمطابقة حساب السيرفر بدقة
  const invoiceSubtotal = Number(invoice?.subtotal || 0);
  const invoiceTotal = Number(invoice?.total_amount ?? invoice?.total ?? 0);
  const discountRatio = invoiceSubtotal > 0 ? invoiceTotal / invoiceSubtotal : 1;
  const hasInvoiceDiscount = invoiceSubtotal > 0 && Number(invoice?.discount || 0) > 0;

  const rawRefund = items.reduce((sum, it) => {
    const qty = Number(returnQtys[it.id]) || 0;
    return sum + qty * Number(it.unit_price || 0);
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

  const setAllItemsQty = (useRemaining) => {
    const next = {};
    items.forEach((it) => {
      next[it.id] = useRemaining ? getRemainingQty(it) : 0;
    });
    setReturnQtys(next);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!invoice?.id) return;

    const selected = items
      .map((it) => ({ sale_item_id: it.id, quantity: Number(returnQtys[it.id]) || 0 }))
      .filter((entry) => entry.quantity > 0);

    if (selected.length === 0) {
      setError('حدد كمية لصنف واحد على الأقل للاسترجاع');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      const data = await api.post(`/pos/sales/${encodeURIComponent(invoice.id)}/return-items`, {
        items: selected,
        refund_method: refundMethod,
        reason: reason.trim() || 'مرتجع مبيعات',
      });

      if (typeof onReturnSuccess === 'function') {
        onReturnSuccess(data);
      }
      onClose?.();
    } catch (err) {
      if (err.status !== 401) {
        setError(err.message || 'تعذر تنفيذ المرتجع');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const invoiceStatusMeta = invoice
    ? INVOICE_STATUS_META[invoice.status] || { text: invoice.status, cls: 'df-badge-muted' }
    : null;

  const modalFooter = invoice ? (
    <div className="df-pr-footer-row">
      <div className="df-num">
        <span style={{ fontSize: 11, color: 'var(--df-text-muted)', fontWeight: 700, display: 'block' }}>
          إجمالي المبلغ المسترد ({formatQty(totalSelectedUnits)} وحدة)
        </span>
        <span className="df-pr-refund-amount">{formatMoney(totalRefund, currency)}</span>
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="df-btn" disabled={submitting} onClick={onClose}>
          إلغاء
        </button>
        <button
          type="submit"
          form="df-partial-return-form"
          className="df-btn df-btn-danger"
          disabled={submitting || totalSelectedUnits <= 0 || !anyReturnableLeft}
        >
          {submitting ? (
            <>
              <RefreshCw size={15} className="df-spin" /> جاري الحفظ...
            </>
          ) : (
            <>
              <RotateCcw size={15} /> تأكيد المرتجع
            </>
          )}
        </button>
      </div>
    </div>
  ) : null;

  return (
    <Modal
      isOpen={isOpen}
      size="lg"
      icon={<RotateCcw size={17} color="#38bdf8" />}
      title={
        invoice
          ? `مرتجع فاتورة: ${invoice.invoice_number || `#${invoice.id}`}`
          : 'مرتجع فاتورة مبيعات (جزئي / كلي)'
      }
      onClose={submitting ? undefined : onClose}
      closeOnBackdrop={!submitting}
      closeOnEsc={!submitting}
      hideCloseButton={submitting}
      footer={modalFooter}
    >
      <style>{PARTIAL_RETURN_STYLES}</style>

      {/* شريط البحث برقم الفاتورة */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          loadInvoice(lookupInput);
        }}
        className="df-pr-search-bar"
      >
        <div className="df-input-wrap">
          <span className="df-input-icon">
            <Search size={15} />
          </span>
          <input
            ref={searchInputRef}
            type="text"
            className="df-input df-input-with-icon"
            placeholder="أدخل رقم الفاتورة (مثال: INV-2026... أو رقم تسلسلي)"
            value={lookupInput}
            onChange={(e) => setLookupInput(e.target.value)}
          />
        </div>
        <button type="submit" className="df-btn df-btn-primary" disabled={loading}>
          {loading ? <RefreshCw size={14} className="df-spin" /> : <Search size={14} />} بحث
        </button>
        {invoice && (
          <button
            type="button"
            className="df-btn"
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

      <AlertBanner type="error" text={error} onClose={() => setError('')} style={{ marginBottom: 0 }} />

      {loading ? (
        <div className="df-empty">
          <RefreshCw size={22} color="var(--df-primary)" className="df-spin" />
          <span>جاري تحميل أصناف الفاتورة...</span>
        </div>
      ) : !invoice ? (
        <RecentInvoicesPicker
          shiftId={shiftId}
          invoices={recentInvoices}
          loading={loadingRecent}
          currency={currency}
          onRefresh={loadRecentInvoices}
          onSelect={loadInvoice}
        />
      ) : (
        <form
          id="df-partial-return-form"
          onSubmit={handleSubmit}
          style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <div className="df-pr-meta-box df-num">
            <div>
              <span className="df-pr-meta-label">رقم الفاتورة</span>
              <span className="df-pr-meta-val df-mono">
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
              <span className="df-pr-meta-val" style={{ color: 'var(--df-primary)' }}>
                {formatMoney(invoiceTotal, currency)}
              </span>
            </div>
            <div>
              <span className="df-pr-meta-label">الحالة</span>
              <span className={`df-badge ${invoiceStatusMeta.cls}`}>{invoiceStatusMeta.text}</span>
            </div>
          </div>

          {!anyReturnableLeft && (
            <AlertBanner
              type="warning"
              text="تم إرجاع جميع أصناف هذه الفاتورة بالكامل مسبقاً."
              style={{ marginBottom: 0 }}
            />
          )}

          {hasInvoiceDiscount && (
            <AlertBanner
              type="info"
              text={`تحتوي الفاتورة على خصم (${formatMoney(invoice.discount, currency)})؛ تم احتساب صافي المبلغ المسترد تلقائياً بنسبة الخصم لتجنب رد مبلغ أكبر من المدفوع فعلياً.`}
              style={{ marginBottom: 0 }}
            />
          )}

          <div className="df-pr-toolbar">
            <span style={{ color: 'var(--df-text-muted)', fontSize: 12 }}>
              حدد الكمية المراد إرجاعها لكل صنف:
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="df-btn df-btn-sm"
                onClick={() => setAllItemsQty(false)}
                disabled={totalSelectedUnits <= 0}
              >
                تصفير الكل
              </button>
              <button
                type="button"
                className="df-btn df-btn-soft-primary df-btn-sm"
                onClick={() => setAllItemsQty(true)}
                disabled={!anyReturnableLeft}
              >
                <Check size={12} /> تحديد كل المتبقي
              </button>
            </div>
          </div>

          <div className="df-table-wrap df-pr-table-wrap">
            <table className="df-table df-table-light">
              <thead>
                <tr>
                  <th>الصنف</th>
                  <th className="df-text-center">السعر</th>
                  <th className="df-text-center">المباع</th>
                  <th className="df-text-center">سبق إرجاعه</th>
                  <th className="df-text-center">المتاح</th>
                  <th className="df-text-center">كمية المرتجع الآن</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it) => {
                  const returned = getReturnedQty(it);
                  const remaining = getRemainingQty(it);
                  const qtyNow = Number(returnQtys[it.id]) || 0;

                  return (
                    <tr key={it.id} className={remaining <= 0 ? 'df-pr-row-done' : undefined}>
                      <td>
                        <strong>{it.product_name || it.name}</strong>
                      </td>
                      <td className="df-text-center df-num">
                        {formatMoney(it.unit_price ?? it.price, currency)}
                      </td>
                      <td className="df-text-center df-num">{formatQty(it.quantity)}</td>
                      <td className="df-text-center df-num" style={{ color: 'var(--df-text-muted)' }}>
                        {formatQty(returned)}
                      </td>
                      <td className="df-text-center df-num">
                        <span className={`df-badge ${remaining > 0 ? 'df-badge-success' : 'df-badge-muted'}`}>
                          {formatQty(remaining)}
                        </span>
                      </td>
                      <td className="df-text-center">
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
                            step="any"
                            min="0"
                            max={remaining}
                            disabled={remaining <= 0}
                            className="df-pr-qty-input df-num"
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
            <label className="df-label">طريقة رد المبلغ للعميل</label>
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
            <label className="df-label">سبب المرتجع (اختياري)</label>
            <input
              type="text"
              className="df-input"
              placeholder="مثال: تبديل صنف / عدم مطابقة / تلف عبوة"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        </form>
      )}
    </Modal>
  );
}
