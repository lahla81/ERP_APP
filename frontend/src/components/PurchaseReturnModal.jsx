import { useCallback, useEffect, useMemo, useState } from 'react';
import { RotateCcw, RefreshCw, Plus, Trash2, FileText } from 'lucide-react';
import { api } from '../api/client';
import { formatDateOnly, formatDateTime, formatMoney, formatQty } from '../utils/format';
import { AlertBanner, Modal } from './ui';

const makeRowId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

const createEmptyRow = () => ({
  rowId: makeRowId(),
  product_id: '',
  batch_id: '',
  expiry_date: '',
  quantity: '1',
  unit_cost: '',
});

export default function PurchaseReturnModal({
  isOpen,
  onClose,
  suppliers = [],
  products = [],
  treasuries = [],
  currency = 'ج.م',
  onSuccess,
}) {
  const [mode, setMode] = useState('direct'); // 'direct' | 'invoice'
  const [supplierId, setSupplierId] = useState('');
  const [reason, setReason] = useState('');
  const [refundToTreasury, setRefundToTreasury] = useState(false);
  const [treasuryId, setTreasuryId] = useState('');
  const [rows, setRows] = useState(() => [createEmptyRow()]);

  const [batchesByProduct, setBatchesByProduct] = useState({});
  const [invoices, setInvoices] = useState([]);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [loadingInvoices, setLoadingInvoices] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const loadInvoices = useCallback(async () => {
    setLoadingInvoices(true);
    try {
      const data = await api.get('/purchases/invoices');
      setInvoices(Array.isArray(data) ? data : []);
    } catch {
      setInvoices([]);
    } finally {
      setLoadingInvoices(false);
    }
  }, []);

  const loadProductBatches = useCallback(
    async (productId) => {
      const key = String(productId || '');
      if (!key || batchesByProduct[key]) return;
      try {
        const data = await api.get(`/inventory/products/${key}/batches`);
        const active = Array.isArray(data)
          ? data.filter((b) => Number(b.remaining_qty) > 0)
          : [];
        setBatchesByProduct((prev) => ({ ...prev, [key]: active }));
      } catch {
        setBatchesByProduct((prev) => ({ ...prev, [key]: [] }));
      }
    },
    [batchesByProduct]
  );

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setReason('');
    setSelectedInvoiceId('');
    setRefundToTreasury(false);
    setBatchesByProduct({});
    setTreasuryId(treasuries[0]?.id ? String(treasuries[0].id) : '');
    setSupplierId(suppliers[0]?.id ? String(suppliers[0].id) : '');
    setRows([createEmptyRow()]);
    loadInvoices();
  }, [isOpen, suppliers, treasuries, loadInvoices]);

  const filteredInvoices = useMemo(() => {
    if (!supplierId) return invoices;
    return invoices.filter((inv) => String(inv.supplier_id ?? '') === String(supplierId));
  }, [invoices, supplierId]);

  const supplierProducts = useMemo(() => {
    if (!supplierId) return [];
    return products.filter((p) => String(p.supplier_id ?? '') === String(supplierId));
  }, [products, supplierId]);

  const handleSupplierChange = (nextSupplierId) => {
    setSupplierId(nextSupplierId);
    setSelectedInvoiceId('');
    setRows([createEmptyRow()]);
    setError('');
  };

  const handleSelectInvoice = async (invId) => {
    setSelectedInvoiceId(invId);
    setError('');
    if (!invId) {
      setRows([createEmptyRow()]);
      return;
    }

    const inv = invoices.find((i) => String(i.id) === String(invId));
    if (inv?.supplier_id) setSupplierId(String(inv.supplier_id));

    try {
      const items = await api.get(`/purchases/invoices/${invId}/items`);
      const list = Array.isArray(items) ? items : [];
      const nextRows = list.length
        ? list.map((it) => {
            const p = products.find((prod) => String(prod.id) === String(it.product_id));
            return {
              rowId: makeRowId(),
              product_id: String(it.product_id || ''),
              batch_id: '',
              expiry_date: it.expiry_date || '',
              quantity: String(it.quantity ?? '1'),
              unit_cost: p?.cost_price !== undefined ? String(p.cost_price) : String(it.unit_cost ?? ''),
            };
          })
        : [createEmptyRow()];
      setRows(nextRows);

      const uniqueProdIds = [...new Set(nextRows.map((r) => r.product_id).filter(Boolean))];
      await Promise.all(uniqueProdIds.map((pid) => loadProductBatches(pid)));
    } catch (err) {
      setError(err?.message || 'تعذر جلب أصناف فاتورة الشراء');
    }
  };

  const handleProductSelect = async (rowId, productId) => {
    const prod = products.find((p) => String(p.id) === String(productId));
    setRows((prev) =>
      prev.map((r) =>
        r.rowId === rowId
          ? {
              ...r,
              product_id: productId,
              batch_id: '',
              expiry_date: '',
              unit_cost: prod?.cost_price !== undefined ? String(prod.cost_price) : '',
            }
          : r
      )
    );
    if (productId) await loadProductBatches(productId);
  };

  const handleBatchSelect = (rowId, productId, batchId) => {
    const activeBatches = batchesByProduct[String(productId)] || [];
    const chosen = activeBatches.find((b) => String(b.id) === String(batchId));
    setRows((prev) =>
      prev.map((r) =>
        r.rowId === rowId
          ? {
              ...r,
              batch_id: batchId,
              expiry_date: chosen?.expiry_date || '',
              unit_cost: chosen ? String(chosen.unit_cost ?? r.unit_cost) : r.unit_cost,
            }
          : r
      )
    );
  };

  const updateRow = (rowId, field, value) => {
    setRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, [field]: value } : r)));
  };

  const totalReturn = useMemo(
    () =>
      rows.reduce((sum, r) => {
        if (!r.product_id) return sum;
        const q = Number(r.quantity) || 0;
        const c = Number(r.unit_cost) || 0;
        return sum + q * c;
      }, 0),
    [rows]
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!supplierId) return setError('يرجى اختيار المورد.');
    const validRows = rows.filter((r) => r.product_id && Number(r.quantity) > 0);
    if (!validRows.length) return setError('أضف صنفاً واحداً على الأقل بكمية أكبر من صفر.');

    setSubmitting(true);
    try {
      const payload = {
        supplier_id: Number(supplierId),
        reason: reason.trim() || (selectedInvoiceId ? `مرتجع من فاتورة #${selectedInvoiceId}` : ''),
        refund_to_treasury: refundToTreasury,
        treasury_id: refundToTreasury && treasuryId ? Number(treasuryId) : null,
        items: validRows.map((r) => ({
          product_id: Number(r.product_id),
          quantity: Number(r.quantity),
          batch_id: r.batch_id ? Number(r.batch_id) : null,
          unit_cost: r.unit_cost === '' ? undefined : Number(r.unit_cost),
        })),
      };
      const res = await api.post('/purchase-returns', payload);
      if (typeof onSuccess === 'function') await onSuccess(res);
      onClose?.();
    } catch (err) {
      if (err?.status !== 401) setError(err?.message || 'تعذر تسجيل مرتجع الشراء.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      size="lg"
      icon={<RotateCcw size={17} color="#fca5a5" />}
      title="مرتجع مشتريات لمورد"
      onClose={submitting ? undefined : onClose}
      closeOnBackdrop={!submitting}
      closeOnEsc={!submitting}
      hideCloseButton={submitting}
      footer={
        <div className="df-pr-footer-row">
          <div className="df-num">
            <span style={{ fontSize: 11, color: 'var(--df-text-muted)', display: 'block' }}>
              إجمالي قيمة المرتجع
            </span>
            <span className="df-pr-refund-amount">{formatMoney(totalReturn, currency)}</span>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="df-btn" disabled={submitting} onClick={onClose}>
              إلغاء
            </button>
            <button
              type="submit"
              form="df-purchase-return-modal-form"
              className="df-btn df-btn-danger"
              disabled={submitting}
            >
              {submitting ? <RefreshCw size={14} className="df-spin" /> : <RotateCcw size={14} />}
              تأكيد المرتجع
            </button>
          </div>
        </div>
      }
    >
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <button
          type="button"
          className={`df-btn df-btn-sm ${mode === 'direct' ? 'df-btn-primary' : ''}`}
          onClick={() => setMode('direct')}
        >
          مرتجع مباشر لمورد
        </button>
        <button
          type="button"
          className={`df-btn df-btn-sm ${mode === 'invoice' ? 'df-btn-primary' : ''}`}
          onClick={() => {
            setMode('invoice');
            if (!invoices.length) loadInvoices();
          }}
        >
          <FileText size={13} /> تعبئة من فاتورة شراء
        </button>
      </div>

      <AlertBanner type="error" text={error} onClose={() => setError('')} style={{ marginBottom: 10 }} />

      <form
        id="df-purchase-return-modal-form"
        onSubmit={handleSubmit}
        style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
      >
        <div className="df-form-grid">
          <div>
            <label className="df-label">المورد *</label>
            <select
              className="df-select"
              value={supplierId}
              onChange={(e) => handleSupplierChange(e.target.value)}
            >
              <option value="">-- اختر المورد --</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="df-label">سبب المرتجع (اختياري)</label>
            <input
              type="text"
              className="df-input"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="تلف / قرب انتهاء / فائض..."
            />
          </div>
        </div>

        {mode === 'invoice' && (
          <div>
            <label className="df-label">
              اختر فاتورة شراء سابقة {supplierId ? '(مفلترة حسب المورد المختار)' : ''}
            </label>
            <select
              className="df-select"
              value={selectedInvoiceId}
              disabled={loadingInvoices}
              onChange={(e) => handleSelectInvoice(e.target.value)}
            >
              <option value="">
                {filteredInvoices.length === 0 ? '-- لا توجد فواتير لهذا المورد --' : '-- اختر الفاتورة --'}
              </option>
              {filteredInvoices.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.invoice_number} — {inv.supplier_name || 'مورد'} ({formatDateTime(inv.created_at)})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="df-table-wrap df-pr-table-wrap">
          <table className="df-table df-table-light">
            <thead>
              <tr>
                <th>الصنف وتاريخ الصلاحية</th>
                <th className="df-text-center" style={{ width: 110 }}>الكمية</th>
                <th className="df-text-center" style={{ width: 120 }}>التكلفة</th>
                <th style={{ width: 48 }} />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const activeBatches = r.product_id ? batchesByProduct[String(r.product_id)] || [] : [];
                return (
                  <tr key={r.rowId}>
                    <td>
                      <select
                        className="df-select"
                        value={r.product_id}
                        disabled={!supplierId}
                        onChange={(e) => handleProductSelect(r.rowId, e.target.value)}
                      >
                        <option value="">
                          {!supplierId
                            ? '-- اختر المورد أولاً --'
                            : supplierProducts.length === 0
                            ? '-- لا توجد أصناف لهذا المورد --'
                            : '-- اختر الصنف --'}
                        </option>
                        {supplierProducts.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} (متاح: {formatQty(p.stock_qty)})
                          </option>
                        ))}
                      </select>

                      {r.product_id && (
                        <select
                          className="df-select"
                          style={{ marginTop: 6, fontSize: 11.5 }}
                          value={r.batch_id || ''}
                          onChange={(e) => handleBatchSelect(r.rowId, r.product_id, e.target.value)}
                        >
                          <option value="">
                            {activeBatches.length === 0
                              ? '-- لا توجد تشغيلات متاحة --'
                              : '-- اختر تاريخ الصلاحية المتاح --'}
                          </option>
                          {activeBatches.map((b) => (
                            <option key={b.id} value={b.id}>
                              صلاحية: {b.expiry_date ? formatDateOnly(b.expiry_date) : 'بدون'} | متاح:{' '}
                              {formatQty(b.remaining_qty)} | تكلفة: {formatMoney(b.unit_cost, currency)}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td>
                      <input
                        type="number"
                        step="any"
                        min="0.001"
                        className="df-input df-num df-text-center"
                        value={r.quantity}
                        onChange={(e) => updateRow(r.rowId, 'quantity', e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        className="df-input df-num df-text-center"
                        value={r.unit_cost}
                        onChange={(e) => updateRow(r.rowId, 'unit_cost', e.target.value)}
                      />
                    </td>
                    <td className="df-text-center">
                      {rows.length > 1 && (
                        <button
                          type="button"
                          className="df-btn df-btn-soft-danger df-btn-sm"
                          onClick={() => setRows((p) => p.filter((x) => x.rowId !== r.rowId))}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <button
            type="button"
            className="df-btn df-btn-soft-primary df-btn-sm"
            onClick={() => setRows((p) => [...p, createEmptyRow()])}
          >
            <Plus size={13} /> إضافة صنف
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
              <input
                type="checkbox"
                checked={refundToTreasury}
                onChange={(e) => setRefundToTreasury(e.target.checked)}
              />
              رد المبلغ للخزينة
            </label>
            {refundToTreasury && (
              <select
                className="df-select"
                style={{ minWidth: 170 }}
                value={treasuryId}
                onChange={(e) => setTreasuryId(e.target.value)}
              >
                {treasuries.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}