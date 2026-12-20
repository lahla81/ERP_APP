import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  Calendar,
  Edit,
  EyeOff,
  Globe,
  History,
  Layers,
  Package,
  Plus,
  Power,
  Printer,
  RefreshCw,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import {
  formatDateOnly,
  formatDateTime,
  formatMoney,
  formatQty,
  resolveAssetUrl,
} from '../utils/format';
import { getExpiryStatus, isValidDateString } from '../utils/expiry';
import { useAlert } from '../hooks/useAlert';
import {
  AlertBanner,
  ConfirmDialog,
  ExpiryBadge,
  Modal,
  PageHeader,
  StatCard,
} from '../components/ui';
import StockCardModal from '../components/StockCardModal';
import BarcodeModal from '../components/BarcodeModal';

/* --------------------------------------------------------------------------
   1. الثوابت والقيم الافتراضية
   -------------------------------------------------------------------------- */
const UNITS = ['قطعة', 'علبة', 'كيلو', 'جرام', 'لتر', 'كرتونة', 'باكت'];

const EMPTY_FORM = {
  name: '',
  barcode: '',
  category_ids: [],
  brand_id: '',
  supplier_id: '',
  unit: 'قطعة',
  cost_price: '',
  sale_price: '',
  discount_price: '',
  min_stock_alert: '5',
  description: '',
  show_online: true,
  image_url: '',
  expiry_date: '',
};

const EMPTY_ADJUST = {
  mode: 'add',
  quantity: '',
  reason: '',
  expiry_date: '',
  batch_code: '',
  batch_id: '',
};

const generateBarcodeValue = () =>
  '622' + String(Math.floor(1000000000 + Math.random() * 9000000000));

/* --------------------------------------------------------------------------
   2. تنسيقات خاصة بصفحة الأصناف والمخزون فقط
      (الأزرار، اللوحات، الجداول، البطاقات، التنبيهات، والنوافذ من daftra.css)
   -------------------------------------------------------------------------- */
const PRODUCTS_STYLES = `
.df-prod-box {
  margin-top: 14px;
  padding: 12px 14px;
  border-radius: var(--df-radius-lg);
  border: 1px solid var(--df-border);
  background: #f8fafc;
}
.df-prod-box.is-online {
  background: #f0f9ff;
  border-color: #bae6fd;
}
.df-prod-box-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}
.df-prod-cat-list {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}
.df-prod-cat-pill {
  padding: 5px 13px;
  border-radius: var(--df-radius-pill);
  font-family: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  border: 1px solid var(--df-border-strong);
  background: var(--df-bg-surface);
  color: #334155;
  transition: all 0.15s ease;
}
.df-prod-cat-pill.active {
  background: var(--df-primary);
  border-color: var(--df-primary);
  color: #ffffff;
}
.df-prod-inline-row {
  display: flex;
  gap: 6px;
  align-items: center;
}
.df-prod-thumb {
  width: 44px;
  height: 44px;
  border-radius: var(--df-radius-md);
  object-fit: cover;
  border: 1px solid var(--df-border);
  display: block;
}
.df-prod-thumb-empty {
  width: 44px;
  height: 44px;
  border-radius: var(--df-radius-md);
  background: #e2e8f0;
  color: var(--df-text-muted);
  display: flex;
  align-items: center;
  justify-content: center;
}
.df-prod-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.df-prod-actions {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
  align-items: center;
  justify-content: center;
}
.df-prod-batch-btn {
  margin-top: 3px;
  padding: 1px 7px;
  border-radius: var(--df-radius-pill);
  border: 1px solid var(--df-primary-border);
  background: var(--df-primary-soft);
  color: var(--df-primary);
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 700;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.df-prod-batch-btn:hover {
  background: #dbeafe;
}
.df-prod-old-price {
  text-decoration: line-through;
  color: var(--df-text-faint);
  font-size: 11px;
  margin-left: 5px;
}
`;

/* --------------------------------------------------------------------------
   3. مكوّن نموذج إضافة / تعديل الصنف
   -------------------------------------------------------------------------- */
function ProductFormPanel({
  editingId,
  hasActiveBatches,
  form,
  setForm,
  categories,
  brands,
  suppliers,
  uploading,
  saving,
  onImageUpload,
  onQuickAdd,
  onOpenBatches,
  onSubmit,
  onClose,
}) {
  const isEdit = Boolean(editingId);
  const accentColor = isEdit ? '#0b74de' : '#16a34a';
  const previewUrl = resolveAssetUrl(form.image_url);

  const toggleCategory = (catId) => {
    setForm((prev) => {
      const exists = prev.category_ids.includes(catId);
      return {
        ...prev,
        category_ids: exists
          ? prev.category_ids.filter((id) => id !== catId)
          : [...prev.category_ids, catId],
      };
    });
  };

  return (
    <section className="df-panel" style={{ borderTop: `3px solid ${accentColor}` }}>
      <div className="df-panel-header is-light">
        <h3 className="df-panel-title">
          {isEdit ? <Edit size={16} color={accentColor} /> : <Plus size={16} color={accentColor} />}
          {isEdit ? 'تعديل بيانات الصنف' : 'إضافة صنف جديد'}
        </h3>
        <button type="button" className="df-btn df-btn-sm" onClick={onClose}>
          <X size={14} /> إغلاق النموذج
        </button>
      </div>

      <div className="df-panel-body">
        <form onSubmit={onSubmit} noValidate>
          <div className="df-form-grid">
            <div>
              <label className="df-label">
                اسم الصنف <span className="df-required">*</span>
              </label>
              <input
                className="df-input"
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="مثال: زبادي طبيعي 400 جم"
              />
            </div>

            <div>
              <label className="df-label">الباركود</label>
              <div className="df-prod-inline-row">
                <input
                  className="df-input df-mono"
                  value={form.barcode}
                  onChange={(e) => setForm((prev) => ({ ...prev, barcode: e.target.value }))}
                  placeholder="امسح أو اكتب الباركود"
                />
                <button
                  type="button"
                  className="df-btn"
                  title="توليد باركود تلقائي"
                  onClick={() => setForm((prev) => ({ ...prev, barcode: generateBarcodeValue() }))}
                >
                  <Barcode size={16} />
                </button>
              </div>
            </div>

            <div>
              <label className="df-label">وحدة القياس</label>
              <select
                className="df-select"
                value={form.unit}
                onChange={(e) => setForm((prev) => ({ ...prev, unit: e.target.value }))}
              >
                {UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="df-label">
                <Calendar size={13} color="#0b74de" /> تاريخ الصلاحية (اختياري)
              </label>
              <input
                className="df-input df-num"
                type="date"
                disabled={isEdit && hasActiveBatches}
                value={form.expiry_date}
                onChange={(e) => setForm((prev) => ({ ...prev, expiry_date: e.target.value }))}
              />
              {isEdit && hasActiveBatches && (
                <div className="df-hint" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span>محسوب تلقائياً من أقرب تشغيلة نشطة.</span>
                  <button
                    type="button"
                    className="df-prod-batch-btn"
                    style={{ marginTop: 0 }}
                    onClick={onOpenBatches}
                  >
                    <Layers size={11} /> إدارة التشغيلات
                  </button>
                </div>
              )}
            </div>

            <div>
              <label className="df-label">الماركة</label>
              <div className="df-prod-inline-row">
                <select
                  className="df-select"
                  value={form.brand_id}
                  onChange={(e) => setForm((prev) => ({ ...prev, brand_id: e.target.value }))}
                >
                  <option value="">-- اختر الماركة --</option>
                  {brands.map((brand) => (
                    <option key={brand.id} value={brand.id}>
                      {brand.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="df-btn df-btn-primary"
                  title="إضافة ماركة جديدة"
                  onClick={() => onQuickAdd('brand')}
                >
                  <Plus size={15} />
                </button>
              </div>
            </div>

            <div>
              <label className="df-label">المورد</label>
              <select
                className="df-select"
                value={form.supplier_id}
                onChange={(e) => setForm((prev) => ({ ...prev, supplier_id: e.target.value }))}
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
              <label className="df-label">سعر التكلفة</label>
              <input
                className="df-input df-num"
                type="number"
                step="any"
                min="0"
                placeholder="0.00"
                value={form.cost_price}
                onChange={(e) => setForm((prev) => ({ ...prev, cost_price: e.target.value }))}
              />
            </div>

            <div>
              <label className="df-label">
                سعر البيع <span className="df-required">*</span>
              </label>
              <input
                className="df-input df-num"
                type="number"
                step="any"
                min="0.01"
                placeholder="0.00"
                value={form.sale_price}
                onChange={(e) => setForm((prev) => ({ ...prev, sale_price: e.target.value }))}
              />
            </div>

            <div>
              <label className="df-label">سعر العرض / الخصم</label>
              <input
                className="df-input df-num"
                type="number"
                step="any"
                min="0"
                placeholder="اختياري"
                value={form.discount_price}
                onChange={(e) => setForm((prev) => ({ ...prev, discount_price: e.target.value }))}
              />
            </div>

            <div>
              <label className="df-label">حد التنبيه للنقص</label>
              <input
                className="df-input df-num"
                type="number"
                step="any"
                min="0"
                value={form.min_stock_alert}
                onChange={(e) => setForm((prev) => ({ ...prev, min_stock_alert: e.target.value }))}
              />
            </div>
          </div>

          {/* التصنيفات */}
          <div className="df-prod-box">
            <div className="df-prod-box-head">
              <strong style={{ fontSize: 12.5, color: '#1b2a4a' }}>
                التصنيفات (اختر واحداً أو أكثر)
              </strong>
              <button
                type="button"
                className="df-btn df-btn-soft-primary df-btn-sm"
                onClick={() => onQuickAdd('category')}
              >
                <Plus size={13} /> تصنيف جديد
              </button>
            </div>
            <div className="df-prod-cat-list">
              {categories.length === 0 ? (
                <span className="df-hint">لا توجد تصنيفات بعد — أضف أول تصنيف.</span>
              ) : (
                categories.map((cat) => {
                  const selected = form.category_ids.includes(cat.id);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      className={`df-prod-cat-pill ${selected ? 'active' : ''}`}
                      onClick={() => toggleCategory(cat.id)}
                    >
                      {selected ? '✓ ' : ''}
                      {cat.name}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* بيانات المتجر الإلكتروني */}
          <div className="df-prod-box is-online">
            <div className="df-prod-box-head">
              <strong style={{ fontSize: 12.5, color: '#0369a1' }}>بيانات المتجر الإلكتروني</strong>
            </div>
            <div className="df-form-grid" style={{ marginBottom: 10 }}>
              <div>
                <label className="df-label">صورة المنتج</label>
                <div className="df-prod-inline-row" style={{ gap: 10 }}>
                  <label className="df-btn" style={{ margin: 0 }}>
                    <Upload size={14} /> {uploading ? 'جاري الرفع...' : 'اختر صورة'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      onChange={onImageUpload}
                      disabled={uploading}
                      style={{ display: 'none' }}
                    />
                  </label>
                  {previewUrl && (
                    <>
                      <img src={previewUrl} alt="معاينة الصنف" className="df-prod-thumb" />
                      <button
                        type="button"
                        className="df-btn df-btn-soft-danger df-btn-sm"
                        title="إزالة الصورة"
                        onClick={() => setForm((prev) => ({ ...prev, image_url: '' }))}
                      >
                        <Trash2 size={13} />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 22 }}>
                <input
                  id="showOnlineCheck"
                  type="checkbox"
                  checked={form.show_online}
                  onChange={(e) => setForm((prev) => ({ ...prev, show_online: e.target.checked }))}
                  style={{ width: 17, height: 17, cursor: 'pointer' }}
                />
                <label htmlFor="showOnlineCheck" style={{ fontWeight: 700, cursor: 'pointer', fontSize: 12.5 }}>
                  إظهار الصنف في المتجر الإلكتروني
                </label>
              </div>
            </div>

            <textarea
              className="df-textarea"
              rows="2"
              placeholder="وصف المنتج (اختياري)..."
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
            />
          </div>

          <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            <button
              type="submit"
              disabled={saving || uploading}
              className={`df-btn ${isEdit ? 'df-btn-primary' : 'df-btn-success'}`}
            >
              {saving ? <RefreshCw size={15} className="df-spin" /> : <Save size={15} />}
              {isEdit ? 'حفظ التعديلات' : 'حفظ الصنف'}
            </button>
            <button type="button" className="df-btn" onClick={onClose}>
              إلغاء
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}

/* --------------------------------------------------------------------------
   4. نافذة التسوية المخزنية (مرتبطة بنظام التشغيلات product_batches)
   -------------------------------------------------------------------------- */
function AdjustStockModal({ product, onClose, onSuccess, onError }) {
  const [form, setForm] = useState(EMPTY_ADJUST);
  const [activeBatches, setActiveBatches] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(EMPTY_ADJUST);
    if (!product?.id) return;
    let cancelled = false;
    api
      .get(`/inventory/products/${product.id}/batches`)
      .then((rows) => {
        if (cancelled) return;
        const list = Array.isArray(rows) ? rows.filter((b) => Number(b.remaining_qty) > 0) : [];
        setActiveBatches(list);
      })
      .catch(() => {
        if (!cancelled) setActiveBatches([]);
      });
    return () => {
      cancelled = true;
    };
  }, [product?.id]);

  if (!product) return null;

  const isAddingOrSetting = form.mode === 'add' || form.mode === 'set';

  const handleSubmit = async (e) => {
    e.preventDefault();
    const qty = Number(form.quantity);

    if (form.quantity === '' || !Number.isFinite(qty) || qty < 0) {
      return onError('يرجى إدخال كمية رقمية صحيحة (0 أو أكثر).');
    }
    if ((form.mode === 'add' || form.mode === 'subtract') && qty === 0) {
      return onError('الكمية يجب أن تكون أكبر من صفر في الإضافة أو الخصم.');
    }
    if (!form.reason.trim()) {
      return onError('يرجى كتابة سبب التسوية المخزنية.');
    }
    if (isAddingOrSetting && form.expiry_date && !isValidDateString(form.expiry_date)) {
      return onError('تاريخ الصلاحية المدخل غير صالح.');
    }

    setSaving(true);
    try {
      const payload = {
        mode: form.mode,
        quantity: qty,
        reason: form.reason.trim(),
        ...(isAddingOrSetting
          ? {
              expiry_date: form.expiry_date || null,
              batch_code: form.batch_code.trim(),
            }
          : {
              batch_id: form.batch_id ? Number(form.batch_id) : null,
            }),
      };

      const data = await api.post(`/inventory/products/${product.id}/adjust-stock`, payload);
      onSuccess(`${data?.message || 'تم تنفيذ التسوية'} — الرصيد الجديد: ${formatQty(data?.stock_qty)}`);
    } catch (err) {
      if (err.status !== 401) {
        onError(err.message || 'تعذر تنفيذ التسوية المخزنية.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(product)}
      title={`تسوية مخزنية: ${product.name}`}
      icon={<SlidersHorizontal size={16} color="#fbbf24" />}
      onClose={saving ? undefined : onClose}
      footer={
        <>
          <button type="button" className="df-btn" onClick={onClose} disabled={saving}>
            إلغاء
          </button>
          <button
            type="submit"
            form="adjust-stock-form"
            className="df-btn df-btn-success"
            disabled={saving}
          >
            {saving && <RefreshCw size={14} className="df-spin" />}
            تنفيذ التسوية
          </button>
        </>
      }
    >
      <div className="df-alert df-alert-info" style={{ margin: 0 }}>
        <span>
          الرصيد الحالي:{' '}
          <strong className="df-num">
            {formatQty(product.stock_qty)} {product.unit || ''}
          </strong>
          {product.active_batches_count > 0 ? ` • (${product.active_batches_count} تشغيلة نشطة)` : ''}
        </span>
      </div>

      <form
        id="adjust-stock-form"
        onSubmit={handleSubmit}
        noValidate
        style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
      >
        <div>
          <label className="df-label">نوع التسوية</label>
          <select
            className="df-select"
            value={form.mode}
            onChange={(e) => setForm((prev) => ({ ...prev, mode: e.target.value, batch_id: '' }))}
          >
            <option value="add">إضافة للرصيد (أول مدة / زيادة)</option>
            <option value="subtract">خصم من الرصيد (تالف / عجز)</option>
            <option value="set">تعيين الرصيد الفعلي (جرد)</option>
          </select>
        </div>

        <div>
          <label className="df-label">
            الكمية <span className="df-required">*</span>
          </label>
          <input
            type="number"
            step="any"
            min="0"
            className="df-input df-num"
            placeholder="0"
            value={form.quantity}
            onChange={(e) => setForm((prev) => ({ ...prev, quantity: e.target.value }))}
          />
        </div>

        {isAddingOrSetting ? (
          <div className="df-form-grid">
            <div>
              <label className="df-label">تاريخ الصلاحية للتشغيلة (اختياري)</label>
              <input
                type="date"
                className="df-input df-num"
                value={form.expiry_date}
                onChange={(e) => setForm((prev) => ({ ...prev, expiry_date: e.target.value }))}
              />
            </div>
            <div>
              <label className="df-label">رقم التشغيلة (اختياري)</label>
              <input
                type="text"
                className="df-input"
                placeholder="مثال: B-01"
                value={form.batch_code}
                onChange={(e) => setForm((prev) => ({ ...prev, batch_code: e.target.value }))}
              />
            </div>
          </div>
        ) : (
          activeBatches.length > 0 && (
            <div>
              <label className="df-label">الخصم من تشغيلة محددة (اختياري)</label>
              <select
                className="df-select"
                value={form.batch_id}
                onChange={(e) => setForm((prev) => ({ ...prev, batch_id: e.target.value }))}
              >
                <option value="">تلقائي (الأقرب انتهاءً للصلاحية ثم الأقدم شراءً)</option>
                {activeBatches.map((batch) => (
                  <option key={batch.id} value={batch.id}>
                    تشغيلة #{batch.id} — متاح: {formatQty(batch.remaining_qty)} | صلاحية:{' '}
                    {batch.expiry_date ? formatDateOnly(batch.expiry_date) : 'بدون'}
                  </option>
                ))}
              </select>
            </div>
          )
        )}

        <div>
          <label className="df-label">
            السبب <span className="df-required">*</span>
          </label>
          <input
            type="text"
            className="df-input"
            placeholder="مثال: رصيد أول مدة / تالف / فرق جرد"
            value={form.reason}
            onChange={(e) => setForm((prev) => ({ ...prev, reason: e.target.value }))}
          />
        </div>
      </form>
    </Modal>
  );
}

/* --------------------------------------------------------------------------
   5. نافذة عرض وتعديل تشغيلات الصنف وتواريخ الصلاحية (FEFO -> FIFO)
   -------------------------------------------------------------------------- */
function ProductBatchesModal({ product, onClose, onUpdated, onError }) {
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingBatchId, setEditingBatchId] = useState(null);
  const [editForm, setEditForm] = useState({ expiry_date: '', batch_code: '', notes: '' });
  const [saving, setSaving] = useState(false);

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const productId = product?.id;

  const loadBatches = useCallback(async () => {
    if (!productId) return;
    setLoading(true);
    try {
      const data = await api.get(`/inventory/products/${productId}/batches`);
      setBatches(Array.isArray(data) ? data : []);
    } catch (err) {
      if (err.status !== 401) {
        onErrorRef.current?.(err.message || 'تعذر تحميل تشغيلات الصنف.');
      }
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    setEditingBatchId(null);
    loadBatches();
  }, [loadBatches]);

  if (!product) return null;

  const startEdit = (batch) => {
    setEditingBatchId(batch.id);
    setEditForm({
      expiry_date: batch.expiry_date ? formatDateOnly(batch.expiry_date) : '',
      batch_code: batch.batch_code || '',
      notes: batch.notes || '',
    });
  };

  const handleSaveBatch = async (batchId) => {
    if (editForm.expiry_date && !isValidDateString(editForm.expiry_date)) {
      return onError('تاريخ الصلاحية المدخل غير صالح.');
    }

    setSaving(true);
    try {
      const data = await api.patch(`/inventory/products/${product.id}/batches/${batchId}`, {
        expiry_date: editForm.expiry_date || null,
        batch_code: editForm.batch_code.trim(),
        notes: editForm.notes.trim(),
      });
      setEditingBatchId(null);
      await loadBatches();
      onUpdated(data?.message || 'تم تحديث بيانات التشغيلة بنجاح.', data);
    } catch (err) {
      if (err.status !== 401) {
        onError(err.message || 'تعذر تحديث بيانات التشغيلة.');
      }
    } finally {
      setSaving(false);
    }
  };

  const activeCount = batches.filter((b) => Number(b.remaining_qty) > 0).length;

  return (
    <Modal
      isOpen={Boolean(product)}
      title={`تشغيلات الصنف: ${product.name}`}
      icon={<Layers size={16} color="#38bdf8" />}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="df-btn" onClick={loadBatches} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'df-spin' : ''} /> تحديث
          </button>
          <button type="button" className="df-btn df-btn-primary" onClick={onClose}>
            إغلاق
          </button>
        </>
      }
    >
      <div className="df-alert df-alert-info" style={{ margin: 0 }}>
        <span>
          إجمالي الرصيد المتاح:{' '}
          <strong className="df-num">
            {formatQty(product.stock_qty)} {product.unit || ''}
          </strong>{' '}
          • عدد التشغيلات النشطة: <strong className="df-num">{activeCount}</strong> — يُخصَم البيع
          تلقائياً من التشغيلة الموسومة بـ «يُباع أولاً» (FEFO ← FIFO).
        </span>
      </div>

      {loading ? (
        <div className="df-empty">
          <RefreshCw size={20} color="#0b74de" className="df-spin" />
          <span>جاري تحميل التشغيلات...</span>
        </div>
      ) : batches.length === 0 ? (
        <div className="df-empty">
          <Layers size={28} color="#94a3b8" />
          <span>لا توجد تشغيلات مسجلة لهذا الصنف بعد.</span>
        </div>
      ) : (
        <div className="df-table-wrap df-table-scroll">
          <table className="df-table df-table-light">
            <thead>
              <tr>
                <th>التشغيلة</th>
                <th>المصدر / الملاحظات</th>
                <th className="df-text-center">تاريخ الصلاحية</th>
                <th className="df-text-center">المتبقي / الوارد</th>
                <th className="df-text-center">التكلفة</th>
                <th className="df-text-center">تعديل</th>
              </tr>
            </thead>
            <tbody>
              {batches.map((batch) => {
                const isEditing = editingBatchId === batch.id;
                const isEmpty = Number(batch.remaining_qty) <= 0;

                return (
                  <tr key={batch.id} style={isEmpty ? { opacity: 0.55 } : undefined}>
                    <td>
                      <strong className="df-mono">#{batch.id}</strong>
                      {batch.batch_code && (
                        <div className="df-hint df-mono" style={{ display: 'block' }}>
                          {batch.batch_code}
                        </div>
                      )}
                      {batch.is_next_to_sell && (
                        <span className="df-badge df-badge-info" style={{ marginTop: 4 }}>
                          يُباع أولاً
                        </span>
                      )}
                      {isEmpty && (
                        <span className="df-badge df-badge-muted" style={{ marginTop: 4 }}>
                          مستنفدة
                        </span>
                      )}
                    </td>

                    <td>
                      {isEditing ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                          <input
                            className="df-input"
                            placeholder="رقم التشغيلة"
                            value={editForm.batch_code}
                            onChange={(e) =>
                              setEditForm((prev) => ({ ...prev, batch_code: e.target.value }))
                            }
                          />
                          <input
                            className="df-input"
                            placeholder="ملاحظات"
                            value={editForm.notes}
                            onChange={(e) =>
                              setEditForm((prev) => ({ ...prev, notes: e.target.value }))
                            }
                          />
                        </div>
                      ) : (
                        <div>
                          <div style={{ fontWeight: 700, color: '#1b2a4a' }}>
                            {batch.purchase_invoice_number
                              ? `فاتورة ${batch.purchase_invoice_number}`
                              : batch.notes || 'تسوية / رصيد افتتاحي'}
                          </div>
                          {batch.supplier_name && (
                            <div className="df-hint">المورد: {batch.supplier_name}</div>
                          )}
                          <div className="df-hint" style={{ display: 'block' }}>
                            {formatDateTime(batch.received_at)}
                          </div>
                        </div>
                      )}
                    </td>

                    <td className="df-text-center">
                      {isEditing ? (
                        <input
                          type="date"
                          className="df-input df-num"
                          value={editForm.expiry_date}
                          onChange={(e) =>
                            setEditForm((prev) => ({ ...prev, expiry_date: e.target.value }))
                          }
                        />
                      ) : (
                        <ExpiryBadge date={batch.expiry_date} />
                      )}
                    </td>

                    <td className="df-text-center df-num">
                      <strong style={{ color: isEmpty ? '#64748b' : '#15803d' }}>
                        {formatQty(batch.remaining_qty)}
                      </strong>{' '}
                      / {formatQty(batch.received_qty)}
                    </td>

                    <td className="df-text-center df-num">
                      {formatMoney(batch.unit_cost, 'ج.م')}
                    </td>

                    <td className="df-text-center">
                      {isEditing ? (
                        <div className="df-prod-actions">
                          <button
                            type="button"
                            className="df-btn df-btn-success df-btn-sm"
                            disabled={saving}
                            onClick={() => handleSaveBatch(batch.id)}
                          >
                            <Save size={12} /> حفظ
                          </button>
                          <button
                            type="button"
                            className="df-btn df-btn-sm"
                            disabled={saving}
                            onClick={() => setEditingBatchId(null)}
                          >
                            إلغاء
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="df-btn df-btn-soft-primary df-btn-sm"
                          onClick={() => startEdit(batch)}
                          title="تعديل تاريخ الصلاحية أو رقم التشغيلة"
                        >
                          <Edit size={12} /> تعديل
                        </button>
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

/* --------------------------------------------------------------------------
   6. المكوّن الرئيسي: إدارة الأصناف والمخزون
   -------------------------------------------------------------------------- */
export default function ProductsPage({ token }) {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [suppliers, setSuppliers] = useState([]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  // نموذج إضافة / تعديل صنف
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editingHasBatches, setEditingHasBatches] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [uploading, setUploading] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);

  // النوافذ الفرعية
  const [quickAdd, setQuickAdd] = useState({ isOpen: false, type: 'category', name: '', saving: false });
  const [confirmToggleProduct, setConfirmToggleProduct] = useState(null);
  const [toggling, setToggling] = useState(false);
  const [adjustProduct, setAdjustProduct] = useState(null);
  const [batchesProduct, setBatchesProduct] = useState(null);
  const [stockCardProduct, setStockCardProduct] = useState(null);
  const [barcodeProduct, setBarcodeProduct] = useState(null);

  const { alert, showAlert, clearAlert } = useAlert({ autoClearMs: 5000, scrollOnError: true });
  const handleError = useCallback((msg) => showAlert('error', msg), [showAlert]);
  const loadSeqRef = useRef(0);

  const loadProducts = useCallback(
    async (q = search, st = statusFilter) => {
      const seq = ++loadSeqRef.current;
      setLoading(true);
      try {
        const data = await api.get('/inventory/products', { params: { search: q, status: st } });
        if (seq === loadSeqRef.current) {
          setProducts(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        if (err.status !== 401 && seq === loadSeqRef.current) {
          showAlert('error', err.message || 'تعذر تحميل قائمة الأصناف.');
        }
      } finally {
        if (seq === loadSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [search, statusFilter, showAlert]
  );

  const loadLookups = useCallback(async () => {
    try {
      const [catsData, brandsData, suppliersData] = await Promise.all([
        api.get('/inventory/categories'),
        api.get('/inventory/brands'),
        api.get('/purchases/suppliers'),
      ]);
      setCategories(Array.isArray(catsData) ? catsData : []);
      setBrands(Array.isArray(brandsData) ? brandsData : []);
      setSuppliers(Array.isArray(suppliersData) ? suppliersData : []);
    } catch (err) {
      if (err.status !== 401) {
        showAlert('error', err.message || 'تعذر تحميل التصنيفات أو الماركات أو الموردين.');
      }
    }
  }, [showAlert]);

  useEffect(() => {
    loadLookups();
    loadProducts('', 'all');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // إحصاءات سريعة للأصناف المعروضة حالياً
  const stats = useMemo(() => {
    let activeCount = 0;
    let lowStockCount = 0;
    let expiringCount = 0;

    products.forEach((p) => {
      const stock = Number(p.stock_qty || 0);
      if (p.is_active) activeCount += 1;
      if (p.is_active && stock <= Number(p.min_stock_alert ?? 5)) lowStockCount += 1;
      const expStatus = getExpiryStatus(p.expiry_date);
      if (stock > 0 && (expStatus === 'expired' || expStatus === 'soon')) {
        expiringCount += 1;
      }
    });

    return { total: products.length, activeCount, lowStockCount, expiringCount };
  }, [products]);

  // --- إدارة الإضافة والتعديل ---
  const openCreateForm = () => {
    setEditingId(null);
    setEditingHasBatches(false);
    setForm(EMPTY_FORM);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openEditForm = (product) => {
    setEditingId(product.id);
    setEditingHasBatches(Number(product.active_batches_count || 0) > 0);
    setForm({
      name: product.name || '',
      barcode: product.barcode || '',
      category_ids: (product.categories || []).map((c) => c.id),
      brand_id: product.brand_id || '',
      supplier_id: product.supplier_id || '',
      unit: product.unit || 'قطعة',
      cost_price: product.cost_price ?? '',
      sale_price: product.sale_price ?? '',
      discount_price: product.discount_price ?? '',
      min_stock_alert: product.min_stock_alert ?? '5',
      description: product.description || '',
      show_online: product.show_online !== false,
      image_url: product.image_url || '',
      expiry_date: product.expiry_date ? formatDateOnly(product.expiry_date) : '',
    });
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const data = await api.post('/inventory/upload', fd);
      setForm((prev) => ({ ...prev, image_url: data?.image_url || '' }));
      showAlert('success', 'تم رفع صورة المنتج بنجاح.');
    } catch (err) {
      if (err.status !== 401) {
        showAlert('error', err.message || 'فشل رفع صورة المنتج.');
      }
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      return showAlert('error', 'يرجى إدخال اسم الصنف.');
    }
    const salePrice = Number(form.sale_price);
    if (form.sale_price === '' || !Number.isFinite(salePrice) || salePrice <= 0) {
      return showAlert('error', 'سعر البيع يجب أن يكون رقماً أكبر من صفر.');
    }
    if (form.expiry_date && !editingHasBatches && !isValidDateString(form.expiry_date)) {
      return showAlert('error', 'تاريخ الصلاحية المدخل غير صالح.');
    }

    const payload = {
      ...form,
      name: form.name.trim(),
      barcode: form.barcode.trim() || null,
      brand_id: form.brand_id ? Number(form.brand_id) : null,
      supplier_id: form.supplier_id ? Number(form.supplier_id) : null,
      expiry_date: form.expiry_date || null,
    };

    setSavingProduct(true);
    try {
      if (editingId) {
        await api.put(`/inventory/products/${editingId}`, payload);
        showAlert('success', 'تم تحديث بيانات الصنف بنجاح.');
      } else {
        await api.post('/inventory/products', payload);
        showAlert('success', 'تم إضافة الصنف بنجاح.');
      }
      setShowForm(false);
      setEditingId(null);
      setEditingHasBatches(false);
      setForm(EMPTY_FORM);
      await loadProducts(search, statusFilter);
    } catch (err) {
      if (err.status !== 401) {
        showAlert('error', err.message || 'حدث خطأ أثناء حفظ الصنف.');
      }
    } finally {
      setSavingProduct(false);
    }
  };

  // --- إضافة سريعة لتصنيف أو ماركة (بديل window.prompt) ---
  const handleQuickAddSubmit = async (e) => {
    e.preventDefault();
    const cleanName = quickAdd.name.trim();
    if (!cleanName) {
      return showAlert('error', quickAdd.type === 'category' ? 'اسم التصنيف مطلوب.' : 'اسم الماركة مطلوب.');
    }

    setQuickAdd((prev) => ({ ...prev, saving: true }));
    try {
      const endpoint = quickAdd.type === 'category' ? '/inventory/categories' : '/inventory/brands';
      const created = await api.post(endpoint, { name: cleanName });
      await loadLookups();

      if (quickAdd.type === 'category' && created?.id) {
        setForm((prev) => ({ ...prev, category_ids: [...prev.category_ids, created.id] }));
        showAlert('success', `تم إضافة التصنيف "${cleanName}" وتحديده.`);
      } else if (created?.id) {
        setForm((prev) => ({ ...prev, brand_id: String(created.id) }));
        showAlert('success', `تم إضافة الماركة "${cleanName}" واختيارها.`);
      }
      setQuickAdd({ isOpen: false, type: 'category', name: '', saving: false });
    } catch (err) {
      setQuickAdd((prev) => ({ ...prev, saving: false }));
      if (err.status !== 401) {
        showAlert('error', err.message || 'تعذر الإضافة.');
      }
    }
  };

  // --- أرشفة / إعادة تفعيل الصنف (بديل window.confirm) ---
  const handleConfirmToggle = async () => {
    if (!confirmToggleProduct) return;
    setToggling(true);
    try {
      const updated = await api.patch(`/inventory/products/${confirmToggleProduct.id}/toggle-active`);
      showAlert(
        'success',
        updated?.is_active
          ? `تم إعادة تفعيل الصنف "${confirmToggleProduct.name}".`
          : `تم أرشفة الصنف "${confirmToggleProduct.name}".`
      );
      setConfirmToggleProduct(null);
      await loadProducts(search, statusFilter);
    } catch (err) {
      if (err.status !== 401) {
        showAlert('error', err.message || 'تعذر تغيير حالة الصنف.');
      }
    } finally {
      setToggling(false);
    }
  };

  return (
    <div className="df-page">
      <style>{PRODUCTS_STYLES}</style>

      {/* الشريط العلوي */}
      <PageHeader
        title="إدارة الأصناف والمخزون"
        subtitle="إضافة وتعديل الأصناف، ربطها بالموردين، تتبع التشغيلات وتواريخ الصلاحية (FEFO ← FIFO)"
        icon={<Package size={20} />}
        actions={
          <>
            <button
              type="button"
              className="df-btn"
              onClick={() => {
                loadLookups();
                loadProducts(search, statusFilter);
              }}
              disabled={loading}
            >
              <RefreshCw size={15} className={loading ? 'df-spin' : ''} /> تحديث
            </button>
            <button
              type="button"
              className={`df-btn ${showForm ? '' : 'df-btn-success'}`}
              onClick={() => (showForm ? setShowForm(false) : openCreateForm())}
            >
              {showForm ? (
                <>
                  <X size={15} /> إغلاق النموذج
                </>
              ) : (
                <>
                  <Plus size={16} /> إضافة صنف جديد
                </>
              )}
            </button>
          </>
        }
      />

      {/* شريط التنبيهات */}
      <AlertBanner type={alert.type} text={alert.text} onClose={clearAlert} />

      {/* تنبيه الأصناف القريبة من الانتهاء أو المنتهية */}
      {stats.expiringCount > 0 && statusFilter !== 'expiring' && (
        <div className="df-alert df-alert-error">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <AlertTriangle size={17} />
            تنبيه: يوجد <strong className="df-num">{stats.expiringCount}</strong> صنف منتهي الصلاحية أو
            ينتهي خلال 30 يوماً!
          </span>
          <button
            type="button"
            className="df-btn df-btn-danger df-btn-sm"
            onClick={() => {
              setStatusFilter('expiring');
              loadProducts(search, 'expiring');
            }}
          >
            عرض الأصناف
          </button>
        </div>
      )}

      {/* بطاقات ملخص سريعة */}
      <div className="df-stats-grid">
        <StatCard label="الأصناف المعروضة" value={stats.total} tone="navy" />
        <StatCard label="الأصناف النشطة" value={stats.activeCount} tone="success" />
        <StatCard label="منخفضة المخزون" value={stats.lowStockCount} tone="warning" />
        <StatCard label="قاربت على الانتهاء / منتهية" value={stats.expiringCount} tone="danger" />
      </div>

      {/* نموذج الإضافة / التعديل */}
      {showForm && (
        <ProductFormPanel
          editingId={editingId}
          hasActiveBatches={editingHasBatches}
          form={form}
          setForm={setForm}
          categories={categories}
          brands={brands}
          suppliers={suppliers}
          uploading={uploading}
          saving={savingProduct}
          onImageUpload={handleImageUpload}
          onQuickAdd={(type) => setQuickAdd({ isOpen: true, type, name: '', saving: false })}
          onOpenBatches={() => {
            const target = products.find((p) => p.id === editingId);
            if (target) setBatchesProduct(target);
          }}
          onSubmit={handleSubmit}
          onClose={() => setShowForm(false)}
        />
      )}

      {/* جدول الأصناف */}
      <section className="df-panel">
        <div className="df-panel-header">
          <h3 className="df-panel-title">
            <Package size={16} color="#38bdf8" /> قائمة الأصناف ({products.length})
          </h3>

          <div className="df-prod-filters">
            <select
              className="df-select"
              style={{ width: 'auto', minWidth: 170 }}
              value={statusFilter}
              onChange={(e) => {
                const nextStatus = e.target.value;
                setStatusFilter(nextStatus);
                loadProducts(search, nextStatus);
              }}
            >
              <option value="all">الكل</option>
              <option value="active">النشطة فقط</option>
              <option value="archived">المؤرشفة</option>
              <option value="expiring">قاربت على الانتهاء / منتهية</option>
            </select>

            <div className="df-input-wrap" style={{ minWidth: 220 }}>
              <span className="df-input-icon">
                <Search size={14} />
              </span>
              <input
                type="text"
                className="df-input df-input-with-icon"
                placeholder="بحث بالاسم أو الباركود..."
                value={search}
                onChange={(e) => {
                  const nextSearch = e.target.value;
                  setSearch(nextSearch);
                  loadProducts(nextSearch, statusFilter);
                }}
              />
            </div>
          </div>
        </div>

        <div className="df-panel-body">
          <div className="df-table-wrap">
            <table className="df-table df-table-light">
              <thead>
                <tr>
                  <th style={{ width: 62 }}>الصورة</th>
                  <th>الصنف</th>
                  <th className="df-text-center">السعر</th>
                  <th className="df-text-center">الرصيد</th>
                  <th className="df-text-center">أقرب صلاحية</th>
                  <th className="df-text-center">المتجر</th>
                  <th className="df-text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading && products.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="df-empty">
                      <RefreshCw size={20} color="#0b74de" className="df-spin" />
                      <span>جاري تحميل الأصناف...</span>
                    </td>
                  </tr>
                ) : products.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="df-empty">
                      <Package size={28} color="#94a3b8" />
                      <span>لا توجد أصناف مطابقة للبحث أو التصفية.</span>
                    </td>
                  </tr>
                ) : (
                  products.map((product) => {
                    const isLow = Number(product.stock_qty) <= Number(product.min_stock_alert ?? 5);
                    const imgUrl = resolveAssetUrl(product.image_url);
                    const batchCount = Number(product.active_batches_count || 0);

                    return (
                      <tr key={product.id} style={{ opacity: product.is_active ? 1 : 0.58 }}>
                        <td>
                          {imgUrl ? (
                            <img src={imgUrl} alt={product.name} className="df-prod-thumb" loading="lazy" />
                          ) : (
                            <div className="df-prod-thumb-empty">
                              <Package size={16} />
                            </div>
                          )}
                        </td>

                        <td>
                          <div>
                            <strong>{product.name}</strong>
                            {!product.is_active && (
                              <span className="df-badge df-badge-danger" style={{ marginRight: 6 }}>
                                مؤرشف
                              </span>
                            )}
                          </div>
                          <div style={{ marginTop: 3, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                            {product.barcode ? (
                              <span className="df-barcode-pill">{product.barcode}</span>
                            ) : (
                              <span className="df-hint" style={{ marginTop: 0 }}>بدون باركود</span>
                            )}
                            {product.brand_name && (
                              <span className="df-hint" style={{ marginTop: 0 }}>• {product.brand_name}</span>
                            )}
                            {product.supplier_name && (
                              <span className="df-hint" style={{ marginTop: 0 }}>• المورد: {product.supplier_name}</span>
                            )}
                          </div>
                        </td>

                        <td className="df-text-center df-num">
                          {product.discount_price ? (
                            <>
                              <span className="df-prod-old-price">{formatMoney(product.sale_price)}</span>
                              <strong style={{ color: '#15803d' }}>
                                {formatMoney(product.discount_price, 'ج.م')}
                              </strong>
                            </>
                          ) : (
                            <strong>{formatMoney(product.sale_price, 'ج.م')}</strong>
                          )}
                          {product.cost_price !== undefined && (
                            <div className="df-hint" style={{ display: 'block' }}>
                              تكلفة: {formatMoney(product.cost_price)}
                            </div>
                          )}
                        </td>

                        <td className="df-text-center df-num">
                          <div>
                            <span className={`df-badge ${isLow ? 'df-badge-danger' : 'df-badge-success'}`}>
                              {formatQty(product.stock_qty)} {product.unit}
                            </span>
                          </div>
                          {batchCount > 0 && (
                            <button
                              type="button"
                              className="df-prod-batch-btn"
                              onClick={() => setBatchesProduct(product)}
                              title="عرض وتعديل تشغيلات الصنف وتواريخ الصلاحية"
                            >
                              <Layers size={11} /> {batchCount} تشغيلة
                            </button>
                          )}
                        </td>

                        <td className="df-text-center">
                          <ExpiryBadge date={product.expiry_date} />
                        </td>

                        <td className="df-text-center">
                          {product.show_online ? (
                            <span className="df-badge df-badge-success">
                              <Globe size={12} /> ظاهر
                            </span>
                          ) : (
                            <span className="df-badge df-badge-muted">
                              <EyeOff size={12} /> مخفي
                            </span>
                          )}
                        </td>

                        <td className="df-text-center">
                          <div className="df-prod-actions">
                            <button
                              type="button"
                              className="df-btn df-btn-soft-primary df-btn-sm"
                              title="تعديل"
                              onClick={() => openEditForm(product)}
                            >
                              <Edit size={13} />
                            </button>
                            <button
                              type="button"
                              className="df-btn df-btn-sm"
                              title="التشغيلات وتواريخ الصلاحية"
                              onClick={() => setBatchesProduct(product)}
                            >
                              <Layers size={13} />
                            </button>
                            <button
                              type="button"
                              className="df-btn df-btn-sm"
                              title="كارت الصنف (سجل الحركة)"
                              onClick={() => setStockCardProduct(product)}
                            >
                              <History size={13} />
                            </button>
                            <button
                              type="button"
                              className="df-btn df-btn-sm"
                              title="طباعة ملصق الباركود"
                              onClick={() => setBarcodeProduct(product)}
                            >
                              <Printer size={13} />
                            </button>
                            <button
                              type="button"
                              className="df-btn df-btn-warning df-btn-sm"
                              title="تسوية مخزنية"
                              onClick={() => setAdjustProduct(product)}
                            >
                              <SlidersHorizontal size={13} />
                            </button>
                            <button
                              type="button"
                              className={`df-btn df-btn-sm ${
                                product.is_active ? 'df-btn-soft-danger' : 'df-btn-success'
                              }`}
                              title={product.is_active ? 'أرشفة' : 'تفعيل'}
                              onClick={() => setConfirmToggleProduct(product)}
                            >
                              <Power size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* نافذة إضافة تصنيف / ماركة سريعة */}
      <Modal
        isOpen={quickAdd.isOpen}
        size="sm"
        title={quickAdd.type === 'category' ? 'إضافة تصنيف جديد' : 'إضافة ماركة جديدة'}
        icon={<Plus size={16} color="#38bdf8" />}
        onClose={
          quickAdd.saving
            ? undefined
            : () => setQuickAdd({ isOpen: false, type: 'category', name: '', saving: false })
        }
        footer={
          <>
            <button
              type="button"
              className="df-btn"
              disabled={quickAdd.saving}
              onClick={() => setQuickAdd({ isOpen: false, type: 'category', name: '', saving: false })}
            >
              إلغاء
            </button>
            <button
              type="submit"
              form="quick-add-form"
              className="df-btn df-btn-primary"
              disabled={quickAdd.saving}
            >
              {quickAdd.saving && <RefreshCw size={14} className="df-spin" />} حفظ
            </button>
          </>
        }
      >
        <form id="quick-add-form" onSubmit={handleQuickAddSubmit} noValidate>
          <label className="df-label">
            {quickAdd.type === 'category' ? 'اسم التصنيف' : 'اسم الماركة'}{' '}
            <span className="df-required">*</span>
          </label>
          <input
            autoFocus
            type="text"
            className="df-input"
            value={quickAdd.name}
            onChange={(e) => setQuickAdd((prev) => ({ ...prev, name: e.target.value }))}
            placeholder={quickAdd.type === 'category' ? 'مثال: منتجات ألبان' : 'مثال: رودي جيلاتو'}
          />
        </form>
      </Modal>

      {/* نافذة تأكيد الأرشفة / التفعيل */}
      <ConfirmDialog
        isOpen={Boolean(confirmToggleProduct)}
        title={confirmToggleProduct?.is_active ? 'أرشفة الصنف' : 'إعادة تفعيل الصنف'}
        message={
          confirmToggleProduct
            ? `هل أنت متأكد من ${
                confirmToggleProduct.is_active ? 'أرشفة (إيقاف)' : 'إعادة تفعيل'
              } الصنف "${confirmToggleProduct.name}"؟`
            : ''
        }
        confirmLabel={confirmToggleProduct?.is_active ? 'تأكيد الأرشفة' : 'تأكيد التفعيل'}
        tone={confirmToggleProduct?.is_active ? 'danger' : 'success'}
        loading={toggling}
        onConfirm={handleConfirmToggle}
        onCancel={() => setConfirmToggleProduct(null)}
      />

      {/* نافذة التسوية المخزنية */}
      {adjustProduct && (
        <AdjustStockModal
          product={adjustProduct}
          onClose={() => setAdjustProduct(null)}
          onSuccess={(msg) => {
            showAlert('success', msg);
            setAdjustProduct(null);
            loadProducts(search, statusFilter);
          }}
          onError={handleError}
        />
      )}

      {/* نافذة تشغيلات الصنف وتواريخ الصلاحية */}
      {batchesProduct && (
        <ProductBatchesModal
          product={batchesProduct}
          onClose={() => setBatchesProduct(null)}
          onUpdated={(msg, data) => {
            showAlert('success', msg);
            if (data) {
              setBatchesProduct((prev) =>
                prev
                  ? {
                      ...prev,
                      stock_qty: data.product_stock_qty ?? prev.stock_qty,
                      expiry_date: data.product_expiry_date ?? prev.expiry_date,
                    }
                  : prev
              );
            }
            loadProducts(search, statusFilter);
          }}
          onError={handleError}
        />
      )}

      {/* النوافذ القائمة */}
      {stockCardProduct && (
        <StockCardModal
          product={stockCardProduct}
          token={token}
          onClose={() => setStockCardProduct(null)}
        />
      )}
      {barcodeProduct && (
        <BarcodeModal product={barcodeProduct} onClose={() => setBarcodeProduct(null)} />
      )}
    </div>
  );
}
