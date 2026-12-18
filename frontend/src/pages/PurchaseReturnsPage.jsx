import { useEffect, useState, useCallback } from 'react';
import {
  RotateCcw,
  Plus,
  Trash2,
  RefreshCw,
  Check,
  ShieldAlert,
  X,
  Search,
  Building2,
  Package,
  FileText,
  Printer,
} from 'lucide-react';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const getAuthToken = (propToken) =>
  propToken || localStorage.getItem('token') || localStorage.getItem('accessToken') || '';

const formatMoney = (value) => Number(value || 0).toFixed(2);

const formatDateTime = (value) => {
  if (!value) return '-';
  try {
    return new Date(value).toLocaleString('ar-EG');
  } catch {
    return String(value);
  }
};

const escapeHtml = (str) =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const createEmptyRow = () => ({
  rowId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  product_id: '',
  quantity: '1',
  unit_cost: '',
});

const DAFTRA_PRET_STYLES = `
.df-pret-root, .df-pret-root *, .df-pret-root *::before, .df-pret-root *::after {
  box-sizing: border-box;
}
.df-pret-root {
  direction: rtl;
  font-family: 'Cairo', 'Segoe UI', Tahoma, Arial, sans-serif;
  background: #eef2f6;
  color: #1e293b;
  padding: 12px;
  font-size: 13px;
  line-height: 1.45;
  border-radius: 6px;
}
.df-pret-num {
  font-variant-numeric: tabular-nums;
}

/* الشريط العلوي */
.df-pret-topbar {
  background: #ffffff;
  border: 1px solid #dce3ec;
  border-top: 3px solid #dc2626;
  border-radius: 8px;
  padding: 10px 14px;
  margin-bottom: 12px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.05);
}
.df-pret-brand {
  display: flex;
  align-items: center;
  gap: 10px;
}
.df-pret-brand-icon {
  width: 40px;
  height: 40px;
  border-radius: 8px;
  background: #1b2a4a;
  color: #fca5a5;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.df-pret-title {
  margin: 0;
  font-size: 16px;
  font-weight: 800;
  color: #1b2a4a;
}
.df-pret-subtitle {
  font-size: 11.5px;
  color: #64748b;
  margin-top: 1px;
}

/* بطاقات الإحصاءات */
.df-pret-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 10px;
  margin-bottom: 12px;
}
.df-pret-stat-card {
  background: #ffffff;
  border: 1px solid #dce3ec;
  border-right: 4px solid #0b74de;
  border-radius: 7px;
  padding: 10px 14px;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
}
.df-pret-stat-card.is-danger { border-right-color: #dc2626; }
.df-pret-stat-card.is-navy { border-right-color: #1b2a4a; }
.df-pret-stat-label {
  font-size: 11.5px;
  color: #64748b;
  font-weight: 600;
}
.df-pret-stat-val {
  font-size: 20px;
  font-weight: 800;
  color: #1b2a4a;
  margin-top: 2px;
}
.df-pret-stat-card.is-danger .df-pret-stat-val { color: #dc2626; }

/* التنبيهات */
.df-pret-alert {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 14px;
  margin-bottom: 12px;
  border-radius: 6px;
  border: 1px solid transparent;
  font-size: 12.5px;
  font-weight: 700;
}
.df-pret-alert-success { background: #e8f8ee; border-color: #b8e6c9; color: #15803d; }
.df-pret-alert-error { background: #fef2f2; border-color: #fecaca; color: #b91c1c; }
.df-pret-alert-close {
  background: transparent;
  border: 0;
  color: inherit;
  cursor: pointer;
  display: inline-flex;
  padding: 2px;
}

/* اللوحات */
.df-pret-panel {
  background: #ffffff;
  border: 1px solid #dce3ec;
  border-radius: 8px;
  overflow: hidden;
  margin-bottom: 12px;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.05);
}
.df-pret-panel-header {
  background: #1b2a4a;
  color: #ffffff;
  padding: 10px 14px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.df-pret-panel-title {
  margin: 0;
  font-size: 13.5px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  gap: 7px;
}
.df-pret-panel-body {
  padding: 14px;
}

/* النموذج */
.df-pret-form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 12px;
  margin-bottom: 14px;
}
.df-pret-label {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-bottom: 5px;
  font-size: 12px;
  font-weight: 700;
  color: #334155;
}
.df-pret-input, .df-pret-select {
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
.df-pret-input:focus, .df-pret-select:focus {
  border-color: #0b74de;
  box-shadow: 0 0 0 3px rgba(11, 116, 222, 0.12);
}
.df-pret-input-wrap {
  position: relative;
  width: 280px;
  max-width: 100%;
}
.df-pret-input-icon {
  position: absolute;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
  color: #94a3b8;
  pointer-events: none;
  display: flex;
}
.df-pret-input-with-icon {
  padding-right: 32px;
}

/* الأزرار */
.df-pret-btn {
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
.df-pret-btn:hover:not(:disabled) {
  background: #f8fafc;
  border-color: #cbd5e1;
}
.df-pret-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.df-pret-btn-soft-primary {
  background: #eaf4ff;
  border-color: #bfdbfe;
  color: #0b74de;
}
.df-pret-btn-soft-primary:hover:not(:disabled) {
  background: #dbeafe;
}
.df-pret-btn-danger {
  background: #dc2626;
  border-color: #dc2626;
  color: #ffffff;
}
.df-pret-btn-danger:hover:not(:disabled) {
  background: #b91c1c;
  border-color: #b91c1c;
}
.df-pret-btn-soft-danger {
  background: #fef2f2;
  border-color: #fecaca;
  color: #b91c1c;
}
.df-pret-btn-soft-danger:hover:not(:disabled) {
  background: #fee2e2;
}
.df-pret-btn-sm {
  padding: 4px 8px;
  font-size: 11px;
}

/* الجداول */
.df-pret-table-wrap {
  border: 1px solid #dce3ec;
  border-radius: 6px;
  overflow-x: auto;
}
.df-pret-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
  text-align: right;
}
.df-pret-table thead th {
  background: #f4f7fb;
  color: #334155;
  font-weight: 700;
  padding: 8px 10px;
  border-bottom: 1px solid #dce3ec;
  white-space: nowrap;
}
.df-pret-table tbody td {
  padding: 7px 10px;
  border-bottom: 1px solid #edf2f7;
  vertical-align: middle;
}
.df-pret-table tbody tr:hover {
  background: #f8fbff;
}
.df-pret-text-center { text-align: center !important; }
.df-pret-text-left { text-align: left !important; }
.df-pret-stock-hint {
  display: inline-block;
  margin-top: 3px;
  font-size: 11px;
  font-weight: 700;
  color: #475569;
}
.df-pret-stock-hint.is-over {
  color: #dc2626;
}

/* تذييل نموذج الإضافة */
.df-pret-form-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid #edf2f7;
}
.df-pret-total-box {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}
.df-pret-total-val {
  font-size: 18px;
  font-weight: 800;
  color: #dc2626;
}

.df-pret-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  background: #f1f5f9;
  color: #334155;
  border: 1px solid #dce3ec;
  white-space: nowrap;
}
.df-pret-badge-danger {
  background: #fef2f2;
  color: #b91c1c;
  border-color: #fecaca;
}
.df-pret-item-pill {
  font-size: 11.5px;
  color: #334155;
  line-height: 1.55;
}
.df-pret-empty {
  padding: 26px 14px;
  text-align: center;
  color: #64748b;
}
.df-pret-spin {
  animation: dfPretSpin 0.9s linear infinite;
}
@keyframes dfPretSpin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
`;

export default function PurchaseReturnsPage({ token: propToken }) {
  const [returnsList, setReturnsList] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);

  const [supplierId, setSupplierId] = useState('');
  const [reason, setReason] = useState('');
  const [rows, setRows] = useState(() => [createEmptyRow()]);

  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  const getHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${getAuthToken(propToken)}`,
    }),
    [propToken]
  );

  const showMessage = useCallback((type, text) => {
    setMessage({ type, text });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const headers = getHeaders();
      const [rRes, sRes, pRes] = await Promise.all([
        fetch(`${API_URL}/purchase-returns`, { headers }),
        fetch(`${API_URL}/purchases/suppliers`, { headers }),
        fetch(`${API_URL}/inventory/products?status=active`, { headers }),
      ]);

      if (rRes.status === 401 || sRes.status === 401 || pRes.status === 401) {
        showMessage('error', 'انتهت جلسة تسجيل الدخول، يرجى تسجيل الدخول مرة أخرى.');
        return;
      }

      if (rRes.ok) {
        const rData = await rRes.json().catch(() => []);
        setReturnsList(Array.isArray(rData) ? rData : []);
      } else {
        const errData = await rRes.json().catch(() => ({}));
        showMessage('error', errData.message || 'تعذر تحميل سجل مرتجعات المشتريات');
      }

      if (sRes.ok) {
        const sData = await sRes.json().catch(() => []);
        setSuppliers(Array.isArray(sData) ? sData : []);
      }

      if (pRes.ok) {
        const pData = await pRes.json().catch(() => []);
        setProducts(Array.isArray(pData) ? pData : []);
      }
    } catch {
      showMessage('error', 'تعذر الاتصال بالسيرفر، تأكد من تشغيل الـ Backend.');
    } finally {
      setLoading(false);
    }
  }, [getHeaders, showMessage]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleProductChange = (rowId, productId) => {
    const prod = products.find((p) => String(p.id) === String(productId));
    setRows((prev) =>
      prev.map((r) =>
        r.rowId === rowId
          ? {
              ...r,
              product_id: productId,
              unit_cost: prod ? String(prod.cost_price ?? 0) : '',
            }
          : r
      )
    );
  };

  const updateRow = (rowId, field, value) => {
    setRows((prev) =>
      prev.map((r) => (r.rowId === rowId ? { ...r, [field]: value } : r))
    );
  };

  const addRow = () => setRows((prev) => [...prev, createEmptyRow()]);

  const removeRow = (rowId) =>
    setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.rowId !== rowId) : prev));

  // حساب مجموع الكمية المطلوبة لكل صنف (حتى لو تكرر الصنف في أكثر من صف)
  const requestedQtyByProduct = rows.reduce((acc, r) => {
    if (!r.product_id) return acc;
    const qty = Number(r.quantity);
    if (!Number.isFinite(qty) || qty <= 0) return acc;
    const key = String(r.product_id);
    acc[key] = Number(((acc[key] || 0) + qty).toFixed(3));
    return acc;
  }, {});

  const totalReturnValue = rows.reduce((sum, r) => {
    const qty = Number(r.quantity);
    const cost = Number(r.unit_cost);
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(cost) || cost < 0) {
      return sum;
    }
    return sum + qty * cost;
  }, 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage({ type: '', text: '' });

    if (!supplierId) {
      showMessage('error', 'يرجى اختيار المورد أولاً.');
      return;
    }

    const filledRows = rows.filter((r) => r.product_id);
    if (filledRows.length === 0) {
      showMessage('error', 'يرجى اختيار صنف واحد على الأقل للمرتجع.');
      return;
    }

    const payloadItems = [];
    for (const r of filledRows) {
      const qty = Number(r.quantity);
      const prod = products.find((p) => String(p.id) === String(r.product_id));
      const prodName = prod?.name || `#${r.product_id}`;

      if (!Number.isFinite(qty) || qty <= 0) {
        showMessage('error', `يرجى إدخال كمية صحيحة أكبر من صفر للصنف "${prodName}".`);
        return;
      }

      if (prod) {
        const totalForProduct = requestedQtyByProduct[String(r.product_id)] || 0;
        const available = Number(prod.stock_qty || 0);
        if (totalForProduct > available) {
          showMessage(
            'error',
            `إجمالي الكمية المطلوبة من "${prodName}" (${totalForProduct}) أكبر من المتاح بالمخزون (${available}).`
          );
          return;
        }
      }

      let unitCostToSend = '';
      if (r.unit_cost !== '' && r.unit_cost !== null && r.unit_cost !== undefined) {
        const parsedCost = Number(r.unit_cost);
        if (!Number.isFinite(parsedCost) || parsedCost < 0) {
          showMessage('error', `سعر التكلفة للصنف "${prodName}" غير صالح.`);
          return;
        }
        unitCostToSend = parsedCost;
      }

      payloadItems.push({
        product_id: Number(r.product_id),
        quantity: qty,
        ...(unitCostToSend === '' ? {} : { unit_cost: unitCostToSend }),
      });
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${API_URL}/purchase-returns`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          supplier_id: Number(supplierId),
          reason: reason.trim(),
          items: payloadItems,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 401) {
        showMessage('error', 'انتهت جلسة تسجيل الدخول، يرجى تسجيل الدخول مرة أخرى.');
        return;
      }
      if (!res.ok) {
        console.error('PURCHASE RETURN FAILED:', res.status, data);
        showMessage('error', data.message || 'فشل تسجيل مرتجع المشتريات.');
        return;
      }

      showMessage('success', data.message || 'تم تسجيل مرتجع المشتريات وخصمه من المخزون بنجاح.');
      setSupplierId('');
      setReason('');
      setRows([createEmptyRow()]);
      await loadData();
    } catch (err) {
      console.error('PURCHASE RETURN ERROR:', err);
      showMessage('error', 'تعذر الاتصال بالسيرفر أثناء حفظ المرتجع.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePrintNotice = (ret) => {
    const printWin = window.open('', '_blank', 'width=720,height=640');
    if (!printWin) {
      showMessage('error', 'يرجى السماح بالنوافذ المنبثقة (Pop-ups) لطباعة إشعار المرتجع.');
      return;
    }

    const rowsHtml = (ret.items || [])
      .map(
        (it) => `
        <tr>
          <td>${escapeHtml(it.product_name)}</td>
          <td style="text-align:center;">${escapeHtml(it.quantity)}</td>
          <td style="text-align:center;">${formatMoney(it.unit_cost)}</td>
          <td style="text-align:left;font-weight:bold;">${formatMoney(it.subtotal)}</td>
        </tr>`
      )
      .join('');

    printWin.document.write(`
      <!doctype html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="utf-8" />
        <title>إشعار مرتجع مشتريات ${escapeHtml(ret.return_number)}</title>
        <style>
          body { font-family: 'Cairo', Arial, sans-serif; padding: 24px; color: #1e293b; font-size: 13px; }
          h2 { margin: 0 0 4px; color: #1b2a4a; }
          .meta { display: flex; flex-wrap: wrap; gap: 20px; margin: 14px 0; padding: 10px 14px; background: #f8fafc; border: 1px solid #dce3ec; border-radius: 6px; }
          table { width: 100%; border-collapse: collapse; margin-top: 12px; }
          th { background: #1b2a4a; color: #fff; padding: 8px 10px; text-align: right; }
          td { border-bottom: 1px solid #e2e8f0; padding: 8px 10px; }
          .total { margin-top: 16px; text-align: left; font-size: 16px; font-weight: bold; color: #dc2626; }
        </style>
      </head>
      <body>
        <h2>إشعار مرتجع مشتريات لمورد</h2>
        <p style="margin:0;color:#64748b;">هيلثي دمنهور — نظام ERP المتكامل</p>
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
        <div class="total">إجمالي قيمة المرتجع: ${formatMoney(ret.total_amount)} ج.م</div>
        <script>window.onload = function() { window.print(); window.close(); };</script>
      </body>
      </html>
    `);
    printWin.document.close();
  };

  // تصفية السجل
  const filteredReturns = returnsList.filter((r) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const inItems = (r.items || []).some((it) =>
      String(it.product_name || '').toLowerCase().includes(q)
    );
    return (
      String(r.return_number || '').toLowerCase().includes(q) ||
      String(r.supplier_name || '').toLowerCase().includes(q) ||
      String(r.reason || '').toLowerCase().includes(q) ||
      String(r.user_name || '').toLowerCase().includes(q) ||
      inItems
    );
  });

  const totalHistoryAmount = returnsList.reduce(
    (sum, r) => sum + Number(r.total_amount || 0),
    0
  );
  const totalHistoryUnits = returnsList.reduce(
    (sum, r) =>
      sum +
      (r.items || []).reduce((s, it) => s + Number(it.quantity || 0), 0),
    0
  );

  return (
    <div className="df-pret-root">
      <style>{DAFTRA_PRET_STYLES}</style>

      {/* الشريط العلوي */}
      <div className="df-pret-topbar">
        <div className="df-pret-brand">
          <div className="df-pret-brand-icon">
            <RotateCcw size={20} />
          </div>
          <div>
            <h2 className="df-pret-title">مرتجعات المشتريات للموردين</h2>
            <div className="df-pret-subtitle">
              إرجاع الأصناف التالفة أو قريبة الصلاحية أو الفائضة للمورد مع خصم تلقائي من المخزون وكارت الصنف
            </div>
          </div>
        </div>
        <button type="button" className="df-pret-btn" onClick={loadData} disabled={loading}>
          <RefreshCw size={15} className={loading ? 'df-pret-spin' : ''} />
          تحديث البيانات
        </button>
      </div>

      {/* ملخص إحصائي سريع */}
      <div className="df-pret-stats">
        <div className="df-pret-stat-card is-navy">
          <div className="df-pret-stat-label">إجمالي إشعارات المرتجع المسجلة</div>
          <div className="df-pret-stat-val df-pret-num">{returnsList.length}</div>
        </div>
        <div className="df-pret-stat-card is-danger">
          <div className="df-pret-stat-label">إجمالي قيمة المرتجعات</div>
          <div className="df-pret-stat-val df-pret-num">{formatMoney(totalHistoryAmount)} ج.م</div>
        </div>
        <div className="df-pret-stat-card">
          <div className="df-pret-stat-label">إجمالي الوحدات المرتجعة</div>
          <div className="df-pret-stat-val df-pret-num">{Number(totalHistoryUnits.toFixed(2))}</div>
        </div>
      </div>

      {/* التنبيهات */}
      {message.text && (
        <div
          className={`df-pret-alert ${
            message.type === 'error' ? 'df-pret-alert-error' : 'df-pret-alert-success'
          }`}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            {message.type === 'error' ? <ShieldAlert size={16} /> : <Check size={16} />}
            {message.text}
          </span>
          <button
            type="button"
            className="df-pret-alert-close"
            onClick={() => setMessage({ type: '', text: '' })}
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* نموذج إنشاء مرتجع مشتريات */}
      <div className="df-pret-panel">
        <div className="df-pret-panel-header">
          <h3 className="df-pret-panel-title">
            <Plus size={16} color="#fca5a5" />
            تسجيل إشعار مرتجع لمورد
          </h3>
          <span className="df-pret-badge df-pret-badge-danger">يخصم من المخزون فوراً</span>
        </div>

        <div className="df-pret-panel-body">
          <form onSubmit={handleSubmit} noValidate>
            <div className="df-pret-form-grid">
              <div>
                <label className="df-pret-label">
                  <Building2 size={14} color="#0b74de" />
                  المورد *
                </label>
                <select
                  className="df-pret-select"
                  value={supplierId}
                  onChange={(e) => setSupplierId(e.target.value)}
                  required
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
                <label className="df-pret-label">
                  <FileText size={14} color="#0b74de" />
                  سبب المرتجع (اختياري)
                </label>
                <input
                  type="text"
                  className="df-pret-input"
                  placeholder="مثال: قرب انتهاء الصلاحية / تلف أثناء الشحن / فائض"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>
            </div>

            <div className="df-pret-table-wrap">
              <table className="df-pret-table">
                <thead>
                  <tr>
                    <th style={{ minWidth: 240 }}>الصنف (الرصيد المتاح)</th>
                    <th className="df-pret-text-center" style={{ width: 130 }}>الكمية المرتجعة</th>
                    <th className="df-pret-text-center" style={{ width: 130 }}>سعر التكلفة</th>
                    <th className="df-pret-text-left" style={{ width: 130 }}>الإجمالي</th>
                    <th className="df-pret-text-center" style={{ width: 52 }} />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const selectedProd = products.find(
                      (p) => String(p.id) === String(row.product_id)
                    );
                    const available = selectedProd ? Number(selectedProd.stock_qty || 0) : 0;
                    const totalRequested = row.product_id
                      ? requestedQtyByProduct[String(row.product_id)] || 0
                      : 0;
                    const isOverStock = Boolean(selectedProd && totalRequested > available);
                    const lineTotal =
                      (Number(row.quantity) || 0) * (Number(row.unit_cost) || 0);

                    return (
                      <tr key={row.rowId}>
                        <td>
                          <select
                            className="df-pret-select"
                            value={row.product_id}
                            onChange={(e) => handleProductChange(row.rowId, e.target.value)}
                            required
                          >
                            <option value="">-- اختر الصنف --</option>
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} (متاح: {Number(p.stock_qty)} {p.unit || ''})
                              </option>
                            ))}
                          </select>
                          {selectedProd && (
                            <span
                              className={`df-pret-stock-hint df-pret-num ${
                                isOverStock ? 'is-over' : ''
                              }`}
                            >
                              المتاح: {available} {selectedProd.unit || ''}
                              {isOverStock ? ` — تجاوز الرصيد (الإجمالي المطلوب: ${totalRequested})` : ''}
                            </span>
                          )}
                        </td>
                        <td className="df-pret-text-center">
                          <input
                            type="number"
                            step="any"
                            min="0.001"
                            className="df-pret-input df-pret-num df-pret-text-center"
                            value={row.quantity}
                            onChange={(e) => updateRow(row.rowId, 'quantity', e.target.value)}
                            required
                          />
                        </td>
                        <td className="df-pret-text-center">
                          <input
                            type="number"
                            step="any"
                            min="0.001"
                            placeholder="تكلفة الصنف"
                            className="df-pret-input df-pret-num df-pret-text-center"
                            value={row.unit_cost}
                            onChange={(e) => updateRow(row.rowId, 'unit_cost', e.target.value)}
                          />
                        </td>
                        <td
                          className="df-pret-text-left df-pret-num"
                          style={{ fontWeight: 800, color: '#1b2a4a' }}
                        >
                          {formatMoney(lineTotal)} ج.م
                        </td>
                        <td className="df-pret-text-center">
                          {rows.length > 1 && (
                            <button
                              type="button"
                              className="df-pret-btn df-pret-btn-soft-danger df-pret-btn-sm"
                              onClick={() => removeRow(row.rowId)}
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

            <div className="df-pret-form-footer">
              <button
                type="button"
                className="df-pret-btn df-pret-btn-soft-primary"
                onClick={addRow}
              >
                <Plus size={15} />
                إضافة صنف آخر
              </button>

              <div className="df-pret-total-box">
                <div className="df-pret-num">
                  <span style={{ fontSize: 12, color: '#64748b', marginLeft: 6 }}>
                    الإجمالي:
                  </span>
                  <span className="df-pret-total-val">{formatMoney(totalReturnValue)} ج.م</span>
                </div>
                <button
                  type="submit"
                  className="df-pret-btn df-pret-btn-danger"
                  disabled={submitting}
                >
                  {submitting ? (
                    <>
                      <RefreshCw size={15} className="df-pret-spin" />
                      جاري الاعتماد...
                    </>
                  ) : (
                    <>
                      <RotateCcw size={15} />
                      اعتماد المرتجع والخصم من المخزون
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>

      {/* سجل مرتجعات المشتريات */}
      <div className="df-pret-panel">
        <div className="df-pret-panel-header">
          <h3 className="df-pret-panel-title">
            <Package size={16} color="#38bdf8" />
            سجل مرتجعات المشتريات ({filteredReturns.length})
          </h3>
          <div className="df-pret-input-wrap">
            <span className="df-pret-input-icon">
              <Search size={14} />
            </span>
            <input
              type="text"
              className="df-pret-input df-pret-input-with-icon"
              style={{ paddingTop: 5, paddingBottom: 5, fontSize: 12 }}
              placeholder="بحث برقم الإشعار، المورد، أو الصنف..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="df-pret-panel-body">
          <div className="df-pret-table-wrap">
            <table className="df-pret-table">
              <thead>
                <tr>
                  <th>رقم الإشعار</th>
                  <th>التاريخ</th>
                  <th>المورد</th>
                  <th>الأصناف</th>
                  <th className="df-pret-text-center">القيمة</th>
                  <th>السبب</th>
                  <th>بواسطة</th>
                  <th className="df-pret-text-center">طباعة</th>
                </tr>
              </thead>
              <tbody>
                {loading && returnsList.length === 0 ? (
                  <tr>
                    <td colSpan="8" className="df-pret-empty">
                      <RefreshCw size={18} className="df-pret-spin" />
                      <div style={{ marginTop: 6 }}>جاري تحميل سجل المرتجعات...</div>
                    </td>
                  </tr>
                ) : filteredReturns.length === 0 ? (
                  <tr>
                    <td colSpan="8" className="df-pret-empty">
                      {searchQuery.trim()
                        ? 'لا توجد نتائج مطابقة للبحث.'
                        : 'لا توجد مرتجعات مشتريات مسجلة بعد.'}
                    </td>
                  </tr>
                ) : (
                  filteredReturns.map((r) => (
                    <tr key={r.id}>
                      <td style={{ fontFamily: 'monospace', fontWeight: 700, color: '#1b2a4a' }}>
                        {r.return_number}
                      </td>
                      <td style={{ color: '#64748b' }}>{formatDateTime(r.created_at)}</td>
                      <td>
                        <strong>{r.supplier_name || '—'}</strong>
                      </td>
                      <td>
                        {(r.items || []).length === 0 ? (
                          '—'
                        ) : (
                          (r.items || []).map((it, i) => (
                            <div key={i} className="df-pret-item-pill df-pret-num">
                              • {it.product_name} (×{Number(it.quantity)})
                            </div>
                          ))
                        )}
                      </td>
                      <td className="df-pret-text-center df-pret-num">
                        <strong style={{ color: '#dc2626' }}>
                          {formatMoney(r.total_amount)} ج.م
                        </strong>
                      </td>
                      <td>{r.reason || '—'}</td>
                      <td>{r.user_name || '—'}</td>
                      <td className="df-pret-text-center">
                        <button
                          type="button"
                          className="df-pret-btn df-pret-btn-sm"
                          onClick={() => handlePrintNotice(r)}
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
      </div>
    </div>
  );
}
