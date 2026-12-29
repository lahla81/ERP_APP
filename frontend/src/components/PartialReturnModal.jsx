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
  Clock,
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
import '../styles/partialReturn.css';

const ALLOWED_METHODS = ['cash', 'visa', 'instapay', 'wallet', 'credit'];

const REFUND_METHODS = [
  { id: 'cash', label: 'نقدي', Icon: Banknote },
  { id: 'visa', label: 'فيزا', Icon: CreditCard },
  { id: 'instapay', label: 'إنستاباي', Icon: Smartphone },
  { id: 'wallet', label: 'محفظة', Icon: Wallet },
  { id: 'credit', label: 'آجل', Icon: Clock },
];

const getReturnedQty = (item) => Number(item.returned_quantity ?? item.returned_qty ?? 0);
const getRemainingQty = (item) =>
  Math.max(0, Number((Number(item.quantity || 0) - getReturnedQty(item)).toFixed(3)));

function RecentInvoicesPicker({ shiftId, invoices, loading, currency, onRefresh, onSelect }) {
  return (
    <div>
      <div className="df-pr-toolbar" style={{ marginBottom: 8 }}>
        <strong
          style={{
            fontSize: 12.5,
            color: 'var(--df-navy)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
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
          <span>ابحث برقم الفاتورة أو اسم العميل بالأعلى لبدء المرتجع</span>
        </div>
      ) : (
        <div className="df-table-wrap df-pr-table-wrap">
          <table className="df-table df-table-light">
            <thead>
              <tr>
                <th>رقم الفاتورة</th>
                <th>العميل</th>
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
                    <td>{inv.customer_name || 'عميل نقدي'}</td>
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

export default function PartialReturnModal({
  isOpen,
  onClose,
  initialInvoiceId = '',
  shiftId = null,
  initialDirectMode = false,
  onReturnSuccess,
}) {
  const [returnMode, setReturnMode] = useState('invoice'); // 'invoice' | 'direct'

  const [lookupInput, setLookupInput] = useState('');
  const [invoice, setInvoice] = useState(null);
  const [items, setItems] = useState([]);
  const [returnQtys, setReturnQtys] = useState({});
  const [refundMethod, setRefundMethod] = useState('cash');
  const [reason, setReason] = useState('');

  const [productQuery, setProductQuery] = useState('');
  const [productResults, setProductResults] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [directItems, setDirectItems] = useState([]);

  const [recentInvoices, setRecentInvoices] = useState([]);
  const [loadingRecent, setLoadingRecent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const searchInputRef = useRef(null);
  const { currency } = useCompany();
  const activeCurrency = currency || 'ج.م';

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
      if (err?.status !== 401) {
        setError(err?.message || 'لم يتم العثور على الفاتورة');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const loadRecentInvoices = useCallback(async () => {
    setLoadingRecent(true);
    try {
      const data = await api.get('/pos/sales', {
        params: { limit: 20, ...(shiftId ? { shift_id: shiftId } : {}) },
      });
      setRecentInvoices(Array.isArray(data) ? data : []);
    } catch {
      // الاكتفاء بالبحث اليدوي برقم الفاتورة
    } finally {
      setLoadingRecent(false);
    }
  }, [shiftId]);

  const searchProducts = useCallback(async (q) => {
    setLoadingProducts(true);
    try {
      const data = await api.get('/pos/products', { params: { q: q.trim() } });
      setProductResults(Array.isArray(data) ? data : []);
    } catch {
      setProductResults([]);
    } finally {
      setLoadingProducts(false);
    }
  }, []);

  const handleLookupSubmit = useCallback(
    async (e) => {
      e?.preventDefault();
      const cleaned = lookupInput.trim();
      if (!cleaned) {
        setError('يرجى إدخال رقم الفاتورة أو اسم العميل');
        return;
      }

      const exactMatch = recentInvoices.find(
        (inv) =>
          String(inv.invoice_number || '').toLowerCase() === cleaned.toLowerCase() ||
          String(inv.id || '') === cleaned
      );
      if (exactMatch) {
        await loadInvoice(exactMatch.invoice_number || exactMatch.id);
        return;
      }

      setLoadingRecent(true);
      setError('');
      try {
        const data = await api.get('/pos/sales', {
          params: { limit: 50, q: cleaned, ...(shiftId ? { shift_id: shiftId } : {}) },
        });
        const list = Array.isArray(data) ? data : [];
        const qLower = cleaned.toLowerCase();
        const matches = list.filter((inv) => {
          const invNo = String(inv.invoice_number || '').toLowerCase();
          const invId = String(inv.id || '').toLowerCase();
          const custName = String(inv.customer_name || '').toLowerCase();
          return invNo.includes(qLower) || invId.includes(qLower) || custName.includes(qLower);
        });

        setRecentInvoices(matches);
        if (matches.length === 1) {
          await loadInvoice(matches[0].invoice_number || matches[0].id);
        } else if (matches.length === 0) {
          await loadInvoice(cleaned);
        }
      } catch {
        await loadInvoice(cleaned);
      } finally {
        setLoadingRecent(false);
      }
    },
    [lookupInput, recentInvoices, shiftId, loadInvoice]
  );

  useEffect(() => {
    if (!isOpen) return;

    const nextMode = initialDirectMode && !initialInvoiceId ? 'direct' : 'invoice';
    setReturnMode(nextMode);
    setError('');
    setReason('');
    setRefundMethod('cash');
    setInvoice(null);
    setItems([]);
    setReturnQtys({});
    setDirectItems([]);
    setProductQuery('');
    setLookupInput(initialInvoiceId ? String(initialInvoiceId) : '');

    if (initialInvoiceId) {
      loadInvoice(initialInvoiceId);
    } else if (nextMode === 'direct') {
      searchProducts('');
    } else {
      loadRecentInvoices();
      setTimeout(() => searchInputRef.current?.focus(), 60);
    }
  }, [isOpen, initialInvoiceId, initialDirectMode, loadInvoice, loadRecentInvoices, searchProducts]);

  useEffect(() => {
    if (!isOpen || returnMode !== 'direct') return;
    const timer = setTimeout(() => searchProducts(productQuery), 200);
    return () => clearTimeout(timer);
  }, [isOpen, returnMode, productQuery, searchProducts]);

  if (!isOpen) return null;

  const normalizedQuery = lookupInput.trim().toLowerCase();
  const filteredRecentInvoices = normalizedQuery
    ? recentInvoices.filter((inv) => {
        const invNo = String(inv.invoice_number || '').toLowerCase();
        const invId = String(inv.id || '').toLowerCase();
        const custName = String(inv.customer_name || '').toLowerCase();
        return (
          invNo.includes(normalizedQuery) ||
          invId.includes(normalizedQuery) ||
          custName.includes(normalizedQuery)
        );
      })
    : recentInvoices;

  const invoiceSubtotal = Number(invoice?.subtotal || 0);
  const invoiceTotal = Number(invoice?.total_amount ?? invoice?.total ?? 0);
  const discountRatio = invoiceSubtotal > 0 ? invoiceTotal / invoiceSubtotal : 1;
  const hasInvoiceDiscount = invoiceSubtotal > 0 && Number(invoice?.discount || 0) > 0;

  const rawRefund = items.reduce((sum, it) => {
    const qty = Number(returnQtys[it.id]) || 0;
    return sum + qty * Number(it.unit_price ?? it.price ?? 0);
  }, 0);

  const totalRefund = Number((rawRefund * discountRatio).toFixed(2));
  const totalSelectedUnits = Number(
    items.reduce((sum, it) => sum + (Number(returnQtys[it.id]) || 0), 0).toFixed(3)
  );
  const anyReturnableLeft = items.some((it) => getRemainingQty(it) > 0);

  const directTotalRefund = Number(
    directItems
      .reduce((sum, it) => sum + (Number(it.quantity) || 0) * (Number(it.unit_price) || 0), 0)
      .toFixed(2)
  );
  const directTotalUnits = Number(
    directItems.reduce((sum, it) => sum + (Number(it.quantity) || 0), 0).toFixed(3)
  );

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

  const addDirectProduct = (product) => {
    setDirectItems((prev) => {
      const existing = prev.find((it) => it.product_id === product.id);
      if (existing) {
        return prev.map((it) =>
          it.product_id === product.id
            ? { ...it, quantity: Number((it.quantity + 1).toFixed(3)) }
            : it
        );
      }
      return [
        ...prev,
        {
          product_id: product.id,
          name: product.name,
          unit_price: Number(product.price ?? product.sale_price ?? 0),
          quantity: 1,
        },
      ];
    });
  };

  const updateDirectItem = (productId, field, value) => {
    setDirectItems((prev) =>
      prev.map((it) =>
        it.product_id === productId
          ? { ...it, [field]: Math.max(0, Number(value) || 0) }
          : it
      )
    );
  };

  const removeDirectItem = (productId) => {
    setDirectItems((prev) => prev.filter((it) => it.product_id !== productId));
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
      if (err?.status !== 401) {
        setError(err?.message || 'تعذر تنفيذ المرتجع');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDirectSubmit = async (e) => {
    e.preventDefault();
    const validItems = directItems.filter((it) => Number(it.quantity) > 0);
    if (validItems.length === 0) {
      setError('اختر صنفاً واحداً على الأقل بكمية أكبر من صفر');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      const data = await api.post('/pos/returns/direct', {
        items: validItems.map((it) => ({
          product_id: it.product_id,
          quantity: Number(it.quantity),
          unit_price: Number(it.unit_price || 0),
        })),
        refund_method: refundMethod,
        reason: reason.trim() || 'مرتجع بيع مباشر (بدون فاتورة)',
      });

      if (typeof onReturnSuccess === 'function') {
        onReturnSuccess(data);
      }
      onClose?.();
    } catch (err) {
      if (err?.status !== 401) {
        setError(err?.message || 'تعذر تنفيذ المرتجع المباشر');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const invoiceStatusMeta = invoice
    ? INVOICE_STATUS_META[invoice.status] || { text: invoice.status, cls: 'df-badge-muted' }
    : null;

  const modalFooter =
    returnMode === 'direct' ? (
      <div className="df-pr-footer-row">
        <div className="df-num">
          <span style={{ fontSize: 11, color: 'var(--df-text-muted)', fontWeight: 700, display: 'block' }}>
            إجمالي المبلغ المسترد ({formatQty(directTotalUnits)} وحدة)
          </span>
          <span className="df-pr-refund-amount">{formatMoney(directTotalRefund, activeCurrency)}</span>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="df-btn" disabled={submitting} onClick={onClose}>
            إلغاء
          </button>
          <button
            type="submit"
            form="df-direct-return-form"
            className="df-btn df-btn-danger"
            disabled={submitting || directTotalUnits <= 0}
          >
            {submitting ? (
              <>
                <RefreshCw size={15} className="df-spin" /> جاري الحفظ...
              </>
            ) : (
              <>
                <RotateCcw size={15} /> تأكيد المرتجع المباشر
              </>
            )}
          </button>
        </div>
      </div>
    ) : invoice ? (
      <div className="df-pr-footer-row">
        <div className="df-num">
          <span style={{ fontSize: 11, color: 'var(--df-text-muted)', fontWeight: 700, display: 'block' }}>
            إجمالي المبلغ المسترد ({formatQty(totalSelectedUnits)} وحدة)
          </span>
          <span className="df-pr-refund-amount">{formatMoney(totalRefund, activeCurrency)}</span>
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
        returnMode === 'direct'
          ? 'مرتجع بيع مباشر (بدون فاتورة أو عميل)'
          : invoice
          ? `مرتجع فاتورة: ${invoice.invoice_number || `#${invoice.id}`}`
          : 'مرتجع فاتورة مبيعات (جزئي / كلي)'
      }
      onClose={submitting ? undefined : onClose}
      closeOnBackdrop={!submitting}
      closeOnEsc={!submitting}
      hideCloseButton={submitting}
      footer={modalFooter}
    >
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <button
          type="button"
          className={`df-btn df-btn-sm ${returnMode === 'invoice' ? 'df-btn-primary' : ''}`}
          onClick={() => {
            setReturnMode('invoice');
            setError('');
            if (!invoice && recentInvoices.length === 0) loadRecentInvoices();
          }}
        >
          مرتجع بفاتورة / عميل
        </button>
        <button
          type="button"
          className={`df-btn df-btn-sm ${returnMode === 'direct' ? 'df-btn-primary' : ''}`}
          onClick={() => {
            setReturnMode('direct');
            setError('');
            if (productResults.length === 0) searchProducts('');
          }}
        >
          مرتجع مباشر (بدون فاتورة)
        </button>
      </div>

      <AlertBanner type="error" text={error} onClose={() => setError('')} style={{ marginBottom: 10 }} />

      {returnMode === 'direct' ? (
        <form
          id="df-direct-return-form"
          onSubmit={handleDirectSubmit}
          style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <div className="df-input-wrap">
            <span className="df-input-icon">
              <Search size={15} />
            </span>
            <input
              type="text"
              className="df-input df-input-with-icon"
              placeholder="ابحث باسم الصنف أو الباركود لإضافته للمرتجع..."
              value={productQuery}
              onChange={(e) => setProductQuery(e.target.value)}
            />
          </div>

          {loadingProducts ? (
            <div className="df-empty">
              <RefreshCw size={18} className="df-spin" />
              <span>جاري تحميل الأصناف...</span>
            </div>
          ) : (
            productResults.length > 0 && (
              <div
                style={{
                  maxHeight: 155,
                  overflowY: 'auto',
                  border: '1px solid #e2e8f0',
                  borderRadius: 6,
                }}
              >
                {productResults.slice(0, 12).map((p) => (
                  <div
                    key={p.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '6px 10px',
                      borderBottom: '1px solid #f1f5f9',
                    }}
                  >
                    <span>{p.name}</span>
                    <button
                      type="button"
                      className="df-btn df-btn-soft-primary df-btn-sm"
                      onClick={() => addDirectProduct(p)}
                    >
                      <Plus size={12} /> إضافة ({formatMoney(p.price ?? p.sale_price, activeCurrency)})
                    </button>
                  </div>
                ))}
              </div>
            )
          )}

          <div className="df-table-wrap df-pr-table-wrap">
            <table className="df-table df-table-light">
              <thead>
                <tr>
                  <th>الصنف</th>
                  <th className="df-text-center">سعر الإرجاع</th>
                  <th className="df-text-center">الكمية</th>
                  <th className="df-text-center">الإجمالي</th>
                  <th className="df-text-center">حذف</th>
                </tr>
              </thead>
              <tbody>
                {directItems.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="df-empty">
                      اختر الأصناف من الأعلى لبدء المرتجع المباشر
                    </td>
                  </tr>
                ) : (
                  directItems.map((it) => (
                    <tr key={it.product_id}>
                      <td>
                        <strong>{it.name}</strong>
                      </td>
                      <td className="df-text-center">
                        <input
                          type="number"
                          step="any"
                          min="0"
                          className="df-input df-num"
                          style={{ width: 95, margin: '0 auto', textAlign: 'center' }}
                          value={it.unit_price}
                          onChange={(e) => updateDirectItem(it.product_id, 'unit_price', e.target.value)}
                        />
                      </td>
                      <td className="df-text-center">
                        <input
                          type="number"
                          step="any"
                          min="0.001"
                          className="df-input df-num"
                          style={{ width: 85, margin: '0 auto', textAlign: 'center' }}
                          value={it.quantity}
                          onChange={(e) => updateDirectItem(it.product_id, 'quantity', e.target.value)}
                        />
                      </td>
                      <td className="df-text-center df-num">
                        <strong>{formatMoney(it.quantity * it.unit_price, activeCurrency)}</strong>
                      </td>
                      <td className="df-text-center">
                        <button
                          type="button"
                          className="df-btn df-btn-soft-danger df-btn-sm"
                          onClick={() => removeDirectItem(it.product_id)}
                        >
                          حذف
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div>
            <label className="df-label">طريقة رد المبلغ</label>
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
            {refundMethod === 'credit' && (
              <AlertBanner
                type="info"
                text="المرتجع الآجل لا يخصم أي مبلغ من الخزينة؛ تأكد من توثيقه في الملاحظات أو ربطه بحساب العميل."
                style={{ marginTop: 8, marginBottom: 0 }}
              />
            )}
          </div>

          <div>
            <label className="df-label">سبب المرتجع (اختياري)</label>
            <input
              type="text"
              className="df-input"
              placeholder="مثال: استرجاع بدون فاتورة"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        </form>
      ) : (
        <>
          <form onSubmit={handleLookupSubmit} className="df-pr-search-bar">
            <div className="df-input-wrap">
              <span className="df-input-icon">
                <Search size={15} />
              </span>
              <input
                ref={searchInputRef}
                type="text"
                className="df-input df-input-with-icon"
                placeholder="ابحث برقم الفاتورة أو الرقم التسلسلي أو اسم العميل"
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

          {loading ? (
            <div className="df-empty">
              <RefreshCw size={22} color="var(--df-primary)" className="df-spin" />
              <span>جاري تحميل أصناف الفاتورة...</span>
            </div>
          ) : !invoice ? (
            <RecentInvoicesPicker
              shiftId={shiftId}
              invoices={filteredRecentInvoices}
              loading={loadingRecent}
              currency={activeCurrency}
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
                    {formatMoney(invoiceTotal, activeCurrency)}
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
                  text={`تحتوي الفاتورة على خصم (${formatMoney(invoice.discount, activeCurrency)})؛ تم احتساب صافي المبلغ المسترد تلقائياً بنسبة الخصم لتجنب رد مبلغ أكبر من المدفوع فعلياً.`}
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
                            {formatMoney(it.unit_price ?? it.price, activeCurrency)}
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
                {refundMethod === 'credit' && (
                  <AlertBanner
                    type="info"
                    text="سيُسجَّل المرتجع كآجل بدون خصم من الخزينة (وإذا كان على الفاتورة متبقي يُخصم منه)."
                    style={{ marginTop: 8, marginBottom: 0 }}
                  />
                )}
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
        </>
      )}
    </Modal>
  );
}