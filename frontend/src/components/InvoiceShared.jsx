import {
  Search,
  Plus,
  RefreshCw,
  LayoutGrid,
} from 'lucide-react';
import { formatMoney, formatQty } from '../utils/format';

export const SHARED_INVOICE_STYLES = `
.df-inv-command-bar {
  position: relative;
  overflow: visible;
  background: var(--df-bg-surface);
  border: 1px solid var(--df-border);
  border-radius: var(--df-radius-lg);
  padding: 10px 12px;
  margin-bottom: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  box-shadow: 0 2px 4px rgba(15, 23, 42, 0.06);
}
.df-inv-cmd-top {
  overflow: visible;
  display: grid;
  grid-template-columns: minmax(260px, 1fr) auto;
  gap: 12px;
  align-items: stretch;
}
.df-inv-cmd-search {
  position: relative;
  overflow: visible;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 5px;
}
.df-inv-search-form {
  position: relative;
  display: flex;
  gap: 6px;
  align-items: stretch;
}
.df-inv-dropdown {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  left: 0;
  z-index: 220;
  background: var(--df-bg-surface);
  border: 1px solid var(--df-border-strong);
  border-radius: var(--df-radius-lg);
  box-shadow: var(--df-shadow-modal);
  max-height: 300px;
  overflow-y: auto;
}
.df-inv-dropdown-item {
  width: 100%;
  border: 0;
  border-bottom: 1px solid var(--df-border-light);
  background: transparent;
  padding: 8px 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  text-align: right;
  font-family: inherit;
  cursor: pointer;
}
.df-inv-dropdown-item:last-child { border-bottom: 0; }
.df-inv-dropdown-item:hover:not(:disabled) { background: var(--df-primary-soft); }
.df-inv-dropdown-item:disabled { opacity: 0.55; cursor: not-allowed; }
.df-inv-cmd-kpis {
  display: flex;
  align-items: stretch;
  gap: 8px;
  padding-right: 12px;
  border-right: 1px solid var(--df-border-light);
}
.df-inv-kpi-count {
  min-width: 112px;
  background: var(--df-bg-subtle);
  border: 1px solid var(--df-border-strong);
  border-radius: var(--df-radius-lg);
  padding: 6px 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
}
.df-inv-kpi-label {
  font-size: 11px;
  font-weight: 700;
  color: var(--df-text-secondary);
  line-height: 1.2;
}
.df-inv-kpi-val {
  font-size: 24px;
  font-weight: 900;
  color: var(--df-navy);
  line-height: 1.15;
  margin-top: 2px;
}
.df-inv-kpi-sub {
  font-size: 10.5px;
  font-weight: 700;
  color: var(--df-text-muted);
  margin-top: 1px;
  white-space: nowrap;
}
.df-inv-kpi-total {
  min-width: 195px;
  background: var(--df-navy);
  border: 2px solid var(--df-primary);
  border-radius: var(--df-radius-lg);
  padding: 6px 14px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  color: #ffffff;
}
.df-inv-kpi-total-label {
  font-size: 11px;
  font-weight: 700;
  color: #93c5fd;
  line-height: 1.2;
}
.df-inv-kpi-total-val {
  font-size: 28px;
  font-weight: 900;
  color: #ffffff;
  line-height: 1.15;
  white-space: nowrap;
  margin-top: 2px;
}
.df-inv-kpi-total-unit {
  font-size: 13px;
  font-weight: 700;
  color: #bae6fd;
  margin-right: 4px;
}
.df-inv-cmd-subrow {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-top: 9px;
  border-top: 1px solid var(--df-border-light);
}
.df-inv-workspace {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(360px, 0.95fr);
  gap: 12px;
  align-items: start;
}
.df-inv-checkout-sticky {
  position: sticky;
  top: 12px;
}
.df-inv-totals-box {
  background: var(--df-bg-subtle);
  border: 1px solid var(--df-border);
  border-radius: var(--df-radius-md);
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
}
.df-inv-total-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--df-text-secondary);
}
.df-inv-net-row {
  border-top: 1px solid var(--df-border);
  padding-top: 7px;
  margin-top: 2px;
  font-size: 17px;
  font-weight: 800;
  color: var(--df-navy);
}
@media (max-width: 1040px) {
  .df-inv-workspace { grid-template-columns: 1fr; }
}
@media (max-width: 960px) {
  .df-inv-cmd-top { grid-template-columns: 1fr; }
  .df-inv-cmd-kpis {
    padding-right: 0;
    border-right: 0;
    padding-top: 8px;
    border-top: 1px solid var(--df-border-light);
  }
  .df-inv-kpi-count, .df-inv-kpi-total { flex: 1; min-width: 0; }
}
`;

export function InvoiceCommandBar({
  label = 'إدخال صنف / باركود (F2)',
  placeholder = 'امسح الباركود أو ابحث باسم الصنف...',
  searchInputRef,
  searchTerm,
  onSearchChange,
  showDropdown,
  dropdownProducts = [],
  getProductPrice,
  getProductStock,
  onPickProduct,
  onQuickAdd = null,
  onSearchSubmit,
  onRefresh,
  loading = false,
  disabled = false,
  showCatalogToggle = true,
  showCatalog = false,
  onToggleCatalog,
  uniqueItemsCount = 0,
  totalUnits = 0,
  finalTotal = 0,
  totalSubtext = '',
  totalAccentClass = '',
  currency = 'ج.م',
  bottomRow = null,
}) {
  return (
    <section className="df-inv-command-bar">
      <div className="df-inv-cmd-top">
        <div className="df-inv-cmd-search">
          <label className="df-label" style={{ marginBottom: 0 }}>
            {label}
          </label>
          <form onSubmit={onSearchSubmit} className="df-inv-search-form">
            <div className="df-input-wrap">
              <span className="df-input-icon">
                <Search size={16} />
              </span>
              <input
                ref={searchInputRef}
                type="text"
                disabled={disabled}
                value={searchTerm}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={placeholder}
                className="df-input df-input-with-icon"
              />
            </div>
            <button type="submit" disabled={disabled} className="df-btn df-btn-primary">
              <Plus size={15} /> إضافة
            </button>
            {onRefresh && (
              <button type="button" onClick={onRefresh} title="تحديث" className="df-btn">
                <RefreshCw size={15} className={loading ? 'df-spin' : ''} />
              </button>
            )}
            {showCatalogToggle && onToggleCatalog && (
              <button
                type="button"
                onClick={onToggleCatalog}
                className={`df-btn ${showCatalog ? 'df-btn-soft-primary' : ''}`}
                title="إظهار أو إخفاء الكتالوج"
              >
                <LayoutGrid size={15} /> {showCatalog ? 'إخفاء الكتالوج' : 'الكتالوج'}
              </button>
            )}

            {!disabled && showDropdown && searchTerm.trim() && (
              <div className="df-inv-dropdown" role="listbox">
                {dropdownProducts.length === 0 ? (
                  <div
                    style={{
                      padding: '10px 12px',
                      fontSize: 12,
                      color: '#64748b',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <span>لا توجد أصناف مطابقة لـ &ldquo;{searchTerm.trim()}&rdquo;</span>
                    {onQuickAdd && (
                      <button
                        type="button"
                        className="df-btn df-btn-soft-primary df-btn-sm"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => onQuickAdd(searchTerm.trim())}
                      >
                        <Plus size={13} /> إضافة سريعة
                      </button>
                    )}
                  </div>
                ) : (
                  dropdownProducts.slice(0, 8).map((product) => {
                    const price = getProductPrice ? getProductPrice(product) : 0;
                    const stock = getProductStock ? getProductStock(product) : 0;
                    return (
                      <button
                        key={product.id}
                        type="button"
                        onClick={() => onPickProduct(product)}
                        className="df-inv-dropdown-item"
                      >
                        <div>
                          <div style={{ fontWeight: 700, color: '#1b2a4a', fontSize: 12.5 }}>
                            {product.name}
                          </div>
                          <div className="df-mono" style={{ fontSize: 10.5, color: '#64748b' }}>
                            {product.barcode || 'بدون باركود'}
                          </div>
                        </div>
                        <div className="df-num" style={{ textAlign: 'left' }}>
                          <div style={{ fontWeight: 800, color: '#0b74de' }}>
                            {formatMoney(price, currency)}
                          </div>
                          <div style={{ fontSize: 10.5, color: '#64748b' }}>
                            رصيد: {formatQty(stock)}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </form>
        </div>

        <div className="df-inv-cmd-kpis">
          <div className="df-inv-kpi-count df-num">
            <span className="df-inv-kpi-label">عدد الأصناف</span>
            <span className="df-inv-kpi-val">{uniqueItemsCount}</span>
            <span className="df-inv-kpi-sub">الكميات: {formatQty(totalUnits)}</span>
          </div>

          <div className={`df-inv-kpi-total df-num ${totalAccentClass}`}>
            <span className="df-inv-kpi-total-label">إجمالي الفاتورة</span>
            <span className="df-inv-kpi-total-val">
              {formatMoney(finalTotal)}
              <span className="df-inv-kpi-total-unit">{currency}</span>
            </span>
            {totalSubtext ? <span className="df-inv-kpi-sub" style={{ color: '#fde68a' }}>{totalSubtext}</span> : null}
          </div>
        </div>
      </div>

      {bottomRow && <div className="df-inv-cmd-subrow">{bottomRow}</div>}
    </section>
  );
}

export function InvoiceTotalsBox({ rows = [], netLabel = 'الصافي المطلوب', netValue = 0, currency = 'ج.م', children = null }) {
  return (
    <div className="df-inv-totals-box df-num">
      {rows.map((r) => (
        <div
          key={r.label}
          className="df-inv-total-row"
          style={r.style || undefined}
        >
          <span>{r.label}</span>
          <strong>{r.value}</strong>
        </div>
      ))}
      <div className="df-inv-total-row df-inv-net-row">
        <span>{netLabel}</span>
        <span style={{ color: '#0b74de' }}>{formatMoney(netValue, currency)}</span>
      </div>
      {children}
    </div>
  );
}