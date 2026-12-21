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
import PartialReturnModal from '../components/PartialReturnModal';

/* --------------------------------------------------------------------------
   1. الثوابت وإعدادات شاشة نقطة البيع
      (إعدادات الطابعة الافتراضية وبناء الإيصال موجودة الآن في utils/print.js)
   -------------------------------------------------------------------------- */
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

const getProductPrice = (product) => Number(product.price ?? product.sale_price ?? 0);
const getProductStock = (product) => Number(product.stock ?? product.stock_qty ?? 0);

const getInvoicePaymentStatus = (invoice) => {
  if (invoice.payment_status) return invoice.payment_status;
  if (String(invoice.payment_method || '').toLowerCase() === 'credit') return 'UNPAID';
  if (Number(invoice.remaining_amount || 0) > 0) return 'PARTIAL';
  return 'PAID';
};

/* --------------------------------------------------------------------------
   2. تنسيقات خاصة بشاشة فاتورة البيع فقط
      (الأزرار، الجداول، اللوحات، الشارات، التنبيهات، والنوافذ تأتي من daftra.css)
   -------------------------------------------------------------------------- */
const POS_STYLES = `
.df-pos-badge-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  display: inline-block;
  background: currentColor;
}
.df-pos-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 2px;
  font-size: 11.5px;
  color: var(--df-text-muted);
}
.df-pos-meta-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.df-pos-count-pill {
  background: #fde68a;
  color: #78350f;
  border-radius: var(--df-radius-sm);
  padding: 0 5px;
  font-size: 11px;
  font-weight: 800;
}
.df-pos-input-required {
  border-color: var(--df-warning) !important;
  background: #fffbeb !important;
}
.df-pos-input-required:focus {
  border-color: var(--df-warning-text) !important;
  box-shadow: 0 0 0 3px rgba(217, 119, 6, 0.16) !important;
}
.df-pos-center-card {
  max-width: 460px;
  margin: 34px auto;
}
.df-pos-center-body {
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

/* الشريط العلوي: صف 1 (البحث + عدد الأصناف + إجمالي الفاتورة) | صف 2 (طرق الدفع بعرض كامل) */
.df-pos-command-bar {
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
.df-pos-cmd-top {
  overflow: visible;
  display: grid;
  grid-template-columns: minmax(260px, 1fr) auto;
  gap: 12px;
  align-items: stretch;
}
.df-pos-cmd-search {
  position: relative;
  overflow: visible;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 5px;
}
.df-pos-search-form {
  position: relative;
  display: flex;
  gap: 6px;
  align-items: stretch;
}
.df-pos-cmd-kpis {
  display: flex;
  align-items: stretch;
  gap: 8px;
  padding-right: 12px;
  border-right: 1px solid var(--df-border-light);
}
.df-pos-cmd-pay {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-top: 9px;
  border-top: 1px solid var(--df-border-light);
}
.df-pos-cmd-pay-label {
  white-space: nowrap;
  margin-bottom: 0 !important;
}
.df-pos-kpi-count {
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
.df-pos-kpi-count-label {
  font-size: 11px;
  font-weight: 700;
  color: var(--df-text-secondary);
  line-height: 1.2;
}
.df-pos-kpi-count-val {
  font-size: 24px;
  font-weight: 900;
  color: var(--df-navy);
  line-height: 1.15;
  margin-top: 2px;
}
.df-pos-kpi-count-sub {
  font-size: 10.5px;
  font-weight: 700;
  color: var(--df-text-muted);
  margin-top: 1px;
  white-space: nowrap;
}
.df-pos-kpi-total {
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
.df-pos-kpi-total.is-credit { border-color: #ef4444; }
.df-pos-kpi-total.is-partial { border-color: #f59e0b; }
.df-pos-kpi-total-label {
  font-size: 11px;
  font-weight: 700;
  color: #93c5fd;
  line-height: 1.2;
}
.df-pos-kpi-total-val {
  font-size: 30px;
  font-weight: 900;
  color: #ffffff;
  line-height: 1.15;
  letter-spacing: -0.3px;
  white-space: nowrap;
  margin-top: 2px;
}
.df-pos-kpi-total-unit {
  font-size: 14px;
  font-weight: 700;
  color: #bae6fd;
  margin-right: 4px;
}
.df-pos-kpi-total-sub {
  font-size: 10.5px;
  font-weight: 700;
  color: #fde68a;
  margin-top: 1px;
  white-space: nowrap;
}
.df-pos-kpi-total-sub.is-danger { color: #fecaca; }

/* شبكة طرق الدفع: 6 أزرار في صف واحد بعرض الشريط */
.df-pos-pay-grid {
  flex: 1;
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 6px;
}
.df-pos-pay-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 6px;
  border-radius: var(--df-radius-md);
  border: 1px solid var(--df-border);
  background: var(--df-bg-surface);
  color: #334155;
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
}
.df-pos-pay-btn:hover { background: #f8fafc; border-color: var(--df-border-strong); }
.df-pos-pay-btn.active {
  background: var(--df-primary);
  border-color: var(--df-primary);
  color: #ffffff;
  box-shadow: 0 2px 6px rgba(11, 116, 222, 0.25);
}
.df-pos-pay-btn.is-credit.active {
  background: var(--df-danger);
  border-color: var(--df-danger);
  box-shadow: 0 2px 6px rgba(220, 38, 38, 0.25);
}
.df-pos-pay-btn.is-partial.active {
  background: var(--df-warning);
  border-color: var(--df-warning);
  box-shadow: 0 2px 6px rgba(217, 119, 6, 0.25);
}

/* قائمة منسدلة لنتائج البحث السريع من خانة الباركود */
.df-pos-dropdown {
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
.df-pos-dropdown-item {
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
.df-pos-dropdown-item:last-child { border-bottom: 0; }
.df-pos-dropdown-item:hover:not(:disabled) { background: var(--df-primary-soft); }
.df-pos-dropdown-item:disabled { opacity: 0.55; cursor: not-allowed; }

/* قائمة منسدلة للعملاء الحاليين */
.df-pos-customer-wrap { position: relative; flex: 1; }
.df-pos-customer-menu {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  left: 0;
  z-index: 50;
  background: var(--df-bg-surface);
  border: 1px solid var(--df-border-strong);
  border-radius: var(--df-radius-md);
  box-shadow: var(--df-shadow-md);
  max-height: 210px;
  overflow-y: auto;
}
.df-pos-customer-option {
  width: 100%;
  border: 0;
  border-bottom: 1px solid var(--df-border-light);
  background: transparent;
  padding: 7px 11px;
  text-align: right;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--df-navy);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.df-pos-customer-option:last-child { border-bottom: 0; }
.df-pos-customer-option:hover { background: var(--df-primary-soft); }

/* التقسيم الرئيسي: السلة يميناً + الحساب والحفظ يساراً */
.df-pos-workspace {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(360px, 0.95fr);
  gap: 12px;
  align-items: start;
}
.df-pos-checkout-sticky {
  position: sticky;
  top: 12px;
}
.df-pos-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.38fr) minmax(370px, 1fr);
  gap: 12px;
  align-items: start;
}

/* شريط التصفية ومبدّل العرض */
.df-pos-catalog-bar {
  background: #f8fafc;
  border-bottom: 1px solid var(--df-border);
  padding: 10px 12px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.df-pos-filter-tabs { display: flex; flex-wrap: wrap; gap: 5px; }
.df-pos-tab {
  border: 1px solid var(--df-border);
  background: var(--df-bg-surface);
  color: var(--df-text-secondary);
  border-radius: 5px;
  padding: 4px 10px;
  font-size: 11.5px;
  font-weight: 700;
  font-family: inherit;
  cursor: pointer;
}
.df-pos-tab:hover { background: #f1f5f9; }
.df-pos-tab.active {
  background: var(--df-primary);
  border-color: var(--df-primary);
  color: #ffffff;
}
.df-pos-view-switch {
  display: inline-flex;
  border: 1px solid var(--df-border);
  border-radius: 5px;
  overflow: hidden;
  background: var(--df-bg-surface);
}
.df-pos-view-btn {
  border: 0;
  background: transparent;
  color: var(--df-text-muted);
  padding: 5px 8px;
  cursor: pointer;
  display: inline-flex;
}
.df-pos-view-btn + .df-pos-view-btn { border-right: 1px solid var(--df-border); }
.df-pos-view-btn.active { background: var(--df-navy); color: #ffffff; }

/* بطاقات الأصناف */
.df-pos-products-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 10px;
  max-height: 66vh;
  overflow-y: auto;
  padding-left: 3px;
}
.df-pos-product-card {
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
.df-pos-product-card:hover:not(:disabled) {
  border-color: var(--df-primary);
  box-shadow: 0 4px 10px rgba(11, 116, 222, 0.12);
  transform: translateY(-1px);
}
.df-pos-product-card:disabled {
  background: #f8fafc;
  opacity: 0.58;
  cursor: not-allowed;
}
.df-pos-product-thumb {
  width: 100%;
  height: 88px;
  background: var(--df-bg-subtle);
  border-bottom: 1px solid var(--df-border-light);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  position: relative;
  color: var(--df-text-faint);
}
.df-pos-product-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.df-pos-stock-corner {
  position: absolute;
  top: 6px;
  left: 6px;
  font-size: 10px;
  font-weight: 800;
  padding: 1px 6px;
  border-radius: var(--df-radius-sm);
  border: 1px solid transparent;
}
.df-pos-stock-ok { background: var(--df-success-soft); color: var(--df-success-hover); border-color: var(--df-success-border); }
.df-pos-stock-low { background: var(--df-warning-soft); color: var(--df-warning-text); border-color: var(--df-warning-border); }
.df-pos-stock-out { background: var(--df-danger-soft); color: var(--df-danger-hover); border-color: var(--df-danger-border); }

.df-pos-product-info {
  padding: 8px 9px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  flex: 1;
}
.df-pos-product-name {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--df-text);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-height: 35px;
}
.df-pos-product-code {
  font-family: var(--df-font-mono);
  font-size: 10.5px;
  color: var(--df-text-faint);
}
.df-pos-product-footer {
  border-top: 1px solid var(--df-border-light);
  padding: 6px 9px;
  background: #fafcfe;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.df-pos-price { font-size: 13.5px; font-weight: 800; color: var(--df-primary); }
.df-pos-old-price { font-size: 10.5px; color: var(--df-text-faint); text-decoration: line-through; margin-right: 4px; }
.df-table tbody tr.is-out { background: #f8fafc; opacity: 0.6; }

/* عمود السلة والحساب */

.df-pos-customer-bar {
  padding: 9px 12px;
  background: #f8fafc;
  border-bottom: 1px solid var(--df-border);
}
.df-pos-clear-cart-btn {
  background: transparent;
  border: 0;
  color: #fca5a5;
  cursor: pointer;
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.df-pos-cart-scroll {
  max-height: 250px;
  overflow-y: auto;
  border-bottom: 1px solid var(--df-border);
}
.df-pos-qty-box { display: inline-flex; align-items: center; justify-content: center; gap: 3px; }
.df-pos-qty-btn {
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
.df-pos-qty-btn:hover { background: var(--df-primary-soft); border-color: var(--df-primary); color: var(--df-primary); }
.df-pos-qty-input {
  width: 44px;
  height: 24px;
  text-align: center;
  border: 1px solid var(--df-border);
  border-radius: var(--df-radius-sm);
  font-weight: 800;
  font-size: 12px;
  font-family: inherit;
  color: var(--df-text);
  padding: 0 2px;
  outline: none;
}
.df-pos-qty-input:focus { border-color: var(--df-primary); }
.df-pos-icon-del {
  background: transparent;
  border: 0;
  color: var(--df-text-faint);
  cursor: pointer;
  padding: 4px;
  border-radius: var(--df-radius-sm);
  display: inline-flex;
}
.df-pos-icon-del:hover { color: var(--df-danger); background: var(--df-danger-soft); }

.df-pos-checkout-body {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.df-pos-two-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.df-pos-extra-grid { display: grid; grid-template-columns: 0.9fr 1fr 1.25fr; gap: 6px; }
@media (max-width: 520px) {
  .df-pos-extra-grid { grid-template-columns: 1fr; }
}
.df-pos-delivery-box {
  background: #f0f9ff;
  border: 1px solid #bae6fd;
  border-radius: var(--df-radius-md);
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.df-pos-delivery-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.df-pos-delivery-check {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  font-weight: 700;
  color: #0369a1;
  cursor: pointer;
}
.df-pos-quick-cash { display: flex; flex-wrap: wrap; gap: 5px; }
.df-pos-chip {
  border: 1px solid var(--df-border);
  background: #f8fafc;
  color: #334155;
  border-radius: var(--df-radius-sm);
  padding: 3px 8px;
  font-size: 11px;
  font-weight: 700;
  font-family: inherit;
  cursor: pointer;
}
.df-pos-chip:hover { background: var(--df-primary-soft); border-color: var(--df-primary); color: var(--df-primary); }

.df-pos-subbox {
  border-radius: var(--df-radius-md);
  padding: 9px 11px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  border: 1px solid var(--df-border);
  background: #f8fafc;
}
.df-pos-subbox.is-partial { background: #fffbeb; border-color: var(--df-warning-border); }
.df-pos-subbox.is-credit { background: var(--df-danger-soft); border-color: var(--df-danger-border); }
.df-pos-submethods { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }
.df-pos-submethod-btn {
  border: 1px solid #e2c991;
  background: var(--df-bg-surface);
  color: var(--df-text-secondary);
  border-radius: 5px;
  padding: 5px 4px;
  font-family: inherit;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
}
.df-pos-submethod-btn.active { background: var(--df-navy); border-color: var(--df-navy); color: #ffffff; }

.df-pos-totals-box {
  background: var(--df-bg-subtle);
  border: 1px solid var(--df-border);
  border-radius: var(--df-radius-md);
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
}
.df-pos-total-row { display: flex; align-items: center; justify-content: space-between; color: var(--df-text-secondary); }
.df-pos-net-row {
  border-top: 1px solid var(--df-border);
  padding-top: 7px;
  margin-top: 2px;
  font-size: 17px;
  font-weight: 800;
  color: var(--df-navy);
}
.df-pos-net-val { color: var(--df-primary); }
.df-pos-change-row { border-top: 1px dashed var(--df-border-strong); padding-top: 6px; font-size: 13px; font-weight: 800; color: var(--df-success-hover); }
.df-pos-due-row { border-top: 1px dashed #fca5a5; padding-top: 6px; font-size: 13.5px; font-weight: 800; color: var(--df-danger); }

.df-pos-submit-grid { display: grid; grid-template-columns: 0.9fr 1.15fr 1.15fr; gap: 7px; }
.df-pos-action-lg { font-size: 13.5px; padding: 10px; }
.df-pos-shortcut-hint { font-size: 10.5px; color: var(--df-text-muted); text-align: center; margin-top: -2px; }

/* عناصر النوافذ المنبثقة الخاصة بالكاشير */
.df-pos-info-box {
  background: #f8fafc;
  border: 1px solid var(--df-border);
  border-radius: var(--df-radius-md);
  padding: 10px 12px;
  font-size: 12px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.df-pos-held-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--df-border);
  border-radius: var(--df-radius-md);
  background: #f8fafc;
}
.df-pos-summary-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
.df-pos-summary-table td { padding: 8px 11px; border-bottom: 1px solid var(--df-border-light); }
.df-pos-summary-table td:first-child { background: #f8fafc; color: var(--df-text-secondary); font-weight: 600; }
.df-pos-summary-table td:last-child { text-align: left; font-weight: 700; }
.df-pos-summary-total td { background: var(--df-navy) !important; color: #ffffff !important; font-weight: 800; }

/* التجاوب مع الشاشات المتوسطة والصغيرة */
@media (max-width: 1040px) {
  .df-pos-grid { grid-template-columns: 1fr; }
}
@media (max-width: 960px) {
  .df-pos-cmd-top {
    grid-template-columns: 1fr;
  }
  .df-pos-cmd-kpis {
    padding-right: 0;
    border-right: 0;
    padding-top: 8px;
    border-top: 1px solid var(--df-border-light);
    justify-content: stretch;
  }
  .df-pos-kpi-count, .df-pos-kpi-total {
    flex: 1;
    min-width: 0;
  }
  .df-pos-cmd-pay {
    flex-direction: column;
    align-items: stretch;
    gap: 6px;
  }
  .df-pos-pay-grid {
    grid-template-columns: repeat(3, 1fr);
  }
}
`;

/* --------------------------------------------------------------------------
   3. مكوّنات فرعية صغيرة وواضحة لكل جزء من الشاشة
   -------------------------------------------------------------------------- */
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
            أدخل عهدة الدرج الافتتاحية (الفكة) لبدء الوردية. لن يسمح النظام بفتح وردية أخرى قبل
            إغلاق هذه الوردية وجردها.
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
          {loading ? (
            <>
              <RefreshCw size={16} className="df-spin" /> جاري فتح الوردية...
            </>
          ) : (
            <>
              <Check size={16} /> فتح الوردية وبدء البيع
            </>
          )}
        </button>
      </form>
    </div>
  );
}

function PosCommandBar({
  searchInputRef,
  searchTerm,
  onSearchChange,
  showSearchDropdown,
  dropdownProducts,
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
      {/* الصف الأول: مكان مسح الباركود + عدد الأصناف + إجمالي الفاتورة */}
      <div className="df-pos-cmd-top">
        <div className="df-pos-cmd-search">
          <label className="df-label" style={{ marginBottom: 0 }}>
            إدخال صنف / باركود (F2)
          </label>
          <form onSubmit={onSearchSubmit} className="df-pos-search-form">
            <div className="df-input-wrap">
              <span className="df-input-icon">
                <Search size={16} />
              </span>
              <input
                ref={searchInputRef}
                type="text"
                value={searchTerm}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="امسح الباركود أو ابحث باسم الصنف..."
                className="df-input df-input-with-icon"
              />
            </div>
            <button type="submit" className="df-btn df-btn-primary">
              <Plus size={15} /> إضافة
            </button>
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
                  const price = getProductPrice(product);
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

          <div
            className={`df-pos-kpi-total df-num ${
              isCreditMode ? 'is-credit' : isPartialMode ? 'is-partial' : ''
            }`}
          >
            <span className="df-pos-kpi-total-label">إجمالي الفاتورة</span>
            <span className="df-pos-kpi-total-val">
              {formatMoney(finalTotal)}
              <span className="df-pos-kpi-total-unit">{currency}</span>
            </span>
            {isCreditMode ? (
              <span className="df-pos-kpi-total-sub is-danger">آجل بالكامل</span>
            ) : isPartialMode ? (
              <span className="df-pos-kpi-total-sub">
                المتبقي: {formatMoney(partialRemaining, currency)}
              </span>
            ) : discountValue > 0 || deliveryFeeValue > 0 || extraChargeAmount > 0 ? (
              <span className="df-pos-kpi-total-sub">
                {[
                  discountValue > 0 ? `خصم ${formatMoney(discountValue)}` : '',
                  deliveryFeeValue > 0 ? `توصيل ${formatMoney(deliveryFeeValue)}` : '',
                  extraChargeAmount > 0 ? `إضافات ${formatMoney(extraChargeAmount)}` : '',
                ]
                  .filter(Boolean)
                  .join(' • ')}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {/* الصف الثاني: شريط طرق الدفع بعرض كامل أسفل البحث والإجماليات */}
      <div className="df-pos-cmd-pay">
        <label className="df-label df-pos-cmd-pay-label">طريقة الدفع:</label>
        <div className="df-pos-pay-grid">
          {PAYMENT_MODES.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onSelectPaymentMode(id)}
              className={`df-pos-pay-btn ${
                id === 'credit' ? 'is-credit' : id === 'partial' ? 'is-partial' : ''
              } ${paymentMode === id ? 'active' : ''}`}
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
      return (
        <div className="df-empty">
          <RefreshCw size={22} className="df-spin" />
          <span>جاري تحميل الأصناف...</span>
        </div>
      );
    }

    if (filteredProducts.length === 0) {
      return (
        <div className="df-empty">
          <Package size={34} />
          <strong>لا توجد أصناف مطابقة للبحث</strong>
        </div>
      );
    }

    if (viewMode === 'grid') {
      return (
        <div className="df-pos-products-grid">
          {filteredProducts.map((product) => {
            const price = getProductPrice(product);
            const stock = getProductStock(product);
            const hasDiscount =
              product.discount_price !== null &&
              Number(product.discount_price) > 0 &&
              Number(product.discount_price) < Number(product.sale_price);
            const stockCls =
              stock <= 0 ? 'df-pos-stock-out' : stock <= 5 ? 'df-pos-stock-low' : 'df-pos-stock-ok';
            const imageUrl = resolveAssetUrl(product.image_url);

            return (
              <button
                key={product.id}
                type="button"
                onClick={() => onAddToCart(product)}
                disabled={stock <= 0}
                className="df-pos-product-card"
              >
                <div className="df-pos-product-thumb">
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
                    <Package size={28} />
                  )}
                  <span className={`df-pos-stock-corner df-num ${stockCls}`}>
                    {stock <= 0 ? 'نفد' : `متاح ${formatQty(stock)}`}
                  </span>
                </div>

                <div className="df-pos-product-info">
                  <div className="df-pos-product-name">{product.name}</div>
                  {product.barcode && <div className="df-pos-product-code">{product.barcode}</div>}
                </div>

                <div className="df-pos-product-footer">
                  <div className="df-num">
                    <span className="df-pos-price">{formatMoney(price, currency)}</span>
                    {hasDiscount && (
                      <span className="df-pos-old-price">{formatMoney(product.sale_price)}</span>
                    )}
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
              const price = getProductPrice(product);
              const stock = getProductStock(product);
              const stockBadge =
                stock <= 0 ? 'df-badge-danger' : stock <= 5 ? 'df-badge-warning' : 'df-badge-success';

              return (
                <tr key={product.id} className={stock <= 0 ? 'is-out' : ''}>
                  <td>
                    <strong>{product.name}</strong>
                  </td>
                  <td className="df-text-center df-mono" style={{ color: '#64748b' }}>
                    {product.barcode || '-'}
                  </td>
                  <td className="df-text-center df-num">
                    <strong style={{ color: '#0b74de' }}>{formatMoney(price, currency)}</strong>
                  </td>
                  <td className="df-text-center df-num">
                    <span className={`df-badge ${stockBadge}`}>{formatQty(stock)}</span>
                  </td>
                  <td className="df-text-center">
                    <button
                      type="button"
                      disabled={stock <= 0}
                      onClick={() => onAddToCart(product)}
                      className="df-btn df-btn-primary df-btn-sm"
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
  };

  return (
    <section className="df-panel">
      <div className="df-pos-catalog-bar">
        <div className="df-pos-filter-tabs">
          {filterTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onStockFilterChange(tab.id)}
              className={`df-pos-tab ${stockFilter === tab.id ? 'active' : ''}`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="df-pos-view-switch">
          <button
            type="button"
            onClick={() => onViewModeChange('grid')}
            title="عرض بطاقات"
            className={`df-pos-view-btn ${viewMode === 'grid' ? 'active' : ''}`}
          >
            <LayoutGrid size={15} />
          </button>
          <button
            type="button"
            onClick={() => onViewModeChange('table')}
            title="عرض جدول"
            className={`df-pos-view-btn ${viewMode === 'table' ? 'active' : ''}`}
          >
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
  customerSuggestions,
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
          <span
            className="df-badge df-badge-info df-num"
            style={{ background: '#0b74de', color: '#fff', borderColor: '#0b74de' }}
          >
            {uniqueItemsCount} صنف • {formatQty(totalCartUnits)} وحدة
          </span>
        </h2>
        {cart.length > 0 && (
          <button type="button" onClick={onClearCart} className="df-pos-clear-cart-btn">
            <Trash2 size={13} /> إفراغ السلة
          </button>
        )}
      </div>

      {/* خانة العميل المنسدلة بأسماء العملاء الحاليين */}
      <div className="df-pos-customer-bar">
        <div className="df-pos-customer-wrap">
          <div className="df-input-wrap">
            <span className="df-input-icon">
              <User size={15} />
            </span>
            <input
              ref={customerInputRef}
              type="text"
              value={customerName}
              onFocus={() => onToggleCustomerMenu(true)}
              onBlur={() => setTimeout(() => onToggleCustomerMenu(false), 160)}
              onChange={(e) => {
                onCustomerChange(e.target.value);
                onToggleCustomerMenu(true);
              }}
              placeholder="اختر عميلاً حالياً أو اكتب اسم عميل جديد..."
              className={`df-input df-input-with-icon ${
                needsNamedCustomer ? 'df-pos-input-required' : ''
              }`}
            />
          </div>

          {showCustomerMenu && customerSuggestions.length > 0 && (
            <div className="df-pos-customer-menu" role="listbox">
              {customerSuggestions.map((name) => (
                <button
                  key={name}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onSelectCustomer(name);
                  }}
                  className="df-pos-customer-option"
                >
                  <span>{name}</span>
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

      {/* جدول بنود السلة */}
      <div className="df-pos-cart-scroll" style={{ maxHeight: '52vh' }}>
        {cart.length === 0 ? (
          <div className="df-empty">
            <Receipt size={32} />
            <span>السلة فارغة — امسح الباركود أو اضغط على صنف لإضافته</span>
          </div>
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
                    <div className="df-num" style={{ fontSize: 11, color: '#64748b' }}>
                      {formatMoney(item.price, currency)}
                    </div>
                  </td>
                  <td className="df-text-center">
                    <div className="df-pos-qty-box">
                      <button type="button" className="df-pos-qty-btn" onClick={() => onUpdateQty(item.id, -1)}>
                        <Minus size={12} />
                      </button>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        max={item.stock}
                        className="df-pos-qty-input df-num"
                        value={item.quantity}
                        onChange={(e) => onSetDirectQty(item.id, e.target.value)}
                      />
                      <button type="button" className="df-pos-qty-btn" onClick={() => onUpdateQty(item.id, 1)}>
                        <Plus size={12} />
                      </button>
                    </div>
                  </td>
                  <td className="df-text-left df-num" style={{ fontWeight: 800, color: '#0b74de' }}>
                    {formatMoney(item.price * item.quantity)}
                  </td>
                  <td className="df-text-center">
                    <button
                      type="button"
                      className="df-pos-icon-del"
                      onClick={() => onRemoveItem(item.id)}
                      title="حذف"
                    >
                      <Trash2 size={14} />
                    </button>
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
  const paidLabel = isPartialMode
    ? `المسدد الآن (${currency})`
    : isCreditMode
    ? 'المدفوع (آجل)'
    : 'المدفوع نقداً';

  const paidPlaceholder = isCreditMode
    ? '0.00 (كامل الفاتورة آجل)'
    : isPartialMode
    ? 'أدخل الجزء المسدد...'
    : isCashMode
    ? formatMoney(finalTotal)
    : 'مطابق للصافي';

  return (
    <aside className="df-panel df-pos-checkout-sticky">
      <div className="df-panel-header is-light">
        <h3 className="df-panel-title">
          <Calculator size={16} color="#0b74de" />
          الحساب والاعتماد
        </h3>
        <span className="df-badge df-badge-info df-num">{formatMoney(finalTotal, currency)}</span>
      </div>

      <div className="df-pos-checkout-body">
        {/* أزرار التنفيذ في الأعلى لسهولة الوصول دون تمرير */}
        <div className="df-pos-submit-grid">
          <button type="button" onClick={onHold} disabled={Boolean(savingAction)} className="df-btn df-btn-warning">
            <Pause size={15} /> تعليق
          </button>
          <button
            type="button"
            onClick={() => onSave(false)}
            disabled={Boolean(savingAction) || cart.length === 0}
            className="df-btn df-btn-success df-pos-action-lg"
            title="حفظ الفاتورة وإغلاقها (F9)"
          >
            {savingAction === 'save' ? (
              <>
                <RefreshCw size={15} className="df-spin" /> حفظ...
              </>
            ) : (
              <>
                <Save size={15} /> حفظ
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => onSave(true)}
            disabled={Boolean(savingAction) || cart.length === 0}
            className="df-btn df-btn-primary df-pos-action-lg"
            title="حفظ الفاتورة وإرسالها مباشرة إلى الطابعة الافتراضية (F10)"
          >
            {savingAction === 'print' ? (
              <>
                <RefreshCw size={15} className="df-spin" /> طباعة...
              </>
            ) : (
              <>
                <Printer size={15} /> طباعة
              </>
            )}
          </button>
        </div>

        <div className="df-pos-two-cols">
          <div>
            <label className="df-label">الخصم ({currency})</label>
            <input
              type="number"
              step="any"
              min="0"
              value={discount}
              onChange={(e) => onDiscountChange(e.target.value)}
              placeholder="0.00"
              className="df-input df-num"
            />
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

        {/* مصاريف التوصيل */}
        <div className="df-pos-delivery-box">
          <div className="df-pos-delivery-head">
            <label className="df-label" style={{ marginBottom: 0, color: '#0369a1' }}>
              مصاريف التوصيل ({currency})
            </label>
            <div className="df-pos-quick-cash">
              {[0, 20, 25].map((fee) => (
                <button
                  key={fee}
                  type="button"
                  className="df-pos-chip df-num"
                  onClick={() => onDeliveryFeeChange(fee === 0 ? '' : String(fee))}
                >
                  {fee === 0 ? 'بدون' : `${fee} ${currency}`}
                </button>
              ))}
            </div>
          </div>

          <input
            type="number"
            step="any"
            min="0"
            value={deliveryFee}
            onChange={(e) => onDeliveryFeeChange(e.target.value)}
            placeholder="0.00"
            className="df-input df-num"
          />

          {deliveryFeeValue > 0 && (
            <label className="df-pos-delivery-check">
              <input
                type="checkbox"
                checked={deliveryPaidFromDrawer}
                onChange={(e) => onDeliveryPaidFromDrawerChange(e.target.checked)}
                style={{ width: 15, height: 15, cursor: 'pointer' }}
              />
              دُفع نقداً للمندوب من الدرج (يُخصم عند إغلاق الوردية)
            </label>
          )}
        </div>

        {/* مصاريف إضافية (نسبة / قيمة / اسم الإضافة) */}
        <div className="df-pos-delivery-box" style={{ background: '#f8fafc', borderColor: '#cbd5e1' }}>
          <div className="df-pos-delivery-head">
            <label className="df-label" style={{ marginBottom: 0, color: '#1b2a4a' }}>
              إضافة / ضريبة / مصاريف إضافية
            </label>
            <div className="df-pos-quick-cash">
              {[0, 5, 14].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  className="df-pos-chip df-num"
                  onClick={() => {
                    onExtraChargeRateChange(pct === 0 ? '' : String(pct));
                    if (pct > 0 && !extraChargeName.trim()) {
                      onExtraChargeNameChange('ضريبة');
                    }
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
              <input
                type="number"
                step="any"
                min="0"
                value={extraChargeRate}
                onChange={(e) => onExtraChargeRateChange(e.target.value)}
                placeholder="0%"
                className="df-input df-num"
              />
            </div>
            <div>
              <label className="df-label" style={{ fontSize: 10.5 }}>إضافة قيمة ({currency})</label>
              <input
                type="number"
                step="any"
                min="0"
                value={extraChargeValue}
                onChange={(e) => onExtraChargeValueChange(e.target.value)}
                placeholder="0.00"
                className="df-input df-num"
              />
            </div>
            <div>
              <label className="df-label" style={{ fontSize: 10.5 }}>اسم الإضافة</label>
              <input
                type="text"
                value={extraChargeName}
                onChange={(e) => onExtraChargeNameChange(e.target.value)}
                placeholder="مثال: ضريبة / خدمة"
                className="df-input"
              />
            </div>
          </div>
        </div>

        {/* اختصارات سريعة للنقدي */}
        {isCashMode && finalTotal > 0 && (
          <div className="df-pos-quick-cash">
            <button type="button" className="df-pos-chip" onClick={() => onPaidAmountChange(String(finalTotal))}>
              مطابق
            </button>
            {[50, 100, 200, 500].map((val) => (
              <button
                key={val}
                type="button"
                className="df-pos-chip df-num"
                onClick={() => onPaidAmountChange(String(val))}
              >
                {val} {currency}
              </button>
            ))}
          </div>
        )}

        {/* تفاصيل السداد الجزئي (سداد) */}
        {isPartialMode && (
          <div className="df-pos-subbox is-partial">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11.5, fontWeight: 800, color: '#92400e' }}>
                سداد جزء من الفاتورة والباقي آجل
              </span>
              {finalTotal > 0 && (
                <div className="df-pos-quick-cash">
                  {[25, 50, 75].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      className="df-pos-chip df-num"
                      onClick={() => onPaidAmountChange(String(Number(((finalTotal * pct) / 100).toFixed(2))))}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div>
              <label className="df-label" style={{ color: '#92400e' }}>
                طريقة استلام الجزء المسدد
              </label>
              <div className="df-pos-submethods">
                {SETTLEMENT_METHODS.map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onPartialMethodChange(id)}
                    className={`df-pos-submethod-btn ${partialMethod === id ? 'active' : ''}`}
                  >
                    <Icon size={12} /> {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* تنبيه الأجل الكامل */}
        {isCreditMode && (
          <div className="df-pos-subbox is-credit">
            <span style={{ fontSize: 11.5, fontWeight: 800, color: '#b91c1c', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Clock size={14} /> فاتورة آجلة بالكامل — لن يُضاف أي مبلغ للدرج الآن
            </span>
          </div>
        )}

        {/* صندوق الإجماليات */}
        <div className="df-pos-totals-box df-num">
          <div className="df-pos-total-row">
            <span>عدد الأصناف / إجمالي الكميات</span>
            <strong>
              {uniqueItemsCount} صنف ({formatQty(totalCartUnits)} وحدة)
            </strong>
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
              <span>
                مصاريف التوصيل {deliveryPaidFromDrawer ? '(من الدرج)' : ''}
              </span>
              <strong>+ {formatMoney(deliveryFeeValue, currency)}</strong>
            </div>
          )}
          {extraChargeAmount > 0 && (
            <div className="df-pos-total-row" style={{ color: '#1b2a4a', fontWeight: 700 }}>
              <span>
                {extraChargeName.trim() || 'إضافة'}
                {Number(extraChargeRate || 0) > 0 ? ` (${Number(extraChargeRate)}%)` : ''}
              </span>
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

        <div className="df-pos-shortcut-hint">
          اختصارات: F2 البحث • F8 تعليق • F9 حفظ وإغلاق • F10 حفظ وطباعة مباشرة
        </div>
      </div>
    </aside>
  );
}

function CloseShiftModal({
  shift,
  isForced,
  heldCount,
  cartCount,
  actualCash,
  onActualCashChange,
  notes,
  onNotesChange,
  closing,
  onSubmit,
  onResume,
  onCancel,
  currency,
}) {
  return (
    <div
      className="df-overlay"
      onClick={(e) => {
        if (!isForced && e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="df-modal" role="dialog" aria-modal="true">
        <div className="df-panel-header">
          <h3 className="df-panel-title">
            <Lock size={16} color={isForced ? '#fbbf24' : '#f87171'} />
            {isForced ? 'توجد وردية مفتوحة بالفعل' : 'إغلاق الوردية وجرد الدرج'}
          </h3>
          {!isForced && (
            <button type="button" className="df-modal-close" onClick={onCancel}>
              <X size={17} />
            </button>
          )}
        </div>

        <div className="df-modal-body">
          <div className="df-pos-info-box">
            <div className="df-pos-total-row">
              <span>رقم الوردية:</span>
              <strong>#{shift.id}</strong>
            </div>
            <div className="df-pos-total-row">
              <span>الرصيد الافتتاحي:</span>
              <strong className="df-num" style={{ color: '#0b74de' }}>
                {formatMoney(shift.opening_cash, currency)}
              </strong>
            </div>
            <div className="df-pos-total-row">
              <span>تاريخ الفتح:</span>
              <span>{formatDateTime(shift.opened_at)}</span>
            </div>
          </div>

          {heldCount > 0 && (
            <div className="df-alert df-alert-warning" style={{ margin: 0 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <ShieldAlert size={15} /> لديك {heldCount} فواتير معلقة لم تُستكمل بعد.
              </span>
            </div>
          )}

          {cartCount > 0 && !isForced && (
            <div className="df-alert df-alert-warning" style={{ margin: 0 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <ShieldAlert size={15} /> توجد أصناف في السلة؛ يُفضل حفظها أو تعليقها قبل الإغلاق.
              </span>
            </div>
          )}

          <form onSubmit={onSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <label className="df-label">النقدية الفعلية في الدرج ({currency})</label>
              <input
                type="number"
                step="any"
                min="0"
                required
                value={actualCash}
                onChange={(e) => onActualCashChange(e.target.value)}
                placeholder="أدخل المبلغ الفعلي بعد عد الدرج..."
                className="df-input df-num"
                style={{ fontSize: 15, fontWeight: 800 }}
              />
            </div>

            <div>
              <label className="df-label">ملاحظات الإغلاق (اختياري)</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => onNotesChange(e.target.value)}
                placeholder="سبب العجز أو الزيادة إن وجد..."
                className="df-input"
              />
            </div>

            <button type="submit" disabled={closing} className="df-btn df-btn-danger df-btn-block">
              {closing ? 'جاري الإغلاق والحساب...' : 'إغلاق الوردية وجرد الدرج'}
            </button>

            {isForced ? (
              <button type="button" onClick={onResume} className="df-btn df-btn-success df-btn-block">
                استكمال العمل على الوردية المفتوحة
              </button>
            ) : (
              <button type="button" onClick={onCancel} className="df-btn df-btn-block">
                إلغاء والعودة للكاشير
              </button>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}

function CloseShiftSummaryModal({ summary, onClose, currency }) {
  const diffColor =
    Number(summary.difference) < 0
      ? '#dc2626'
      : Number(summary.difference) > 0
      ? '#0b74de'
      : '#16a34a';

  return (
    <div className="df-overlay">
      <div className="df-modal" role="dialog" aria-modal="true">
        <div className="df-panel-header">
          <h3 className="df-panel-title">
            <FileText size={16} color="#38bdf8" />
            ملخص إغلاق الوردية
          </h3>
        </div>
        <div className="df-modal-body">
          <div style={{ border: '1px solid #dce3ec', borderRadius: 6, overflow: 'hidden' }}>
            <table className="df-pos-summary-table df-num">
              <tbody>
                <tr>
                  <td>الرصيد الافتتاحي</td>
                  <td>{formatMoney(summary.opening_cash, currency)}</td>
                </tr>
                <tr>
                  <td>مبيعات نقدية (محصَّلة)</td>
                  <td style={{ color: '#15803d' }}>{formatMoney(summary.cash_sales, currency)}</td>
                </tr>
                <tr>
                  <td style={{ color: '#b91c1c' }}>مرتجعات نقدية</td>
                  <td style={{ color: '#b91c1c' }}>- {formatMoney(summary.cash_returns, currency)}</td>
                </tr>
                {Number(summary.delivery_cash_paid || 0) > 0 && (
                  <tr>
                    <td style={{ color: '#0369a1' }}>مصاريف توصيل (مدفوعة من الدرج)</td>
                    <td style={{ color: '#0369a1' }}>- {formatMoney(summary.delivery_cash_paid, currency)}</td>
                  </tr>
                )}
                <tr>
                  <td><strong>النقدية المتوقعة بالدرج</strong></td>
                  <td><strong>{formatMoney(summary.expected_cash, currency)}</strong></td>
                </tr>
                <tr>
                  <td><strong>النقدية الفعلية المدخلة</strong></td>
                  <td style={{ color: '#0b74de' }}><strong>{formatMoney(summary.actual_cash, currency)}</strong></td>
                </tr>
                <tr>
                  <td><strong>الفرق (عجز / زيادة)</strong></td>
                  <td style={{ fontSize: 14, color: diffColor }}>
                    {formatMoney(summary.difference, currency)}
                  </td>
                </tr>
                <tr>
                  <td>فيزا (محصَّل)</td>
                  <td>{formatMoney(summary.visa_sales, currency)}</td>
                </tr>
                <tr>
                  <td>إنستاباي (محصَّل)</td>
                  <td>{formatMoney(summary.instapay_sales, currency)}</td>
                </tr>
                <tr>
                  <td>محفظة إلكترونية (محصَّل)</td>
                  <td>{formatMoney(summary.wallet_sales, currency)}</td>
                </tr>
                <tr>
                  <td style={{ color: '#b45309' }}>آجل / متبقي على العملاء</td>
                  <td style={{ color: '#b45309' }}>{formatMoney(summary.credit_sales, currency)}</td>
                </tr>
                <tr className="df-pos-summary-total">
                  <td>إجمالي المبيعات ({summary.invoice_count ?? 0} فاتورة)</td>
                  <td>{formatMoney(summary.total_sales, currency)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <button type="button" onClick={onClose} className="df-btn df-btn-primary df-btn-block">
            إغلاق التقرير وبدء وردية جديدة
          </button>
        </div>
      </div>
    </div>
  );
}

function HeldInvoicesModal({ heldInvoices, onRestore, onDelete, onClose, currency }) {
  return (
    <div
      className="df-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="df-modal" role="dialog" aria-modal="true">
        <div className="df-panel-header">
          <h3 className="df-panel-title">
            <Pause size={16} color="#fbbf24" />
            الفواتير المعلقة ({heldInvoices.length})
          </h3>
          <button type="button" className="df-modal-close" onClick={onClose}>
            <X size={17} />
          </button>
        </div>
        <div className="df-modal-body" style={{ gap: 8 }}>
          {heldInvoices.length === 0 ? (
            <div className="df-empty">لا توجد فواتير معلقة حالياً.</div>
          ) : (
            heldInvoices.map((inv) => (
              <div key={inv.id} className="df-pos-held-item">
                <div>
                  <div className="df-num" style={{ fontWeight: 800, color: '#0b74de' }}>
                    {formatMoney(inv.total, currency)}
                  </div>
                  <div style={{ fontSize: 11, color: '#64748b' }}>
                    {inv.customerName} | {inv.time} ({inv.items.length} أصناف)
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    onClick={() => onRestore(inv)}
                    className="df-btn df-btn-success df-btn-sm"
                  >
                    استرجاع
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(inv.id)}
                    className="df-btn df-btn-soft-danger df-btn-sm"
                  >
                    حذف
                  </button>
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
            {activeShift ? `فواتير الوردية الحالية #${activeShift.id}` : 'أحدث الفواتير'}
          </h3>
          <button type="button" className="df-modal-close" onClick={onClose}>
            <X size={17} />
          </button>
        </div>
        <div className="df-modal-body">
          {loading ? (
            <div className="df-empty">
              <RefreshCw size={20} className="df-spin" />
              <span>جاري تحميل الفواتير...</span>
            </div>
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
                    const statusInfo = INVOICE_STATUS_META[inv.status] || {
                      text: inv.status,
                      cls: 'df-badge-muted',
                    };
                    const payStatusKey = getInvoicePaymentStatus(inv);
                    const payStatusInfo = PAYMENT_STATUS_META[payStatusKey] || PAYMENT_STATUS_META.PAID;
                    const rem = Number(inv.remaining_amount || 0);

                    return (
                      <tr key={inv.id}>
                        <td className="df-mono" style={{ fontWeight: 700 }}>
                          <div>{inv.invoice_number || `#${inv.id}`}</div>
                          <div style={{ fontFamily: 'inherit', fontSize: 10.5, color: '#94a3b8' }}>
                            {formatDateTime(inv.created_at)}
                          </div>
                        </td>
                        <td>{inv.customer_name || 'عميل نقدي'}</td>
                        <td className="df-text-center">
                          <span className={`df-badge ${payStatusInfo.cls}`}>{payStatusInfo.text}</span>
                          <div style={{ fontSize: 10.5, color: '#64748b', marginTop: 2 }}>
                            {PAYMENT_LABELS[String(inv.payment_method).toLowerCase()] || inv.payment_method}
                          </div>
                        </td>
                        <td className="df-text-center">
                          <span className={`df-badge ${statusInfo.cls}`}>{statusInfo.text}</span>
                        </td>
                        <td className="df-text-center df-num">
                          <strong style={{ color: '#0b74de' }}>
                            {formatMoney(inv.total_amount ?? inv.total, currency)}
                          </strong>
                        </td>
                        <td className="df-text-center df-num">
                          {rem > 0 ? (
                            <strong style={{ color: '#dc2626' }}>{formatMoney(rem, currency)}</strong>
                          ) : (
                            <span style={{ color: '#94a3b8' }}>—</span>
                          )}
                        </td>
                        <td className="df-text-center">
                          <div style={{ display: 'inline-flex', gap: 5 }}>
                            <button
                              type="button"
                              onClick={() => onReprint(inv.id)}
                              className="df-btn df-btn-sm"
                              title="طباعة مباشرة على الطابعة الافتراضية"
                            >
                              <Printer size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenReturn(inv.invoice_number || inv.id)}
                              className="df-btn df-btn-soft-primary df-btn-sm"
                            >
                              <RotateCcw size={12} /> مرتجع
                            </button>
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

/* --------------------------------------------------------------------------
   4. المكوّن الرئيسي: شاشة فاتورة البيع (POS)
   -------------------------------------------------------------------------- */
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
  const [stockFilter, setStockFilter] = useState('all'); // all | in_stock | low
  const [viewMode, setViewMode] = useState('grid'); // grid | table
  const [customerNames, setCustomerNames] = useState(['عميل نقدي']);
  const [showCustomerMenu, setShowCustomerMenu] = useState(false);

  const [cart, setCart] = useState([]);
  const [customerName, setCustomerName] = useState('عميل نقدي');
  const [paymentMode, setPaymentMode] = useState('cash'); // cash | visa | instapay | wallet | credit | partial
  const [partialMethod, setPartialMethod] = useState('cash');
  const [discount, setDiscount] = useState('');
  const [deliveryFee, setDeliveryFee] = useState('');
  const [deliveryPaidFromDrawer, setDeliveryPaidFromDrawer] = useState(false);
  const [extraChargeRate, setExtraChargeRate] = useState('');
  const [extraChargeValue, setExtraChargeValue] = useState('');
  const [extraChargeName, setExtraChargeName] = useState('');
  const [paidAmount, setPaidAmount] = useState('');
  const [savingAction, setSavingAction] = useState(null); // null | 'save' | 'print'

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

  const [closeModalState, setCloseModalState] = useState({ isOpen: false, shift: null, isForced: false });
  const [actualCash, setActualCash] = useState('');
  const [closeNotes, setCloseNotes] = useState('');
  const [closingShift, setClosingShift] = useState(false);
  const [closeSummary, setCloseSummary] = useState(null);

  const [message, setMessage] = useState({ type: '', text: '' });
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
    try {
      localStorage.setItem(HELD_INVOICES_KEY, JSON.stringify(heldInvoices));
    } catch {
      // تجاهل أخطاء مساحة التخزين المحلية
    }
  }, [heldInvoices]);

  useEffect(() => {
    return () => {
      if (alertTimerRef.current) clearTimeout(alertTimerRef.current);
    };
  }, []);

  // --- جلب المنتجات والوردية وبيانات الشركة ---
  const fetchProducts = useCallback(async () => {
    setLoadingProducts(true);
    try {
      const data = await api.get('/pos/products');
      setProducts(Array.isArray(data) ? data : []);
    } catch (err) {
      if (err.status !== 401) {
        showAlert('error', err.message || 'تعذر جلب المنتجات من السيرفر');
      }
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
      if (err.status !== 401 && err.status !== 404) {
        showAlert('error', err.message || 'تعذر التحقق من حالة الوردية الحالية');
      }
    }
  }, [showAlert]);

  useEffect(() => {
    const init = async () => {
      setInitializing(true);
      await Promise.all([fetchActiveShift(), fetchProducts()]);
      setInitializing(false);
    };
    init();

    // جلب أسماء العملاء السابقين للقائمة المنسدلة (دون تعطيل الشاشة إذا فشل)
    api
      .get('/pos/sales', { params: { limit: 150 }, skipAuthRedirect: true })
      .then((rows) => {
        if (!Array.isArray(rows)) return;
        const set = new Set(['عميل نقدي']);
        rows.forEach((r) => {
          const n = String(r?.customer_name || '').trim();
          if (n) set.add(n);
        });
        setCustomerNames(Array.from(set));
      })
      .catch(() => {});

    // جلب بيانات الشركة بصمت لطباعة الاسم والشعار والعنوان والرقم الضريبي على الإيصال
    api
      .get('/company', { skipAuthRedirect: true })
      .then((data) => {
        if (data && typeof data === 'object') setCompanyInfo(data);
      })
      .catch(() => {});
  }, [fetchActiveShift, fetchProducts]);

  useEffect(() => {
    if (activeShift) searchInputRef.current?.focus();
  }, [activeShift]);

  // --- إدارة الورديات ---
  const handleOpenShift = async (e) => {
    e.preventDefault();
    const openingCashValue = Number(openingCashInput || 0);
    if (!Number.isFinite(openingCashValue) || openingCashValue < 0) {
      return showAlert('error', 'يرجى إدخال رصيد افتتاحي صحيح (0 أو أكثر)');
    }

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
      if (err.status !== 401) {
        showAlert('error', err.message || 'تعذر فتح الوردية');
      }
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
    if (!Number.isFinite(cashValue) || cashValue < 0) {
      return showAlert('error', 'يرجى إدخال النقدية الفعلية في الدرج بشكل صحيح');
    }

    setClosingShift(true);
    try {
      const data = await api.post(`/pos/shifts/${targetShift.id}/close`, {
        actual_cash: cashValue,
        notes: closeNotes.trim(),
      });
      setCloseModalState({ isOpen: false, shift: null, isForced: false });
      setActualCash('');
      setCloseNotes('');
      setActiveShift(null);
      resetAndCloseInvoice();
      setCloseSummary(data?.summary || data?.shift || null);
      showAlert('success', data?.message || 'تم إغلاق الوردية وجرد الدرج بنجاح');
    } catch (err) {
      if (err.status !== 401) {
        showAlert('error', err.message || 'تعذر إغلاق الوردية');
      }
    } finally {
      setClosingShift(false);
    }
  };

  // --- إدارة السلة والباركود ---
  const addToCart = useCallback(
    (product) => {
      const stock = getProductStock(product);
      if (stock <= 0) {
        return showAlert('error', `الصنف "${product.name}" غير متوفر في المخزون حالياً`);
      }

      const price = getProductPrice(product);
      setCart((prevCart) => {
        const existing = prevCart.find((item) => item.id === product.id);
        if (existing) {
          if (existing.quantity + 1 > stock) {
            showAlert('error', `الكمية المتاحة في المخزون للصنف "${product.name}" هي ${stock} فقط`);
            return prevCart;
          }
          return prevCart.map((item) =>
            item.id === product.id
              ? { ...item, quantity: Number((item.quantity + 1).toFixed(3)), stock, price }
              : item
          );
        }
        return [...prevCart, { ...product, price, stock, quantity: 1 }];
      });
    },
    [showAlert]
  );

  const handleBarcodeSubmit = async (e) => {
    e.preventDefault();
    const term = searchTerm.trim();
    if (!term) return;

    const findExact = (list) =>
      list.find(
        (p) =>
          (p.barcode && String(p.barcode).trim() === term) ||
          p.name?.toLowerCase() === term.toLowerCase()
      );

    let exactMatch = findExact(products);
    if (!exactMatch) {
      try {
        const remote = await api.get('/pos/products', { params: { q: term } });
        const remoteList = Array.isArray(remote) ? remote : [];
        exactMatch = findExact(remoteList) || (remoteList.length === 1 ? remoteList[0] : null);
      } catch {
        // الاكتفاء بنتيجة البحث المحلي
      }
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

  const removeFromCart = (id) => {
    setCart((prevCart) => prevCart.filter((item) => item.id !== id));
  };

  // --- الحسابات المالية للفاتورة ---
  const subtotal = Number(cart.reduce((sum, item) => sum + item.price * item.quantity, 0).toFixed(2));
  const uniqueItemsCount = cart.length;
  const totalCartUnits = Number(
    cart.reduce((sum, item) => sum + Number(item.quantity || 0), 0).toFixed(3)
  );
  const discountValue = Number(discount || 0);
  const deliveryFeeValue = Number(deliveryFee || 0);
  const safeDeliveryFee = Number.isFinite(deliveryFeeValue) && deliveryFeeValue > 0 ? deliveryFeeValue : 0;
  const extraRateRaw = extraChargeRate === '' ? 0 : Number(extraChargeRate);
  const extraValRaw = extraChargeValue === '' ? 0 : Number(extraChargeValue);
  const safeExtraRate = Number.isFinite(extraRateRaw) && extraRateRaw > 0 ? extraRateRaw : 0;
  const safeExtraVal = Number.isFinite(extraValRaw) && extraValRaw > 0 ? extraValRaw : 0;
  const baseAfterDiscount = Math.max(0, subtotal - discountValue);
  const extraChargeAmount = Number(
    (safeExtraVal + (baseAfterDiscount * safeExtraRate) / 100).toFixed(2)
  );
  const finalTotal = Math.max(
    0,
    Number((baseAfterDiscount + safeDeliveryFee + extraChargeAmount).toFixed(2))
  );

  const isCreditMode = paymentMode === 'credit';
  const isPartialMode = paymentMode === 'partial';
  const isCashMode = paymentMode === 'cash';

  const trimmedCustomer = customerName.trim();
  const needsNamedCustomer =
    (isCreditMode || isPartialMode) && (!trimmedCustomer || trimmedCustomer === 'عميل نقدي');

  const hasPaidInput = isCashMode && paidAmount !== '';
  const changeDue = hasPaidInput ? Math.max(0, Number((Number(paidAmount) - finalTotal).toFixed(2))) : 0;

  const partialPaidNumeric = isPartialMode && paidAmount !== '' ? Number(paidAmount) : 0;
  const partialRemaining = isPartialMode
    ? Math.max(0, Number((finalTotal - (Number.isFinite(partialPaidNumeric) ? partialPaidNumeric : 0)).toFixed(2)))
    : 0;

  // --- حفظ الفاتورة (إغلاق فقط أو طباعة مباشرة على الطابعة الافتراضية) ---
  const handleSaveInvoice = useCallback(
    async (shouldPrint = false) => {
      if (!activeShift?.id) return showAlert('error', 'يجب فتح وردية أولاً لإتمام البيع');
      if (cart.length === 0) return showAlert('error', 'السلة فارغة، أضف منتجات أولاً');
      if (!Number.isFinite(discountValue) || discountValue < 0) {
        return showAlert('error', 'قيمة الخصم غير صالحة');
      }
      if (discountValue > subtotal) {
        return showAlert('error', 'قيمة الخصم لا يمكن أن تتجاوز الإجمالي الفرعي');
      }
      if (!Number.isFinite(deliveryFeeValue) || deliveryFeeValue < 0) {
        return showAlert('error', 'قيمة مصاريف التوصيل غير صالحة');
      }
      if (!Number.isFinite(extraRateRaw) || extraRateRaw < 0 || !Number.isFinite(extraValRaw) || extraValRaw < 0) {
        return showAlert('error', 'قيمة أو نسبة الإضافة غير صالحة');
      }

      if ((isCreditMode || isPartialMode) && (!trimmedCustomer || trimmedCustomer === 'عميل نقدي')) {
        customerInputRef.current?.focus();
        customerInputRef.current?.select();
        return showAlert(
          'error',
          isCreditMode
            ? 'يرجى إدخال اسم العميل لتسجيل الفاتورة الآجلة على حسابه'
            : 'يرجى إدخال اسم العميل لتسجيل المبلغ المتبقي (الآجل) على حسابه'
        );
      }

      let payloadPaidAmount = finalTotal;
      if (isCreditMode) {
        payloadPaidAmount = 0;
      } else if (isPartialMode) {
        const parsed = paidAmount === '' ? NaN : Number(paidAmount);
        if (!Number.isFinite(parsed) || parsed <= 0) {
          return showAlert('error', 'أدخل المبلغ المسدد الآن (أكبر من صفر)، أو اختر "الأجل" إذا لم يُسدد شيء');
        }
        if (parsed >= finalTotal) {
          return showAlert('error', 'المبلغ المدفوع يغطي كامل الفاتورة — اختر طريقة الدفع الكاملة بدلاً من "سداد"');
        }
        payloadPaidAmount = Number(parsed.toFixed(2));
      } else if (hasPaidInput) {
        const parsed = Number(paidAmount);
        if (!Number.isFinite(parsed) || parsed < finalTotal) {
          return showAlert('error', 'المبلغ المدفوع أقل من صافي الفاتورة — استخدم زر "سداد" أو "الأجل"');
        }
        payloadPaidAmount = Number(parsed.toFixed(2));
      }

      setSavingAction(shouldPrint ? 'print' : 'save');
      try {
        const data = await api.post('/pos/sales', {
          shift_id: activeShift.id,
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
          setCustomerNames((prev) =>
            prev.includes(trimmedCustomer) ? prev : [trimmedCustomer, ...prev]
          );
        }
        resetAndCloseInvoice();
        fetchProducts();

        if (shouldPrint) {
          triggerReceiptPrint(savedInvoice);
          showAlert(
            'success',
            `تم حفظ الفاتورة (${savedInvoice.invoice_number || savedInvoice.id}) وإرسالها للطباعة المباشرة`
          );
        } else {
          showAlert(
            'success',
            data?.message ||
              `تم حفظ الفاتورة (${savedInvoice.invoice_number || savedInvoice.id}) وإغلاقها بنجاح`
          );
        }
      } catch (err) {
        if (err.status !== 401) {
          showAlert('error', err.message || 'حدث خطأ أثناء حفظ الفاتورة');
        }
      } finally {
        setSavingAction(null);
      }
    },
    [
      activeShift,
      cart,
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

  // --- تعليق واسترجاع الفواتير ---
  const handleHoldInvoice = useCallback(() => {
    if (cart.length === 0) return showAlert('error', 'لا توجد أصناف لتعليقها');

    const newHeld = {
      id: Date.now(),
      time: new Date().toLocaleTimeString('ar-EG'),
      customerName: customerName.trim() || 'عميل نقدي',
      items: cart,
      discount: discount || '',
      total: finalTotal,
    };

    setHeldInvoices((prev) => [newHeld, ...prev]);
    resetAndCloseInvoice();
    showAlert('success', 'تم تعليق الفاتورة مؤقتاً');
  }, [cart, customerName, discount, finalTotal, resetAndCloseInvoice, showAlert]);

  const restoreHeldInvoice = (held) => {
    setCart(held.items || []);
    setCustomerName(held.customerName || 'عميل نقدي');
    setDiscount(held.discount || '');
    setPaidAmount('');
    setPaymentMode('cash');
    setPartialMethod('cash');
    setHeldInvoices((prev) => prev.filter((inv) => inv.id !== held.id));
    setShowHeldModal(false);
    showAlert('success', 'تم استرجاع الفاتورة المعلقة');
  };

  const deleteHeldInvoice = (id) => {
    setHeldInvoices((prev) => prev.filter((inv) => inv.id !== id));
  };

  // --- اختصارات لوحة المفاتيح (F2 بحث / F8 تعليق / F9 حفظ / F10 طباعة / Esc إغلاق) ---
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (showHeldModal) return setShowHeldModal(false);
        if (showInvoicesModal) return setShowInvoicesModal(false);
        if (closeModalState.isOpen && !closeModalState.isForced) {
          setCloseModalState({ isOpen: false, shift: null, isForced: false });
        }
        return;
      }

      if (!activeShift || closeModalState.isOpen || showReturnModal) return;

      if (e.key === 'F2') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'F8') {
        e.preventDefault();
        handleHoldInvoice();
      } else if (e.key === 'F9') {
        e.preventDefault();
        if (!savingAction && cart.length > 0) handleSaveInvoice(false);
      } else if (e.key === 'F10') {
        e.preventDefault();
        if (!savingAction && cart.length > 0) handleSaveInvoice(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeShift,
    closeModalState,
    showHeldModal,
    showInvoicesModal,
    showReturnModal,
    savingAction,
    cart.length,
    handleSaveInvoice,
    handleHoldInvoice,
  ]);

  // --- سجل الفواتير والمرتجعات وإعادة الطباعة ---
  const openRecentInvoices = async () => {
    setShowInvoicesModal(true);
    setLoadingInvoices(true);
    try {
      const data = await api.get('/pos/sales', {
        params: {
          limit: 30,
          ...(activeShift?.id ? { shift_id: activeShift.id } : {}),
        },
      });
      setRecentInvoices(Array.isArray(data) ? data : []);
    } catch (err) {
      if (err.status !== 401) {
        showAlert('error', err.message || 'تعذر جلب سجل الفواتير');
      }
    } finally {
      setLoadingInvoices(false);
    }
  };

  const openReturnForInvoice = (invoiceRef = '') => {
    setReturnInvoiceId(invoiceRef ? String(invoiceRef) : '');
    setShowInvoicesModal(false);
    setShowReturnModal(true);
  };

  const handleReprintFromList = async (invoiceId) => {
    try {
      const invoice = await api.get(`/pos/sales/${invoiceId}`);
      await triggerReceiptPrint(invoice);
      showAlert('success', 'تم إرسال الفاتورة إلى الطابعة الافتراضية');
    } catch (err) {
      if (err.status !== 401) {
        showAlert('error', err.message || 'تعذر تحميل تفاصيل الفاتورة للطباعة');
      }
    }
  };

  // --- تصفية المنتجات للعرض ---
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
        return (
          p.name?.toLowerCase().includes(q) ||
          (p.barcode && String(p.barcode).toLowerCase().includes(q))
        );
      })
    : [];

  const customerSuggestions = customerNames.filter((name) => {
    const q = customerName.trim().toLowerCase();
    if (!q || q === 'عميل نقدي') return true;
    return name.toLowerCase().includes(q);
  });

  const inStockCount = products.filter((p) => getProductStock(p) > 0).length;
  const lowStockCount = products.filter((p) => {
    const s = getProductStock(p);
    return s > 0 && s <= 5;
  }).length;

  return (
    <div className="df-page">
      <style>{POS_STYLES}</style>

      {/* الشريط العلوي */}
      <header className="df-topbar">
        <div className="df-topbar-brand">
          <div className="df-topbar-icon">
            <Calculator size={20} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <h1 className="df-topbar-title">فاتورة بيع (POS)</h1>
              {activeShift ? (
                <span className="df-badge df-badge-success">
                  <span className="df-pos-badge-dot" /> وردية مفتوحة #{activeShift.id}
                </span>
              ) : (
                <span className="df-badge df-badge-danger">
                  <span className="df-pos-badge-dot" /> لا توجد وردية مفتوحة
                </span>
              )}
            </div>
            {activeShift ? (
              <div className="df-pos-meta">
                <span className="df-pos-meta-item">
                  <Banknote size={14} color="#0b74de" />
                  الافتتاحي:{' '}
                  <strong className="df-num" style={{ color: '#1b2a4a' }}>
                    {formatMoney(activeShift.opening_cash, currency)}
                  </strong>
                </span>
                <span className="df-pos-meta-item">
                  <Clock size={14} /> {formatDateTime(activeShift.opened_at)}
                </span>
              </div>
            ) : (
              <div className="df-pos-meta">يرجى فتح وردية جديدة لبدء إصدار فواتير البيع</div>
            )}
          </div>
        </div>

        <div className="df-topbar-actions">
          <button type="button" onClick={openRecentInvoices} className="df-btn">
            <FileText size={15} /> الفواتير
          </button>
          <button
            type="button"
            onClick={() => openReturnForInvoice('')}
            className="df-btn df-btn-soft-primary"
          >
            <RotateCcw size={15} /> مرتجع فاتورة
          </button>
          {activeShift && (
            <>
              <button
                type="button"
                onClick={() => setShowHeldModal(true)}
                className="df-btn df-btn-warning"
              >
                <Pause size={15} /> المعلقة
                <span className="df-pos-count-pill df-num">{heldInvoices.length}</span>
              </button>
              <button
                type="button"
                onClick={openManualCloseModal}
                className="df-btn df-btn-soft-danger"
              >
                <Lock size={15} /> إغلاق الوردية
              </button>
            </>
          )}
        </div>
      </header>

      {/* شريط التنبيهات */}
      {message.text && (
        <div className={`df-alert df-alert-${message.type === 'error' ? 'error' : 'success'}`}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            {message.type === 'error' ? <ShieldAlert size={16} /> : <Check size={16} />}
            {message.text}
          </span>
          <button type="button" className="df-alert-close" onClick={() => setMessage({ type: '', text: '' })}>
            <X size={16} />
          </button>
        </div>
      )}

      {/* المحتوى الرئيسي */}
      {initializing ? (
        <div className="df-panel" style={{ padding: '70px 20px', textAlign: 'center' }}>
          <RefreshCw size={26} color="#0b74de" className="df-spin" />
          <p style={{ marginTop: 10, color: '#64748b', fontWeight: 700 }}>
            جاري التحقق من حالة الوردية وتحميل الأصناف...
          </p>
        </div>
      ) : !activeShift ? (
        <OpenShiftCard
          openingCashInput={openingCashInput}
          onChange={setOpeningCashInput}
          onSubmit={handleOpenShift}
          loading={openingShiftLoading}
          currency={currency}
        />
      ) : (
        <>
          <PosCommandBar
            searchInputRef={searchInputRef}
            searchTerm={searchTerm}
            onSearchChange={(val) => {
              setSearchTerm(val);
              setShowSearchDropdown(Boolean(val.trim()));
            }}
            showSearchDropdown={showSearchDropdown}
            dropdownProducts={dropdownProducts}
            onPickDropdownProduct={(product) => {
              addToCart(product);
              setSearchTerm('');
              setShowSearchDropdown(false);
              searchInputRef.current?.focus();
            }}
            showCatalog={showCatalog}
            onToggleCatalog={() => setShowCatalog((prev) => !prev)}
            onSearchSubmit={(e) => {
              setShowSearchDropdown(false);
              handleBarcodeSubmit(e);
            }}
            onRefreshProducts={fetchProducts}
            loadingProducts={loadingProducts}
            paymentMode={paymentMode}
            onSelectPaymentMode={(mode) => {
              setPaymentMode(mode);
              setPaidAmount('');
              if (mode !== 'partial') setPartialMethod('cash');
              const isElectronic = mode === 'visa' || mode === 'instapay' || mode === 'wallet';
              setDeliveryPaidFromDrawer(isElectronic);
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
                onCustomerChange={setCustomerName}
                customerSuggestions={customerSuggestions}
                showCustomerMenu={showCustomerMenu}
                onToggleCustomerMenu={setShowCustomerMenu}
                onSelectCustomer={(name) => {
                  setCustomerName(name);
                  setShowCustomerMenu(false);
                }}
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

      {/* النوافذ المنبثقة */}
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

      {closeSummary && (
        <CloseShiftSummaryModal
          summary={closeSummary}
          onClose={() => setCloseSummary(null)}
          currency={currency}
        />
      )}

      {showHeldModal && (
        <HeldInvoicesModal
          heldInvoices={heldInvoices}
          onRestore={restoreHeldInvoice}
          onDelete={deleteHeldInvoice}
          onClose={() => setShowHeldModal(false)}
          currency={currency}
        />
      )}

      {showInvoicesModal && (
        <RecentInvoicesModal
          activeShift={activeShift}
          invoices={recentInvoices}
          loading={loadingInvoices}
          onClose={() => setShowInvoicesModal(false)}
          onReprint={handleReprintFromList}
          onOpenReturn={openReturnForInvoice}
          currency={currency}
        />
      )}

      <PartialReturnModal
        isOpen={showReturnModal}
        onClose={() => {
          setShowReturnModal(false);
          setReturnInvoiceId('');
        }}
        initialInvoiceId={returnInvoiceId}
        shiftId={activeShift?.id || null}
        onReturnSuccess={(data) => {
          showAlert('success', data?.message || 'تم تسجيل المرتجع وتحديث المخزون بنجاح');
          fetchProducts();
        }}
      />
    </div>
  );
}
