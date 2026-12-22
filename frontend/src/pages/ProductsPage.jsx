import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, Barcode, Calendar, Download, Edit, EyeOff, FileSpreadsheet,
  Globe, History, Layers, Package, Plus, Power, Printer, RefreshCw, Save,
  Search, SlidersHorizontal, Trash2, Upload, X,
} from 'lucide-react';
import { api } from '../api/client';
import { formatDateOnly, formatDateTime, formatMoney, formatQty, resolveAssetUrl } from '../utils/format';
import { getExpiryStatus, isValidDateString } from '../utils/expiry';
import { useAlert } from '../hooks/useAlert';
import { AlertBanner, ConfirmDialog, ExpiryBadge, Modal, PageHeader, StatCard } from '../components/ui';
import StockCardModal from '../components/StockCardModal';
import BarcodeModal from '../components/BarcodeModal';

const UNITS = ['قطعة', 'علبة', 'كيلو', 'جرام', 'لتر', 'كرتونة', 'باكت'];
const EMPTY_FORM = {
  name: '', barcode: '', category_ids: [], brand_id: '', supplier_id: '',
  unit: 'قطعة', cost_price: '', sale_price: '', discount_price: '',
  min_stock_alert: '5', description: '', show_online: true, image_url: '', expiry_date: '',
};
const EMPTY_ADJUST = { mode: 'add', quantity: '', reason: '', expiry_date: '', batch_code: '', batch_id: '' };
const EMPTY_IMPORT = { open: false, fileName: '', rows: [], summary: null, errors: [], loading: false, saving: false };
const generateBarcodeValue = () => '622' + String(Math.floor(1000000000 + Math.random() * 9000000000));

const PRODUCTS_STYLES = `
.df-prod-box { margin-top: 14px; padding: 12px 14px; border-radius: var(--df-radius-lg); border: 1px solid var(--df-border); background: #f8fafc; }
.df-prod-box.is-online { background: #f0f9ff; border-color: #bae6fd; }
.df-prod-box-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
.df-prod-cat-list { display: flex; flex-wrap: wrap; gap: 7px; }
.df-prod-cat-pill { padding: 5px 13px; border-radius: var(--df-radius-pill); font-family: inherit; font-size: 12px; font-weight: 700; cursor: pointer; border: 1px solid var(--df-border-strong); background: var(--df-bg-surface); color: #334155; }
.df-prod-cat-pill.active { background: var(--df-primary); border-color: var(--df-primary); color: #fff; }
.df-prod-inline-row { display: flex; gap: 6px; align-items: center; }
.df-prod-thumb { width: 44px; height: 44px; border-radius: var(--df-radius-md); object-fit: cover; border: 1px solid var(--df-border); display: block; }
.df-prod-thumb-empty { width: 44px; height: 44px; border-radius: var(--df-radius-md); background: #e2e8f0; color: var(--df-text-muted); display: flex; align-items: center; justify-content: center; }
.df-prod-filters { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.df-prod-check { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 700; color: #fff; cursor: pointer; padding: 4px 8px; border-radius: var(--df-radius-md); background: rgba(255,255,255,0.08); }
.df-prod-check input { width: 15px; height: 15px; cursor: pointer; }
.df-prod-actions { display: inline-flex; flex-wrap: wrap; gap: 4px; align-items: center; justify-content: center; }
.df-prod-batch-btn { margin-top: 3px; padding: 1px 7px; border-radius: var(--df-radius-pill); border: 1px solid var(--df-primary-border); background: var(--df-primary-soft); color: var(--df-primary); font-family: inherit; font-size: 10.5px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; }
.df-prod-old-price { text-decoration: line-through; color: var(--df-text-faint); font-size: 11px; margin-left: 5px; }
`;

function ProductFormPanel({
  editingId, hasActiveBatches, form, setForm, categories, brands, suppliers,
  uploading, saving, onImageUpload, onQuickAdd, onOpenBatches, onSubmit, onClose,
}) {
  const isEdit = Boolean(editingId);
  const accentColor = isEdit ? '#0b74de' : '#16a34a';
  const previewUrl = resolveAssetUrl(form.image_url);
  const toggleCategory = (catId) => setForm((p) => ({
    ...p,
    category_ids: p.category_ids.includes(catId) ? p.category_ids.filter((id) => id !== catId) : [...p.category_ids, catId],
  }));

  return (
    <section className="df-panel" style={{ borderTop: `3px solid ${accentColor}` }}>
      <div className="df-panel-header is-light">
        <h3 className="df-panel-title">
          {isEdit ? <Edit size={16} color={accentColor} /> : <Plus size={16} color={accentColor} />}
          {isEdit ? 'تعديل بيانات الصنف' : 'إضافة صنف جديد'}
        </h3>
        <button type="button" className="df-btn df-btn-sm" onClick={onClose}><X size={14} /> إغلاق النموذج</button>
      </div>
      <div className="df-panel-body">
        <form onSubmit={onSubmit} noValidate>
          <div className="df-form-grid">
            <div>
              <label className="df-label">اسم الصنف <span className="df-required">*</span></label>
              <input className="df-input" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="مثال: زبادي طبيعي 400 جم" />
            </div>
            <div>
              <label className="df-label">الباركود</label>
              <div className="df-prod-inline-row">
                <input className="df-input df-mono" value={form.barcode} onChange={(e) => setForm((p) => ({ ...p, barcode: e.target.value }))} />
                <button type="button" className="df-btn" onClick={() => setForm((p) => ({ ...p, barcode: generateBarcodeValue() }))}><Barcode size={16} /></button>
              </div>
            </div>
            <div>
              <label className="df-label">وحدة القياس</label>
              <select className="df-select" value={form.unit} onChange={(e) => setForm((p) => ({ ...p, unit: e.target.value }))}>
                {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>
            <div>
              <label className="df-label"><Calendar size={13} color="#0b74de" /> تاريخ الصلاحية</label>
              <input className="df-input df-num" type="date" disabled={isEdit && hasActiveBatches} value={form.expiry_date} onChange={(e) => setForm((p) => ({ ...p, expiry_date: e.target.value }))} />
              {isEdit && hasActiveBatches && (
                <button type="button" className="df-prod-batch-btn" onClick={onOpenBatches}><Layers size={11} /> إدارة التشغيلات</button>
              )}
            </div>
            <div>
              <label className="df-label">الماركة</label>
              <div className="df-prod-inline-row">
                <select className="df-select" value={form.brand_id} onChange={(e) => setForm((p) => ({ ...p, brand_id: e.target.value }))}>
                  <option value="">-- اختر الماركة --</option>
                  {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
                <button type="button" className="df-btn df-btn-primary" onClick={() => onQuickAdd('brand')}><Plus size={15} /></button>
              </div>
            </div>
            <div>
              <label className="df-label">المورد</label>
              <select className="df-select" value={form.supplier_id} onChange={(e) => setForm((p) => ({ ...p, supplier_id: e.target.value }))}>
                <option value="">-- اختر المورد --</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="df-label">سعر التكلفة</label>
              <input className="df-input df-num" type="number" step="any" min="0" value={form.cost_price} onChange={(e) => setForm((p) => ({ ...p, cost_price: e.target.value }))} />
            </div>
            <div>
              <label className="df-label">سعر البيع <span className="df-required">*</span></label>
              <input className="df-input df-num" type="number" step="any" min="0.01" value={form.sale_price} onChange={(e) => setForm((p) => ({ ...p, sale_price: e.target.value }))} />
            </div>
            <div>
              <label className="df-label">سعر العرض / الخصم</label>
              <input className="df-input df-num" type="number" step="any" min="0" value={form.discount_price} onChange={(e) => setForm((p) => ({ ...p, discount_price: e.target.value }))} />
            </div>
            <div>
              <label className="df-label">حد التنبيه للنقص</label>
              <input className="df-input df-num" type="number" step="any" min="0" value={form.min_stock_alert} onChange={(e) => setForm((p) => ({ ...p, min_stock_alert: e.target.value }))} />
            </div>
          </div>

          <div className="df-prod-box">
            <div className="df-prod-box-head">
              <strong style={{ fontSize: 12.5 }}>التصنيفات</strong>
              <button type="button" className="df-btn df-btn-soft-primary df-btn-sm" onClick={() => onQuickAdd('category')}><Plus size={13} /> تصنيف جديد</button>
            </div>
            <div className="df-prod-cat-list">
              {categories.map((cat) => {
                const selected = form.category_ids.includes(cat.id);
                return (
                  <button key={cat.id} type="button" className={`df-prod-cat-pill ${selected ? 'active' : ''}`} onClick={() => toggleCategory(cat.id)}>
                    {selected ? '✓ ' : ''}{cat.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="df-prod-box is-online">
            <div className="df-form-grid" style={{ marginBottom: 10 }}>
              <div>
                <label className="df-label">صورة المنتج</label>
                <div className="df-prod-inline-row" style={{ gap: 10 }}>
                  <label className="df-btn" style={{ margin: 0 }}>
                    <Upload size={14} /> {uploading ? 'جاري الرفع...' : 'اختر صورة'}
                    <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={onImageUpload} disabled={uploading} style={{ display: 'none' }} />
                  </label>
                  {previewUrl && (
                    <>
                      <img src={previewUrl} alt="معاينة" className="df-prod-thumb" />
                      <button type="button" className="df-btn df-btn-soft-danger df-btn-sm" onClick={() => setForm((p) => ({ ...p, image_url: '' }))}><Trash2 size={13} /></button>
                    </>
                  )}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 22 }}>
                <input id="showOnlineCheck" type="checkbox" checked={form.show_online} onChange={(e) => setForm((p) => ({ ...p, show_online: e.target.checked }))} />
                <label htmlFor="showOnlineCheck" style={{ fontWeight: 700, fontSize: 12.5 }}>إظهار في المتجر الإلكتروني</label>
              </div>
            </div>
            <textarea className="df-textarea" rows="2" placeholder="وصف المنتج..." value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} />
          </div>

          <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            <button type="submit" disabled={saving || uploading} className={`df-btn ${isEdit ? 'df-btn-primary' : 'df-btn-success'}`}>
              {saving ? <RefreshCw size={15} className="df-spin" /> : <Save size={15} />}
              {isEdit ? 'حفظ التعديلات' : 'حفظ الصنف'}
            </button>
            <button type="button" className="df-btn" onClick={onClose}>إلغاء</button>
          </div>
        </form>
      </div>
    </section>
  );
}

function AdjustStockModal({ product, onClose, onSuccess, onError }) {
  const [form, setForm] = useState(EMPTY_ADJUST);
  const [activeBatches, setActiveBatches] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(EMPTY_ADJUST);
    if (!product?.id) return;
    api.get(`/inventory/products/${product.id}/batches`)
      .then((rows) => setActiveBatches(Array.isArray(rows) ? rows.filter((b) => +b.remaining_qty > 0) : []))
      .catch(() => setActiveBatches([]));
  }, [product?.id]);

  if (!product) return null;
  const isAddOrSet = form.mode === 'add' || form.mode === 'set';

  const handleSubmit = async (e) => {
    e.preventDefault();
    const qty = Number(form.quantity);
    if (form.quantity === '' || !Number.isFinite(qty) || qty < 0) return onError('أدخل كمية صحيحة.');
    if ((form.mode === 'add' || form.mode === 'subtract') && qty === 0) return onError('الكمية يجب أن تكون أكبر من صفر.');
    if (!form.reason.trim()) return onError('سبب التسوية مطلوب.');
    if (isAddOrSet && form.expiry_date && !isValidDateString(form.expiry_date)) return onError('تاريخ الصلاحية غير صالح.');

    setSaving(true);
    try {
      const data = await api.post(`/inventory/products/${product.id}/adjust-stock`, {
        mode: form.mode, quantity: qty, reason: form.reason.trim(),
        ...(isAddOrSet ? { expiry_date: form.expiry_date || null, batch_code: form.batch_code.trim() } : { batch_id: form.batch_id ? +form.batch_id : null }),
      });
      onSuccess(`${data?.message || 'تمت التسوية'} — الرصيد الجديد: ${formatQty(data?.stock_qty)}`);
    } catch (err) {
      if (err.status !== 401) onError(err.message || 'تعذر تنفيذ التسوية.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen title={`تسوية مخزنية: ${product.name}`} icon={<SlidersHorizontal size={16} color="#fbbf24" />} onClose={saving ? undefined : onClose}
      footer={<><button type="button" className="df-btn" onClick={onClose} disabled={saving}>إلغاء</button><button type="submit" form="adjust-stock-form" className="df-btn df-btn-success" disabled={saving}>تنفيذ التسوية</button></>}>
      <div className="df-alert df-alert-info" style={{ margin: 0 }}>
        <span>الرصيد الحالي: <strong className="df-num">{formatQty(product.stock_qty)} {product.unit || ''}</strong></span>
      </div>
      <form id="adjust-stock-form" onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div>
          <label className="df-label">نوع التسوية</label>
          <select className="df-select" value={form.mode} onChange={(e) => setForm((p) => ({ ...p, mode: e.target.value, batch_id: '' }))}>
            <option value="add">إضافة للرصيد</option>
            <option value="subtract">خصم من الرصيد</option>
            <option value="set">تعيين الرصيد الفعلي (جرد)</option>
          </select>
        </div>
        <div>
          <label className="df-label">الكمية <span className="df-required">*</span></label>
          <input type="number" step="any" min="0" className="df-input df-num" value={form.quantity} onChange={(e) => setForm((p) => ({ ...p, quantity: e.target.value }))} />
        </div>
        {isAddOrSet ? (
          <div className="df-form-grid">
            <div><label className="df-label">تاريخ الصلاحية</label><input type="date" className="df-input df-num" value={form.expiry_date} onChange={(e) => setForm((p) => ({ ...p, expiry_date: e.target.value }))} /></div>
            <div><label className="df-label">رقم التشغيلة</label><input type="text" className="df-input" value={form.batch_code} onChange={(e) => setForm((p) => ({ ...p, batch_code: e.target.value }))} /></div>
          </div>
        ) : activeBatches.length > 0 && (
          <div>
            <label className="df-label">الخصم من تشغيلة</label>
            <select className="df-select" value={form.batch_id} onChange={(e) => setForm((p) => ({ ...p, batch_id: e.target.value }))}>
              <option value="">تلقائي (FEFO ← FIFO)</option>
              {activeBatches.map((b) => <option key={b.id} value={b.id}>تشغيلة #{b.id} — متاح: {formatQty(b.remaining_qty)}</option>)}
            </select>
          </div>
        )}
        <div>
          <label className="df-label">السبب <span className="df-required">*</span></label>
          <input type="text" className="df-input" value={form.reason} onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))} />
        </div>
      </form>
    </Modal>
  );
}

function ProductBatchesModal({ product, onClose, onUpdated, onError }) {
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({ expiry_date: '', batch_code: '', notes: '' });
  const [saving, setSaving] = useState(false);

  const loadBatches = useCallback(async () => {
    if (!product?.id) return;
    setLoading(true);
    try {
      const data = await api.get(`/inventory/products/${product.id}/batches`);
      setBatches(Array.isArray(data) ? data : []);
    } catch (err) {
      if (err.status !== 401) onError?.(err.message || 'تعذر تحميل التشغيلات.');
    } finally {
      setLoading(false);
    }
  }, [product?.id, onError]);

  useEffect(() => { setEditingId(null); loadBatches(); }, [loadBatches]);
  if (!product) return null;

  const handleSave = async (batchId) => {
    if (editForm.expiry_date && !isValidDateString(editForm.expiry_date)) return onError('تاريخ الصلاحية غير صالح.');
    setSaving(true);
    try {
      const data = await api.patch(`/inventory/products/${product.id}/batches/${batchId}`, {
        expiry_date: editForm.expiry_date || null, batch_code: editForm.batch_code.trim(), notes: editForm.notes.trim(),
      });
      setEditingId(null);
      await loadBatches();
      onUpdated(data?.message || 'تم التحديث', data);
    } catch (err) {
      if (err.status !== 401) onError(err.message || 'تعذر التحديث.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen size="lg" title={`تشغيلات الصنف: ${product.name}`} icon={<Layers size={16} color="#38bdf8" />} onClose={onClose}
      footer={<button type="button" className="df-btn df-btn-primary" onClick={onClose}>إغلاق</button>}>
      {loading ? <div className="df-empty"><RefreshCw size={20} className="df-spin" /></div> : (
        <div className="df-table-wrap df-table-scroll">
          <table className="df-table df-table-light">
            <thead><tr><th>التشغيلة</th><th>المصدر</th><th className="df-text-center">الصلاحية</th><th className="df-text-center">المتبقي/الوارد</th><th className="df-text-center">التكلفة</th><th className="df-text-center">تعديل</th></tr></thead>
            <tbody>
              {batches.map((b) => {
                const isEd = editingId === b.id;
                return (
                  <tr key={b.id}>
                    <td><strong className="df-mono">#{b.id}</strong>{b.is_next_to_sell && <span className="df-badge df-badge-info">يُباع أولاً</span>}</td>
                    <td>{isEd ? <input className="df-input" value={editForm.notes} onChange={(e) => setEditForm((p) => ({ ...p, notes: e.target.value }))} /> : (b.purchase_invoice_number || b.notes || 'تسوية')}</td>
                    <td className="df-text-center">{isEd ? <input type="date" className="df-input df-num" value={editForm.expiry_date} onChange={(e) => setEditForm((p) => ({ ...p, expiry_date: e.target.value }))} /> : <ExpiryBadge date={b.expiry_date} />}</td>
                    <td className="df-text-center df-num">{formatQty(b.remaining_qty)} / {formatQty(b.received_qty)}</td>
                    <td className="df-text-center df-num">{formatMoney(b.unit_cost, 'ج.م')}</td>
                    <td className="df-text-center">
                      {isEd ? (
                        <div className="df-prod-actions">
                          <button type="button" className="df-btn df-btn-success df-btn-sm" disabled={saving} onClick={() => handleSave(b.id)}><Save size={12} /></button>
                          <button type="button" className="df-btn df-btn-sm" onClick={() => setEditingId(null)}>إلغاء</button>
                        </div>
                      ) : (
                        <button type="button" className="df-btn df-btn-soft-primary df-btn-sm" onClick={() => { setEditingId(b.id); setEditForm({ expiry_date: b.expiry_date ? formatDateOnly(b.expiry_date) : '', batch_code: b.batch_code || '', notes: b.notes || '' }); }}><Edit size={12} /></button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}

export default function ProductsPage({ token }) {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [suppliers, setSuppliers] = useState([]);

  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('all'); // all | category | supplier | brand | inactive
  const [filterValue, setFilterValue] = useState('');
  const [hideZero, setHideZero] = useState(false);
  const [loading, setLoading] = useState(true);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editingHasBatches, setEditingHasBatches] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [uploading, setUploading] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);

  const [quickAdd, setQuickAdd] = useState({ isOpen: false, type: 'category', name: '', saving: false });
  const [confirmToggleProduct, setConfirmToggleProduct] = useState(null);
  const [toggling, setToggling] = useState(false);
  const [adjustProduct, setAdjustProduct] = useState(null);
  const [batchesProduct, setBatchesProduct] = useState(null);
  const [stockCardProduct, setStockCardProduct] = useState(null);
  const [barcodeProduct, setBarcodeProduct] = useState(null);

  const importInputRef = useRef(null);
  const [importModal, setImportModal] = useState(EMPTY_IMPORT);

  const { alert, showAlert, clearAlert } = useAlert({ autoClearMs: 5000, scrollOnError: true });
  const handleError = useCallback((msg) => showAlert('error', msg), [showAlert]);
  const loadSeqRef = useRef(0);

  const loadProducts = useCallback(async (q = search, fType = filterType, fVal = filterValue, noZero = hideZero) => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    try {
      const data = await api.get('/inventory/products', {
        params: { search: q, filter_type: fType, filter_value: fVal, hide_zero: noZero ? 'true' : 'false' },
      });
      if (seq === loadSeqRef.current) setProducts(Array.isArray(data) ? data : []);
    } catch (err) {
      if (err.status !== 401 && seq === loadSeqRef.current) showAlert('error', err.message || 'تعذر تحميل الأصناف.');
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  }, [search, filterType, filterValue, hideZero, showAlert]);

  const loadLookups = useCallback(async () => {
    try {
      const [catsData, brandsData, suppliersData] = await Promise.all([
        api.get('/inventory/categories'), api.get('/inventory/brands'), api.get('/purchases/suppliers'),
      ]);
      setCategories(Array.isArray(catsData) ? catsData : []);
      setBrands(Array.isArray(brandsData) ? brandsData : []);
      setSuppliers(Array.isArray(suppliersData) ? suppliersData : []);
    } catch (err) {
      if (err.status !== 401) showAlert('error', err.message || 'تعذر تحميل القوائم.');
    }
  }, [showAlert]);

  useEffect(() => { loadLookups(); }, [loadLookups]);
  useEffect(() => {
    const t = setTimeout(() => loadProducts(search, filterType, filterValue, hideZero), 180);
    return () => clearTimeout(t);
  }, [search, filterType, filterValue, hideZero, loadProducts]);

  const stats = useMemo(() => {
    let activeCount = 0, lowStockCount = 0, expiringCount = 0;
    products.forEach((p) => {
      const stock = Number(p.stock_qty || 0);
      if (p.is_active) activeCount += 1;
      if (p.is_active && stock <= Number(p.min_stock_alert ?? 5)) lowStockCount += 1;
      const exp = getExpiryStatus(p.expiry_date);
      if (stock > 0 && (exp === 'expired' || exp === 'soon')) expiringCount += 1;
    });
    return { total: products.length, activeCount, lowStockCount, expiringCount };
  }, [products]);

  const openCreateForm = () => { setEditingId(null); setEditingHasBatches(false); setForm(EMPTY_FORM); setShowForm(true); };
  const openEditForm = (product) => {
    setEditingId(product.id);
    setEditingHasBatches(Number(product.active_batches_count || 0) > 0);
    setForm({
      name: product.name || '', barcode: product.barcode || '',
      category_ids: (product.categories || []).map((c) => c.id),
      brand_id: product.brand_id || '', supplier_id: product.supplier_id || '',
      unit: product.unit || 'قطعة', cost_price: product.cost_price ?? '', sale_price: product.sale_price ?? '',
      discount_price: product.discount_price ?? '', min_stock_alert: product.min_stock_alert ?? '5',
      description: product.description || '', show_online: product.show_online !== false,
      image_url: product.image_url || '', expiry_date: product.expiry_date ? formatDateOnly(product.expiry_date) : '',
    });
    setShowForm(true);
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const data = await api.post('/inventory/upload', fd);
      setForm((p) => ({ ...p, image_url: data?.image_url || '' }));
      showAlert('success', 'تم رفع الصورة.');
    } catch (err) {
      if (err.status !== 401) showAlert('error', err.message || 'فشل رفع الصورة.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return showAlert('error', 'اسم الصنف مطلوب.');
    const salePrice = Number(form.sale_price);
    if (form.sale_price === '' || !Number.isFinite(salePrice) || salePrice <= 0) return showAlert('error', 'سعر البيع غير صالح.');
    setSavingProduct(true);
    try {
      const payload = {
        ...form, name: form.name.trim(), barcode: form.barcode.trim() || null,
        brand_id: form.brand_id ? +form.brand_id : null, supplier_id: form.supplier_id ? +form.supplier_id : null,
        expiry_date: form.expiry_date || null,
      };
      if (editingId) await api.put(`/inventory/products/${editingId}`, payload);
      else await api.post('/inventory/products', payload);
      setShowForm(false); setEditingId(null); setForm(EMPTY_FORM);
      showAlert('success', 'تم الحفظ بنجاح.');
      await loadProducts();
    } catch (err) {
      if (err.status !== 401) showAlert('error', err.message || 'تعذر الحفظ.');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleQuickAddSubmit = async (e) => {
    e.preventDefault();
    const cleanName = quickAdd.name.trim();
    if (!cleanName) return showAlert('error', 'الاسم مطلوب.');
    setQuickAdd((p) => ({ ...p, saving: true }));
    try {
      const created = await api.post(quickAdd.type === 'category' ? '/inventory/categories' : '/inventory/brands', { name: cleanName });
      await loadLookups();
      if (quickAdd.type === 'category' && created?.id) setForm((p) => ({ ...p, category_ids: [...p.category_ids, created.id] }));
      else if (created?.id) setForm((p) => ({ ...p, brand_id: String(created.id) }));
      setQuickAdd({ isOpen: false, type: 'category', name: '', saving: false });
    } catch (err) {
      setQuickAdd((p) => ({ ...p, saving: false }));
      if (err.status !== 401) showAlert('error', err.message || 'تعذر الإضافة.');
    }
  };

  const handleConfirmToggle = async () => {
    if (!confirmToggleProduct) return;
    setToggling(true);
    try {
      await api.patch(`/inventory/products/${confirmToggleProduct.id}/toggle-active`);
      setConfirmToggleProduct(null);
      await loadProducts();
    } catch (err) {
      if (err.status !== 401) showAlert('error', err.message || 'تعذر تغيير الحالة.');
    } finally {
      setToggling(false);
    }
  };

  const downloadCsvWithAuth = async (url, fallbackName) => {
    const tokenVal = token || localStorage.getItem('token') || '';
    const res = await fetch(url, { headers: tokenVal ? { Authorization: `Bearer ${tokenVal}` } : {} });
    if (!res.ok || !(res.headers.get('content-type') || '').includes('text/csv')) {
      throw new Error('تعذر تصدير ملف CSV؛ تحقق من المسار والبروكسي');
    }
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl; a.download = fallbackName; a.click();
    URL.revokeObjectURL(objectUrl);
  };

  const handleExportProducts = async () => {
    try {
      const params = new URLSearchParams({
        search: search.trim(), filter_type: filterType, filter_value: filterValue, hide_zero: hideZero ? 'true' : 'false',
      });
      await downloadCsvWithAuth(`/api/inventory/products/export?${params.toString()}`, 'products.csv');
    } catch (err) {
      showAlert('error', err.message || 'تعذر التصدير.');
    }
  };

  const handleExportMovements = async (product) => {
    if (!product?.id) return;
    try {
      await downloadCsvWithAuth(`/api/inventory/products/${product.id}/movements/export`, `product-${product.id}-movements.csv`);
    } catch (err) {
      showAlert('error', err.message || 'تعذر تصدير الحركة.');
    }
  };

  const handleImportFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportModal({ ...EMPTY_IMPORT, open: true, fileName: file.name, loading: true });
    try {
      const res = await api.post('/inventory/products/import', { csv_text: await file.text(), dry_run: true });
      setImportModal((p) => ({ ...p, loading: false, rows: res?.preview || [], summary: res?.summary || null, errors: res?.errors || [] }));
    } catch (err) {
      setImportModal((p) => ({ ...p, loading: false }));
      if (err.status !== 401) showAlert('error', err.message || 'تعذر معاينة الملف.');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmImport = async () => {
    if (!importModal.rows.length) return;
    setImportModal((p) => ({ ...p, saving: true }));
    try {
      const res = await api.post('/inventory/products/import', { rows: importModal.rows, dry_run: false });
      showAlert('success', res?.message || 'تم الاستيراد بنجاح.');
      setImportModal(EMPTY_IMPORT);
      await loadLookups(); await loadProducts();
    } catch (err) {
      setImportModal((p) => ({ ...p, saving: false }));
      if (err.status !== 401) showAlert('error', err.message || 'تعذر اعتماد الاستيراد.');
    }
  };

  const lookupOptions = filterType === 'category' ? categories : filterType === 'supplier' ? suppliers : filterType === 'brand' ? brands : [];

  return (
    <div className="df-page">
      <style>{PRODUCTS_STYLES}</style>

      <input ref={importInputRef} type="file" accept=".csv,text/csv" style={{ display: 'none' }} onChange={handleImportFileChange} />

      <PageHeader
        title="إدارة الأصناف والمخزون"
        subtitle="إضافة وتعديل الأصناف، نقل الكميات من سهل، المتوسط المرجّح، والتشغيلات (FEFO ← FIFO)"
        icon={<Package size={20} />}
        actions={
          <>
            <button type="button" className="df-btn df-btn-sm" onClick={handleExportProducts}><Download size={14} /> تصدير</button>
            <button type="button" className="df-btn df-btn-sm" onClick={() => importInputRef.current?.click()}><Upload size={14} /> استيراد</button>
            <button type="button" className="df-btn" onClick={() => { loadLookups(); loadProducts(); }} disabled={loading}>
              <RefreshCw size={15} className={loading ? 'df-spin' : ''} /> تحديث
            </button>
            <button type="button" className={`df-btn ${showForm ? '' : 'df-btn-success'}`} onClick={() => (showForm ? setShowForm(false) : openCreateForm())}>
              {showForm ? <><X size={15} /> إغلاق النموذج</> : <><Plus size={16} /> إضافة صنف جديد</>}
            </button>
          </>
        }
      />

      <AlertBanner type={alert.type} text={alert.text} onClose={clearAlert} />

      {stats.expiringCount > 0 && (
        <div className="df-alert df-alert-error">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <AlertTriangle size={17} /> يوجد <strong className="df-num">{stats.expiringCount}</strong> صنف منتهي أو قريب الانتهاء.
          </span>
        </div>
      )}

      <div className="df-stats-grid">
        <StatCard label="الأصناف المعروضة" value={stats.total} tone="navy" />
        <StatCard label="الأصناف النشطة" value={stats.activeCount} tone="success" />
        <StatCard label="منخفضة المخزون" value={stats.lowStockCount} tone="warning" />
        <StatCard label="قاربت على الانتهاء / منتهية" value={stats.expiringCount} tone="danger" />
      </div>

      {showForm && (
        <ProductFormPanel
          editingId={editingId} hasActiveBatches={editingHasBatches} form={form} setForm={setForm}
          categories={categories} brands={brands} suppliers={suppliers} uploading={uploading} saving={savingProduct}
          onImageUpload={handleImageUpload} onQuickAdd={(type) => setQuickAdd({ isOpen: true, type, name: '', saving: false })}
          onOpenBatches={() => { const t = products.find((p) => p.id === editingId); if (t) setBatchesProduct(t); }}
          onSubmit={handleSubmit} onClose={() => setShowForm(false)}
        />
      )}

      <section className="df-panel">
        <div className="df-panel-header">
          <h3 className="df-panel-title"><Package size={16} color="#38bdf8" /> قائمة الأصناف ({products.length})</h3>

          <div className="df-prod-filters">
            <div className="df-input-wrap" style={{ minWidth: 220 }}>
              <span className="df-input-icon"><Search size={14} /></span>
              <input type="text" className="df-input df-input-with-icon" placeholder="بحث بالاسم أو الباركود..." value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>

            <select className="df-select" style={{ width: 'auto', minWidth: 155 }} value={filterType} onChange={(e) => { setFilterType(e.target.value); setFilterValue(''); }}>
              <option value="all">الكل (افتراضي)</option>
              <option value="category">التصنيف</option>
              <option value="supplier">المورد</option>
              <option value="brand">الماركة</option>
              <option value="inactive">غير نشط (+3 أشهر)</option>
            </select>

            {lookupOptions.length > 0 && (
              <select className="df-select" style={{ width: 'auto', minWidth: 165 }} value={filterValue} onChange={(e) => setFilterValue(e.target.value)}>
                <option value="">-- اختر --</option>
                {lookupOptions.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            )}

            <label className="df-prod-check">
              <input type="checkbox" checked={hideZero} onChange={(e) => setHideZero(e.target.checked)} />
              إخفاء الأصناف الصفرية
            </label>
          </div>
        </div>

        <div className="df-panel-body">
          <div className="df-table-wrap">
            <table className="df-table df-table-light">
              <thead>
                <tr>
                  <th style={{ width: 62 }}>الصورة</th><th>الصنف</th><th className="df-text-center">السعر</th>
                  <th className="df-text-center">الرصيد</th><th className="df-text-center">أقرب صلاحية</th>
                  <th className="df-text-center">المتجر</th><th className="df-text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading && products.length === 0 ? (
                  <tr><td colSpan="7" className="df-empty"><RefreshCw size={20} className="df-spin" /></td></tr>
                ) : products.length === 0 ? (
                  <tr><td colSpan="7" className="df-empty">لا توجد أصناف مطابقة.</td></tr>
                ) : products.map((product) => {
                  const isLow = Number(product.stock_qty) <= Number(product.min_stock_alert ?? 5);
                  const imgUrl = resolveAssetUrl(product.image_url);
                  const batchCount = Number(product.active_batches_count || 0);
                  return (
                    <tr key={product.id} style={{ opacity: product.is_active ? 1 : 0.58 }}>
                      <td>{imgUrl ? <img src={imgUrl} alt={product.name} className="df-prod-thumb" loading="lazy" /> : <div className="df-prod-thumb-empty"><Package size={16} /></div>}</td>
                      <td>
                        <strong>{product.name}</strong>
                        {product.is_inactive && <span className="df-badge df-badge-warning" style={{ marginRight: 6 }}>غير نشط</span>}
                        <div style={{ marginTop: 3, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {product.barcode && <span className="df-barcode-pill">{product.barcode}</span>}
                          {product.brand_name && <span className="df-hint">• {product.brand_name}</span>}
                          {product.supplier_name && <span className="df-hint">• المورد: {product.supplier_name}</span>}
                        </div>
                      </td>
                      <td className="df-text-center df-num">
                        {product.discount_price ? <><span className="df-prod-old-price">{formatMoney(product.sale_price)}</span><strong style={{ color: '#15803d' }}>{formatMoney(product.discount_price, 'ج.م')}</strong></> : <strong>{formatMoney(product.sale_price, 'ج.م')}</strong>}
                        {product.cost_price !== undefined && <div className="df-hint">متوسط التكلفة: {formatMoney(product.cost_price)}</div>}
                      </td>
                      <td className="df-text-center df-num">
                        <span className={`df-badge ${isLow ? 'df-badge-danger' : 'df-badge-success'}`}>{formatQty(product.stock_qty)} {product.unit}</span>
                        {batchCount > 0 && <button type="button" className="df-prod-batch-btn" onClick={() => setBatchesProduct(product)}><Layers size={11} /> {batchCount} تشغيلة</button>}
                      </td>
                      <td className="df-text-center"><ExpiryBadge date={product.expiry_date} /></td>
                      <td className="df-text-center">{product.show_online ? <span className="df-badge df-badge-success"><Globe size={12} /> ظاهر</span> : <span className="df-badge df-badge-muted"><EyeOff size={12} /> مخفي</span>}</td>
                      <td className="df-text-center">
                        <div className="df-prod-actions">
                          <button type="button" className="df-btn df-btn-soft-primary df-btn-sm" onClick={() => openEditForm(product)}><Edit size={13} /></button>
                          <button type="button" className="df-btn df-btn-sm" onClick={() => setBatchesProduct(product)}><Layers size={13} /></button>
                          <button type="button" className="df-btn df-btn-sm" onClick={() => setStockCardProduct(product)}><History size={13} /></button>
                          <button type="button" className="df-btn df-btn-sm" title="تصدير حركة الصنف إلى Excel" onClick={() => handleExportMovements(product)}><FileSpreadsheet size={13} /></button>
                          <button type="button" className="df-btn df-btn-sm" onClick={() => setBarcodeProduct(product)}><Printer size={13} /></button>
                          <button type="button" className="df-btn df-btn-warning df-btn-sm" onClick={() => setAdjustProduct(product)}><SlidersHorizontal size={13} /></button>
                          <button type="button" className={`df-btn df-btn-sm ${product.is_active ? 'df-btn-soft-danger' : 'df-btn-success'}`} onClick={() => setConfirmToggleProduct(product)}><Power size={13} /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <Modal isOpen={importModal.open} size="lg" title={`معاينة استيراد الأصناف ${importModal.fileName ? `— ${importModal.fileName}` : ''}`} icon={<Upload size={16} color="#38bdf8" />} onClose={importModal.saving ? undefined : () => setImportModal(EMPTY_IMPORT)}
        footer={<><button type="button" className="df-btn" disabled={importModal.saving} onClick={() => setImportModal(EMPTY_IMPORT)}>إلغاء</button><button type="button" className="df-btn df-btn-primary" disabled={importModal.saving || !importModal.rows.length} onClick={handleConfirmImport}>اعتماد الاستيراد ({importModal.rows.length})</button></>}>
        {importModal.loading ? <div className="df-empty"><RefreshCw size={20} className="df-spin" /></div> : (
          <div className="df-table-wrap df-table-scroll">
            <table className="df-table df-table-light">
              <thead><tr><th>الصف</th><th>الإجراء</th><th>الاسم</th><th>الباركود</th><th>الكمية</th><th>البيع</th><th>مسح</th></tr></thead>
              <tbody>
                {importModal.rows.map((r) => (
                  <tr key={`${r.row}-${r.name}`}>
                    <td className="df-mono">{r.row}</td>
                    <td><span className={`df-badge ${r.action === 'update' ? 'df-badge-info' : 'df-badge-success'}`}>{r.action === 'update' ? 'تحديث' : 'إضافة'}</span></td>
                    <td><strong>{r.name}</strong></td>
                    <td className="df-mono">{r.barcode || '—'}</td>
                    <td className="df-num">{formatQty(r.quantity)}</td>
                    <td className="df-num">{formatMoney(r.sale_price, 'ج.م')}</td>
                    <td><button type="button" className="df-btn df-btn-soft-danger df-btn-sm" onClick={() => setImportModal((p) => ({ ...p, rows: p.rows.filter((x) => x.row !== r.row) }))}><Trash2 size={13} /> مسح</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>

      <Modal isOpen={quickAdd.isOpen} size="sm" title={quickAdd.type === 'category' ? 'إضافة تصنيف' : 'إضافة ماركة'} icon={<Plus size={16} color="#38bdf8" />} onClose={() => setQuickAdd({ isOpen: false, type: 'category', name: '', saving: false })}
        footer={<><button type="button" className="df-btn" onClick={() => setQuickAdd({ isOpen: false, type: 'category', name: '', saving: false })}>إلغاء</button><button type="submit" form="quick-add-form" className="df-btn df-btn-primary" disabled={quickAdd.saving}>حفظ</button></>}>
        <form id="quick-add-form" onSubmit={handleQuickAddSubmit} noValidate>
          <input autoFocus type="text" className="df-input" value={quickAdd.name} onChange={(e) => setQuickAdd((p) => ({ ...p, name: e.target.value }))} />
        </form>
      </Modal>

      <ConfirmDialog isOpen={Boolean(confirmToggleProduct)} title="تغيير حالة الصنف" message={confirmToggleProduct ? `تأكيد ${confirmToggleProduct.is_active ? 'أرشفة' : 'تفعيل'} "${confirmToggleProduct.name}"؟` : ''} confirmLabel="تأكيد" tone={confirmToggleProduct?.is_active ? 'danger' : 'success'} loading={toggling} onConfirm={handleConfirmToggle} onCancel={() => setConfirmToggleProduct(null)} />
      {adjustProduct && <AdjustStockModal product={adjustProduct} onClose={() => setAdjustProduct(null)} onSuccess={(m) => { showAlert('success', m); setAdjustProduct(null); loadProducts(); }} onError={handleError} />}
      {batchesProduct && <ProductBatchesModal product={batchesProduct} onClose={() => setBatchesProduct(null)} onUpdated={(m) => { showAlert('success', m); loadProducts(); }} onError={handleError} />}
      {stockCardProduct && <StockCardModal product={stockCardProduct} token={token} onExportExcel={() => handleExportMovements(stockCardProduct)} onClose={() => setStockCardProduct(null)} />}
      {barcodeProduct && <BarcodeModal product={barcodeProduct} onClose={() => setBarcodeProduct(null)} />}
    </div>
  );
}