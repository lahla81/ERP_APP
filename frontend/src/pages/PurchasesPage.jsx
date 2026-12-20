import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import {
  ShoppingBag,
  Plus,
  Trash2,
  CheckCircle,
  RefreshCw,
  Search,
  Building2,
  Calendar,
  Eye,
  Printer,
  X,
  ShieldAlert,
  Check,
  FileText,
  Package,
  ChevronDown,
  ChevronUp,
  Barcode,
  Copy,
  LayoutGrid,
  List,
  AlertTriangle,
} from 'lucide-react';
import { api } from '../api/client';
import {
  formatDateOnly,
  formatDateTime,
  formatMoney,
  formatQty,
  resolveAssetUrl,
} from '../utils/format';
import {
  getDaysUntilExpiry,
  getExpiryBadge,
  isValidDateString,
} from '../utils/expiry';
import { printPurchaseInvoice } from '../utils/print';

/* --------------------------------------------------------------------------
   1. تنسيقات خاصة بشاشة المشتريات فقط
      (الأزرار، الجداول، اللوحات، البطاقات، الشارات، التنبيهات، والنوافذ من daftra.css)
   -------------------------------------------------------------------------- */
const PURCHASES_STYLES = `
.df-pur-supplier-grid {
  display: grid;
  grid-template-columns: minmax(180px, 1.2fr) minmax(150px, 0.9fr) minmax(180px, 1.2fr) auto;
  gap: 10px;
  align-items: end;
}
@media (max-width: 860px) {
  .df-pur-supplier-grid { grid-template-columns: 1fr 1fr; }
}
@media (max-width: 560px) {
  .df-pur-supplier-grid { grid-template-columns: 1fr; }
}

.df-pur-search-box {
  width: 280px;
  max-width: 100%;
  flex: none;
}

.df-pur-input-clear {
  position: absolute;
  left: 8px;
  top: 50%;
  transform: translateY(-50%);
  border: 0;
  background: transparent;
  color: var(--df-text-faint);
  cursor: pointer;
  display: inline-flex;
  padding: 2px;
}
.df-pur-input-clear:hover { color: #334155; }

.df-pur-expiry-expired {
  border-color: var(--df-danger) !important;
  background: var(--df-danger-soft) !important;
}
.df-pur-expiry-soon {
  border-color: var(--df-warning) !important;
  background: #fffbeb !important;
}

/* شريط إدخال الباركود */
.df-pur-scan-bar {
  background: #f0f7ff;
  border: 1.5px solid #93c5fd;
  border-radius: var(--df-radius-lg);
  padding: 11px 12px;
  margin-bottom: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.df-pur-scan-bar.is-disabled {
  background: #f8fafc;
  border-color: var(--df-border);
  border-style: dashed;
}
.df-pur-scan-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.df-pur-scan-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: stretch;
}
.df-pur-scan-input {
  padding: 9px 36px 9px 32px !important;
  font-size: 13.5px !important;
  font-weight: 700 !important;
  border-color: #60a5fa !important;
}
.df-pur-scan-input:focus {
  border-color: var(--df-primary) !important;
  box-shadow: 0 0 0 3px rgba(11, 116, 222, 0.18) !important;
}
.df-pur-scan-mode {
  display: inline-flex;
  border: 1px solid var(--df-primary-border);
  border-radius: var(--df-radius-md);
  overflow: hidden;
  background: var(--df-bg-surface);
}
.df-pur-mode-btn {
  border: 0;
  background: transparent;
  color: var(--df-text-secondary);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 700;
  padding: 5px 10px;
  cursor: pointer;
  white-space: nowrap;
}
.df-pur-mode-btn + .df-pur-mode-btn {
  border-right: 1px solid var(--df-primary-border);
}
.df-pur-mode-btn.active {
  background: var(--df-navy);
  color: #ffffff;
}

/* مبدل العرض (جدول / بطاقات) */
.df-pur-view-switch {
  display: inline-flex;
  border: 1px solid var(--df-border-strong);
  border-radius: var(--df-radius-md);
  overflow: hidden;
  background: var(--df-bg-surface);
}
.df-pur-view-btn {
  border: 0;
  background: transparent;
  color: var(--df-text-muted);
  padding: 5px 8px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.df-pur-view-btn + .df-pur-view-btn {
  border-right: 1px solid var(--df-border-strong);
}
.df-pur-view-btn.active {
  background: var(--df-navy);
  color: #ffffff;
}

/* تمييز الصفوف */
.df-table tbody tr.is-flash {
  background: #dbeafe !important;
  transition: background-color 0.6s ease;
}
.df-table tbody tr.is-in-invoice {
  background: #f0fdf4;
}
.df-pur-row-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

/* بطاقات منتجات المورد */
.df-pur-prod-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 10px;
  max-height: 430px;
  overflow-y: auto;
  padding-left: 2px;
}
.df-pur-prod-card {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  border: 1px solid var(--df-border);
  border-radius: 7px;
  background: var(--df-bg-surface);
  padding: 0;
  overflow: hidden;
  text-align: right;
  font-family: inherit;
  cursor: pointer;
  transition: border-color 0.15s ease, box-shadow 0.15s ease, transform 0.12s ease;
}
.df-pur-prod-card:hover {
  border-color: var(--df-primary);
  box-shadow: 0 4px 10px rgba(11, 116, 222, 0.14);
  transform: translateY(-1px);
}
.df-pur-prod-card.is-in-invoice {
  border-color: var(--df-success);
  background: #f0fdf4;
}
.df-pur-prod-thumb {
  width: 100%;
  height: 82px;
  background: var(--df-bg-subtle);
  border-bottom: 1px solid var(--df-border-light);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  position: relative;
  color: var(--df-text-faint);
}
.df-pur-prod-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.df-pur-prod-corner {
  position: absolute;
  top: 6px;
  left: 6px;
  font-size: 10px;
  font-weight: 800;
  padding: 1px 6px;
  border-radius: var(--df-radius-sm);
  background: var(--df-success);
  color: #ffffff;
}
.df-pur-prod-info {
  padding: 8px 9px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
}
.df-pur-prod-name {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--df-text);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-height: 35px;
}
.df-pur-prod-footer {
  border-top: 1px solid var(--df-border-light);
  padding: 6px 9px;
  background: #fafcfe;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 11.5px;
}

/* تذييل الفاتورة وبيانات النافذة */
.df-pur-form-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--df-border-light);
}
.df-pur-total-box {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}
.df-pur-summary-chip {
  background: var(--df-bg-subtle);
  border: 1px solid var(--df-border);
  border-radius: var(--df-radius-md);
  padding: 5px 10px;
  font-size: 12px;
  font-weight: 700;
  color: #334155;
}
.df-pur-total-val {
  font-size: 19px;
  font-weight: 800;
  color: var(--df-primary);
}
.df-pur-meta-box {
  background: var(--df-bg-subtle);
  border: 1px solid var(--df-border);
  border-radius: var(--df-radius-md);
  padding: 10px 12px;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 8px 14px;
  font-size: 12px;
}
.df-pur-meta-label {
  color: var(--df-text-muted);
  font-size: 11px;
  display: block;
}
.df-pur-meta-val {
  color: var(--df-navy);
  font-weight: 700;
}
`;

/* --------------------------------------------------------------------------
   2. دوال مساعدة صغيرة لإنشاء الصفوف وحساب الإجمالي وتنبيهات الصلاحية
   -------------------------------------------------------------------------- */
const makeRowId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const createEmptyRow = () => ({
  rowId: makeRowId(),
  product_id: '',
  quantity: '1',
  unit_cost: '',
  expiry_date: '',
  batch_code: '',
});

const createRowForProduct = (product) => ({
  rowId: makeRowId(),
  product_id: String(product.id),
  quantity: '1',
  unit_cost:
    product.cost_price !== null && product.cost_price !== undefined
      ? String(product.cost_price)
      : '0',
  expiry_date: '',
  batch_code: '',
});

const calculateRowTotal = (row) => {
  if (!row.product_id) return 0;
  const qty = Number(row.quantity);
  const cost = Number(row.unit_cost);
  if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(cost) || cost < 0) return 0;
  return qty * cost;
};

const getExpiryInputMeta = (expiryDate) => {
  if (!expiryDate) {
    return { inputCls: '', hintText: 'اختياري', hintCls: '' };
  }
  const days = getDaysUntilExpiry(expiryDate);
  if (days === null) {
    return { inputCls: '', hintText: '', hintCls: '' };
  }
  if (days < 0) {
    return { inputCls: 'df-pur-expiry-expired', hintText: 'منتهي بالفعل', hintCls: 'is-danger' };
  }
  if (days <= 30) {
    const label = days === 0 ? 'اليوم' : `${days} يوم`;
    return { inputCls: 'df-pur-expiry-soon', hintText: `قريب (${label})`, hintCls: 'is-warning' };
  }
  return { inputCls: '', hintText: `صالح (${days} يوم)`, hintCls: 'is-success' };
};

/* --------------------------------------------------------------------------
   3. مكوّنات فرعية واضحة ومنفصلة داخل الصفحة
   -------------------------------------------------------------------------- */
function SupplierQuickForm({ values, onChange, onSubmit, onClose, saving }) {
  return (
    <div className="df-panel">
      <div className="df-panel-header is-light">
        <h3 className="df-panel-title">
          <Building2 size={16} color="#0b74de" />
          إضافة مورد سريع
        </h3>
        <button type="button" className="df-btn df-btn-sm" onClick={onClose}>
          إغلاق
        </button>
      </div>
      <div className="df-panel-body">
        <form onSubmit={onSubmit} className="df-pur-supplier-grid" noValidate>
          <div>
            <label className="df-label">
              اسم المورد <span className="df-required">*</span>
            </label>
            <input
              type="text"
              className="df-input"
              placeholder="اسم الشركة أو المورد"
              value={values.name}
              onChange={(e) => onChange('name', e.target.value)}
            />
          </div>
          <div>
            <label className="df-label">رقم الهاتف</label>
            <input
              type="text"
              className="df-input df-ltr"
              placeholder="010..."
              value={values.phone}
              onChange={(e) => onChange('phone', e.target.value)}
            />
          </div>
          <div>
            <label className="df-label">العنوان (اختياري)</label>
            <input
              type="text"
              className="df-input"
              placeholder="المدينة أو العنوان"
              value={values.address}
              onChange={(e) => onChange('address', e.target.value)}
            />
          </div>
          <button type="submit" className="df-btn df-btn-primary" disabled={saving}>
            {saving ? <RefreshCw size={14} className="df-spin" /> : <Plus size={15} />}
            حفظ المورد
          </button>
        </form>
      </div>
    </div>
  );
}

function SupplierProductsPanel({
  selectedSupplier,
  supplierProducts,
  filteredProducts,
  qtyInInvoiceByProduct,
  searchTerm,
  viewMode,
  onViewModeChange,
  loading,
  onAddProduct,
  onClearSearch,
}) {
  const showCounter = Boolean(selectedSupplier);
  const countLabel = searchTerm.trim()
    ? `${filteredProducts.length} / ${supplierProducts.length} صنف`
    : `${supplierProducts.length} صنف`;

  const renderContent = () => {
    if (!selectedSupplier) {
      return (
        <div className="df-empty">
          <Building2 size={32} color="#94a3b8" />
          <strong>اختر المورد من القائمة بالأعلى لعرض منتجاته هنا</strong>
          <span style={{ fontSize: 12 }}>
            ستظهر تلقائياً الأصناف المرتبطة بهذا المورد فقط لتسهيل تسجيلها بالباركود أو بالضغط عليها.
          </span>
        </div>
      );
    }

    if (loading && supplierProducts.length === 0) {
      return (
        <div className="df-empty">
          <RefreshCw size={22} color="#0b74de" className="df-spin" />
          <span>جاري تحميل منتجات المورد...</span>
        </div>
      );
    }

    if (supplierProducts.length === 0) {
      return (
        <div className="df-empty">
          <Package size={32} color="#94a3b8" />
          <strong>لا توجد أصناف مربوطة بالمورد "{selectedSupplier.name}" حالياً</strong>
          <span style={{ fontSize: 12 }}>
            يمكنك ربط الأصناف بهذا المورد من صفحة <strong>المخزون والأصناف</strong> (تعديل الصنف ← المورد).
          </span>
        </div>
      );
    }

    if (filteredProducts.length === 0) {
      return (
        <div className="df-empty">
          <Search size={28} color="#94a3b8" />
          <strong>لا توجد أصناف مطابقة للبحث "{searchTerm.trim()}" ضمن منتجات هذا المورد</strong>
          <button type="button" className="df-btn df-btn-sm" onClick={onClearSearch}>
            مسح نص البحث وعرض كل منتجات المورد
          </button>
        </div>
      );
    }

    if (viewMode === 'table') {
      return (
        <div className="df-table-wrap df-table-scroll">
          <table className="df-table df-table-light">
            <thead>
              <tr>
                <th>الصنف</th>
                <th className="df-text-center">الباركود</th>
                <th className="df-text-center">الرصيد الحالي</th>
                <th className="df-text-center">أقرب صلاحية</th>
                <th className="df-text-center">آخر تكلفة</th>
                <th className="df-text-center">إجراء</th>
              </tr>
            </thead>
            <tbody>
              {filteredProducts.map((product) => {
                const qtyAdded = qtyInInvoiceByProduct.get(String(product.id)) || 0;
                const expBadge = getExpiryBadge(product.expiry_date);
                return (
                  <tr
                    key={product.id}
                    className={`is-clickable ${qtyAdded > 0 ? 'is-in-invoice' : ''}`}
                    onClick={() => onAddProduct(product)}
                  >
                    <td>
                      <strong>{product.name}</strong>
                      {qtyAdded > 0 && (
                        <span className="df-badge df-badge-success df-num" style={{ marginRight: 7 }}>
                          بالفاتورة ×{formatQty(qtyAdded)}
                        </span>
                      )}
                    </td>
                    <td className="df-text-center">
                      {product.barcode ? (
                        <span className="df-barcode-pill">{product.barcode}</span>
                      ) : (
                        <span style={{ color: '#94a3b8' }}>بدون</span>
                      )}
                    </td>
                    <td className="df-text-center df-num">
                      <strong>{formatQty(product.stock_qty)}</strong> {product.unit || ''}
                      {product.active_batches_count > 0 && (
                        <div style={{ fontSize: 10.5, color: '#64748b' }}>
                          {product.active_batches_count} تشغيلة
                        </div>
                      )}
                    </td>
                    <td className="df-text-center df-num">
                      <span className={`df-badge ${expBadge.cls}`}>{expBadge.text}</span>
                    </td>
                    <td className="df-text-center df-num">
                      <strong style={{ color: '#0b74de' }}>
                        {formatMoney(product.cost_price, 'ج.م')}
                      </strong>
                    </td>
                    <td className="df-text-center">
                      <button
                        type="button"
                        className="df-btn df-btn-soft-primary df-btn-sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          onAddProduct(product);
                        }}
                      >
                        <Plus size={12} /> إضافة
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      );
    }

    return (
      <div className="df-pur-prod-grid">
        {filteredProducts.map((product) => {
          const qtyAdded = qtyInInvoiceByProduct.get(String(product.id)) || 0;
          const expBadge = getExpiryBadge(product.expiry_date);
          const imageUrl = resolveAssetUrl(product.image_url);
          return (
            <button
              key={product.id}
              type="button"
              className={`df-pur-prod-card ${qtyAdded > 0 ? 'is-in-invoice' : ''}`}
              onClick={() => onAddProduct(product)}
            >
              <div className="df-pur-prod-thumb">
                {imageUrl ? (
                  <img
                    src={imageUrl}
                    alt={product.name}
                    loading="lazy"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                ) : (
                  <Package size={26} />
                )}
                {qtyAdded > 0 && (
                  <span className="df-pur-prod-corner df-num">
                    بالفاتورة ×{formatQty(qtyAdded)}
                  </span>
                )}
              </div>
              <div className="df-pur-prod-info">
                <div className="df-pur-prod-name">{product.name}</div>
                {product.barcode ? (
                  <span className="df-barcode-pill" style={{ alignSelf: 'flex-start' }}>
                    {product.barcode}
                  </span>
                ) : (
                  <span style={{ fontSize: 10.5, color: '#94a3b8' }}>بدون باركود</span>
                )}
                <span className={`df-badge ${expBadge.cls}`} style={{ alignSelf: 'flex-start' }}>
                  {expBadge.text}
                </span>
              </div>
              <div className="df-pur-prod-footer df-num">
                <strong style={{ color: '#0b74de' }}>{formatMoney(product.cost_price, 'ج.م')}</strong>
                <span style={{ color: '#64748b' }}>رصيد: {formatQty(product.stock_qty)}</span>
              </div>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="df-panel">
      <div className="df-panel-header is-light">
        <h3 className="df-panel-title">
          <Package size={16} color="#0b74de" />
          {selectedSupplier ? `منتجات المورد: ${selectedSupplier.name}` : 'منتجات المورد المختار'}
          {showCounter && <span className="df-badge df-badge-info df-num">{countLabel}</span>}
        </h3>

        {selectedSupplier && supplierProducts.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 11.5, color: '#64748b' }}>اضغط على الصنف لإضافته للفاتورة</span>
            <div className="df-pur-view-switch">
              <button
                type="button"
                onClick={() => onViewModeChange('table')}
                title="عرض جدول"
                className={`df-pur-view-btn ${viewMode === 'table' ? 'active' : ''}`}
              >
                <List size={15} />
              </button>
              <button
                type="button"
                onClick={() => onViewModeChange('grid')}
                title="عرض بطاقات"
                className={`df-pur-view-btn ${viewMode === 'grid' ? 'active' : ''}`}
              >
                <LayoutGrid size={15} />
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="df-panel-body">{renderContent()}</div>
    </div>
  );
}

function SwitchSupplierModal({ itemsCount, supplierName, onCancel, onConfirm }) {
  return (
    <div
      className="df-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="df-modal" role="dialog" aria-modal="true">
        <div className="df-panel-header">
          <h3 className="df-panel-title">
            <AlertTriangle size={16} color="#fbbf24" />
            تغيير المورد وتفريغ الفاتورة؟
          </h3>
          <button type="button" className="df-modal-close" onClick={onCancel}>
            <X size={18} />
          </button>
        </div>
        <div className="df-modal-body">
          <p style={{ margin: 0, fontSize: 13, color: '#334155', lineHeight: 1.6 }}>
            تحتوي الفاتورة الحالية على <strong>{itemsCount}</strong> بند من منتجات المورد{' '}
            <strong>{supplierName || 'الحالي'}</strong>. عند تغيير المورد سيتم تفريغ هذه البنود حتى لا
            تختلط منتجات موردين مختلفين في فاتورة واحدة.
          </p>
        </div>
        <div className="df-modal-footer">
          <button type="button" className="df-btn" onClick={onCancel}>
            إلغاء والبقاء
          </button>
          <button type="button" className="df-btn df-btn-danger" onClick={onConfirm}>
            تغيير المورد وتفريغ الفاتورة
          </button>
        </div>
      </div>
    </div>
  );
}

function InvoiceDetailsModal({ invoice, items, loading, onClose, onPrint }) {
  return (
    <div
      className="df-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="df-modal df-modal-lg" role="dialog" aria-modal="true">
        <div className="df-panel-header">
          <h3 className="df-panel-title">
            <FileText size={16} color="#38bdf8" />
            تفاصيل فاتورة الشراء: {invoice.invoice_number}
          </h3>
          <button type="button" className="df-modal-close" onClick={onClose} title="إغلاق (Esc)">
            <X size={18} />
          </button>
        </div>

        <div className="df-modal-body">
          <div className="df-pur-meta-box df-num">
            <div>
              <span className="df-pur-meta-label">رقم الفاتورة</span>
              <span className="df-pur-meta-val df-mono">{invoice.invoice_number}</span>
            </div>
            <div>
              <span className="df-pur-meta-label">المورد</span>
              <span className="df-pur-meta-val">{invoice.supplier_name || 'مورد نقدي'}</span>
            </div>
            <div>
              <span className="df-pur-meta-label">التاريخ</span>
              <span className="df-pur-meta-val">{formatDateTime(invoice.created_at)}</span>
            </div>
            <div>
              <span className="df-pur-meta-label">الإجمالي</span>
              <span className="df-pur-meta-val" style={{ color: '#0b74de' }}>
                {formatMoney(invoice.total_amount, 'ج.م')}
              </span>
            </div>
            {invoice.notes && (
              <div style={{ gridColumn: '1 / -1' }}>
                <span className="df-pur-meta-label">ملاحظات</span>
                <span className="df-pur-meta-val">{invoice.notes}</span>
              </div>
            )}
          </div>

          {loading ? (
            <div className="df-empty">
              <RefreshCw size={20} color="#0b74de" className="df-spin" />
              <span>جاري تحميل أصناف الفاتورة...</span>
            </div>
          ) : items.length === 0 ? (
            <div className="df-empty">لا توجد أصناف مسجلة لهذه الفاتورة.</div>
          ) : (
            <div className="df-table-wrap">
              <table className="df-table df-table-light">
                <thead>
                  <tr>
                    <th>الصنف</th>
                    <th className="df-text-center">الباركود</th>
                    <th className="df-text-center">الكمية</th>
                    <th className="df-text-center">سعر الشراء</th>
                    <th className="df-text-center">تاريخ الصلاحية</th>
                    <th className="df-text-left">الإجمالي</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => {
                    const badge = getExpiryBadge(item.expiry_date);
                    return (
                      <tr key={item.id}>
                        <td>
                          <strong>{item.product_name || `#${item.product_id}`}</strong>
                        </td>
                        <td className="df-text-center df-mono" style={{ color: '#64748b' }}>
                          {item.barcode || '—'}
                        </td>
                        <td className="df-text-center df-num">
                          {formatQty(item.quantity)} {item.unit || ''}
                        </td>
                        <td className="df-text-center df-num">
                          {formatMoney(item.unit_cost, 'ج.م')}
                        </td>
                        <td className="df-text-center df-num">
                          <span className={`df-badge ${badge.cls}`}>{badge.text}</span>
                        </td>
                        <td className="df-text-left df-num" style={{ fontWeight: 800, color: '#0b74de' }}>
                          {formatMoney(item.subtotal, 'ج.م')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="df-modal-footer">
          <button
            type="button"
            className="df-btn df-btn-primary"
            disabled={loading || items.length === 0}
            onClick={onPrint}
          >
            <Printer size={14} /> طباعة الفاتورة
          </button>
          <button type="button" className="df-btn" onClick={onClose}>
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------------------
   4. المكوّن الرئيسي: صفحة المشتريات وتوريد المخزون
   -------------------------------------------------------------------------- */
export default function PurchasesPage() {
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [companyInfo, setCompanyInfo] = useState(null);

  // إضافة مورد سريع (مطوية افتراضياً للحفاظ على فصل الموردين عن المشتريات)
  const [showSupplierForm, setShowSupplierForm] = useState(false);
  const [newSupplier, setNewSupplier] = useState({ name: '', phone: '', address: '' });
  const [savingSupplier, setSavingSupplier] = useState(false);

  // بيانات فاتورة الشراء الجديدة
  const [supplierId, setSupplierId] = useState('');
  const [notes, setNotes] = useState('');
  const [rows, setRows] = useState([]);

  // شريط الباركود وأسلوب الإدخال
  const [barcodeTerm, setBarcodeTerm] = useState('');
  const [scanMode, setScanMode] = useState('increment'); // 'increment' | 'new_row'
  const [catalogView, setCatalogView] = useState('table'); // 'table' | 'grid'
  const [flashRowId, setFlashRowId] = useState(null);
  const [pendingSupplierSwitch, setPendingSupplierSwitch] = useState(null);

  // حالة الواجهة وسجل الفواتير
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  // نافذة تفاصيل فاتورة سابقة
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [selectedItems, setSelectedItems] = useState([]);
  const [loadingDetails, setLoadingDetails] = useState(false);

  const barcodeInputRef = useRef(null);
  const flashTimerRef = useRef(null);

  const showMessage = useCallback((type, text) => {
    setMessage({ type, text });
    if (type === 'error') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const flashRow = useCallback((rowId) => {
    setFlashRowId(rowId);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => setFlashRowId(null), 900);
  }, []);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [suppliersData, productsData, invoicesData] = await Promise.all([
        api.get('/purchases/suppliers'),
        api.get('/inventory/products', { params: { status: 'active' } }),
        api.get('/purchases/invoices'),
      ]);

      setSuppliers(Array.isArray(suppliersData) ? suppliersData : []);
      setProducts(Array.isArray(productsData) ? productsData : []);
      setInvoices(Array.isArray(invoicesData) ? invoicesData : []);
    } catch (err) {
      if (err.status !== 401) {
        showMessage('error', err.message || 'تعذر تحميل بيانات المشتريات.');
      }
    } finally {
      setLoading(false);
    }
  }, [showMessage]);

  useEffect(() => {
    loadData();
    // جلب بيانات الشركة بصمت لاستخدامها في طباعة فاتورة الشراء عند توفرها
    api.get('/company', { skipAuthRedirect: true })
      .then((data) => {
        if (data && typeof data === 'object') setCompanyInfo(data);
      })
      .catch(() => {});
  }, [loadData]);

  // اختصارات لوحة المفاتيح: Escape لإغلاق النوافذ، F2 للتركيز على الباركود
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (pendingSupplierSwitch !== null) {
          setPendingSupplierSwitch(null);
        } else if (selectedInvoice) {
          setSelectedInvoice(null);
          setSelectedItems([]);
        }
        return;
      }

      if (e.key === 'F2' && supplierId && !selectedInvoice && pendingSupplierSwitch === null) {
        e.preventDefault();
        barcodeInputRef.current?.focus();
        barcodeInputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedInvoice, pendingSupplierSwitch, supplierId]);

  // حسابات مشتقة
  const productCountBySupplier = useMemo(() => {
    const counts = new Map();
    products.forEach((product) => {
      if (product.supplier_id !== null && product.supplier_id !== undefined && product.supplier_id !== '') {
        const key = String(product.supplier_id);
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    });
    return counts;
  }, [products]);

  const selectedSupplier = useMemo(
    () => suppliers.find((s) => String(s.id) === String(supplierId)) || null,
    [suppliers, supplierId]
  );

  // منتجات المورد المختار فقط
  const supplierProducts = useMemo(() => {
    if (!supplierId) return [];
    return products.filter((p) => String(p.supplier_id ?? '') === String(supplierId));
  }, [products, supplierId]);

  const filteredSupplierProducts = useMemo(() => {
    const query = barcodeTerm.trim().toLowerCase();
    if (!query) return supplierProducts;
    return supplierProducts.filter(
      (p) =>
        String(p.name || '').toLowerCase().includes(query) ||
        String(p.barcode || '').toLowerCase().includes(query)
    );
  }, [supplierProducts, barcodeTerm]);

  const qtyInInvoiceByProduct = useMemo(() => {
    const totals = new Map();
    rows.forEach((row) => {
      if (!row.product_id) return;
      const qty = Number(row.quantity);
      const validQty = Number.isFinite(qty) && qty > 0 ? qty : 0;
      const key = String(row.product_id);
      totals.set(key, Number(((totals.get(key) || 0) + validQty).toFixed(3)));
    });
    return totals;
  }, [rows]);

  const filledRows = rows.filter((r) => r.product_id);
  const uniqueProductsCount = new Set(filledRows.map((r) => String(r.product_id))).size;
  const totalUnits = Number(
    filledRows.reduce((sum, r) => {
      const q = Number(r.quantity);
      return sum + (Number.isFinite(q) && q > 0 ? q : 0);
    }, 0).toFixed(3)
  );
  const totalAmount = rows.reduce((sum, r) => sum + calculateRowTotal(r), 0);

  const filteredInvoices = invoices.filter((inv) => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return true;
    return (
      String(inv.invoice_number || '').toLowerCase().includes(query) ||
      String(inv.supplier_name || 'مورد نقدي').toLowerCase().includes(query) ||
      String(inv.notes || '').toLowerCase().includes(query) ||
      String(inv.created_by || '').toLowerCase().includes(query)
    );
  });

  const totalHistoryAmount = invoices.reduce((sum, inv) => sum + Number(inv.total_amount || 0), 0);

  // تبديل المورد
  const applySupplierChange = useCallback((nextId) => {
    setSupplierId(nextId);
    setRows([]);
    setBarcodeTerm('');
    setPendingSupplierSwitch(null);
    setMessage({ type: '', text: '' });
    if (nextId) {
      setTimeout(() => barcodeInputRef.current?.focus(), 60);
    }
  }, []);

  const handleSupplierSelect = (nextId) => {
    if (String(nextId) === String(supplierId)) return;
    if (filledRows.length > 0) {
      setPendingSupplierSwitch(String(nextId));
      return;
    }
    applySupplierChange(String(nextId));
  };

  // إضافة صنف للفاتورة (من قارئ الباركود أو بالضغط على الصنف)
  const addProductToInvoice = useCallback(
    (product, forceNewRow = false) => {
      if (!product) return;
      const productIdStr = String(product.id);
      const shouldCreateNew = forceNewRow || scanMode === 'new_row';
      let targetRowId = null;

      setRows((prev) => {
        const cleaned = prev.filter((r) => r.product_id);

        if (!shouldCreateNew) {
          let foundIdx = -1;
          for (let i = cleaned.length - 1; i >= 0; i -= 1) {
            if (String(cleaned[i].product_id) === productIdStr) {
              foundIdx = i;
              break;
            }
          }
          if (foundIdx !== -1) {
            const target = cleaned[foundIdx];
            targetRowId = target.rowId;
            const currentQty = Number(target.quantity);
            const safeQty = Number.isFinite(currentQty) && currentQty > 0 ? currentQty : 0;
            const nextQty = Number((safeQty + 1).toFixed(3));
            return cleaned.map((r, idx) =>
              idx === foundIdx ? { ...r, quantity: String(nextQty) } : r
            );
          }
        }

        const newRow = createRowForProduct(product);
        targetRowId = newRow.rowId;
        return [...cleaned, newRow];
      });

      setTimeout(() => {
        if (targetRowId) flashRow(targetRowId);
      }, 20);
    },
    [scanMode, flashRow]
  );

  // معالجة مسح الباركود والضغط على Enter
  const handleBarcodeSubmit = (e) => {
    e.preventDefault();
    if (!supplierId) {
      showMessage('error', 'اختر المورد أولاً لعرض منتجاته والبدء في تسجيل الأصناف بالباركود.');
      return;
    }

    const term = barcodeTerm.trim();
    if (!term) {
      barcodeInputRef.current?.focus();
      return;
    }
    const lowerTerm = term.toLowerCase();

    let match = supplierProducts.find(
      (p) => p.barcode && String(p.barcode).trim().toLowerCase() === lowerTerm
    );
    if (!match) {
      match = supplierProducts.find((p) => String(p.name || '').trim().toLowerCase() === lowerTerm);
    }
    if (!match && filteredSupplierProducts.length === 1) {
      match = filteredSupplierProducts[0];
    }

    if (match) {
      addProductToInvoice(match);
      setBarcodeTerm('');
      showMessage('success', `تمت إضافة "${match.name}" إلى الفاتورة.`);
      setTimeout(() => barcodeInputRef.current?.focus(), 20);
      return;
    }

    const otherProduct = products.find(
      (p) => p.barcode && String(p.barcode).trim().toLowerCase() === lowerTerm
    );
    if (otherProduct) {
      if (otherProduct.supplier_id !== null && otherProduct.supplier_id !== undefined) {
        const ownerName = otherProduct.supplier_name || `مورد #${otherProduct.supplier_id}`;
        showMessage(
          'error',
          `الصنف "${otherProduct.name}" (باركود: ${term}) مرتبط بمورد آخر (${ownerName}) وليس المورد المختار.`
        );
      } else {
        showMessage(
          'error',
          `الصنف "${otherProduct.name}" (باركود: ${term}) غير مرتبط بأي مورد حالياً — يمكنك ربطه بهذا المورد من صفحة المخزون والأصناف.`
        );
      }
      barcodeInputRef.current?.select();
      return;
    }

    showMessage('error', `لم يتم العثور على صنف مطابق للباركود أو الاسم "${term}" ضمن منتجات المورد المختار.`);
    barcodeInputRef.current?.select();
  };

  // حفظ مورد سريع
  const handleAddSupplier = async (e) => {
    e.preventDefault();
    const cleanName = newSupplier.name.trim();
    if (!cleanName) {
      showMessage('error', 'يرجى إدخال اسم المورد.');
      return;
    }

    setSavingSupplier(true);
    try {
      const created = await api.post('/purchases/suppliers', {
        name: cleanName,
        phone: newSupplier.phone.trim(),
        address: newSupplier.address.trim(),
      });
      setNewSupplier({ name: '', phone: '', address: '' });
      setShowSupplierForm(false);
      await loadData();
      if (created?.id && filledRows.length === 0) {
        setSupplierId(String(created.id));
        setTimeout(() => barcodeInputRef.current?.focus(), 60);
      }
      showMessage('success', `تمت إضافة المورد "${created?.name || cleanName}" بنجاح.`);
    } catch (err) {
      if (err.status !== 401) {
        showMessage('error', err.message || 'فشل إضافة المورد.');
      }
    } finally {
      setSavingSupplier(false);
    }
  };

  // عمليات صفوف الفاتورة
  const handleProductChange = (rowId, productId) => {
    const product = supplierProducts.find((p) => String(p.id) === String(productId));
    setRows((prev) =>
      prev.map((row) =>
        row.rowId === rowId
          ? { ...row, product_id: productId, unit_cost: product ? String(product.cost_price ?? 0) : '' }
          : row
      )
    );
  };

  const updateRow = (rowId, field, value) => {
    setRows((prev) => prev.map((row) => (row.rowId === rowId ? { ...row, [field]: value } : row)));
  };

  const duplicateRowForExpiry = (row) => {
    const product = products.find((p) => String(p.id) === String(row.product_id));
    if (!product) return;

    const clone = {
      rowId: makeRowId(),
      product_id: String(row.product_id),
      quantity: '1',
      unit_cost: row.unit_cost !== '' ? row.unit_cost : String(product.cost_price ?? 0),
      expiry_date: '',
      batch_code: '',
    };

    setRows((prev) => {
      const idx = prev.findIndex((item) => item.rowId === row.rowId);
      if (idx === -1) return [...prev, clone];
      const next = [...prev];
      next.splice(idx + 1, 0, clone);
      return next;
    });
    setTimeout(() => flashRow(clone.rowId), 20);
  };

  const addManualRow = () => {
    if (!supplierId) {
      showMessage('error', 'اختر المورد أولاً لإضافة أصناف من منتجاته.');
      return;
    }
    setRows((prev) => [...prev, createEmptyRow()]);
  };

  const removeRow = (rowId) => {
    setRows((prev) => prev.filter((row) => row.rowId !== rowId));
  };

  // التحقق وحفظ فاتورة الشراء
  const handleSaveInvoice = async (e) => {
    e.preventDefault();
    setMessage({ type: '', text: '' });

    if (!supplierId) {
      showMessage('error', 'يرجى اختيار المورد أولاً.');
      return;
    }
    if (filledRows.length === 0) {
      showMessage('error', 'يرجى تسجيل صنف واحد على الأقل عن طريق الباركود أو اختياره من منتجات المورد.');
      barcodeInputRef.current?.focus();
      return;
    }

    const payloadItems = [];
    for (const row of filledRows) {
      const product = products.find((p) => String(p.id) === String(row.product_id));
      const prodName = product?.name || `#${row.product_id}`;
      const qty = Number(row.quantity);

      if (!Number.isFinite(qty) || qty <= 0) {
        showMessage('error', `يرجى إدخال كمية صحيحة أكبر من صفر للصنف "${prodName}".`);
        return;
      }
      if (row.unit_cost === '' || row.unit_cost === null || row.unit_cost === undefined) {
        showMessage('error', `يرجى إدخال سعر الشراء للصنف "${prodName}".`);
        return;
      }
      const cost = Number(row.unit_cost);
      if (!Number.isFinite(cost) || cost < 0) {
        showMessage('error', `سعر الشراء للصنف "${prodName}" غير صالح.`);
        return;
      }
      const expiryDate = String(row.expiry_date || '').trim();
      if (expiryDate && !isValidDateString(expiryDate)) {
        showMessage('error', `تاريخ الصلاحية للصنف "${prodName}" غير صالح.`);
        return;
      }

      payloadItems.push({
        product_id: Number(row.product_id),
        quantity: qty,
        unit_cost: cost,
        expiry_date: expiryDate || null,
        batch_code: String(row.batch_code || '').trim(),
      });
    }

    setSubmitting(true);
    try {
      const data = await api.post('/purchases/invoices', {
        supplier_id: Number(supplierId),
        notes: notes.trim(),
        items: payloadItems,
      });

      const batchCount = Array.isArray(data?.batches) ? data.batches.length : payloadItems.length;
      showMessage(
        'success',
        `${data?.message || 'تم حفظ فاتورة الشراء وتحديث المخزون بنجاح'} (تم تسجيل ${batchCount} تشغيلة).`
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setNotes('');
      setRows([]);
      setBarcodeTerm('');
      await loadData();
      setTimeout(() => barcodeInputRef.current?.focus(), 80);
    } catch (err) {
      if (err.status !== 401) {
        showMessage('error', err.message || 'فشل حفظ فاتورة الشراء.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  // جلب تفاصيل وطباعة فواتير الشراء السابقة
  const fetchInvoiceItems = async (invoiceId) => {
    const data = await api.get(`/purchases/invoices/${invoiceId}/items`);
    return Array.isArray(data) ? data : [];
  };

  const openInvoiceDetails = async (invoice) => {
    setSelectedInvoice(invoice);
    setSelectedItems([]);
    setLoadingDetails(true);
    try {
      const loaded = await fetchInvoiceItems(invoice.id);
      setSelectedItems(loaded);
    } catch (err) {
      if (err.status !== 401) {
        showMessage('error', err.message || 'تعذر جلب أصناف الفاتورة.');
      }
    } finally {
      setLoadingDetails(false);
    }
  };

  const handlePrintInvoice = async (invoice, items = null) => {
    try {
      const targetItems = items ?? (await fetchInvoiceItems(invoice.id));
      await printPurchaseInvoice(invoice, targetItems, companyInfo);
      showMessage('success', `تم إرسال فاتورة الشراء ${invoice.invoice_number} للطباعة.`);
    } catch (err) {
      if (err.status !== 401) {
        showMessage('error', err.message || 'تعذر طباعة فاتورة الشراء.');
      }
    }
  };

  return (
    <div className="df-page">
      <style>{PURCHASES_STYLES}</style>

      {/* الشريط العلوي */}
      <div className="df-topbar">
        <div className="df-topbar-brand">
          <div className="df-topbar-icon">
            <ShoppingBag size={20} />
          </div>
          <div>
            <h2 className="df-topbar-title">المشتريات وتوريد المخزون</h2>
            <div className="df-topbar-subtitle">
              اختر المورد لعرض منتجاته فقط بالأسفل — ثم سجّل الأصناف بالباركود مع تحديد تاريخ انتهاء الصلاحية
            </div>
          </div>
        </div>
        <div className="df-topbar-actions">
          <button
            type="button"
            className={`df-btn ${showSupplierForm ? 'df-btn-soft-primary' : ''}`}
            onClick={() => setShowSupplierForm((prev) => !prev)}
          >
            <Building2 size={15} />
            إضافة مورد سريع
            {showSupplierForm ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
          <button type="button" className="df-btn" onClick={loadData} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'df-spin' : ''} />
            تحديث البيانات
          </button>
        </div>
      </div>

      {/* بطاقات ملخص سريعة */}
      <div className="df-stats-grid">
        <div className="df-stat-card is-navy">
          <div className="df-stat-label">إجمالي فواتير الشراء المسجلة</div>
          <div className="df-stat-value df-num">{invoices.length}</div>
        </div>
        <div className="df-stat-card is-success">
          <div className="df-stat-label">إجمالي قيمة المشتريات</div>
          <div className="df-stat-value df-num">{formatMoney(totalHistoryAmount, 'ج.م')}</div>
        </div>
        <div className="df-stat-card">
          <div className="df-stat-label">
            {selectedSupplier ? `منتجات ${selectedSupplier.name}` : 'عدد الموردين المسجلين'}
          </div>
          <div className="df-stat-value df-num">
            {selectedSupplier ? `${supplierProducts.length} صنف` : suppliers.length}
          </div>
        </div>
      </div>

      {/* رسائل التنبيه */}
      {message.text && (
        <div className={`df-alert df-alert-${message.type === 'error' ? 'error' : 'success'}`}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            {message.type === 'error' ? <ShieldAlert size={16} /> : <Check size={16} />}
            {message.text}
          </span>
          <button
            type="button"
            className="df-alert-close"
            onClick={() => setMessage({ type: '', text: '' })}
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* نموذج إضافة مورد سريع (مطوي افتراضياً) */}
      {showSupplierForm && (
        <SupplierQuickForm
          values={newSupplier}
          onChange={(field, value) => setNewSupplier((prev) => ({ ...prev, [field]: value }))}
          onSubmit={handleAddSupplier}
          onClose={() => setShowSupplierForm(false)}
          saving={savingSupplier}
        />
      )}

      {/* 1. لوحة إنشاء فاتورة الشراء */}
      <div className="df-panel">
        <div className="df-panel-header">
          <h3 className="df-panel-title">
            <Plus size={16} color="#38bdf8" />
            إنشاء فاتورة شراء (توريد للمخزون)
          </h3>
          <span className="df-badge df-badge-info">
            <Calendar size={12} /> يسجّل تاريخ الصلاحية كتشغيلة مستقلة
          </span>
        </div>

        <div className="df-panel-body">
          <div className="df-form-grid" style={{ marginBottom: 12 }}>
            <div>
              <label className="df-label">
                <Building2 size={14} color="#0b74de" />
                المورد <span className="df-required">*</span>
              </label>
              <select
                className="df-select"
                value={supplierId}
                onChange={(e) => handleSupplierSelect(e.target.value)}
              >
                <option value="">-- اختر المورد لعرض منتجاته --</option>
                {suppliers.map((s) => {
                  const count = productCountBySupplier.get(String(s.id)) || 0;
                  return (
                    <option key={s.id} value={s.id}>
                      {s.name} ({count} صنف)
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="df-label">
                <FileText size={14} color="#0b74de" />
                ملاحظات الفاتورة (اختياري)
              </label>
              <input
                type="text"
                className="df-input"
                placeholder="رقم فاتورة المورد أو أي ملاحظات..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          {/* شريط إدخال الأصناف بالباركود */}
          <div className={`df-pur-scan-bar ${!supplierId ? 'is-disabled' : ''}`}>
            <div className="df-pur-scan-top">
              <strong
                style={{
                  fontSize: 12.5,
                  color: supplierId ? '#1b2a4a' : '#64748b',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Barcode size={17} color={supplierId ? '#0b74de' : '#94a3b8'} />
                إدخال الأصناف بالباركود {selectedSupplier ? `— ${selectedSupplier.name}` : ''} (F2)
              </strong>

              <div className="df-pur-scan-mode" title="طريقة التعامل عند مسح نفس الباركود أكثر من مرة">
                <button
                  type="button"
                  className={`df-pur-mode-btn ${scanMode === 'increment' ? 'active' : ''}`}
                  onClick={() => setScanMode('increment')}
                >
                  تجميع الكمية (+1)
                </button>
                <button
                  type="button"
                  className={`df-pur-mode-btn ${scanMode === 'new_row' ? 'active' : ''}`}
                  onClick={() => setScanMode('new_row')}
                >
                  صف جديد لكل مسحة
                </button>
              </div>
            </div>

            <form onSubmit={handleBarcodeSubmit} className="df-pur-scan-row">
              <div className="df-input-wrap">
                <span className="df-input-icon">
                  <Barcode size={17} color={supplierId ? '#0b74de' : '#94a3b8'} />
                </span>
                <input
                  ref={barcodeInputRef}
                  type="text"
                  disabled={!supplierId}
                  className="df-input df-input-with-icon df-pur-scan-input"
                  placeholder={
                    supplierId
                      ? 'امسح باركود الصنف أو اكتب اسمه ثم اضغط Enter...'
                      : 'اختر المورد أولاً لتفعيل مسح الباركود وعرض منتجاته بالأسفل'
                  }
                  value={barcodeTerm}
                  onChange={(e) => setBarcodeTerm(e.target.value)}
                />
                {barcodeTerm && (
                  <button
                    type="button"
                    className="df-pur-input-clear"
                    onClick={() => {
                      setBarcodeTerm('');
                      barcodeInputRef.current?.focus();
                    }}
                    title="مسح البحث"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={!supplierId}
                className="df-btn df-btn-primary"
                style={{ paddingRight: 18, paddingLeft: 18 }}
              >
                <Plus size={15} /> إضافة
              </button>
            </form>
          </div>

          {/* جدول أصناف الفاتورة الحالية */}
          <form onSubmit={handleSaveInvoice} noValidate>
            <div className="df-table-wrap">
              <table className="df-table df-table-light">
                <thead>
                  <tr>
                    <th style={{ minWidth: 230 }}>الصنف / الباركود</th>
                    <th className="df-text-center" style={{ width: 100 }}>الكمية</th>
                    <th className="df-text-center" style={{ width: 115 }}>سعر الشراء</th>
                    <th className="df-text-center" style={{ width: 165 }}>تاريخ انتهاء الصلاحية</th>
                    <th className="df-text-center" style={{ width: 115 }}>رقم التشغيلة</th>
                    <th className="df-text-left" style={{ width: 110 }}>الإجمالي</th>
                    <th className="df-text-center" style={{ width: 76 }}>إجراء</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan="7" className="df-empty" style={{ padding: '24px 12px' }}>
                        <Barcode size={26} color="#94a3b8" />
                        <span>
                          {supplierId
                            ? 'امسح باركود الصنف بالأعلى أو اضغط على أي صنف من قائمة منتجات المورد بالأسفل لإضافته.'
                            : 'اختر المورد أولاً لبدء تسجيل الأصناف في فاتورة الشراء.'}
                        </span>
                      </td>
                    </tr>
                  ) : (
                    rows.map((row) => {
                      const product = products.find((p) => String(p.id) === String(row.product_id));
                      const lineTotal = calculateRowTotal(row);
                      const expiryMeta = getExpiryInputMeta(row.expiry_date);

                      return (
                        <tr key={row.rowId} className={flashRowId === row.rowId ? 'is-flash' : ''}>
                          <td>
                            {row.product_id && product ? (
                              <div>
                                <strong style={{ color: '#1b2a4a' }}>{product.name}</strong>
                                <div style={{ marginTop: 3, display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
                                  {product.barcode && (
                                    <span className="df-barcode-pill">
                                      <Barcode size={11} /> {product.barcode}
                                    </span>
                                  )}
                                  <span className="df-hint df-num" style={{ marginTop: 0 }}>
                                    الرصيد: {formatQty(product.stock_qty)} {product.unit || ''}
                                    {product.expiry_date ? ` • أقرب صلاحية: ${formatDateOnly(product.expiry_date)}` : ''}
                                  </span>
                                </div>
                              </div>
                            ) : (
                              <select
                                className="df-select"
                                value={row.product_id}
                                onChange={(e) => handleProductChange(row.rowId, e.target.value)}
                              >
                                <option value="">-- اختر من منتجات المورد --</option>
                                {supplierProducts.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name}
                                    {p.barcode ? ` [${p.barcode}]` : ''} (الرصيد: {formatQty(p.stock_qty)})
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
                              onChange={(e) => updateRow(row.rowId, 'quantity', e.target.value)}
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
                              onChange={(e) => updateRow(row.rowId, 'unit_cost', e.target.value)}
                            />
                          </td>
                          <td className="df-text-center">
                            <input
                              type="date"
                              className={`df-input df-num df-text-center ${expiryMeta.inputCls}`}
                              value={row.expiry_date}
                              onChange={(e) => updateRow(row.rowId, 'expiry_date', e.target.value)}
                            />
                            {expiryMeta.hintText && (
                              <span className={`df-hint ${expiryMeta.hintCls}`}>
                                {expiryMeta.hintText}
                              </span>
                            )}
                          </td>
                          <td className="df-text-center">
                            <input
                              type="text"
                              className="df-input df-text-center"
                              placeholder="اختياري"
                              value={row.batch_code}
                              onChange={(e) => updateRow(row.rowId, 'batch_code', e.target.value)}
                            />
                          </td>
                          <td className="df-text-left df-num" style={{ fontWeight: 800, color: '#1b2a4a' }}>
                            {formatMoney(lineTotal, 'ج.م')}
                          </td>
                          <td className="df-text-center">
                            <div className="df-pur-row-actions">
                              {row.product_id && (
                                <button
                                  type="button"
                                  className="df-btn df-btn-soft-primary df-btn-sm"
                                  onClick={() => duplicateRowForExpiry(row)}
                                  title="إضافة دفعة أخرى لنفس الصنف بتاريخ صلاحية مختلف"
                                >
                                  <Copy size={13} />
                                </button>
                              )}
                              <button
                                type="button"
                                className="df-btn df-btn-soft-danger df-btn-sm"
                                onClick={() => removeRow(row.rowId)}
                                title="حذف الصف"
                              >
                                <Trash2 size={13} />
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

            <div className="df-pur-form-footer">
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <button
                  type="button"
                  className="df-btn df-btn-soft-primary"
                  onClick={addManualRow}
                  disabled={!supplierId || supplierProducts.length === 0}
                >
                  <Plus size={15} /> إضافة صف يدوي
                </button>
                {rows.length > 0 && (
                  <button
                    type="button"
                    className="df-btn df-btn-soft-danger"
                    onClick={() => {
                      setRows([]);
                      barcodeInputRef.current?.focus();
                    }}
                  >
                    <Trash2 size={14} /> تفريغ الفاتورة
                  </button>
                )}
              </div>

              <div className="df-pur-total-box df-num">
                <span className="df-pur-summary-chip">
                  {uniqueProductsCount} صنف • {formatQty(totalUnits)} وحدة
                </span>
                <div>
                  <span style={{ fontSize: 12, color: '#64748b', marginLeft: 6 }}>الإجمالي:</span>
                  <span className="df-pur-total-val">{formatMoney(totalAmount, 'ج.م')}</span>
                </div>
                <button
                  type="submit"
                  className="df-btn df-btn-success"
                  disabled={submitting || !supplierId || filledRows.length === 0}
                >
                  {submitting ? (
                    <>
                      <RefreshCw size={15} className="df-spin" /> جاري الاعتماد...
                    </>
                  ) : (
                    <>
                      <CheckCircle size={15} /> اعتماد الفاتورة وتوريد المخزون
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>

      {/* 2. لوحة منتجات المورد المختار فقط */}
      <SupplierProductsPanel
        selectedSupplier={selectedSupplier}
        supplierProducts={supplierProducts}
        filteredProducts={filteredSupplierProducts}
        qtyInInvoiceByProduct={qtyInInvoiceByProduct}
        searchTerm={barcodeTerm}
        viewMode={catalogView}
        onViewModeChange={setCatalogView}
        loading={loading}
        onAddProduct={(product) => {
          addProductToInvoice(product);
          barcodeInputRef.current?.focus();
        }}
        onClearSearch={() => {
          setBarcodeTerm('');
          barcodeInputRef.current?.focus();
        }}
      />

      {/* 3. سجل فواتير الشراء السابقة */}
      <div className="df-panel">
        <div className="df-panel-header">
          <h3 className="df-panel-title">
            <FileText size={16} color="#38bdf8" />
            فواتير الشراء السابقة ({filteredInvoices.length})
          </h3>
          <div className="df-input-wrap df-pur-search-box">
            <span className="df-input-icon">
              <Search size={14} />
            </span>
            <input
              type="text"
              className="df-input df-input-with-icon"
              style={{ paddingTop: 5, paddingBottom: 5, fontSize: 12 }}
              placeholder="بحث برقم الفاتورة، المورد، أو الملاحظات..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="df-panel-body">
          <div className="df-table-wrap">
            <table className="df-table df-table-light">
              <thead>
                <tr>
                  <th>رقم الفاتورة</th>
                  <th>المورد</th>
                  <th className="df-text-center">الإجمالي</th>
                  <th>الملاحظات</th>
                  <th>بواسطة</th>
                  <th>التاريخ</th>
                  <th className="df-text-center">الإجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading && invoices.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="df-empty">
                      <RefreshCw size={18} className="df-spin" />
                      <span>جاري تحميل سجل فواتير الشراء...</span>
                    </td>
                  </tr>
                ) : filteredInvoices.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="df-empty">
                      {searchQuery.trim()
                        ? 'لا توجد فواتير مطابقة للبحث.'
                        : 'لا توجد فواتير شراء مسجلة بعد.'}
                    </td>
                  </tr>
                ) : (
                  filteredInvoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="df-mono" style={{ fontWeight: 700, color: '#1b2a4a' }}>
                        {inv.invoice_number}
                      </td>
                      <td>
                        <strong>{inv.supplier_name || 'مورد نقدي'}</strong>
                      </td>
                      <td className="df-text-center df-num">
                        <strong style={{ color: '#0b74de' }}>
                          {formatMoney(inv.total_amount, 'ج.م')}
                        </strong>
                      </td>
                      <td style={{ color: '#475569' }}>{inv.notes || '—'}</td>
                      <td>{inv.created_by || '—'}</td>
                      <td style={{ color: '#64748b' }}>{formatDateTime(inv.created_at)}</td>
                      <td className="df-text-center">
                        <div className="df-pur-row-actions">
                          <button
                            type="button"
                            className="df-btn df-btn-soft-primary df-btn-sm"
                            onClick={() => openInvoiceDetails(inv)}
                            title="عرض الأصناف وتواريخ الصلاحية"
                          >
                            <Eye size={13} /> الأصناف
                          </button>
                          <button
                            type="button"
                            className="df-btn df-btn-sm"
                            onClick={() => handlePrintInvoice(inv)}
                            title="طباعة الفاتورة"
                          >
                            <Printer size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* نافذة تأكيد تغيير المورد */}
      {pendingSupplierSwitch !== null && (
        <SwitchSupplierModal
          itemsCount={filledRows.length}
          supplierName={selectedSupplier?.name}
          onCancel={() => setPendingSupplierSwitch(null)}
          onConfirm={() => applySupplierChange(pendingSupplierSwitch)}
        />
      )}

      {/* نافذة تفاصيل أصناف فاتورة الشراء */}
      {selectedInvoice && (
        <InvoiceDetailsModal
          invoice={selectedInvoice}
          items={selectedItems}
          loading={loadingDetails}
          onClose={() => {
            setSelectedInvoice(null);
            setSelectedItems([]);
          }}
          onPrint={() => handlePrintInvoice(selectedInvoice, selectedItems)}
        />
      )}
    </div>
  );
}
