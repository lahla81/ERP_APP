import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Search,
  ShoppingCart,
  Trash2,
  Plus,
  Minus,
  RefreshCw,
  RotateCcw,
  Receipt,
  Lock,
  Printer,
  X,
  User,
  CreditCard,
  Banknote,
  Smartphone,
  Wallet,
  Clock,
  FileText,
  Package,
  Pause,
  Check,
  Info,
  ShieldAlert,
  Calculator,
  KeyRound,
  LayoutGrid,
  List,
  Save,
  DollarSign,
} from 'lucide-react';
import { api } from '../api/client';
import {
  INVOICE_STATUS_META,
  PAYMENT_LABELS,
  PAYMENT_STATUS_META,
  formatDateTime,
  formatMoney,
  formatQty,
  resolveAssetUrl,
} from '../utils/format';
import { printSaleReceipt } from '../utils/print';
import { computeInvoiceTotals, getInvoicePaymentStatus, getProductPrice, getProductStock } from '../utils/posCalc';
import PartialReturnModal from '../components/PartialReturnModal';
import '../styles/pos.css';

const HELD_INVOICES_KEY = 'pos_held_invoices';

const PAYMENT_MODES = [
  { id: 'cash', label: 'نقدي', Icon: Banknote },
  { id: 'visa', label: 'فيزا', Icon: CreditCard },
  { id: 'instapay', label: 'إنستاباي', Icon: Smartphone },
  { id: 'wallet', label: 'محفظة', Icon: Wallet },
  { id: 'credit', label: 'الأجل', Icon: Clock },
  { id: 'partial', label: 'سداد', Icon: DollarSign },
];

const SETTLEMENT_METHODS = [
  { id: 'cash', label: 'نقدي', Icon: Banknote },
  { id: 'visa', label: 'فيزا', Icon: CreditCard },
  { id: 'instapay', label: 'إنستاباي', Icon: Smartphone },
  { id: 'wallet', label: 'محفظة', Icon: Wallet },
];

function computeSpecialDiscountPrice(product, specialDiscount) {
  const basePrice = getProductPrice(product);
  if (!specialDiscount) {
    return { unitPrice: basePrice, basePrice, specialDiscount: null };
  }
  const val = Number(specialDiscount.discount_value || 0);
  const unitPrice =
    specialDiscount.discount_type === 'amount'
      ? Math.max(0, Number((basePrice - val).toFixed(2)))
      : Math.max(0, Number((basePrice * (1 - val / 100)).toFixed(2)));
  return { unitPrice, basePrice, specialDiscount };
}

function OpenShiftCard({ openingCashInput, onChange, onSubmit, loading, currency }) {
  return (
    <div className="df-panel df-pos-center-card">
      <div className="df-panel-header">
        <h2 className="df-panel-title">
          <KeyRound size={17} color="#38bdf8" />
          فتح جلسة / وردية بيع جديدة
        </h2>
      </div>
      <form onSubmit={onSubmit} className="df-pos-center-body">
        <div className="df-alert df-alert-info" style={{ margin: 0, alignItems: 'flex-start' }}>
          <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <span style={{ fontWeight: 600 }}>
            أدخل عهدة الدرج الافتتاحية (الفكة) لبدء الوردية. لن يسمح النظام بفتح وردية أخرى قبل إغلاق هذه الوردية وجردها.
          </span>
        </div>
        <div>
          <label className="df-label">الرصيد النقدي الافتتاحي بالدرج ({currency})</label>
          <input
            type="number"
            step="any"
            min="0"
            required
            value={openingCashInput}
            onChange={(e) => onChange(e.target.value)}
            className="df-input df-num"
            style={{ fontSize: 16, padding: '10px 12px', fontWeight: 800 }}
          />
        </div>
        <button type="submit" disabled={loading} className="df-btn df-btn-success df-btn-block">
          {loading ? (<><RefreshCw size={16} className="df-spin" /> جاري فتح الوردية...</>) : (<><Check size={16} /> فتح الوردية وبدء البيع</>)}
        </button>
      </form>
    </div>
  );
}

function PosCommandBar({
  searchContainerRef,
  searchInputRef,
  searchTerm,
  onSearchChange,
  showSearchDropdown,
  dropdownProducts,
  customerDiscountsMap,
  onPickDropdownProduct,
  showCatalog,
  onToggleCatalog,
  onSearchSubmit,
  onRefreshProducts,
  loadingProducts,
  paymentMode,
  onSelectPaymentMode,
  uniqueItemsCount,
  totalCartUnits,
  finalTotal,
  discountValue,
  deliveryFeeValue,
  extraChargeAmount,
  isCreditMode,
  isPartialMode,
  partialRemaining,
  currency,
}) {
  return (
    <section className="df-pos-command-bar">
      <div className="df-pos-cmd-top">
        <div className="df-pos-cmd-search" ref={searchContainerRef}>
          <label className="df-label" style={{ marginBottom: 0 }}>إدخال صنف / باركود (F2)</label>
          <form onSubmit={onSearchSubmit} className="df-pos-search-form">
            <div className="df-input-wrap">
              <span className="df-input-icon"><Search size={16} /></span>
              <input
                ref={searchInputRef}
                type="text"
                value={searchTerm}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="امسح الباركود أو ابحث باسم الصنف..."
                className="df-input df-input-with-icon"
              />
            </div>
            <button type="submit" className="df-btn df-btn-primary"><Plus size={15} /> إضافة</button>
            <button type="button" onClick={onRefreshProducts} title="تحديث المخزون" className="df-btn">
              <RefreshCw size={15} className={loadingProducts ? 'df-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={onToggleCatalog}
              className={`df-btn ${showCatalog ? 'df-btn-soft-primary' : ''}`}
              title="إظهار أو إخفاء كتالوج الأصناف"
            >
              <LayoutGrid size={15} /> {showCatalog ? 'إخفاء الكتالوج' : 'الكتالوج'}
            </button>

            {showSearchDropdown && searchTerm.trim() && (
              <div className="df-pos-dropdown" role="listbox">
                {dropdownProducts.length === 0 ? (
                  <div style={{ padding: '10px 12px', fontSize: 12, color: '#64748b' }}>
                    لا توجد أصناف مطابقة لـ &ldquo;{searchTerm.trim()}&rdquo;
                  </div>
                ) : (
                  dropdownProducts.slice(0, 8).map((product) => {
                    const special = customerDiscountsMap?.get(Number(product.id)) || null;
                    const { unitPrice } = computeSpecialDiscountPrice(product, special);
                    const stock = getProductStock(product);
                    return (
                      <button
                        key={product.id}
                        type="button"
                        disabled={stock <= 0}
                        onClick={() => onPickDropdownProduct(product)}
                        className="df-pos-dropdown-item"
                      >
                        <div>
                          <div style={{ fontWeight: 700, color: '#1b2a4a', fontSize: 12.5 }}>{product.name}</div>
                          <div className="df-mono" style={{ fontSize: 10.5, color: '#64748b' }}>{product.barcode || 'بدون باركود'}</div>
                        </div>
                        <div className="df-num" style={{ textAlign: 'left' }}>
                          <div style={{ fontWeight: 800, color: '#0b74de' }}>{formatMoney(unitPrice, currency)}</div>
                          {special && (
                            <div style={{ fontSize: 10, color: '#15803d', fontWeight: 700 }}>
                              خصم خاص {special.discount_type === 'percent' ? `${special.discount_value}%` : formatMoney(special.discount_value, currency)}
                            </div>
                          )}
                          <div style={{ fontSize: 10.5, color: stock <= 0 ? '#dc2626' : '#15803d' }}>
                            {stock <= 0 ? 'نفد' : `متاح ${formatQty(stock)}`}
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

        <div className="df-pos-cmd-kpis">
          <div className="df-pos-kpi-count df-num">
            <span className="df-pos-kpi-count-label">عدد الأصناف</span>
            <span className="df-pos-kpi-count-val">{uniqueItemsCount}</span>
            <span className="df-pos-kpi-count-sub">الكميات: {formatQty(totalCartUnits)}</span>
          </div>
          <div className={`df-pos-kpi-total df-num ${isCreditMode ? 'is-credit' : isPartialMode ? 'is-partial' : ''}`}>
            <span className="df-pos-kpi-total-label">إجمالي الفاتورة</span>
            <span className="df-pos-kpi-total-val">
              {formatMoney(finalTotal)}
              <span className="df-pos-kpi-total-unit">{currency}</span>
            </span>
            {isCreditMode ? (
              <span className="df-pos-kpi-total-sub is-danger">آجل بالكامل</span>
            ) : isPartialMode ? (
              <span className="df-pos-kpi-total-sub">المتبقي: {formatMoney(partialRemaining, currency)}</span>
            ) : discountValue > 0 || deliveryFeeValue > 0 || extraChargeAmount > 0 ? (
              <span className="df-pos-kpi-total-sub">
                {[
                  discountValue > 0 ? `خصم ${formatMoney(discountValue)}` : '',
                  deliveryFeeValue > 0 ? `توصيل ${formatMoney(deliveryFeeValue)}` : '',
                  extraChargeAmount > 0 ? `إضافات ${formatMoney(extraChargeAmount)}` : '',
                ].filter(Boolean).join(' • ')}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <div className="df-pos-cmd-pay">
        <label className="df-label df-pos-cmd-pay-label">طريقة الدفع:</label>
        <div className="df-pos-pay-grid">
          {PAYMENT_MODES.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onSelectPaymentMode(id)}
              className={`df-pos-pay-btn ${id === 'credit' ? 'is-credit' : id === 'partial' ? 'is-partial' : ''} ${paymentMode === id ? 'active' : ''}`}
            >
              <Icon size={14} />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

function ProductCatalogPanel({
  totalProducts,
  inStockCount,
  lowStockCount,
  filteredProducts,
  customerDiscountsMap,
  stockFilter,
  onStockFilterChange,
  viewMode,
  onViewModeChange,
  loading,
  onAddToCart,
  currency,
}) {
  const filterTabs = [
    { id: 'all', label: `الكل (${totalProducts})` },
    { id: 'in_stock', label: `متوفر (${inStockCount})` },
    { id: 'low', label: `منخفض المخزون (${lowStockCount})` },
  ];

  const renderBody = () => {
    if (loading && totalProducts === 0) {
      return (<div className="df-empty"><RefreshCw size={22} className="df-spin" /><span>جاري تحميل الأصناف...</span></div>);
    }
    if (filteredProducts.length === 0) {
      return (<div className="df-empty"><Package size={34} /><strong>لا توجد أصناف مطابقة للبحث</strong></div>);
    }
    if (viewMode === 'grid') {
      return (
        <div className="df-pos-products-grid">
          {filteredProducts.map((product) => {
            const special = customerDiscountsMap?.get(Number(product.id)) || null;
            const { unitPrice, basePrice } = computeSpecialDiscountPrice(product, special);
            const stock = getProductStock(product);
            const hasDiscount = special || (product.discount_price !== null && Number(product.discount_price) > 0 && Number(product.discount_price) < Number(product.sale_price));
            const stockCls = stock <= 0 ? 'df-pos-stock-out' : stock <= 5 ? 'df-pos-stock-low' : 'df-pos-stock-ok';
            const imageUrl = resolveAssetUrl(product.image_url);

            return (
              <button key={product.id} type="button" onClick={() => onAddToCart(product)} disabled={stock <= 0} className="df-pos-product-card">
                <div className="df-pos-product-thumb">
                  {imageUrl ? (
                    <img src={imageUrl} alt={product.name} loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                  ) : (<Package size={28} />)}
                  <span className={`df-pos-stock-corner df-num ${stockCls}`}>
                    {stock <= 0 ? 'نفد' : `متاح ${formatQty(stock)}`}
                  </span>
                </div>
                <div className="df-pos-product-info">
                  <div className="df-pos-product-name">{product.name}</div>
                  {product.barcode && <div className="df-pos-product-code">{product.barcode}</div>}
                  {special && (
                    <div style={{ fontSize: 10, color: '#0b74de', fontWeight: 700 }}>
                      خصم خاص {special.discount_type === 'percent' ? `${special.discount_value}%` : formatMoney(special.discount_value, currency)}
                    </div>
                  )}
                </div>
                <div className="df-pos-product-footer">
                  <div className="df-num">
                    <span className="df-pos-price">{formatMoney(unitPrice, currency)}</span>
                    {hasDiscount && <span className="df-pos-old-price">{formatMoney(special ? basePrice : product.sale_price)}</span>}
                  </div>
                  <Plus size={14} color="#0b74de" />
                </div>
              </button>
            );
          })}
        </div>
      );
    }

    return (
      <div className="df-table-wrap" style={{ maxHeight: '65vh' }}>
        <table className="df-table">
          <thead>
            <tr>
              <th>الصنف</th>
              <th className="df-text-center">الباركود</th>
              <th className="df-text-center">السعر</th>
              <th className="df-text-center">الرصيد</th>
              <th className="df-text-center">إجراء</th>
            </tr>
          </thead>
          <tbody>
            {filteredProducts.map((product) => {
              const special = customerDiscountsMap?.get(Number(product.id)) || null;
              const { unitPrice } = computeSpecialDiscountPrice(product, special);
              const stock = getProductStock(product);
              const stockBadge = stock <= 0 ? 'df-badge-danger' : stock <= 5 ? 'df-badge-warning' : 'df-badge-success';
              return (
                <tr key={product.id} className={stock <= 0 ? 'is-out' : ''}>
                  <td>
                    <strong>{product.name}</strong>
                    {special && (
                      <span className="df-badge df-badge-info" style={{ marginRight: 6 }}>
                        خصم خاص {special.discount_type === 'percent' ? `${special.discount_value}%` : formatMoney(special.discount_value, currency)}
                      </span>
                    )}
                  </td>
                  <td className="df-text-center df-mono" style={{ color: '#64748b' }}>{product.barcode || '-'}</td>
                  <td className="df-text-center df-num"><strong style={{ color: '#0b74de' }}>{formatMoney(unitPrice, currency)}</strong></td>
                  <td className="df-text-center df-num"><span className={`df-badge ${stockBadge}`}>{formatQty(stock)}</span></td>
                  <td className="df-text-center">
                    <button type="button" disabled={stock <= 0} onClick={() => onAddToCart(product)} className="df-btn df-btn-primary df-btn-sm">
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
  };

  return (
    <section className="df-panel">
      <div className="df-pos-catalog-bar">
        <div className="df-pos-filter-tabs">
          {filterTabs.map((tab) => (
            <button key={tab.id} type="button" onClick={() => onStockFilterChange(tab.id)} className={`df-pos-tab ${stockFilter === tab.id ? 'active' : ''}`}>
              {tab.label}
            </button>
          ))}
        </div>
        <div className="df-pos-view-switch">
          <button type="button" onClick={() => onViewModeChange('grid')} title="عرض بطاقات" className={`df-pos-view-btn ${viewMode === 'grid' ? 'active' : ''}`}>
            <LayoutGrid size={15} />
          </button>
          <button type="button" onClick={() => onViewModeChange('table')} title="عرض جدول" className={`df-pos-view-btn ${viewMode === 'table' ? 'active' : ''}`}>
            <List size={15} />
          </button>
        </div>
      </div>
      <div className="df-panel-body">{renderBody()}</div>
    </section>
  );
}

function CartItemsPanel({
  cart,
  uniqueItemsCount,
  totalCartUnits,
  customerInputRef,
  customerName,
  onCustomerChange,
  customerOptions,
  showCustomerMenu,
  onToggleCustomerMenu,
  onSelectCustomer,
  needsNamedCustomer,
  onClearCart,
  onUpdateQty,
  onSetDirectQty,
  onRemoveItem,
  currency,
}) {
  return (
    <section className="df-panel">
      <div className="df-panel-header">
        <h2 className="df-panel-title">
          <ShoppingCart size={16} color="#38bdf8" />
          فاتورة البيع الحالية
          <span className="df-badge df-badge-info df-num" style={{ background: '#0b74de', color: '#fff', borderColor: '#0b74de' }}>
            {uniqueItemsCount} صنف • {formatQty(totalCartUnits)} وحدة
          </span>
        </h2>
        {cart.length > 0 && (
          <button type="button" onClick={onClearCart} className="df-pos-clear-cart-btn">
            <Trash2 size={13} /> إفراغ السلة
          </button>
        )}
      </div>

      <div className="df-pos-customer-bar">
        <div className="df-pos-customer-wrap">
          <div className="df-input-wrap">
            <span className="df-input-icon"><User size={15} /></span>
            <input
              ref={customerInputRef}
              type="text"
              value={customerName}
              onFocus={() => onToggleCustomerMenu(true)}
              onBlur={() => setTimeout(() => onToggleCustomerMenu(false), 160)}
              onChange={(e) => { onCustomerChange(e.target.value); onToggleCustomerMenu(true); }}
              placeholder="اختر عميلاً حالياً أو اكتب اسم عميل جديد..."
              className={`df-input df-input-with-icon ${needsNamedCustomer ? 'df-pos-input-required' : ''}`}
            />
          </div>
          {showCustomerMenu && customerOptions.length > 0 && (
            <div className="df-pos-customer-menu" role="listbox">
              {customerOptions.map((cust) => (
                <button
                  key={`${cust.id ?? 'cash'}-${cust.name}`}
                  type="button"
                  onMouseDown={(e) => { e.preventDefault(); onSelectCustomer(cust); }}
                  className="df-pos-customer-option"
                >
                  <span>{cust.name}</span>
                  <span style={{ fontSize: 10.5, color: '#64748b' }}>اختيار</span>
                </button>
              ))}
            </div>
          )}
        </div>
        {needsNamedCustomer && (
          <div className="df-hint is-warning" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <ShieldAlert size={13} />
            مطلوب إدخال اسم العميل لتسجيل المبلغ الآجل على حسابه
          </div>
        )}
      </div>

      <div className="df-pos-cart-scroll" style={{ maxHeight: '52vh' }}>
        {cart.length === 0 ? (
          <div className="df-empty"><Receipt size={32} /><span>السلة فارغة — امسح الباركود أو اضغط على صنف لإضافته</span></div>
        ) : (
          <table className="df-table df-table-light">
            <thead>
              <tr>
                <th>الصنف</th>
                <th className="df-text-center">الكمية</th>
                <th className="df-text-left">الإجمالي</th>
                <th style={{ width: 32 }} />
              </tr>
            </thead>
            <tbody>
              {cart.map((item) => (
                <tr key={item.id}>
                  <td>
                    <div style={{ fontWeight: 700, color: '#1e293b' }}>{item.name}</div>
                    <div className="df-num" style={{ fontSize: 11, color: '#64748b' }}>{formatMoney(item.price, currency)}</div>
                    {item.special_discount && (
                      <div className="df-hint" style={{ color: '#0b74de', fontWeight: 700, marginTop: 2 }}>
                        خصم خاص:{' '}
                        {item.special_discount.discount_type === 'percent'
                          ? `${item.special_discount.discount_value}%`
                          : formatMoney(item.special_discount.discount_value, currency)}{' '}
                        (الأصل: {formatMoney(item.base_price, currency)})
                      </div>
                    )}
                  </td>
                  <td className="df-text-center">
                    <div className="df-pos-qty-box">
                      <button type="button" className="df-pos-qty-btn" onClick={() => onUpdateQty(item.id, -1)}><Minus size={12} /></button>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        max={item.stock}
                        className="df-pos-qty-input df-num"
                        value={item.quantity}
                        onChange={(e) => onSetDirectQty(item.id, e.target.value)}
                      />
                      <button type="button" className="df-pos-qty-btn" onClick={() => onUpdateQty(item.id, 1)}><Plus size={12} /></button>
                    </div>
                  </td>
                  <td className="df-text-left df-num" style={{ fontWeight: 800, color: '#0b74de' }}>{formatMoney(item.price * item.quantity)}</td>
                  <td className="df-text-center">
                    <button type="button" className="df-pos-icon-del" onClick={() => onRemoveItem(item.id)} title="حذف"><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

function CheckoutPanel({
  cart,
  uniqueItemsCount,
  totalCartUnits,
  discount,
  onDiscountChange,
  discountValue,
  deliveryFee,
  onDeliveryFeeChange,
  deliveryFeeValue,
  deliveryPaidFromDrawer,
  onDeliveryPaidFromDrawerChange,
  extraChargeRate,
  onExtraChargeRateChange,
  extraChargeValue,
  onExtraChargeValueChange,
  extraChargeName,
  onExtraChargeNameChange,
  extraChargeAmount,
  paidAmount,
  onPaidAmountChange,
  isCashMode,
  isCreditMode,
  isPartialMode,
  partialMethod,
  onPartialMethodChange,
  partialPaidNumeric,
  partialRemaining,
  hasPaidInput,
  changeDue,
  subtotal,
  finalTotal,
  savingAction,
  onHold,
  onSave,
  currency,
}) {
  const paidLabel = isPartialMode ? `المسدد الآن (${currency})` : isCreditMode ? 'المدفوع (آجل)' : 'المدفوع نقداً';
  const paidPlaceholder = isCreditMode ? '0.00 (كامل الفاتورة آجل)' : isPartialMode ? 'أدخل الجزء المسدد...' : isCashMode ? formatMoney(finalTotal) : 'مطابق للصافي';

  return (
    <aside className="df-panel df-pos-checkout-sticky">
      <div className="df-panel-header is-light">
        <h3 className="df-panel-title"><Calculator size={16} color="#0b74de" /> الحساب والاعتماد</h3>
        <span className="df-badge df-badge-info df-num">{formatMoney(finalTotal, currency)}</span>
      </div>

      <div className="df-pos-checkout-body">
        <div className="df-pos-submit-grid">
          <button type="button" onClick={onHold} disabled={Boolean(savingAction)} className="df-btn df-btn-warning">
            <Pause size={15} /> تعليق
          </button>
          <button type="button" onClick={() => onSave(false)} disabled={Boolean(savingAction) || cart.length === 0} className="df-btn df-btn-success df-pos-action-lg" title="حفظ الفاتورة وإغلاقها (F9)">
            {savingAction === 'save' ? (<><RefreshCw size={15} className="df-spin" /> حفظ...</>) : (<><Save size={15} /> حفظ</>)}
          </button>
          <button type="button" onClick={() => onSave(true)} disabled={Boolean(savingAction) || cart.length === 0} className="df-btn df-btn-primary df-pos-action-lg" title="حفظ الفاتورة وإرسالها مباشرة إلى الطابعة الافتراضية (F10)">
            {savingAction === 'print' ? (<><RefreshCw size={15} className="df-spin" /> طباعة...</>) : (<><Printer size={15} /> طباعة</>)}
          </button>
        </div>

        <div className="df-pos-two-cols">
          <div>
            <label className="df-label">الخصم ({currency})</label>
            <input type="number" step="any" min="0" value={discount} onChange={(e) => onDiscountChange(e.target.value)} placeholder="0.00" className="df-input df-num" />
          </div>
          <div>
            <label className="df-label">{paidLabel}</label>
            <input
              type="number"
              step="any"
              min="0"
              disabled={!isCashMode && !isPartialMode}
              value={isCashMode || isPartialMode ? paidAmount : ''}
              onChange={(e) => onPaidAmountChange(e.target.value)}
              placeholder={paidPlaceholder}
              className="df-input df-num"
            />
          </div>
        </div>

        <div className="df-pos-delivery-box">
          <div className="df-pos-delivery-head">
            <label className="df-label" style={{ marginBottom: 0, color: '#0369a1' }}>مصاريف التوصيل ({currency})</label>
            <div className="df-pos-quick-cash">
              {[0, 20, 25].map((fee) => (
                <button key={fee} type="button" className="df-pos-chip df-num" onClick={() => onDeliveryFeeChange(fee === 0 ? '' : String(fee))}>
                  {fee === 0 ? 'بدون' : `${fee} ${currency}`}
                </button>
              ))}
            </div>
          </div>
          <input type="number" step="any" min="0" value={deliveryFee} onChange={(e) => onDeliveryFeeChange(e.target.value)} placeholder="0.00" className="df-input df-num" />
          {deliveryFeeValue > 0 && (
            <label className="df-pos-delivery-check">
              <input type="checkbox" checked={deliveryPaidFromDrawer} onChange={(e) => onDeliveryPaidFromDrawerChange(e.target.checked)} style={{ width: 15, height: 15, cursor: 'pointer' }} />
              دُفع نقداً للمندوب من الدرج (يُخصم عند إغلاق الوردية)
            </label>
          )}
        </div>

        <div className="df-pos-delivery-box" style={{ background: '#f8fafc', borderColor: '#cbd5e1' }}>
          <div className="df-pos-delivery-head">
            <label className="df-label" style={{ marginBottom: 0, color: '#1b2a4a' }}>إضافة / ضريبة / مصاريف إضافية</label>
            <div className="df-pos-quick-cash">
              {[0, 5, 14].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  className="df-pos-chip df-num"
                  onClick={() => {
                    onExtraChargeRateChange(pct === 0 ? '' : String(pct));
                    if (pct > 0 && !extraChargeName.trim()) onExtraChargeNameChange('ضريبة');
                  }}
                >
                  {pct === 0 ? 'بدون' : `${pct}%`}
                </button>
              ))}
            </div>
          </div>
          <div className="df-pos-extra-grid">
            <div>
              <label className="df-label" style={{ fontSize: 10.5 }}>إضافة بنسبة %</label>
              <input type="number" step="any" min="0" value={extraChargeRate} onChange={(e) => onExtraChargeRateChange(e.target.value)} placeholder="0%" className="df-input df-num" />
            </div>
            <div>
              <label className="df-label" style={{ fontSize: 10.5 }}>إضافة قيمة ({currency})</label>
              <input type="number" step="any" min="0" value={extraChargeValue} onChange={(e) => onExtraChargeValueChange(e.target.value)} placeholder="0.00" className="df-input df-num" />
            </div>
            <div>
              <label className="df-label" style={{ fontSize: 10.5 }}>اسم الإضافة</label>
              <input type="text" value={extraChargeName} onChange={(e) => onExtraChargeNameChange(e.target.value)} placeholder="مثال: ضريبة / خدمة" className="df-input" />
            </div>
          </div>
        </div>

        {isCashMode && finalTotal > 0 && (
          <div className="df-pos-quick-cash">
            <button type="button" className="df-pos-chip" onClick={() => onPaidAmountChange(String(finalTotal))}>مطابق</button>
            {[50, 100, 200, 500].map((val) => (
              <button key={val} type="button" className="df-pos-chip df-num" onClick={() => onPaidAmountChange(String(val))}>{val} {currency}</button>
            ))}
          </div>
        )}

        {isPartialMode && (
          <div className="df-pos-subbox is-partial">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11.5, fontWeight: 800, color: '#92400e' }}>سداد جزء من الفاتورة والباقي آجل</span>
              {finalTotal > 0 && (
                <div className="df-pos-quick-cash">
                  {[25, 50, 75].map((pct) => (
                    <button key={pct} type="button" className="df-pos-chip df-num" onClick={() => onPaidAmountChange(String(Number(((finalTotal * pct) / 100).toFixed(2))))}>
                      {pct}%
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div>
              <label className="df-label" style={{ color: '#92400e' }}>طريقة استلام الجزء المسدد</label>
              <div className="df-pos-submethods">
                {SETTLEMENT_METHODS.map(({ id, label, Icon }) => (
                  <button key={id} type="button" onClick={() => onPartialMethodChange(id)} className={`df-pos-submethod-btn ${partialMethod === id ? 'active' : ''}`}>
                    <Icon size={12} /> {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {isCreditMode && (
          <div className="df-pos-subbox is-credit">
            <span style={{ fontSize: 11.5, fontWeight: 800, color: '#b91c1c', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Clock size={14} /> فاتورة آجلة بالكامل — لن يُضاف أي مبلغ للدرج الآن
            </span>
          </div>
        )}

        <div className="df-pos-totals-box df-num">
          <div className="df-pos-total-row">
            <span>عدد الأصناف / إجمالي الكميات</span>
            <strong>{uniqueItemsCount} صنف ({formatQty(totalCartUnits)} وحدة)</strong>
          </div>
          <div className="df-pos-total-row">
            <span>الإجمالي الفرعي</span>
            <strong>{formatMoney(subtotal, currency)}</strong>
          </div>
          {discountValue > 0 && (
            <div className="df-pos-total-row" style={{ color: '#b45309' }}>
              <span>الخصم</span>
              <strong>- {formatMoney(discountValue, currency)}</strong>
            </div>
          )}
          {deliveryFeeValue > 0 && (
            <div className="df-pos-total-row" style={{ color: '#0369a1', fontWeight: 700 }}>
              <span>مصاريف التوصيل {deliveryPaidFromDrawer ? '(من الدرج)' : ''}</span>
              <strong>+ {formatMoney(deliveryFeeValue, currency)}</strong>
            </div>
          )}
          {extraChargeAmount > 0 && (
            <div className="df-pos-total-row" style={{ color: '#1b2a4a', fontWeight: 700 }}>
              <span>{extraChargeName.trim() || 'إضافة'}{Number(extraChargeRate || 0) > 0 ? ` (${Number(extraChargeRate)}%)` : ''}</span>
              <strong>+ {formatMoney(extraChargeAmount, currency)}</strong>
            </div>
          )}
          <div className="df-pos-total-row df-pos-net-row">
            <span>الصافي المطلوب</span>
            <span className="df-pos-net-val">{formatMoney(finalTotal, currency)}</span>
          </div>
          {isPartialMode && (
            <>
              <div className="df-pos-total-row" style={{ color: '#15803d', fontWeight: 700 }}>
                <span>المسدد الآن ({PAYMENT_LABELS[partialMethod]})</span>
                <span>{formatMoney(Number.isFinite(partialPaidNumeric) ? partialPaidNumeric : 0, currency)}</span>
              </div>
              <div className="df-pos-total-row df-pos-due-row">
                <span>المتبقي (آجل على العميل)</span>
                <span>{formatMoney(partialRemaining, currency)}</span>
              </div>
            </>
          )}
          {isCreditMode && (
            <div className="df-pos-total-row df-pos-due-row">
              <span>المتبقي (آجل على العميل)</span>
              <span>{formatMoney(finalTotal, currency)}</span>
            </div>
          )}
          {hasPaidInput && Number(paidAmount) >= finalTotal && (
            <div className="df-pos-total-row df-pos-change-row">
              <span>الباقي للعميل</span>
              <span>{formatMoney(changeDue, currency)}</span>
            </div>
          )}
        </div>

        <div className="df-pos-shortcut-hint">اختصارات: F2 البحث • F8 تعليق • F9 حفظ وإغلاق • F10 حفظ وطباعة مباشرة</div>
      </div>
    </aside>
  );
}

function CloseShiftModal({ shift, isForced, heldCount, cartCount, actualCash, onActualCashChange, notes, onNotesChange, closing, onSubmit, onResume, onCancel, currency }) {
  return (
    <div className="df-overlay" onClick={(e) => { if (!isForced && e.target === e.currentTarget) onCancel(); }}>
      <div className="df-modal" role="dialog" aria-modal="true">
        <div className="df-panel-header">
          <h3 className="df-panel-title">
            <Lock size={16} color={isForced ? '#fbbf24' : '#f87171'} />
            {isForced ? 'توجد وردية مفتوحة بالفعل' : 'إغلاق الوردية وجرد الدرج'}
          </h3>
          {!isForced && (<button type="button" className="df-modal-close" onClick={onCancel}><X size={17} /></button>)}
        </div>
        <div className="df-modal-body">
          <div className="df-pos-info-box">
            <div className="df-pos-total-row"><span>رقم الوردية:</span><strong>#{shift.id}</strong></div>
            <div className="df-pos-total-row"><span>الرصيد الافتتاحي:</span><strong className="df-num" style={{ color: '#0b74de' }}>{formatMoney(shift.opening_cash, currency)}</strong></div>
            <div className="df-pos-total-row"><span>تاريخ الفتح:</span><span>{formatDateTime(shift.opened_at)}</span></div>
          </div>
          {heldCount > 0 && (<div className="df-alert df-alert-warning" style={{ margin: 0 }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><ShieldAlert size={15} /> لديك {heldCount} فواتير معلقة لم تُستكمل بعد.</span></div>)}
          {cartCount > 0 && !isForced && (<div className="df-alert df-alert-warning" style={{ margin: 0 }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><ShieldAlert size={15} /> توجد أصناف في السلة؛ يُفضل حفظها أو تعليقها قبل الإغلاق.</span></div>)}
          <form onSubmit={onSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <label className="df-label">النقدية الفعلية في الدرج ({currency})</label>
              <input type="number" step="any" min="0" required value={actualCash} onChange={(e) => onActualCashChange(e.target.value)} placeholder="أدخل المبلغ الفعلي بعد عد الدرج..." className="df-input df-num" style={{ fontSize: 15, fontWeight: 800 }} />
            </div>
            <div>
              <label className="df-label">ملاحظات الإغلاق (اختياري)</label>
              <input type="text" value={notes} onChange={(e) => onNotesChange(e.target.value)} placeholder="سبب العجز أو الزيادة إن وجد..." className="df-input" />
            </div>
            <button type="submit" disabled={closing} className="df-btn df-btn-danger df-btn-block">
              {closing ? 'جاري الإغلاق والحساب...' : 'إغلاق الوردية وجرد الدرج'}
            </button>
            {isForced ? (
              <button type="button" onClick={onResume} className="df-btn df-btn-success df-btn-block">استكمال العمل على الوردية المفتوحة</button>
            ) : (
              <button type="button" onClick={onCancel} className="df-btn df-btn-block">إلغاء والعودة للكاشير</button>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}

function CloseShiftSummaryModal({ summary, onClose, currency }) {
  const diffColor = Number(summary.difference) < 0 ? '#dc2626' : Number(summary.difference) > 0 ? '#0b74de' : '#16a34a';
  return (
    <div className="df-overlay">
      <div className="df-modal" role="dialog" aria-modal="true">
        <div className="df-panel-header"><h3 className="df-panel-title"><FileText size={16} color="#38bdf8" /> ملخص إغلاق الوردية</h3></div>
        <div className="df-modal-body">
          <div style={{ border: '1px solid #dce3ec', borderRadius: 6, overflow: 'hidden' }}>
            <table className="df-pos-summary-table df-num">
              <tbody>
                <tr><td>الرصيد الافتتاحي</td><td>{formatMoney(summary.opening_cash, currency)}</td></tr>
                <tr><td>مبيعات نقدية (محصَّلة)</td><td style={{ color: '#15803d' }}>{formatMoney(summary.cash_sales, currency)}</td></tr>
                <tr><td style={{ color: '#b91c1c' }}>مرتجعات نقدية</td><td style={{ color: '#b91c1c' }}>- {formatMoney(summary.cash_returns, currency)}</td></tr>
                {Number(summary.delivery_cash_paid || 0) > 0 && (
                  <tr><td style={{ color: '#0369a1' }}>مصاريف توصيل (مدفوعة من الدرج)</td><td style={{ color: '#0369a1' }}>- {formatMoney(summary.delivery_cash_paid, currency)}</td></tr>
                )}
                <tr><td><strong>النقدية المتوقعة بالدرج</strong></td><td><strong>{formatMoney(summary.expected_cash, currency)}</strong></td></tr>
                <tr><td><strong>النقدية الفعلية المدخلة</strong></td><td style={{ color: '#0b74de' }}><strong>{formatMoney(summary.actual_cash, currency)}</strong></td></tr>
                <tr><td><strong>الفرق (عجز / زيادة)</strong></td><td style={{ fontSize: 14, color: diffColor }}>{formatMoney(summary.difference, currency)}</td></tr>
                <tr><td>فيزا (محصَّل)</td><td>{formatMoney(summary.visa_sales, currency)}</td></tr>
                <tr><td>إنستاباي (محصَّل)</td><td>{formatMoney(summary.instapay_sales, currency)}</td></tr>
                <tr><td>محفظة إلكترونية (محصَّل)</td><td>{formatMoney(summary.wallet_sales, currency)}</td></tr>
                <tr><td style={{ color: '#b45309' }}>آجل / متبقي على العملاء</td><td style={{ color: '#b45309' }}>{formatMoney(summary.credit_sales, currency)}</td></tr>
                <tr className="df-pos-summary-total"><td>إجمالي المبيعات ({summary.invoice_count ?? 0} فاتورة)</td><td>{formatMoney(summary.total_sales, currency)}</td></tr>
              </tbody>
            </table>
          </div>
          <button type="button" onClick={onClose} className="df-btn df-btn-primary df-btn-block">إغلاق التقرير وبدء وردية جديدة</button>
        </div>
      </div>
    </div>
  );
}

function HeldInvoicesModal({ heldInvoices, onRestore, onDelete, onClose, currency }) {
  return (
    <div className="df-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="df-modal" role="dialog" aria-modal="true">
        <div className="df-panel-header">
          <h3 className="df-panel-title"><Pause size={16} color="#fbbf24" /> الفواتير المعلقة ({heldInvoices.length})</h3>
          <button type="button" className="df-modal-close" onClick={onClose}><X size={17} /></button>
        </div>
        <div className="df-modal-body" style={{ gap: 8 }}>
          {heldInvoices.length === 0 ? (
            <div className="df-empty">لا توجد فواتير معلقة حالياً.</div>
          ) : (
            heldInvoices.map((inv) => (
              <div key={inv.id} className="df-pos-held-item">
                <div>
                  <div className="df-num" style={{ fontWeight: 800, color: '#0b74de' }}>{formatMoney(inv.total, currency)}</div>
                  <div style={{ fontSize: 11, color: '#64748b' }}>{inv.customerName} | {inv.time} ({inv.items.length} أصناف)</div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" onClick={() => onRestore(inv)} className="df-btn df-btn-success df-btn-sm">استرجاع</button>
                  <button type="button" onClick={() => onDelete(inv.id)} className="df-btn df-btn-soft-danger df-btn-sm">حذف</button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function RecentInvoicesModal({ activeShift, invoices, loading, onClose, onReprint, onOpenReturn, currency }) {
  return (
    <div className="df-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="df-modal df-modal-lg" role="dialog" aria-modal="true">
        <div className="df-panel-header">
          <h3 className="df-panel-title">
            <FileText size={16} color="#38bdf8" />
            {activeShift ? `فواتير الوردية الحالية #${activeShift.id}` : 'أحدث الفواتير'}
          </h3>
          <button type="button" className="df-modal-close" onClick={onClose}><X size={17} /></button>
        </div>
        <div className="df-modal-body">
          {loading ? (
            <div className="df-empty"><RefreshCw size={20} className="df-spin" /><span>جاري تحميل الفواتير...</span></div>
          ) : invoices.length === 0 ? (
            <div className="df-empty">لا توجد فواتير مسجلة بعد.</div>
          ) : (
            <div className="df-table-wrap">
              <table className="df-table df-table-light">
                <thead>
                  <tr>
                    <th>رقم الفاتورة</th>
                    <th>العميل</th>
                    <th className="df-text-center">السداد</th>
                    <th className="df-text-center">الحالة</th>
                    <th className="df-text-center">الإجمالي</th>
                    <th className="df-text-center">المتبقي</th>
                    <th className="df-text-center">إجراء</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((inv) => {
                    const statusInfo = INVOICE_STATUS_META[inv.status] || { text: inv.status, cls: 'df-badge-muted' };
                    const payStatusKey = getInvoicePaymentStatus(inv);
                    const payStatusInfo = PAYMENT_STATUS_META[payStatusKey] || PAYMENT_STATUS_META.PAID;
                    const rem = Number(inv.remaining_amount || 0);
                    return (
                      <tr key={inv.id}>
                        <td className="df-mono" style={{ fontWeight: 700 }}>
                          <div>{inv.invoice_number || `#${inv.id}`}</div>
                          <div style={{ fontFamily: 'inherit', fontSize: 10.5, color: '#94a3b8' }}>{formatDateTime(inv.created_at)}</div>
                        </td>
                        <td>{inv.customer_name || 'عميل نقدي'}</td>
                        <td className="df-text-center">
                          <span className={`df-badge ${payStatusInfo.cls}`}>{payStatusInfo.text}</span>
                          <div style={{ fontSize: 10.5, color: '#64748b', marginTop: 2 }}>{PAYMENT_LABELS[String(inv.payment_method).toLowerCase()] || inv.payment_method}</div>
                        </td>
                        <td className="df-text-center"><span className={`df-badge ${statusInfo.cls}`}>{statusInfo.text}</span></td>
                        <td className="df-text-center df-num"><strong style={{ color: '#0b74de' }}>{formatMoney(inv.total_amount ?? inv.total, currency)}</strong></td>
                        <td className="df-text-center df-num">
                          {rem > 0 ? (<strong style={{ color: '#dc2626' }}>{formatMoney(rem, currency)}</strong>) : (<span style={{ color: '#94a3b8' }}>—</span>)}
                        </td>
                        <td className="df-text-center">
                          <div style={{ display: 'inline-flex', gap: 5 }}>
                            <button type="button" onClick={() => onReprint(inv.id)} className="df-btn df-btn-sm" title="طباعة مباشرة على الطابعة الافتراضية"><Printer size={12} /></button>
                            <button type="button" onClick={() => onOpenReturn(inv.invoice_number || inv.id)} className="df-btn df-btn-soft-primary df-btn-sm"><RotateCcw size={12} /> مرتجع</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function PosPage() {
  const [initializing, setInitializing] = useState(true);
  const [activeShift, setActiveShift] = useState(null);
  const [openingCashInput, setOpeningCashInput] = useState('0');
  const [openingShiftLoading, setOpeningShiftLoading] = useState(false);

  const [products, setProducts] = useState([]);
  const [companyInfo, setCompanyInfo] = useState(null);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const [showCatalog, setShowCatalog] = useState(false);
  const [stockFilter, setStockFilter] = useState('all');
  const [viewMode, setViewMode] = useState('grid');
  const [customersCatalog, setCustomersCatalog] = useState([{ id: null, name: 'عميل نقدي' }]);
  const [showCustomerMenu, setShowCustomerMenu] = useState(false);

  const [cart, setCart] = useState([]);
  const [customerName, setCustomerName] = useState('عميل نقدي');
  const [selectedCustomerId, setSelectedCustomerId] = useState(null);
  const [customerDiscountsMap, setCustomerDiscountsMap] = useState(() => new Map());

  const [paymentMode, setPaymentMode] = useState('cash');
  const [partialMethod, setPartialMethod] = useState('cash');
  const [discount, setDiscount] = useState('');
  const [deliveryFee, setDeliveryFee] = useState('');
  const [deliveryPaidFromDrawer, setDeliveryPaidFromDrawer] = useState(false);
  const [extraChargeRate, setExtraChargeRate] = useState('');
  const [extraChargeValue, setExtraChargeValue] = useState('');
  const [extraChargeName, setExtraChargeName] = useState('');
  const [paidAmount, setPaidAmount] = useState('');
  const [savingAction, setSavingAction] = useState(null);

  const [heldInvoices, setHeldInvoices] = useState(() => {
    try {
      const saved = localStorage.getItem(HELD_INVOICES_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [showHeldModal, setShowHeldModal] = useState(false);
  const [showInvoicesModal, setShowInvoicesModal] = useState(false);
  const [recentInvoices, setRecentInvoices] = useState([]);
  const [loadingInvoices, setLoadingInvoices] = useState(false);

  const [showReturnModal, setShowReturnModal] = useState(false);
  const [returnInvoiceId, setReturnInvoiceId] = useState('');
  const [returnDirectMode, setReturnDirectMode] = useState(false);

  const [closeModalState, setCloseModalState] = useState({ isOpen: false, shift: null, isForced: false });
  const [actualCash, setActualCash] = useState('');
  const [closeNotes, setCloseNotes] = useState('');
  const [closingShift, setClosingShift] = useState(false);
  const [closeSummary, setCloseSummary] = useState(null);

  const [message, setMessage] = useState({ type: '', text: '' });
  const searchContainerRef = useRef(null);
  const searchInputRef = useRef(null);
  const customerInputRef = useRef(null);
  const alertTimerRef = useRef(null);

  const currency = companyInfo?.currency || 'ج.م';

  const showAlert = useCallback((type, text) => {
    setMessage({ type, text });
    if (alertTimerRef.current) clearTimeout(alertTimerRef.current);
    alertTimerRef.current = setTimeout(() => setMessage({ type: '', text: '' }), 4500);
  }, []);

  const resetAndCloseInvoice = useCallback(() => {
    setCart([]);
    setCustomerName('عميل نقدي');
    setSelectedCustomerId(null);
    setCustomerDiscountsMap(new Map());
    setDiscount('');
    setDeliveryFee('');
    setDeliveryPaidFromDrawer(false);
    setExtraChargeRate('');
    setExtraChargeValue('');
    setExtraChargeName('');
    setPaidAmount('');
    setPaymentMode('cash');
    setPartialMethod('cash');
    setTimeout(() => searchInputRef.current?.focus(), 50);
  }, []);

  const triggerReceiptPrint = useCallback(
    async (invoice) => {
      try {
        await printSaleReceipt(invoice, companyInfo);
      } catch (err) {
        console.error('DIRECT PRINT ERROR:', err);
        showAlert('error', err.message || 'تعذر إرسال الفاتورة إلى الطابعة الافتراضية');
      }
    },
    [companyInfo, showAlert]
  );

  useEffect(() => {
    try { localStorage.setItem(HELD_INVOICES_KEY, JSON.stringify(heldInvoices)); } catch {}
  }, [heldInvoices]);

  useEffect(() => {
    return () => { if (alertTimerRef.current) clearTimeout(alertTimerRef.current); };
  }, []);

  useEffect(() => {
    if (!showSearchDropdown) return;
    const onDocClick = (e) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target)) {
        setShowSearchDropdown(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [showSearchDropdown]);

  useEffect(() => {
    let cancelled = false;
    if (!selectedCustomerId) {
      setCustomerDiscountsMap(new Map());
      return;
    }
    api
      .get(`/customers/${selectedCustomerId}/discounts`, { skipAuthRedirect: true })
      .then((rows) => {
        if (cancelled) return;
        const map = new Map();
        if (Array.isArray(rows)) {
          rows.forEach((d) => {
            if (d?.product_id) map.set(Number(d.product_id), d);
          });
        }
        setCustomerDiscountsMap(map);
      })
      .catch(() => {
        if (!cancelled) setCustomerDiscountsMap(new Map());
      });
    return () => {
      cancelled = true;
    };
  }, [selectedCustomerId]);

  useEffect(() => {
    setCart((prevCart) =>
      prevCart.map((item) => {
        const special = customerDiscountsMap.get(Number(item.id)) || null;
        const { unitPrice, basePrice, specialDiscount } = computeSpecialDiscountPrice(item, special);
        return {
          ...item,
          price: unitPrice,
          base_price: basePrice,
          special_discount: specialDiscount,
        };
      })
    );
  }, [customerDiscountsMap]);

  const fetchProducts = useCallback(async () => {
    setLoadingProducts(true);
    try {
      const data = await api.get('/pos/products');
      setProducts(Array.isArray(data) ? data : []);
    } catch (err) {
      if (err.status !== 401) showAlert('error', err.message || 'تعذر جلب المنتجات من السيرفر');
    } finally {
      setLoadingProducts(false);
    }
  }, [showAlert]);

  const fetchActiveShift = useCallback(async () => {
    try {
      const shift = await api.get('/pos/shifts/active');
      setActiveShift(shift && shift.id && shift.status === 'OPEN' ? shift : null);
    } catch (err) {
      setActiveShift(null);
      if (err.status !== 401 && err.status !== 404) showAlert('error', err.message || 'تعذر التحقق من حالة الوردية الحالية');
    }
  }, [showAlert]);

  useEffect(() => {
    const init = async () => {
      setInitializing(true);
      await Promise.all([fetchActiveShift(), fetchProducts()]);
      setInitializing(false);
    };
    init();

    api.get('/customers', { skipAuthRedirect: true })
      .then((rows) => {
        if (!Array.isArray(rows)) return;
        const list = [{ id: null, name: 'عميل نقدي' }];
        const seen = new Set(['عميل نقدي']);
        rows.forEach((r) => {
          const n = String(r?.name || '').trim();
          if (n && !seen.has(n)) {
            seen.add(n);
            list.push({ id: r.id, name: n });
          }
        });
        setCustomersCatalog(list);
      })
      .catch(() => {});

    api.get('/company', { skipAuthRedirect: true })
      .then((data) => { if (data && typeof data === 'object') setCompanyInfo(data); })
      .catch(() => {});
  }, [fetchActiveShift, fetchProducts]);

  useEffect(() => {
    if (activeShift) searchInputRef.current?.focus();
  }, [activeShift]);

  const handleCustomerInputChange = (val) => {
    setCustomerName(val);
    const trimmed = val.trim().toLowerCase();
    if (!trimmed || trimmed === 'عميل نقدي') {
      setSelectedCustomerId(null);
      return;
    }
    const matched = customersCatalog.find((c) => c.id && c.name.toLowerCase() === trimmed);
    setSelectedCustomerId(matched ? matched.id : null);
  };

  const handleSelectCustomer = (cust) => {
    setCustomerName(cust.name);
    setSelectedCustomerId(cust.id || null);
    setShowCustomerMenu(false);
  };

  const handleOpenShift = async (e) => {
    e.preventDefault();
    const openingCashValue = Number(openingCashInput || 0);
    if (!Number.isFinite(openingCashValue) || openingCashValue < 0) return showAlert('error', 'يرجى إدخال رصيد افتتاحي صحيح (0 أو أكثر)');

    setOpeningShiftLoading(true);
    try {
      const data = await api.post('/pos/shifts/open', { opening_cash: openingCashValue });
      const openedShift = data?.shift || data;
      setActiveShift(openedShift);
      setOpeningCashInput('0');
      showAlert('success', `تم فتح الوردية رقم #${openedShift.id} بنجاح`);
    } catch (err) {
      if (err.status === 409 && err.data?.code === 'SHIFT_ALREADY_OPEN') {
        setActualCash('');
        setCloseNotes('');
        setCloseModalState({ isOpen: true, shift: err.data.activeShift, isForced: true });
        showAlert('error', err.message || 'لديك وردية مفتوحة بالفعل');
        return;
      }
      if (err.status !== 401) showAlert('error', err.message || 'تعذر فتح الوردية');
    } finally {
      setOpeningShiftLoading(false);
    }
  };

  const openManualCloseModal = () => {
    if (!activeShift) return;
    setActualCash('');
    setCloseNotes('');
    setCloseModalState({ isOpen: true, shift: activeShift, isForced: false });
  };

  const handleResumePendingShift = () => {
    if (!closeModalState.shift) return;
    setActiveShift(closeModalState.shift);
    setCloseModalState({ isOpen: false, shift: null, isForced: false });
    showAlert('success', `تم استكمال الوردية رقم #${closeModalState.shift.id}`);
  };

  const handleCloseShiftSubmit = async (e) => {
    e.preventDefault();
    const targetShift = closeModalState.shift;
    if (!targetShift?.id) return;

    const cashValue = actualCash === '' ? NaN : Number(actualCash);
    if (!Number.isFinite(cashValue) || cashValue < 0) return showAlert('error', 'يرجى إدخال النقدية الفعلية في الدرج بشكل صحيح');

    setClosingShift(true);
    try {
      const data = await api.post(`/pos/shifts/${targetShift.id}/close`, { actual_cash: cashValue, notes: closeNotes.trim() });
      setCloseModalState({ isOpen: false, shift: null, isForced: false });
      setActualCash('');
      setCloseNotes('');
      setActiveShift(null);
      resetAndCloseInvoice();
      setCloseSummary(data?.summary || data?.shift || null);
      showAlert('success', data?.message || 'تم إغلاق الوردية وجرد الدرج بنجاح');
    } catch (err) {
      if (err.status !== 401) showAlert('error', err.message || 'تعذر إغلاق الوردية');
    } finally {
      setClosingShift(false);
    }
  };

  const addToCart = useCallback(
    (product) => {
      const stock = getProductStock(product);
      if (stock <= 0) return showAlert('error', `الصنف "${product.name}" غير متوفر في المخزون حالياً`);

      const special = customerDiscountsMap.get(Number(product.id)) || null;
      const { unitPrice, basePrice, specialDiscount } = computeSpecialDiscountPrice(product, special);

      setCart((prevCart) => {
        const existing = prevCart.find((item) => item.id === product.id);
        if (existing) {
          if (existing.quantity + 1 > stock) {
            showAlert('error', `الكمية المتاحة في المخزون للصنف "${product.name}" هي ${stock} فقط`);
            return prevCart;
          }
          return prevCart.map((item) =>
            item.id === product.id
              ? {
                  ...item,
                  quantity: Number((item.quantity + 1).toFixed(3)),
                  stock,
                  price: unitPrice,
                  base_price: basePrice,
                  special_discount: specialDiscount,
                }
              : item
          );
        }
        return [
          ...prevCart,
          {
            ...product,
            price: unitPrice,
            base_price: basePrice,
            special_discount: specialDiscount,
            stock,
            quantity: 1,
          },
        ];
      });
    },
    [customerDiscountsMap, showAlert]
  );

  const handleBarcodeSubmit = async (e) => {
    e.preventDefault();
    const term = searchTerm.trim();
    if (!term) return;

    const findExact = (list) =>
      list.find((p) => (p.barcode && String(p.barcode).trim() === term) || p.name?.toLowerCase() === term.toLowerCase());

    let exactMatch = findExact(products);
    if (!exactMatch) {
      try {
        const remote = await api.get('/pos/products', { params: { q: term } });
        const remoteList = Array.isArray(remote) ? remote : [];
        exactMatch = findExact(remoteList) || (remoteList.length === 1 ? remoteList[0] : null);
      } catch {}
    }

    if (exactMatch) {
      addToCart(exactMatch);
      setSearchTerm('');
    } else {
      showAlert('error', 'لم يتم العثور على منتج مطابق للباركود أو الاسم');
    }
  };

  const updateQuantity = (id, delta) => {
    setCart((prevCart) =>
      prevCart
        .map((item) => {
          if (item.id !== id) return item;
          const newQty = Number((item.quantity + delta).toFixed(3));
          if (newQty > item.stock) {
            showAlert('error', `الحد الأقصى المتاح هو ${item.stock}`);
            return item;
          }
          return { ...item, quantity: newQty };
        })
        .filter((item) => item.quantity > 0)
    );
  };

  const removeFromCart = (id) => setCart((prevCart) => prevCart.filter((item) => item.id !== id));

  const setDirectQuantity = (id, rawValue) => {
    if (rawValue === '') return;
    const qty = Number(rawValue);
    if (!Number.isFinite(qty) || qty < 0) return;
    if (qty === 0) return removeFromCart(id);

    setCart((prevCart) =>
      prevCart.map((item) => {
        if (item.id !== id) return item;
        if (qty > item.stock) {
          showAlert('error', `الحد الأقصى المتاح هو ${item.stock}`);
          return { ...item, quantity: item.stock };
        }
        return { ...item, quantity: Number(qty.toFixed(3)) };
      })
    );
  };

  const totals = computeInvoiceTotals({
    cart,
    discount,
    deliveryFee,
    extraChargeRate,
    extraChargeValue,
    paymentMode,
    paidAmount,
  });

  const {
    subtotal,
    uniqueItemsCount,
    totalCartUnits,
    discountValue,
    deliveryFeeValue,
    safeDeliveryFee,
    extraRateRaw,
    extraValRaw,
    safeExtraRate,
    safeExtraVal,
    extraChargeAmount,
    finalTotal,
    isCreditMode,
    isPartialMode,
    isCashMode,
    hasPaidInput,
    changeDue,
    partialPaidNumeric,
    partialRemaining,
  } = totals;

  const trimmedCustomer = customerName.trim();
  const needsNamedCustomer = (isCreditMode || isPartialMode) && (!trimmedCustomer || trimmedCustomer === 'عميل نقدي');

  const handleSaveInvoice = useCallback(
    async (shouldPrint = false) => {
      if (!activeShift?.id) return showAlert('error', 'يجب فتح وردية أولاً لإتمام البيع');
      if (cart.length === 0) return showAlert('error', 'السلة فارغة، أضف منتجات أولاً');
      if (!Number.isFinite(discountValue) || discountValue < 0) return showAlert('error', 'قيمة الخصم غير صالحة');
      if (discountValue > subtotal) return showAlert('error', 'قيمة الخصم لا يمكن أن تتجاوز الإجمالي الفرعي');
      if (!Number.isFinite(deliveryFeeValue) || deliveryFeeValue < 0) return showAlert('error', 'قيمة مصاريف التوصيل غير صالحة');
      if (!Number.isFinite(extraRateRaw) || extraRateRaw < 0 || !Number.isFinite(extraValRaw) || extraValRaw < 0) {
        return showAlert('error', 'قيمة أو نسبة الإضافة غير صالحة');
      }

      if ((isCreditMode || isPartialMode) && (!trimmedCustomer || trimmedCustomer === 'عميل نقدي')) {
        customerInputRef.current?.focus();
        customerInputRef.current?.select();
        return showAlert('error', isCreditMode ? 'يرجى إدخال اسم العميل لتسجيل الفاتورة الآجلة على حسابه' : 'يرجى إدخال اسم العميل لتسجيل المبلغ المتبقي (الآجل) على حسابه');
      }

      let payloadPaidAmount = finalTotal;
      if (isCreditMode) {
        payloadPaidAmount = 0;
      } else if (isPartialMode) {
        const parsed = paidAmount === '' ? NaN : Number(paidAmount);
        if (!Number.isFinite(parsed) || parsed <= 0) return showAlert('error', 'أدخل المبلغ المسدد الآن (أكبر من صفر)، أو اختر "الأجل" إذا لم يُسدد شيء');
        if (parsed >= finalTotal) return showAlert('error', 'المبلغ المدفوع يغطي كامل الفاتورة — اختر طريقة الدفع الكاملة بدلاً من "سداد"');
        payloadPaidAmount = Number(parsed.toFixed(2));
      } else if (hasPaidInput) {
        const parsed = Number(paidAmount);
        if (!Number.isFinite(parsed) || parsed < finalTotal) return showAlert('error', 'المبلغ المدفوع أقل من صافي الفاتورة — استخدم زر "سداد" أو "الأجل"');
        payloadPaidAmount = Number(parsed.toFixed(2));
      }

      setSavingAction(shouldPrint ? 'print' : 'save');
      try {
        const data = await api.post('/pos/sales', {
          shift_id: activeShift.id,
          customer_id: selectedCustomerId,
          customer_name: trimmedCustomer || 'عميل نقدي',
          items: cart.map((item) => ({ product_id: item.id, quantity: item.quantity })),
          discount: discountValue,
          delivery_fee: safeDeliveryFee,
          delivery_paid_from_drawer: safeDeliveryFee > 0 ? Boolean(deliveryPaidFromDrawer) : false,
          extra_charge_name: extraChargeAmount > 0 ? (extraChargeName.trim() || 'إضافة') : '',
          extra_charge_rate: safeExtraRate,
          extra_charge_value: safeExtraVal,
          extra_charge_amount: extraChargeAmount,
          payment_method: isPartialMode ? partialMethod : paymentMode,
          is_partial: isPartialMode,
          partial_method: isPartialMode ? partialMethod : undefined,
          paid_amount: payloadPaidAmount,
        });

        const rawSaved = data?.invoice || data;
        const savedInvoice = {
          ...rawSaved,
          extra_charge_name: rawSaved?.extra_charge_name || (extraChargeAmount > 0 ? (extraChargeName.trim() || 'إضافة') : ''),
          extra_charge_rate: rawSaved?.extra_charge_rate ?? safeExtraRate,
          extra_charge_amount: rawSaved?.extra_charge_amount ?? extraChargeAmount,
        };
        if (trimmedCustomer) {
          setCustomersCatalog((prev) =>
            prev.some((c) => c.name === trimmedCustomer)
              ? prev
              : [{ id: selectedCustomerId, name: trimmedCustomer }, ...prev]
          );
        }
        resetAndCloseInvoice();
        fetchProducts();

        if (shouldPrint) {
          await triggerReceiptPrint(savedInvoice);
          showAlert('success', `تم حفظ الفاتورة (${savedInvoice.invoice_number || savedInvoice.id}) وإرسالها للطباعة المباشرة`);
        } else {
          showAlert('success', data?.message || `تم حفظ الفاتورة (${savedInvoice.invoice_number || savedInvoice.id}) وإغلاقها بنجاح`);
        }
      } catch (err) {
        if (err.status !== 401) showAlert('error', err.message || 'حدث خطأ أثناء حفظ الفاتورة');
      } finally {
        setSavingAction(null);
      }
    },
    [
      activeShift,
      cart,
      selectedCustomerId,
      deliveryFeeValue,
      deliveryPaidFromDrawer,
      discountValue,
      extraChargeAmount,
      extraChargeName,
      extraRateRaw,
      extraValRaw,
      safeExtraRate,
      safeExtraVal,
      fetchProducts,
      safeDeliveryFee,
      finalTotal,
      hasPaidInput,
      isCreditMode,
      isPartialMode,
      paidAmount,
      partialMethod,
      paymentMode,
      resetAndCloseInvoice,
      showAlert,
      subtotal,
      triggerReceiptPrint,
      trimmedCustomer,
    ]
  );

  const handleHoldInvoice = useCallback(() => {
    if (cart.length === 0) return showAlert('error', 'لا توجد أصناف لتعليقها');

    const newHeld = {
      id: Date.now(),
      time: new Date().toLocaleTimeString('ar-EG'),
      customerName: customerName.trim() || 'عميل نقدي',
      customerId: selectedCustomerId,
      items: cart,
      discount: discount || '',
      deliveryFee: deliveryFee || '',
      deliveryPaidFromDrawer: Boolean(deliveryPaidFromDrawer),
      extraChargeRate: extraChargeRate || '',
      extraChargeValue: extraChargeValue || '',
      extraChargeName: extraChargeName || '',
      paymentMode,
      partialMethod,
      total: finalTotal,
    };

    setHeldInvoices((prev) => [newHeld, ...prev]);
    resetAndCloseInvoice();
    showAlert('success', 'تم تعليق الفاتورة مؤقتاً');
  }, [
    cart,
    customerName,
    selectedCustomerId,
    deliveryFee,
    deliveryPaidFromDrawer,
    discount,
    extraChargeName,
    extraChargeRate,
    extraChargeValue,
    finalTotal,
    partialMethod,
    paymentMode,
    resetAndCloseInvoice,
    showAlert,
  ]);

  const restoreHeldInvoice = (held) => {
    setCart(held.items || []);
    setCustomerName(held.customerName || 'عميل نقدي');
    setSelectedCustomerId(held.customerId || null);
    setDiscount(held.discount || '');
    setDeliveryFee(held.deliveryFee || '');
    setDeliveryPaidFromDrawer(Boolean(held.deliveryPaidFromDrawer));
    setExtraChargeRate(held.extraChargeRate || '');
    setExtraChargeValue(held.extraChargeValue || '');
    setExtraChargeName(held.extraChargeName || '');
    setPaidAmount('');
    setPaymentMode(held.paymentMode || 'cash');
    setPartialMethod(held.partialMethod || 'cash');
    setHeldInvoices((prev) => prev.filter((inv) => inv.id !== held.id));
    setShowHeldModal(false);
    showAlert('success', 'تم استرجاع الفاتورة المعلقة');
  };

  const deleteHeldInvoice = (id) => setHeldInvoices((prev) => prev.filter((inv) => inv.id !== id));

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (showHeldModal) return setShowHeldModal(false);
        if (showInvoicesModal) return setShowInvoicesModal(false);
        if (closeModalState.isOpen && !closeModalState.isForced) setCloseModalState({ isOpen: false, shift: null, isForced: false });
        return;
      }
      if (!activeShift || closeModalState.isOpen || showReturnModal) return;
      if (e.key === 'F2') { e.preventDefault(); searchInputRef.current?.focus(); }
      else if (e.key === 'F8') { e.preventDefault(); handleHoldInvoice(); }
      else if (e.key === 'F9') { e.preventDefault(); if (!savingAction && cart.length > 0) handleSaveInvoice(false); }
      else if (e.key === 'F10') { e.preventDefault(); if (!savingAction && cart.length > 0) handleSaveInvoice(true); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeShift, closeModalState, showHeldModal, showInvoicesModal, showReturnModal, savingAction, cart.length, handleSaveInvoice, handleHoldInvoice]);

  const openRecentInvoices = async () => {
    setShowInvoicesModal(true);
    setLoadingInvoices(true);
    try {
      const data = await api.get('/pos/sales', { params: { limit: 30, ...(activeShift?.id ? { shift_id: activeShift.id } : {}) } });
      setRecentInvoices(Array.isArray(data) ? data : []);
    } catch (err) {
      if (err.status !== 401) showAlert('error', err.message || 'تعذر جلب سجل الفواتير');
    } finally {
      setLoadingInvoices(false);
    }
  };

  const openReturnForInvoice = (invoiceRef = '', directMode = false) => {
    setReturnInvoiceId(invoiceRef ? String(invoiceRef) : '');
    setReturnDirectMode(Boolean(directMode && !invoiceRef));
    setShowInvoicesModal(false);
    setShowReturnModal(true);
  };

  const handleReprintFromList = async (invoiceId) => {
    try {
      const invoice = await api.get(`/pos/sales/${invoiceId}`);
      await triggerReceiptPrint(invoice);
      showAlert('success', 'تم إرسال الفاتورة إلى الطابعة الافتراضية');
    } catch (err) {
      if (err.status !== 401) showAlert('error', err.message || 'تعذر تحميل تفاصيل الفاتورة للطباعة');
    }
  };

  const filteredProducts = products.filter((p) => {
    const stock = getProductStock(p);
    if (stockFilter === 'in_stock' && stock <= 0) return false;
    if (stockFilter === 'low' && !(stock > 0 && stock <= 5)) return false;
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return p.name?.toLowerCase().includes(q) || (p.barcode && String(p.barcode).toLowerCase().includes(q));
  });

  const dropdownProducts = searchTerm.trim()
    ? products.filter((p) => {
        const q = searchTerm.trim().toLowerCase();
        return p.name?.toLowerCase().includes(q) || (p.barcode && String(p.barcode).toLowerCase().includes(q));
      })
    : [];

  const customerOptions = customersCatalog.filter((cust) => {
    const q = customerName.trim().toLowerCase();
    if (!q || q === 'عميل نقدي') return true;
    return cust.name.toLowerCase().includes(q);
  });

  const inStockCount = products.filter((p) => getProductStock(p) > 0).length;
  const lowStockCount = products.filter((p) => {
    const s = getProductStock(p);
    return s > 0 && s <= 5;
  }).length;

  return (
    <div className="df-page">
      <header className="df-topbar">
        <div className="df-topbar-brand">
          <div className="df-topbar-icon"><Calculator size={20} /></div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <h1 className="df-topbar-title">فاتورة بيع (POS)</h1>
              {activeShift ? (
                <span className="df-badge df-badge-success"><span className="df-pos-badge-dot" /> وردية مفتوحة #{activeShift.id}</span>
              ) : (
                <span className="df-badge df-badge-danger"><span className="df-pos-badge-dot" /> لا توجد وردية مفتوحة</span>
              )}
            </div>
            {activeShift ? (
              <div className="df-pos-meta">
                <span className="df-pos-meta-item">
                  <Banknote size={14} color="#0b74de" />
                  الافتتاحي: <strong className="df-num" style={{ color: '#1b2a4a' }}>{formatMoney(activeShift.opening_cash, currency)}</strong>
                </span>
                <span className="df-pos-meta-item"><Clock size={14} /> {formatDateTime(activeShift.opened_at)}</span>
              </div>
            ) : (
              <div className="df-pos-meta">يرجى فتح وردية جديدة لبدء إصدار فواتير البيع</div>
            )}
          </div>
        </div>

        <div className="df-topbar-actions">
          <button type="button" onClick={openRecentInvoices} className="df-btn"><FileText size={15} /> الفواتير</button>
          <button type="button" onClick={() => openReturnForInvoice('', false)} className="df-btn df-btn-soft-primary"><RotateCcw size={15} /> مرتجع فاتورة</button>
          <button type="button" onClick={() => openReturnForInvoice('', true)} className="df-btn"><RotateCcw size={15} /> مرتجع مباشر</button>
          {activeShift && (
            <>
              <button type="button" onClick={() => setShowHeldModal(true)} className="df-btn df-btn-warning">
                <Pause size={15} /> المعلقة <span className="df-pos-count-pill df-num">{heldInvoices.length}</span>
              </button>
              <button type="button" onClick={openManualCloseModal} className="df-btn df-btn-soft-danger"><Lock size={15} /> إغلاق الوردية</button>
            </>
          )}
        </div>
      </header>

      {message.text && (
        <div className={`df-alert df-alert-${message.type === 'error' ? 'error' : 'success'}`}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            {message.type === 'error' ? <ShieldAlert size={16} /> : <Check size={16} />}
            {message.text}
          </span>
          <button type="button" className="df-alert-close" onClick={() => setMessage({ type: '', text: '' })}><X size={16} /></button>
        </div>
      )}

      {initializing ? (
        <div className="df-panel" style={{ padding: '70px 20px', textAlign: 'center' }}>
          <RefreshCw size={26} color="#0b74de" className="df-spin" />
          <p style={{ marginTop: 10, color: '#64748b', fontWeight: 700 }}>جاري التحقق من حالة الوردية وتحميل الأصناف...</p>
        </div>
      ) : !activeShift ? (
        <OpenShiftCard openingCashInput={openingCashInput} onChange={setOpeningCashInput} onSubmit={handleOpenShift} loading={openingShiftLoading} currency={currency} />
      ) : (
        <>
          <PosCommandBar
            searchContainerRef={searchContainerRef}
            searchInputRef={searchInputRef}
            searchTerm={searchTerm}
            onSearchChange={(val) => { setSearchTerm(val); setShowSearchDropdown(Boolean(val.trim())); }}
            showSearchDropdown={showSearchDropdown}
            dropdownProducts={dropdownProducts}
            customerDiscountsMap={customerDiscountsMap}
            onPickDropdownProduct={(product) => {
              addToCart(product);
              setSearchTerm('');
              setShowSearchDropdown(false);
              searchInputRef.current?.focus();
            }}
            showCatalog={showCatalog}
            onToggleCatalog={() => setShowCatalog((prev) => !prev)}
            onSearchSubmit={(e) => { setShowSearchDropdown(false); handleBarcodeSubmit(e); }}
            onRefreshProducts={fetchProducts}
            loadingProducts={loadingProducts}
            paymentMode={paymentMode}
            onSelectPaymentMode={(mode) => {
              setPaymentMode(mode);
              setPaidAmount('');
              if (mode !== 'partial') setPartialMethod('cash');
            }}
            uniqueItemsCount={uniqueItemsCount}
            totalCartUnits={totalCartUnits}
            finalTotal={finalTotal}
            discountValue={discountValue}
            deliveryFeeValue={safeDeliveryFee}
            extraChargeAmount={extraChargeAmount}
            isCreditMode={isCreditMode}
            isPartialMode={isPartialMode}
            partialRemaining={partialRemaining}
            currency={currency}
          />

          <div className="df-pos-workspace">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <CartItemsPanel
                cart={cart}
                uniqueItemsCount={uniqueItemsCount}
                totalCartUnits={totalCartUnits}
                customerInputRef={customerInputRef}
                customerName={customerName}
                onCustomerChange={handleCustomerInputChange}
                customerOptions={customerOptions}
                showCustomerMenu={showCustomerMenu}
                onToggleCustomerMenu={setShowCustomerMenu}
                onSelectCustomer={handleSelectCustomer}
                needsNamedCustomer={needsNamedCustomer}
                onClearCart={() => setCart([])}
                onUpdateQty={updateQuantity}
                onSetDirectQty={setDirectQuantity}
                onRemoveItem={removeFromCart}
                currency={currency}
              />

              {showCatalog && (
                <ProductCatalogPanel
                  totalProducts={products.length}
                  inStockCount={inStockCount}
                  lowStockCount={lowStockCount}
                  filteredProducts={filteredProducts}
                  customerDiscountsMap={customerDiscountsMap}
                  stockFilter={stockFilter}
                  onStockFilterChange={setStockFilter}
                  viewMode={viewMode}
                  onViewModeChange={setViewMode}
                  loading={loadingProducts}
                  onAddToCart={addToCart}
                  currency={currency}
                />
              )}
            </div>

            <CheckoutPanel
              cart={cart}
              uniqueItemsCount={uniqueItemsCount}
              totalCartUnits={totalCartUnits}
              discount={discount}
              onDiscountChange={setDiscount}
              discountValue={discountValue}
              deliveryFee={deliveryFee}
              onDeliveryFeeChange={setDeliveryFee}
              deliveryFeeValue={safeDeliveryFee}
              deliveryPaidFromDrawer={deliveryPaidFromDrawer}
              onDeliveryPaidFromDrawerChange={setDeliveryPaidFromDrawer}
              extraChargeRate={extraChargeRate}
              onExtraChargeRateChange={setExtraChargeRate}
              extraChargeValue={extraChargeValue}
              onExtraChargeValueChange={setExtraChargeValue}
              extraChargeName={extraChargeName}
              onExtraChargeNameChange={setExtraChargeName}
              extraChargeAmount={extraChargeAmount}
              paidAmount={paidAmount}
              onPaidAmountChange={setPaidAmount}
              isCashMode={isCashMode}
              isCreditMode={isCreditMode}
              isPartialMode={isPartialMode}
              partialMethod={partialMethod}
              onPartialMethodChange={setPartialMethod}
              partialPaidNumeric={partialPaidNumeric}
              partialRemaining={partialRemaining}
              hasPaidInput={hasPaidInput}
              changeDue={changeDue}
              subtotal={subtotal}
              finalTotal={finalTotal}
              savingAction={savingAction}
              onHold={handleHoldInvoice}
              onSave={handleSaveInvoice}
              currency={currency}
            />
          </div>
        </>
      )}

      {closeModalState.isOpen && closeModalState.shift && (
        <CloseShiftModal
          shift={closeModalState.shift}
          isForced={closeModalState.isForced}
          heldCount={heldInvoices.length}
          cartCount={cart.length}
          actualCash={actualCash}
          onActualCashChange={setActualCash}
          notes={closeNotes}
          onNotesChange={setCloseNotes}
          closing={closingShift}
          onSubmit={handleCloseShiftSubmit}
          onResume={handleResumePendingShift}
          onCancel={() => setCloseModalState({ isOpen: false, shift: null, isForced: false })}
          currency={currency}
        />
      )}

      {closeSummary && <CloseShiftSummaryModal summary={closeSummary} onClose={() => setCloseSummary(null)} currency={currency} />}
      {showHeldModal && <HeldInvoicesModal heldInvoices={heldInvoices} onRestore={restoreHeldInvoice} onDelete={deleteHeldInvoice} onClose={() => setShowHeldModal(false)} currency={currency} />}
      {showInvoicesModal && (
        <RecentInvoicesModal
          activeShift={activeShift}
          invoices={recentInvoices}
          loading={loadingInvoices}
          onClose={() => setShowInvoicesModal(false)}
          onReprint={handleReprintFromList}
          onOpenReturn={(ref) => openReturnForInvoice(ref, false)}
          currency={currency}
        />
      )}

      <PartialReturnModal
        isOpen={showReturnModal}
        onClose={() => {
          setShowReturnModal(false);
          setReturnInvoiceId('');
          setReturnDirectMode(false);
        }}
        initialInvoiceId={returnInvoiceId}
        initialDirectMode={returnDirectMode}
        shiftId={activeShift?.id || null}
        onReturnSuccess={(data) => {
          showAlert('success', data?.message || 'تم تسجيل المرتجع وتحديث المخزون بنجاح');
          fetchProducts();
        }}
      />
    </div>
  );
}
