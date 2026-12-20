import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  FileText,
  Package,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import {
  escapeHtml,
  formatDateOnly,
  formatDateTime,
  formatMoney,
  formatQty,
} from '../utils/format';
import { printHtmlSilently } from '../utils/print';
import { useAlert } from '../hooks/useAlert';
import { AlertBanner, PageHeader, StatCard } from '../components/ui';

/* --------------------------------------------------------------------------
   1. تنسيقات خاصة بشاشة مرتجع المشتريات فقط
      (الأزرار، اللوحات، البطاقات، الجداول، الشارات، والتنبيهات من daftra.css)
   -------------------------------------------------------------------------- */
const PRET_STYLES = `
.df-pret-search {
  width: 280px;
  max-width: 100%;
  flex: none;
}
.df-pret-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--df-border-light);
}
.df-pret-total-box {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
}
.df-pret-total-val {
  font-size: 18px;
  font-weight: 800;
  color: var(--df-danger);
}
.df-pret-item-line {
  font-size: 11.5px;
  color: #334155;
  line-height: 1.55;
}
`;

/* --------------------------------------------------------------------------
   2. دوال مساعدة صغيرة وواضحة
   -------------------------------------------------------------------------- */
const createEmptyRow = () => ({
  rowId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  product_id: '',
  batch_id: '',
  quantity: '1',
  unit_cost: '',
});

const buildReturnNoticeHtml = (ret, companyInfo) => {
  const companyName = companyInfo?.company_name || 'هيلثي دمنهور';
  const currency = companyInfo?.currency || 'ج.م';

  const rowsHtml = (ret.items || [])
    .map(
      (item) => `
      <tr>
        <td>${escapeHtml(item.product_name)}</td>
        <td style="text-align:center;">${escapeHtml(formatQty(item.quantity))}</td>
        <td style="text-align:center;">${formatMoney(item.unit_cost)}</td>
        <td style="text-align:left;font-weight:bold;">${formatMoney(item.subtotal)}</td>
      </tr>`
    )
    .join('');

  return `<!doctype html>
<html dir="rtl" lang="ar">
  <head>
    <meta charset="utf-8" />
    <title>إشعار مرتجع مشتريات ${escapeHtml(ret.return_number)}</title>
    <style>
      body { font-family: 'Cairo', Arial, sans-serif; padding: 24px; color: #1e293b; font-size: 13px; }
      h2 { margin: 0 0 4px; color: #1b2a4a; }
      .sub { margin: 0; color: #64748b; }
      .meta { display: flex; flex-wrap: wrap; gap: 18px; margin: 14px 0; padding: 10px 14px; background: #f8fafc; border: 1px solid #dce3ec; border-radius: 6px; }
      table { width: 100%; border-collapse: collapse; margin-top: 12px; }
      th { background: #1b2a4a; color: #fff; padding: 8px 10px; text-align: right; }
      td { border-bottom: 1px solid #e2e8f0; padding: 8px 10px; }
      .total { margin-top: 16px; text-align: left; font-size: 16px; font-weight: bold; color: #dc2626; }
    </style>
  </head>
  <body>
    <h2>إشعار مرتجع مشتريات لمورد</h2>
    <p class="sub">${escapeHtml(companyName)}</p>
    <div class="meta">
      <div><strong>رقم الإشعار:</strong> ${escapeHtml(ret.return_number)}</div>
      <div><strong>التاريخ:</strong> ${escapeHtml(formatDateTime(ret.created_at))}</div>
      <div><strong>المورد:</strong> ${escapeHtml(ret.supplier_name || '—')}</div>
      <div><strong>المستخدم:</strong> ${escapeHtml(ret.user_name || '—')}</div>
      ${ret.reason ? `<div><strong>السبب:</strong> ${escapeHtml(ret.reason)}</div>` : ''}
    </div>
    <table>
      <thead>
        <tr>
          <th>الصنف</th>
          <th style="text-align:center;">الكمية المرتجعة</th>
          <th style="text-align:center;">سعر التكلفة</th>
          <th style="text-align:left;">الإجمالي</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div class="total">إجمالي قيمة المرتجع: ${formatMoney(ret.total_amount, currency)}</div>
  </body>
</html>`;
};

/* --------------------------------------------------------------------------
   3. مكوّن نموذج تسجيل إشعار المرتجع
   -------------------------------------------------------------------------- */
function ReturnFormPanel({
  suppliers,
  products,
  batchesByProduct,
  supplierId,
  onSupplierChange,
  reason,
  onReasonChange,
  rows,
  requestedQtyByProduct,
  totalReturnValue,
  currency,
  submitting,
  onProductChange,
  onUpdateRow,
  onAddRow,
  onRemoveRow,
  onSubmit,
}) {
  return (
    <section className="df-panel">
      <div className="df-panel-header">
        <h3 className="df-panel-title">
          <Plus size={16} color="#fca5a5" />
          تسجيل إشعار مرتجع لمورد
        </h3>
        <span className="df-badge df-badge-danger">يخصم من المخزون فوراً</span>
      </div>

      <div className="df-panel-body">
        <form onSubmit={onSubmit} noValidate>
          <div className="df-form-grid" style={{ marginBottom: 14 }}>
            <div>
              <label className="df-label">
                <Building2 size={14} color="#0b74de" />
                المورد <span className="df-required">*</span>
              </label>
              <select
                className="df-select"
                value={supplierId}
                onChange={(e) => onSupplierChange(e.target.value)}
              >
                <option value="">-- اختر المورد --</option>
                {suppliers.map((sup) => (
                  <option key={sup.id} value={sup.id}>
                    {sup.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="df-label">
                <FileText size={14} color="#0b74de" />
                سبب المرتجع (اختياري)
              </label>
              <input
                type="text"
                className="df-input"
                placeholder="مثال: قرب انتهاء الصلاحية / تلف أثناء الشحن / فائض"
                value={reason}
                onChange={(e) => onReasonChange(e.target.value)}
              />
            </div>
          </div>

          <div className="df-table-wrap">
            <table className="df-table df-table-light">
              <thead>
                <tr>
                  <th style={{ minWidth: 250 }}>الصنف (الرصيد المتاح) / التشغيلة</th>
                  <th className="df-text-center" style={{ width: 125 }}>الكمية المرتجعة</th>
                  <th className="df-text-center" style={{ width: 125 }}>سعر التكلفة</th>
                  <th className="df-text-left" style={{ width: 125 }}>الإجمالي</th>
                  <th className="df-text-center" style={{ width: 52 }} />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const product = products.find((p) => String(p.id) === String(row.product_id));
                  const available = product ? Number(product.stock_qty || 0) : 0;
                  const totalRequested = row.product_id
                    ? requestedQtyByProduct.get(String(row.product_id)) || 0
                    : 0;
                  const isOverStock = Boolean(product && totalRequested > available);
                  const activeBatches = row.product_id
                    ? batchesByProduct[String(row.product_id)] || []
                    : [];
                  const lineTotal = (Number(row.quantity) || 0) * (Number(row.unit_cost) || 0);

                  return (
                    <tr key={row.rowId}>
                      <td>
                        <select
                          className="df-select"
                          value={row.product_id}
                          onChange={(e) => onProductChange(row.rowId, e.target.value)}
                        >
                          <option value="">-- اختر الصنف --</option>
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} (متاح: {formatQty(p.stock_qty)} {p.unit || ''})
                            </option>
                          ))}
                        </select>

                        {product && (
                          <span className={`df-hint df-num ${isOverStock ? 'is-danger' : ''}`}>
                            المتاح: {formatQty(available)} {product.unit || ''}
                            {isOverStock
                              ? ` — تجاوز الرصيد (المطلوب: ${formatQty(totalRequested)})`
                              : ''}
                          </span>
                        )}

                        {activeBatches.length > 0 && (
                          <select
                            className="df-select"
                            style={{ marginTop: 6, fontSize: 11.5 }}
                            value={row.batch_id}
                            onChange={(e) => onUpdateRow(row.rowId, 'batch_id', e.target.value)}
                          >
                            <option value="">
                              تشغيلة تلقائية (الأقرب انتهاءً / الأقدم شراءً)
                            </option>
                            {activeBatches.map((batch) => (
                              <option key={batch.id} value={batch.id}>
                                تشغيلة #{batch.id} — متاح: {formatQty(batch.remaining_qty)} | صلاحية:{' '}
                                {batch.expiry_date ? formatDateOnly(batch.expiry_date) : 'بدون'}
                              </option>
                            ))}
                          </select>
                        )}
                      </td>

                      <td className="df-text-center">
                        <input
                          type="number"
                          step="any"
                          min="0.001"
                          className="df-input df-num df-text-center"
                          value={row.quantity}
                          onChange={(e) => onUpdateRow(row.rowId, 'quantity', e.target.value)}
                        />
                      </td>

                      <td className="df-text-center">
                        <input
                          type="number"
                          step="any"
                          min="0"
                          placeholder="0.00"
                          className="df-input df-num df-text-center"
                          value={row.unit_cost}
                          onChange={(e) => onUpdateRow(row.rowId, 'unit_cost', e.target.value)}
                        />
                      </td>

                      <td className="df-text-left df-num" style={{ fontWeight: 800, color: '#1b2a4a' }}>
                        {formatMoney(lineTotal, currency)}
                      </td>

                      <td className="df-text-center">
                        {rows.length > 1 && (
                          <button
                            type="button"
                            className="df-btn df-btn-soft-danger df-btn-sm"
                            onClick={() => onRemoveRow(row.rowId)}
                            title="حذف الصف"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="df-pret-footer">
            <button type="button" className="df-btn df-btn-soft-primary" onClick={onAddRow}>
              <Plus size={15} /> إضافة صنف آخر
            </button>

            <div className="df-pret-total-box">
              <div className="df-num">
                <span style={{ fontSize: 12, color: '#64748b', marginLeft: 6 }}>الإجمالي:</span>
                <span className="df-pret-total-val">
                  {formatMoney(totalReturnValue, currency)}
                </span>
              </div>

              <button type="submit" className="df-btn df-btn-danger" disabled={submitting}>
                {submitting ? (
                  <>
                    <RefreshCw size={15} className="df-spin" /> جاري الاعتماد...
                  </>
                ) : (
                  <>
                    <RotateCcw size={15} /> اعتماد المرتجع والخصم من المخزون
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </section>
  );
}

/* --------------------------------------------------------------------------
   4. مكوّن سجل مرتجعات المشتريات
   -------------------------------------------------------------------------- */
function ReturnsHistoryPanel({
  returnsList,
  searchQuery,
  onSearchChange,
  loading,
  currency,
  onPrint,
}) {
  return (
    <section className="df-panel">
      <div className="df-panel-header">
        <h3 className="df-panel-title">
          <Package size={16} color="#38bdf8" />
          سجل مرتجعات المشتريات ({returnsList.length})
        </h3>

        <div className="df-input-wrap df-pret-search">
          <span className="df-input-icon">
            <Search size={14} />
          </span>
          <input
            type="text"
            className="df-input df-input-with-icon"
            style={{ paddingTop: 5, paddingBottom: 5, fontSize: 12 }}
            placeholder="بحث برقم الإشعار، المورد، أو الصنف..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
          />
        </div>
      </div>

      <div className="df-panel-body">
        <div className="df-table-wrap">
          <table className="df-table df-table-light">
            <thead>
              <tr>
                <th>رقم الإشعار</th>
                <th>التاريخ</th>
                <th>المورد</th>
                <th>الأصناف</th>
                <th className="df-text-center">القيمة</th>
                <th>السبب</th>
                <th>بواسطة</th>
                <th className="df-text-center">طباعة</th>
              </tr>
            </thead>
            <tbody>
              {loading && returnsList.length === 0 ? (
                <tr>
                  <td colSpan="8" className="df-empty">
                    <RefreshCw size={18} color="#0b74de" className="df-spin" />
                    <span>جاري تحميل سجل المرتجعات...</span>
                  </td>
                </tr>
              ) : returnsList.length === 0 ? (
                <tr>
                  <td colSpan="8" className="df-empty">
                    {searchQuery.trim()
                      ? 'لا توجد نتائج مطابقة للبحث.'
                      : 'لا توجد مرتجعات مشتريات مسجلة بعد.'}
                  </td>
                </tr>
              ) : (
                returnsList.map((ret) => (
                  <tr key={ret.id}>
                    <td className="df-mono" style={{ fontWeight: 700, color: '#1b2a4a' }}>
                      {ret.return_number}
                    </td>
                    <td style={{ color: '#64748b' }}>{formatDateTime(ret.created_at)}</td>
                    <td>
                      <strong>{ret.supplier_name || '—'}</strong>
                    </td>
                    <td>
                      {(ret.items || []).length === 0
                        ? '—'
                        : ret.items.map((item, idx) => (
                            <div key={idx} className="df-pret-item-line df-num">
                              • {item.product_name} (×{formatQty(item.quantity)})
                            </div>
                          ))}
                    </td>
                    <td className="df-text-center df-num">
                      <strong style={{ color: '#dc2626' }}>
                        {formatMoney(ret.total_amount, currency)}
                      </strong>
                    </td>
                    <td>{ret.reason || '—'}</td>
                    <td>{ret.user_name || '—'}</td>
                    <td className="df-text-center">
                      <button
                        type="button"
                        className="df-btn df-btn-sm"
                        onClick={() => onPrint(ret)}
                        title="طباعة إشعار المرتجع"
                      >
                        <Printer size={13} />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

/* --------------------------------------------------------------------------
   5. المكوّن الرئيسي: صفحة مرتجعات المشتريات للموردين
   -------------------------------------------------------------------------- */
export default function PurchaseReturnsPage() {
  const [returnsList, setReturnsList] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [batchesByProduct, setBatchesByProduct] = useState({});
  const [companyInfo, setCompanyInfo] = useState(null);

  const [supplierId, setSupplierId] = useState('');
  const [reason, setReason] = useState('');
  const [rows, setRows] = useState(() => [createEmptyRow()]);

  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const { alert, showAlert, clearAlert } = useAlert({ autoClearMs: 5000, scrollOnError: true });
  const currency = companyInfo?.currency || 'ج.م';

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [returnsData, suppliersData, productsData] = await Promise.all([
        api.get('/purchase-returns'),
        api.get('/purchases/suppliers'),
        api.get('/inventory/products', { params: { status: 'active' } }),
      ]);

      setReturnsList(Array.isArray(returnsData) ? returnsData : []);
      setSuppliers(Array.isArray(suppliersData) ? suppliersData : []);
      setProducts(Array.isArray(productsData) ? productsData : []);
    } catch (err) {
      if (err.status !== 401) {
        showAlert('error', err.message || 'تعذر تحميل بيانات مرتجعات المشتريات.');
      }
    } finally {
      setLoading(false);
    }
  }, [showAlert]);

  useEffect(() => {
    loadData();
    // جلب بيانات الشركة بصمت لعرض الاسم والعملة في إشعار المرتجع المطبوع
    api
      .get('/company', { skipAuthRedirect: true })
      .then((data) => {
        if (data && typeof data === 'object') setCompanyInfo(data);
      })
      .catch(() => {});
  }, [loadData]);

  // جلب التشغيلات النشطة عند اختيار صنف لديه أكثر من تشغيلة (اختياري للخصم من تشغيلة بعينها)
  const loadBatchesForProduct = useCallback(
    async (productId) => {
      const key = String(productId);
      if (!productId || batchesByProduct[key]) return;
      try {
        const data = await api.get(`/inventory/products/${productId}/batches`);
        const active = Array.isArray(data) ? data.filter((b) => Number(b.remaining_qty) > 0) : [];
        setBatchesByProduct((prev) => ({ ...prev, [key]: active }));
      } catch {
        // عند تعذر الجلب يظل الخصم التلقائي (FEFO -> FIFO) متاحاً دون تعطيل المستخدم
      }
    },
    [batchesByProduct]
  );

  const handleProductChange = (rowId, productId) => {
    const product = products.find((p) => String(p.id) === String(productId));
    setRows((prev) =>
      prev.map((row) =>
        row.rowId === rowId
          ? {
              ...row,
              product_id: productId,
              batch_id: '',
              unit_cost: product ? String(product.cost_price ?? 0) : '',
            }
          : row
      )
    );
    if (productId) loadBatchesForProduct(productId);
  };

  const updateRow = (rowId, field, value) => {
    setRows((prev) => prev.map((row) => (row.rowId === rowId ? { ...row, [field]: value } : row)));
  };

  const addRow = () => setRows((prev) => [...prev, createEmptyRow()]);

  const removeRow = (rowId) => {
    setRows((prev) => (prev.length > 1 ? prev.filter((row) => row.rowId !== rowId) : prev));
  };

  // حسابات الكمية المطلوبة والإجمالي
  const requestedQtyByProduct = useMemo(() => {
    const map = new Map();
    rows.forEach((row) => {
      if (!row.product_id) return;
      const qty = Number(row.quantity);
      if (!Number.isFinite(qty) || qty <= 0) return;
      const key = String(row.product_id);
      map.set(key, Number(((map.get(key) || 0) + qty).toFixed(3)));
    });
    return map;
  }, [rows]);

  const totalReturnValue = useMemo(
    () =>
      rows.reduce((sum, row) => {
        const qty = Number(row.quantity);
        const cost = Number(row.unit_cost);
        if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(cost) || cost < 0) return sum;
        return sum + qty * cost;
      }, 0),
    [rows]
  );

  // التحقق وحفظ المرتجع
  const handleSubmit = async (e) => {
    e.preventDefault();
    clearAlert();

    if (!supplierId) {
      return showAlert('error', 'يرجى اختيار المورد أولاً.');
    }

    const filledRows = rows.filter((row) => row.product_id);
    if (filledRows.length === 0) {
      return showAlert('error', 'يرجى اختيار صنف واحد على الأقل للمرتجع.');
    }

    const payloadItems = [];
    const requestedByBatch = new Map();

    for (const row of filledRows) {
      const qty = Number(row.quantity);
      const product = products.find((p) => String(p.id) === String(row.product_id));
      const prodName = product?.name || `#${row.product_id}`;

      if (!Number.isFinite(qty) || qty <= 0) {
        return showAlert('error', `يرجى إدخال كمية صحيحة أكبر من صفر للصنف "${prodName}".`);
      }

      if (product) {
        const totalForProduct = requestedQtyByProduct.get(String(row.product_id)) || 0;
        const available = Number(product.stock_qty || 0);
        if (totalForProduct > available) {
          return showAlert(
            'error',
            `إجمالي الكمية المطلوبة من "${prodName}" (${formatQty(totalForProduct)}) أكبر من المتاح بالمخزون (${formatQty(available)}).`
          );
        }
      }

      if (row.batch_id) {
        const batchKey = String(row.batch_id);
        const nextBatchQty = Number(((requestedByBatch.get(batchKey) || 0) + qty).toFixed(3));
        requestedByBatch.set(batchKey, nextBatchQty);
        const batchObj = (batchesByProduct[String(row.product_id)] || []).find(
          (b) => String(b.id) === batchKey
        );
        if (batchObj && nextBatchQty > Number(batchObj.remaining_qty || 0)) {
          return showAlert(
            'error',
            `الكمية المطلوبة من التشغيلة #${row.batch_id} للصنف "${prodName}" أكبر من المتاح فيها (${formatQty(batchObj.remaining_qty)}).`
          );
        }
      }

      let unitCostPayload;
      if (row.unit_cost !== '' && row.unit_cost !== null && row.unit_cost !== undefined) {
        const parsedCost = Number(row.unit_cost);
        if (!Number.isFinite(parsedCost) || parsedCost < 0) {
          return showAlert('error', `سعر التكلفة للصنف "${prodName}" غير صالح.`);
        }
        unitCostPayload = parsedCost;
      }

      payloadItems.push({
        product_id: Number(row.product_id),
        quantity: qty,
        ...(row.batch_id ? { batch_id: Number(row.batch_id) } : {}),
        ...(unitCostPayload === undefined ? {} : { unit_cost: unitCostPayload }),
      });
    }

    setSubmitting(true);
    try {
      const data = await api.post('/purchase-returns', {
        supplier_id: Number(supplierId),
        reason: reason.trim(),
        items: payloadItems,
      });

      showAlert('success', data?.message || 'تم تسجيل مرتجع المشتريات وخصمه من المخزون بنجاح.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setSupplierId('');
      setReason('');
      setRows([createEmptyRow()]);
      setBatchesByProduct({});
      await loadData();
    } catch (err) {
      if (err.status !== 401) {
        showAlert('error', err.message || 'فشل تسجيل مرتجع المشتريات.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  // طباعة إشعار المرتجع بصمت عبر iframe مخفي
  const handlePrintNotice = async (ret) => {
    try {
      await printHtmlSilently(buildReturnNoticeHtml(ret, companyInfo));
      showAlert('success', `تم إرسال إشعار المرتجع ${ret.return_number} للطباعة.`);
    } catch (err) {
      showAlert('error', err.message || 'تعذر طباعة إشعار المرتجع.');
    }
  };

  // تصفية السجل وإحصاءاته
  const filteredReturns = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return returnsList;
    return returnsList.filter((ret) => {
      const inItems = (ret.items || []).some((it) =>
        String(it.product_name || '').toLowerCase().includes(query)
      );
      return (
        String(ret.return_number || '').toLowerCase().includes(query) ||
        String(ret.supplier_name || '').toLowerCase().includes(query) ||
        String(ret.reason || '').toLowerCase().includes(query) ||
        String(ret.user_name || '').toLowerCase().includes(query) ||
        inItems
      );
    });
  }, [returnsList, searchQuery]);

  const totalHistoryAmount = useMemo(
    () => returnsList.reduce((sum, ret) => sum + Number(ret.total_amount || 0), 0),
    [returnsList]
  );

  const totalHistoryUnits = useMemo(
    () =>
      returnsList.reduce(
        (sum, ret) => sum + (ret.items || []).reduce((s, it) => s + Number(it.quantity || 0), 0),
        0
      ),
    [returnsList]
  );

  return (
    <div className="df-page">
      <style>{PRET_STYLES}</style>

      {/* الشريط العلوي */}
      <PageHeader
        title="مرتجعات المشتريات للموردين"
        subtitle="إرجاع الأصناف التالفة أو قريبة الصلاحية أو الفائضة للمورد مع خصم تلقائي من المخزون والتشغيلات (FEFO ← FIFO)"
        icon={<RotateCcw size={20} color="#fca5a5" />}
        actions={
          <button type="button" className="df-btn" onClick={loadData} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'df-spin' : ''} /> تحديث البيانات
          </button>
        }
      />

      {/* ملخص إحصائي سريع */}
      <div className="df-stats-grid">
        <StatCard label="إجمالي إشعارات المرتجع المسجلة" value={returnsList.length} tone="navy" />
        <StatCard
          label="إجمالي قيمة المرتجعات"
          value={formatMoney(totalHistoryAmount, currency)}
          tone="danger"
        />
        <StatCard label="إجمالي الوحدات المرتجعة" value={formatQty(totalHistoryUnits)} />
      </div>

      {/* شريط التنبيهات */}
      <AlertBanner type={alert.type} text={alert.text} onClose={clearAlert} />

      {/* نموذج إنشاء مرتجع */}
      <ReturnFormPanel
        suppliers={suppliers}
        products={products}
        batchesByProduct={batchesByProduct}
        supplierId={supplierId}
        onSupplierChange={setSupplierId}
        reason={reason}
        onReasonChange={setReason}
        rows={rows}
        requestedQtyByProduct={requestedQtyByProduct}
        totalReturnValue={totalReturnValue}
        currency={currency}
        submitting={submitting}
        onProductChange={handleProductChange}
        onUpdateRow={updateRow}
        onAddRow={addRow}
        onRemoveRow={removeRow}
        onSubmit={handleSubmit}
      />

      {/* سجل المرتجعات السابقة */}
      <ReturnsHistoryPanel
        returnsList={filteredReturns}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        loading={loading}
        currency={currency}
        onPrint={handlePrintNotice}
      />
    </div>
  );
}
