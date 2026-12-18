import React, { useState, useEffect, useRef, useCallback } from 'react';
import axios from 'axios';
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
import PartialReturnModal from '../components/PartialReturnModal';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
const SERVER_URL = API_URL.replace(/\/api\/?$/, '');
const HELD_INVOICES_KEY = 'pos_held_invoices';

// إعدادات الطابعة الافتراضية (جاهزة للربط المباشر ببرنامج/خدمة الطباعة عند برمجتها لاحقاً)
const DEFAULT_PRINTER_CONFIG = {
  mode: 'browser_default', // خيارات مستقبلية: 'backend_api' | 'local_agent'
  printerName: 'DEFAULT',
  apiEndpoint: null, // مثال مستقبلي: `${API_URL}/pos/print`
};

const getAuthToken = () =>
  localStorage.getItem('token') || localStorage.getItem('accessToken') || '';

const posApi = axios.create({
  baseURL: `${API_URL}/pos`,
});

posApi.interceptors.request.use((config) => {
  const token = getAuthToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// طرق الدفع الأساسية (للكاش/البطاقة/المحفظة والأجل وسداد جزء من الفاتورة)
const PAYMENT_MODES = [
  { id: 'cash', label: 'نقدي', Icon: Banknote },
  { id: 'visa', label: 'فيزا', Icon: CreditCard },
  { id: 'instapay', label: 'إنستاباي', Icon: Smartphone },
  { id: 'wallet', label: 'محفظة', Icon: Wallet },
  { id: 'credit', label: 'الأجل', Icon: Clock },
  { id: 'partial', label: 'سداد', Icon: DollarSign },
];

// الطرق المسموحة لسداد الجزء المدفوع في وضع "سداد"
const SETTLEMENT_METHODS = [
  { id: 'cash', label: 'نقدي', Icon: Banknote },
  { id: 'visa', label: 'فيزا', Icon: CreditCard },
  { id: 'instapay', label: 'إنستاباي', Icon: Smartphone },
  { id: 'wallet', label: 'محفظة', Icon: Wallet },
];

const PAYMENT_LABELS = {
  cash: 'نقدي',
  visa: 'فيزا',
  instapay: 'إنستاباي',
  wallet: 'محفظة إلكترونية',
  credit: 'آجل',
};

const PAYMENT_STATUS_META = {
  PAID: { text: 'مدفوعة', cls: 'df-pos-badge-success' },
  PARTIAL: { text: 'سداد جزئي', cls: 'df-pos-badge-warning' },
  UNPAID: { text: 'آجل', cls: 'df-pos-badge-danger' },
};

const INVOICE_STATUS_META = {
  COMPLETED: { text: 'مكتملة', cls: 'df-pos-badge-success' },
  PARTIAL_RETURN: { text: 'مرتجع جزئي', cls: 'df-pos-badge-warning' },
  RETURNED: { text: 'مرتجع كلي', cls: 'df-pos-badge-danger' },
};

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

// توليد كود HTML لإيصال حراري 80mm
const buildThermalReceiptHtml = (inv) => {
  const payMethod = String(inv.payment_method || '').toLowerCase();
  const payStatus =
    inv.payment_status ||
    (payMethod === 'credit'
      ? 'UNPAID'
      : Number(inv.remaining_amount || 0) > 0
      ? 'PARTIAL'
      : 'PAID');
  const payStatusText =
    payStatus === 'UNPAID'
      ? 'آجل (غير مسددة)'
      : payStatus === 'PARTIAL'
      ? 'سداد جزئي'
      : 'مدفوعة بالكامل';

  const remaining = Number(inv.remaining_amount || 0);
  const change = Number(inv.change_amount || 0);

  const rowsHtml = (inv.items || [])
    .map(
      (item) => `
      <tr>
        <td style="text-align:right;padding:4px 0;">${escapeHtml(item.product_name || item.name)}</td>
        <td style="text-align:center;">${escapeHtml(item.quantity)}</td>
        <td style="text-align:center;">${formatMoney(item.unit_price || item.price)}</td>
        <td style="text-align:left;font-weight:bold;">${formatMoney(item.subtotal ?? (item.unit_price || item.price) * item.quantity)}</td>
      </tr>`
    )
    .join('');

  return `
    <!doctype html>
    <html dir="rtl" lang="ar">
      <head>
        <meta charset="utf-8" />
        <title>إيصال ${escapeHtml(inv.invoice_number || inv.id)}</title>
        <style>
          @page { size: 80mm auto; margin: 2mm; }
          body { font-family: 'Cairo', Arial, sans-serif; width: 74mm; margin: 0 auto; padding: 6px; font-size: 12px; color: #000; }
          h2 { text-align: center; margin: 0 0 3px; font-size: 17px; }
          p { margin: 2px 0; }
          .line { border-top: 1px dashed #333; margin: 7px 0; }
          table { width: 100%; border-collapse: collapse; font-size: 11px; }
          th { border-bottom: 1.5px solid #000; padding: 4px 0; }
          .row { display: flex; justify-content: space-between; margin: 3px 0; }
          .net { font-size: 14px; font-weight: bold; border-top: 1px solid #000; padding-top: 4px; margin-top: 4px; }
          .due { font-size: 13px; font-weight: bold; border: 1px solid #000; padding: 3px 5px; margin-top: 5px; }
        </style>
      </head>
      <body>
        <h2>هيلثي دمنهور</h2>
        <p style="text-align:center;">فاتورة مبيعات: <strong>${escapeHtml(inv.invoice_number || inv.id)}</strong></p>
        <p style="text-align:center;font-size:11px;">${escapeHtml(formatDateTime(inv.created_at))}</p>
        <div class="line"></div>
        <p>العميل: <strong>${escapeHtml(inv.customer_name || 'عميل نقدي')}</strong></p>
        <p>طريقة الدفع: <strong>${escapeHtml(PAYMENT_LABELS[payMethod] || inv.payment_method)}</strong> — (${escapeHtml(payStatusText)})</p>
        <div class="line"></div>
        <table>
          <thead>
            <tr>
              <th style="text-align:right;">الصنف</th>
              <th>الكمية</th>
              <th>السعر</th>
              <th style="text-align:left;">الإجمالي</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div class="line"></div>
        <div class="row"><span>الإجمالي الفرعي:</span><span>${formatMoney(inv.subtotal)} ج.م</span></div>
        ${Number(inv.discount || 0) > 0 ? `<div class="row"><span>الخصم:</span><span>${formatMoney(inv.discount)} ج.م</span></div>` : ''}
        <div class="row net"><span>الصافي:</span><span>${formatMoney(inv.total_amount ?? inv.total)} ج.م</span></div>
        <div class="row"><span>المسدد:</span><span>${formatMoney(inv.paid_amount)} ج.م</span></div>
        ${remaining > 0 ? `<div class="row due"><span>المتبقي (آجل):</span><span>${formatMoney(remaining)} ج.م</span></div>` : ''}
        ${change > 0 ? `<div class="row"><span>الباقي للعميل:</span><span>${formatMoney(change)} ج.م</span></div>` : ''}
        <div class="line"></div>
        <p style="text-align:center;margin-top:8px;">شكراً لتسوقكم من هيلثي دمنهور</p>
      </body>
    </html>
  `;
};

// تنسيقات CSS مدمجة ومعزولة بالكامل بأسلوب دفترة ERP/POS
const DAFTRA_POS_STYLES = `
.df-pos-root, .df-pos-root *, .df-pos-root *::before, .df-pos-root *::after {
  box-sizing: border-box;
}
.df-pos-root {
  direction: rtl;
  font-family: 'Cairo', 'Segoe UI', Tahoma, Arial, sans-serif;
  background: #eef2f6;
  color: #1e293b;
  min-height: calc(100vh - 82px);
  padding: 12px;
  font-size: 13px;
  line-height: 1.45;
  border-radius: 6px;
}
.df-pos-num {
  font-variant-numeric: tabular-nums;
}

/* الهيدر العلوي بأسلوب شريط دفترة */
.df-pos-topbar {
  background: #ffffff;
  border: 1px solid #dce3ec;
  border-top: 3px solid #0b74de;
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
.df-pos-brand {
  display: flex;
  align-items: center;
  gap: 10px;
}
.df-pos-brand-icon {
  width: 40px;
  height: 40px;
  border-radius: 8px;
  background: #1b2a4a;
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.df-pos-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.df-pos-title {
  margin: 0;
  font-size: 16px;
  font-weight: 800;
  color: #1b2a4a;
}
.df-pos-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 2px;
  font-size: 11.5px;
  color: #64748b;
}
.df-pos-meta-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.df-pos-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

/* الشارات (Badges) */
.df-pos-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  border: 1px solid transparent;
  white-space: nowrap;
}
.df-pos-badge-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  display: inline-block;
}
.df-pos-badge-success {
  background: #e8f8ee;
  color: #15803d;
  border-color: #b8e6c9;
}
.df-pos-badge-success .df-pos-badge-dot { background: #16a34a; }
.df-pos-badge-warning {
  background: #fff7e6;
  color: #b45309;
  border-color: #fcd892;
}
.df-pos-badge-danger {
  background: #fef2f2;
  color: #b91c1c;
  border-color: #fecaca;
}
.df-pos-badge-danger .df-pos-badge-dot { background: #dc2626; }
.df-pos-badge-info {
  background: #eaf4ff;
  color: #0b74de;
  border-color: #bfdbfe;
}
.df-pos-badge-muted {
  background: #f1f5f9;
  color: #475569;
  border-color: #dce3ec;
}

/* الأزرار القياسية لدفترة */
.df-pos-btn {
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
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
  white-space: nowrap;
}
.df-pos-btn:hover:not(:disabled) { background: #f8fafc; border-color: #cbd5e1; }
.df-pos-btn:disabled { opacity: 0.55; cursor: not-allowed; }
.df-pos-btn-primary { background: #0b74de; border-color: #0b74de; color: #ffffff; }
.df-pos-btn-primary:hover:not(:disabled) { background: #085db4; border-color: #085db4; }
.df-pos-btn-soft-primary { background: #eaf4ff; border-color: #bfdbfe; color: #0b74de; }
.df-pos-btn-soft-primary:hover:not(:disabled) { background: #dbeafe; }
.df-pos-btn-success { background: #16a34a; border-color: #16a34a; color: #ffffff; }
.df-pos-btn-success:hover:not(:disabled) { background: #15803d; border-color: #15803d; }
.df-pos-btn-warning { background: #fff7e6; border-color: #f5c976; color: #92400e; }
.df-pos-btn-warning:hover:not(:disabled) { background: #fef0cd; }
.df-pos-btn-danger { background: #dc2626; border-color: #dc2626; color: #ffffff; }
.df-pos-btn-danger:hover:not(:disabled) { background: #b91c1c; border-color: #b91c1c; }
.df-pos-btn-soft-danger { background: #fef2f2; border-color: #fecaca; color: #b91c1c; }
.df-pos-btn-soft-danger:hover:not(:disabled) { background: #fee2e2; }
.df-pos-btn-sm { padding: 4px 8px; font-size: 11px; }
.df-pos-btn-block { width: 100%; padding: 10px 14px; font-size: 13px; }
.df-pos-count-pill {
  background: #fde68a;
  color: #78350f;
  border-radius: 4px;
  padding: 0 5px;
  font-size: 11px;
  font-weight: 800;
}

/* شريط التنبيه */
.df-pos-alert {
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
.df-pos-alert-success { background: #e8f8ee; border-color: #b8e6c9; color: #15803d; }
.df-pos-alert-error { background: #fef2f2; border-color: #fecaca; color: #b91c1c; }
.df-pos-alert-warning { background: #fff7e6; border-color: #fcd892; color: #92400e; }
.df-pos-alert-info { background: #eaf4ff; border-color: #bfdbfe; color: #085db4; }
.df-pos-alert-close {
  background: transparent;
  border: 0;
  color: inherit;
  cursor: pointer;
  padding: 2px;
  display: inline-flex;
  opacity: 0.75;
}
.df-pos-alert-close:hover { opacity: 1; }

/* حقول الإدخال */
.df-pos-input {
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
.df-pos-input:focus {
  border-color: #0b74de;
  box-shadow: 0 0 0 3px rgba(11, 116, 222, 0.12);
}
.df-pos-input.is-required {
  border-color: #d97706;
  background: #fffbeb;
}
.df-pos-input.is-required:focus {
  border-color: #b45309;
  box-shadow: 0 0 0 3px rgba(217, 119, 6, 0.16);
}
.df-pos-input:disabled { background: #f1f5f9; color: #94a3b8; cursor: not-allowed; }
.df-pos-input-wrap { position: relative; flex: 1; }
.df-pos-input-icon {
  position: absolute;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
  color: #94a3b8;
  pointer-events: none;
  display: flex;
}
.df-pos-input-with-icon { padding-right: 32px; }
.df-pos-label {
  display: block;
  margin-bottom: 4px;
  font-size: 11px;
  font-weight: 700;
  color: #475569;
}
.df-pos-field-hint {
  margin-top: 4px;
  font-size: 11px;
  font-weight: 700;
  color: #b45309;
  display: flex;
  align-items: center;
  gap: 4px;
}

/* البطاقات وشاشة فتح الوردية */
.df-pos-panel {
  background: #ffffff;
  border: 1px solid #dce3ec;
  border-radius: 8px;
  overflow: hidden;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.05);
}
.df-pos-panel-header {
  background: #1b2a4a;
  color: #ffffff;
  padding: 10px 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.df-pos-panel-title {
  margin: 0;
  font-size: 13.5px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  gap: 7px;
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

/* تقسيم نقطة البيع */
.df-pos-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.38fr) minmax(370px, 1fr);
  gap: 12px;
  align-items: start;
}
@media (max-width: 1040px) {
  .df-pos-grid {
    grid-template-columns: 1fr;
  }
}

/* شريط البحث والتصفية داخل عمود الأصناف */
.df-pos-catalog-bar {
  background: #f8fafc;
  border-bottom: 1px solid #dce3ec;
  padding: 12px;
}
.df-pos-search-form {
  display: flex;
  gap: 6px;
  align-items: stretch;
}
.df-pos-filter-row {
  margin-top: 10px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.df-pos-filter-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.df-pos-tab {
  border: 1px solid #dce3ec;
  background: #ffffff;
  color: #475569;
  border-radius: 5px;
  padding: 4px 10px;
  font-size: 11.5px;
  font-weight: 700;
  font-family: inherit;
  cursor: pointer;
}
.df-pos-tab:hover { background: #f1f5f9; }
.df-pos-tab.active {
  background: #0b74de;
  border-color: #0b74de;
  color: #ffffff;
}
.df-pos-view-switch {
  display: inline-flex;
  border: 1px solid #dce3ec;
  border-radius: 5px;
  overflow: hidden;
  background: #ffffff;
}
.df-pos-view-btn {
  border: 0;
  background: transparent;
  color: #64748b;
  padding: 5px 8px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.df-pos-view-btn + .df-pos-view-btn { border-right: 1px solid #dce3ec; }
.df-pos-view-btn.active { background: #1b2a4a; color: #ffffff; }

/* شبكة بطاقات الأصناف بأسلوب دفترة */
.df-pos-catalog-body { padding: 12px; }
.df-pos-products-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 10px;
  max-height: 66vh;
  overflow-y: auto;
  padding-left: 3px;
}
.df-pos-product-card {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  border: 1px solid #dce3ec;
  border-radius: 7px;
  background: #ffffff;
  padding: 0;
  overflow: hidden;
  text-align: right;
  font-family: inherit;
  cursor: pointer;
  transition: border-color 0.15s ease, box-shadow 0.15s ease, transform 0.12s ease;
}
.df-pos-product-card:hover:not(:disabled) {
  border-color: #0b74de;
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
  background: #f4f7fb;
  border-bottom: 1px solid #edf2f7;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  position: relative;
  color: #94a3b8;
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
  border-radius: 4px;
  border: 1px solid transparent;
}
.df-pos-stock-ok { background: #e8f8ee; color: #15803d; border-color: #b8e6c9; }
.df-pos-stock-low { background: #fff7e6; color: #b45309; border-color: #fcd892; }
.df-pos-stock-out { background: #fef2f2; color: #b91c1c; border-color: #fecaca; }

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
  color: #1e293b;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-height: 35px;
}
.df-pos-product-code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10.5px;
  color: #94a3b8;
}
.df-pos-product-footer {
  border-top: 1px solid #f1f5f9;
  padding: 6px 9px;
  background: #fafcfe;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.df-pos-price {
  font-size: 13.5px;
  font-weight: 800;
  color: #0b74de;
}
.df-pos-old-price {
  font-size: 10.5px;
  color: #94a3b8;
  text-decoration: line-through;
  margin-right: 4px;
}

/* جداول دفترة المضغوطة */
.df-pos-table-wrap {
  border: 1px solid #dce3ec;
  border-radius: 6px;
  overflow: auto;
  max-height: 65vh;
}
.df-pos-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
  text-align: right;
}
.df-pos-table thead th {
  position: sticky;
  top: 0;
  z-index: 2;
  background: #1b2a4a;
  color: #ffffff;
  font-weight: 700;
  padding: 8px 10px;
  white-space: nowrap;
}
.df-pos-table-light thead th {
  background: #f4f7fb;
  color: #334155;
  border-bottom: 1px solid #dce3ec;
}
.df-pos-table tbody td {
  padding: 7px 10px;
  border-bottom: 1px solid #edf2f7;
  vertical-align: middle;
}
.df-pos-table tbody tr:hover { background: #f0f7ff; }
.df-pos-table tbody tr.is-out { background: #f8fafc; opacity: 0.6; }
.df-pos-text-center { text-align: center !important; }
.df-pos-text-left { text-align: left !important; }

/* عمود السلة والفاتورة */
.df-pos-cart-panel {
  position: sticky;
  top: 12px;
}
.df-pos-customer-bar {
  padding: 9px 12px;
  background: #f8fafc;
  border-bottom: 1px solid #dce3ec;
}
.df-pos-cart-scroll {
  max-height: 250px;
  overflow-y: auto;
  border-bottom: 1px solid #dce3ec;
}
.df-pos-qty-box {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
}
.df-pos-qty-btn {
  width: 24px;
  height: 24px;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #1e293b;
  border-radius: 4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 0;
}
.df-pos-qty-btn:hover { background: #eaf4ff; border-color: #0b74de; color: #0b74de; }
.df-pos-qty-input {
  width: 44px;
  height: 24px;
  text-align: center;
  border: 1px solid #dce3ec;
  border-radius: 4px;
  font-weight: 800;
  font-size: 12px;
  font-family: inherit;
  color: #1e293b;
  padding: 0 2px;
  outline: none;
}
.df-pos-qty-input:focus { border-color: #0b74de; }
.df-pos-icon-del {
  background: transparent;
  border: 0;
  color: #94a3b8;
  cursor: pointer;
  padding: 4px;
  border-radius: 4px;
  display: inline-flex;
}
.df-pos-icon-del:hover { color: #dc2626; background: #fef2f2; }

/* قسم الحساب والدفع */
.df-pos-checkout-body {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.df-pos-two-cols {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.df-pos-quick-cash {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.df-pos-chip {
  border: 1px solid #dce3ec;
  background: #f8fafc;
  color: #334155;
  border-radius: 4px;
  padding: 3px 8px;
  font-size: 11px;
  font-weight: 700;
  font-family: inherit;
  cursor: pointer;
}
.df-pos-chip:hover { background: #eaf4ff; border-color: #0b74de; color: #0b74de; }

/* شبكة طرق الدفع: صفّان × 3 أزرار متوازنة */
.df-pos-pay-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}
.df-pos-pay-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 8px 6px;
  border-radius: 6px;
  border: 1px solid #dce3ec;
  background: #ffffff;
  color: #334155;
  font-family: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;
}
.df-pos-pay-btn:hover { background: #f8fafc; border-color: #cbd5e1; }
.df-pos-pay-btn.active {
  background: #0b74de;
  border-color: #0b74de;
  color: #ffffff;
  box-shadow: 0 2px 6px rgba(11, 116, 222, 0.25);
}
.df-pos-pay-btn.is-credit.active {
  background: #dc2626;
  border-color: #dc2626;
  box-shadow: 0 2px 6px rgba(220, 38, 38, 0.25);
}
.df-pos-pay-btn.is-partial.active {
  background: #d97706;
  border-color: #d97706;
  box-shadow: 0 2px 6px rgba(217, 119, 6, 0.25);
}

/* صندوق تفاصيل السداد الجزئي / الأجل */
.df-pos-subbox {
  border-radius: 6px;
  padding: 9px 11px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  border: 1px solid #dce3ec;
  background: #f8fafc;
}
.df-pos-subbox.is-partial {
  background: #fffbeb;
  border-color: #fcd892;
}
.df-pos-subbox.is-credit {
  background: #fef2f2;
  border-color: #fecaca;
}
.df-pos-submethods {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 4px;
}
.df-pos-submethod-btn {
  border: 1px solid #e2c991;
  background: #ffffff;
  color: #475569;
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
.df-pos-submethod-btn.active {
  background: #1b2a4a;
  border-color: #1b2a4a;
  color: #ffffff;
}

.df-pos-totals-box {
  background: #f4f7fb;
  border: 1px solid #dce3ec;
  border-radius: 6px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
}
.df-pos-total-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: #475569;
}
.df-pos-net-row {
  border-top: 1px solid #dce3ec;
  padding-top: 7px;
  margin-top: 2px;
  font-size: 17px;
  font-weight: 800;
  color: #1b2a4a;
}
.df-pos-net-val { color: #0b74de; }
.df-pos-change-row {
  border-top: 1px dashed #cbd5e1;
  padding-top: 6px;
  font-size: 13px;
  font-weight: 800;
  color: #15803d;
}
.df-pos-due-row {
  border-top: 1px dashed #fca5a5;
  padding-top: 6px;
  font-size: 13.5px;
  font-weight: 800;
  color: #dc2626;
}

/* أزرار التنفيذ الثلاثة: تعليق + حفظ + طباعة */
.df-pos-submit-grid {
  display: grid;
  grid-template-columns: 0.9fr 1.15fr 1.15fr;
  gap: 7px;
}
.df-pos-action-lg {
  font-size: 13.5px;
  padding: 10px 10px;
}
.df-pos-shortcut-hint {
  font-size: 10.5px;
  color: #64748b;
  text-align: center;
  margin-top: -2px;
}

/* حالات التحميل والفراغ */
.df-pos-empty {
  padding: 34px 16px;
  text-align: center;
  color: #94a3b8;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}
.df-pos-spin {
  animation: dfPosSpin 0.9s linear infinite;
}
@keyframes dfPosSpin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

/* النوافذ المنبثقة (Modals) */
.df-pos-overlay {
  position: fixed;
  inset: 0;
  z-index: 1050;
  background: rgba(15, 23, 42, 0.58);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}
.df-pos-modal {
  background: #ffffff;
  border: 1px solid #dce3ec;
  border-radius: 8px;
  width: 100%;
  max-width: 440px;
  max-height: 88vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 20px 40px rgba(15, 23, 42, 0.25);
}
.df-pos-modal-lg { max-width: 840px; }
.df-pos-modal-body { padding: 16px; overflow-y: auto; flex: 1; }
.df-pos-modal-close {
  background: transparent;
  border: 0;
  color: #cbd5e1;
  cursor: pointer;
  display: inline-flex;
  padding: 3px;
}
.df-pos-modal-close:hover { color: #ffffff; }
.df-pos-info-box {
  background: #f8fafc;
  border: 1px solid #dce3ec;
  border-radius: 6px;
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
  border: 1px solid #dce3ec;
  border-radius: 6px;
  background: #f8fafc;
}
.df-pos-summary-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;
}
.df-pos-summary-table td {
  padding: 8px 11px;
  border-bottom: 1px solid #edf2f7;
}
.df-pos-summary-table td:first-child {
  background: #f8fafc;
  color: #475569;
  font-weight: 600;
}
.df-pos-summary-table td:last-child {
  text-align: left;
  font-weight: 700;
}
.df-pos-summary-total td {
  background: #1b2a4a !important;
  color: #ffffff !important;
  font-weight: 800;
}
`;

const PosPage = () => {
  // --- حالة الوردية والتهيئة ---
  const [initializing, setInitializing] = useState(true);
  const [activeShift, setActiveShift] = useState(null);
  const [openingCashInput, setOpeningCashInput] = useState('0');
  const [openingShiftLoading, setOpeningShiftLoading] = useState(false);

  // --- المنتجات والبحث والعرض ---
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [stockFilter, setStockFilter] = useState('all'); // all | in_stock | low
  const [viewMode, setViewMode] = useState('grid'); // grid | table

  // --- السلة والفاتورة الحالية ---
  const [cart, setCart] = useState([]);
  const [customerName, setCustomerName] = useState('عميل نقدي');
  const [paymentMode, setPaymentMode] = useState('cash'); // cash | visa | instapay | wallet | credit | partial
  const [partialMethod, setPartialMethod] = useState('cash'); // طريقة سداد الجزء المدفوع
  const [discount, setDiscount] = useState('');
  const [paidAmount, setPaidAmount] = useState('');
  const [savingAction, setSavingAction] = useState(null); // null | 'save' | 'print'

  // --- الفواتير المعلقة والسابقة ---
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

  // --- المرتجع الجزئي والكلي ---
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [returnInvoiceId, setReturnInvoiceId] = useState('');

  // --- نافذة إغلاق الوردية ---
  const [closeModalState, setCloseModalState] = useState({
    isOpen: false,
    shift: null,
    isForced: false,
  });
  const [actualCash, setActualCash] = useState('');
  const [closeNotes, setCloseNotes] = useState('');
  const [closingShift, setClosingShift] = useState(false);

  // --- ملخص الإغلاق ---
  const [closeSummary, setCloseSummary] = useState(null);

  // --- التنبيهات والمراجع ---
  const [message, setMessage] = useState({ type: '', text: '' });
  const searchInputRef = useRef(null);
  const customerInputRef = useRef(null);
  const alertTimerRef = useRef(null);

  const showAlert = useCallback((type, text) => {
    setMessage({ type, text });
    if (alertTimerRef.current) clearTimeout(alertTimerRef.current);
    alertTimerRef.current = setTimeout(() => {
      setMessage({ type: '', text: '' });
    }, 4500);
  }, []);

  const handleApiError = useCallback(
    (err, fallbackText) => {
      if (err.response?.status === 401) {
        showAlert('error', 'انتهت جلسة تسجيل الدخول، يرجى تسجيل الدخول مرة أخرى.');
        return;
      }
      showAlert('error', err.response?.data?.message || fallbackText);
    },
    [showAlert]
  );

  // الطباعة المباشرة على الطابعة الافتراضية (بدون نافذة منبثقة أو خطوة إضافية)
  // عند برمجة الطابعة الافتراضية مستقبلاً يكفي ربطها داخل فرع DEFAULT_PRINTER_CONFIG هنا فقط
  const printToDefaultPrinter = useCallback(
    async (inv) => {
      if (!inv) return;

      if (DEFAULT_PRINTER_CONFIG.mode === 'backend_api' && DEFAULT_PRINTER_CONFIG.apiEndpoint) {
        try {
          await axios.post(
            DEFAULT_PRINTER_CONFIG.apiEndpoint,
            { invoice: inv, printer: DEFAULT_PRINTER_CONFIG.printerName },
            { headers: { Authorization: `Bearer ${getAuthToken()}` } }
          );
          return;
        } catch (err) {
          console.error('DEFAULT PRINTER API ERROR:', err);
          showAlert('error', 'تعذر الإرسال لخادم الطابعة الافتراضية — سيتم استخدام طباعة المتصفح');
        }
      }

      // طباعة فورية صامتة عبر iframe مخفي موجه للطابعة الافتراضية للنظام
      const html = buildThermalReceiptHtml(inv);
      const iframe = document.createElement('iframe');
      iframe.setAttribute('aria-hidden', 'true');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.style.visibility = 'hidden';
      document.body.appendChild(iframe);

      const cleanup = () => {
        setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 1200);
      };

      const doc = iframe.contentWindow?.document;
      if (!doc) {
        cleanup();
        showAlert('error', 'تعذر تجهيز الطباعة المباشرة على الطابعة الافتراضية');
        return;
      }

      doc.open();
      doc.write(html);
      doc.close();

      setTimeout(() => {
        try {
          const win = iframe.contentWindow;
          if (!win) return cleanup();
          win.addEventListener('afterprint', cleanup, { once: true });
          win.focus();
          win.print();
          // تنظيف احتياطي في حال لم يُطلق المتصفح حدث afterprint
          setTimeout(cleanup, 6000);
        } catch (err) {
          console.error('DIRECT PRINT ERROR:', err);
          cleanup();
          showAlert('error', 'تعذر إرسال الفاتورة إلى الطابعة الافتراضية');
        }
      }, 150);
    },
    [showAlert]
  );

  // إعادة ضبط الفاتورة وإغلاقها لبدء فاتورة جديدة فوراً
  const resetAndCloseInvoice = useCallback(() => {
    setCart([]);
    setCustomerName('عميل نقدي');
    setDiscount('');
    setPaidAmount('');
    setPaymentMode('cash');
    setPartialMethod('cash');
    setTimeout(() => searchInputRef.current?.focus(), 50);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(HELD_INVOICES_KEY, JSON.stringify(heldInvoices));
    } catch {
      // تجاهل أخطاء مساحة التخزين
    }
  }, [heldInvoices]);

  useEffect(() => {
    return () => {
      if (alertTimerRef.current) clearTimeout(alertTimerRef.current);
    };
  }, []);

  // --- جلب المنتجات ---
  const fetchProducts = useCallback(async () => {
    setLoadingProducts(true);
    try {
      const res = await posApi.get('/products');
      setProducts(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error('خطأ في جلب المنتجات:', err);
      handleApiError(err, 'تعذر جلب المنتجات من السيرفر');
    } finally {
      setLoadingProducts(false);
    }
  }, [handleApiError]);

  // --- جلب الوردية النشطة تلقائياً ---
  const fetchActiveShift = useCallback(async () => {
    try {
      const res = await posApi.get('/shifts/active');
      const shift = res.data;
      if (shift && shift.id && shift.status === 'OPEN') {
        setActiveShift(shift);
      } else {
        setActiveShift(null);
      }
    } catch (err) {
      console.error('خطأ في جلب الوردية النشطة:', err);
      setActiveShift(null);
      if (err.response?.status !== 404) {
        handleApiError(err, 'تعذر التحقق من حالة الوردية الحالية');
      }
    }
  }, [handleApiError]);

  useEffect(() => {
    const init = async () => {
      setInitializing(true);
      await Promise.all([fetchActiveShift(), fetchProducts()]);
      setInitializing(false);
    };
    init();
  }, [fetchActiveShift, fetchProducts]);

  useEffect(() => {
    if (activeShift && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [activeShift]);

  // --- فتح وردية جديدة ---
  const handleOpenShift = async (e) => {
    e.preventDefault();
    const openingCashValue = Number(openingCashInput || 0);

    if (!Number.isFinite(openingCashValue) || openingCashValue < 0) {
      return showAlert('error', 'يرجى إدخال رصيد افتتاحي صحيح (0 أو أكثر)');
    }

    setOpeningShiftLoading(true);
    try {
      const res = await posApi.post('/shifts/open', {
        opening_cash: openingCashValue,
      });

      const openedShift = res.data.shift || res.data;
      setActiveShift(openedShift);
      setOpeningCashInput('0');
      showAlert('success', `تم فتح الوردية رقم #${openedShift.id} بنجاح`);
    } catch (err) {
      if (err.response?.status === 409 && err.response?.data?.code === 'SHIFT_ALREADY_OPEN') {
        const existingShift = err.response.data.activeShift;
        setActualCash('');
        setCloseNotes('');
        setCloseModalState({
          isOpen: true,
          shift: existingShift,
          isForced: true,
        });
        showAlert('error', err.response.data.message || 'لديك وردية مفتوحة بالفعل');
        return;
      }

      handleApiError(err, 'تعذر فتح الوردية');
    } finally {
      setOpeningShiftLoading(false);
    }
  };

  const openManualCloseModal = () => {
    if (!activeShift) return;
    setActualCash('');
    setCloseNotes('');
    setCloseModalState({
      isOpen: true,
      shift: activeShift,
      isForced: false,
    });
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
      const res = await posApi.post(`/shifts/${targetShift.id}/close`, {
        actual_cash: cashValue,
        notes: closeNotes.trim(),
      });

      setCloseModalState({ isOpen: false, shift: null, isForced: false });
      setActualCash('');
      setCloseNotes('');
      setActiveShift(null);
      resetAndCloseInvoice();
      setCloseSummary(res.data.summary || res.data.shift || null);
      showAlert('success', res.data.message || 'تم إغلاق الوردية وجرد الدرج بنجاح');
    } catch (err) {
      handleApiError(err, 'تعذر إغلاق الوردية');
    } finally {
      setClosingShift(false);
    }
  };

  // --- إدارة السلة والباركود ---
  const getProductPrice = (product) => Number(product.price ?? product.sale_price ?? 0);
  const getProductStock = (product) => Number(product.stock ?? product.stock_qty ?? 0);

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

  // البحث بالباركود مع بحث احتياطي على السيرفر إذا تجاوز عدد المنتجات 300 صنف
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
        const res = await posApi.get('/products', { params: { q: term } });
        const remoteList = Array.isArray(res.data) ? res.data : [];
        exactMatch = findExact(remoteList) || (remoteList.length === 1 ? remoteList[0] : null);
      } catch {
        // تجاهل والاعتماد على نتيجة البحث المحلي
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
          if (item.id === id) {
            const newQty = Number((item.quantity + delta).toFixed(3));
            if (newQty > item.stock) {
              showAlert('error', `الحد الأقصى المتاح هو ${item.stock}`);
              return item;
            }
            return { ...item, quantity: newQty };
          }
          return item;
        })
        .filter((item) => item.quantity > 0)
    );
  };

  const setDirectQuantity = (id, rawValue) => {
    if (rawValue === '') return;
    const qty = Number(rawValue);
    if (!Number.isFinite(qty) || qty < 0) return;

    if (qty === 0) {
      removeFromCart(id);
      return;
    }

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
  const subtotal = Number(
    cart.reduce((sum, item) => sum + item.price * item.quantity, 0).toFixed(2)
  );
  const totalCartUnits = Number(
    cart.reduce((sum, item) => sum + Number(item.quantity || 0), 0).toFixed(2)
  );
  const discountValue = Number(discount || 0);
  const finalTotal = Math.max(0, Number((subtotal - discountValue).toFixed(2)));

  const isCreditMode = paymentMode === 'credit';
  const isPartialMode = paymentMode === 'partial';
  const isCashMode = paymentMode === 'cash';

  const trimmedCustomer = customerName.trim();
  const needsNamedCustomer =
    (isCreditMode || isPartialMode) && (!trimmedCustomer || trimmedCustomer === 'عميل نقدي');

  const hasPaidInput = isCashMode && paidAmount !== '';
  const changeDue = hasPaidInput
    ? Math.max(0, Number((Number(paidAmount) - finalTotal).toFixed(2)))
    : 0;

  const partialPaidNumeric = isPartialMode && paidAmount !== '' ? Number(paidAmount) : 0;
  const partialRemaining = isPartialMode
    ? Math.max(0, Number((finalTotal - (Number.isFinite(partialPaidNumeric) ? partialPaidNumeric : 0)).toFixed(2)))
    : 0;

  // --- حفظ الفاتورة (إغلاق فقط أو طباعة مباشرة على الطابعة الافتراضية) ---
  const handleSaveInvoice = useCallback(
    async (shouldPrint = false) => {
      if (!activeShift?.id) {
        return showAlert('error', 'يجب فتح وردية أولاً لإتمام البيع');
      }
      if (cart.length === 0) {
        return showAlert('error', 'السلة فارغة، أضف منتجات أولاً');
      }
      if (!Number.isFinite(discountValue) || discountValue < 0) {
        return showAlert('error', 'قيمة الخصم غير صالحة');
      }
      if (discountValue > subtotal) {
        return showAlert('error', 'قيمة الخصم لا يمكن أن تتجاوز الإجمالي الفرعي');
      }

      if (isCreditMode || isPartialMode) {
        if (!trimmedCustomer || trimmedCustomer === 'عميل نقدي') {
          customerInputRef.current?.focus();
          customerInputRef.current?.select();
          return showAlert(
            'error',
            isCreditMode
              ? 'يرجى إدخال اسم العميل لتسجيل الفاتورة الآجلة على حسابه'
              : 'يرجى إدخال اسم العميل لتسجيل المبلغ المتبقي (الآجل) على حسابه'
          );
        }
      }

      let payloadPaidAmount;
      if (isCreditMode) {
        payloadPaidAmount = 0;
      } else if (isPartialMode) {
        const parsed = paidAmount === '' ? NaN : Number(paidAmount);
        if (!Number.isFinite(parsed) || parsed <= 0) {
          return showAlert(
            'error',
            'أدخل المبلغ المسدد الآن (أكبر من صفر)، أو اختر "الأجل" إذا لم يُسدد شيء'
          );
        }
        if (parsed >= finalTotal) {
          return showAlert(
            'error',
            'المبلغ المدفوع يغطي كامل الفاتورة — اختر طريقة الدفع الكاملة بدلاً من "سداد"'
          );
        }
        payloadPaidAmount = Number(parsed.toFixed(2));
      } else if (hasPaidInput) {
        const parsed = Number(paidAmount);
        if (!Number.isFinite(parsed) || parsed < finalTotal) {
          return showAlert(
            'error',
            'المبلغ المدفوع أقل من صافي الفاتورة — استخدم زر "سداد" أو "الأجل"'
          );
        }
        payloadPaidAmount = Number(parsed.toFixed(2));
      } else {
        payloadPaidAmount = finalTotal;
      }

      setSavingAction(shouldPrint ? 'print' : 'save');
      try {
        const payload = {
          shift_id: activeShift.id,
          customer_name: trimmedCustomer || 'عميل نقدي',
          items: cart.map((item) => ({
            product_id: item.id,
            quantity: item.quantity,
          })),
          discount: discountValue,
          payment_method: isPartialMode ? partialMethod : paymentMode,
          is_partial: isPartialMode,
          partial_method: isPartialMode ? partialMethod : undefined,
          paid_amount: payloadPaidAmount,
        };

        const res = await posApi.post('/sales', payload);
        const savedInvoice = res.data.invoice || res.data;

        // إغلاق الفاتورة وإعادة التهيئة لبدء فاتورة جديدة فوراً
        resetAndCloseInvoice();
        fetchProducts();

        if (shouldPrint) {
          printToDefaultPrinter(savedInvoice);
          showAlert(
            'success',
            `تم حفظ الفاتورة (${savedInvoice.invoice_number || savedInvoice.id}) وإرسالها للطباعة المباشرة`
          );
        } else {
          showAlert(
            'success',
            res.data.message ||
              `تم حفظ الفاتورة (${savedInvoice.invoice_number || savedInvoice.id}) وإغلاقها بنجاح`
          );
        }
      } catch (err) {
        console.error('خطأ في حفظ الفاتورة:', err);
        handleApiError(err, 'حدث خطأ أثناء حفظ الفاتورة');
      } finally {
        setSavingAction(null);
      }
    },
    [
      activeShift,
      cart,
      discountValue,
      fetchProducts,
      finalTotal,
      handleApiError,
      hasPaidInput,
      isCreditMode,
      isPartialMode,
      paidAmount,
      partialMethod,
      paymentMode,
      printToDefaultPrinter,
      resetAndCloseInvoice,
      showAlert,
      subtotal,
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

  // --- اختصارات لوحة المفاتيح السريعة (F2 بحث / F8 تعليق / F9 حفظ / F10 طباعة) ---
  useEffect(() => {
    const onKeyDown = (e) => {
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
    closeModalState.isOpen,
    showReturnModal,
    savingAction,
    cart.length,
    handleSaveInvoice,
    handleHoldInvoice,
  ]);

  // --- آخر الفواتير ---
  const openRecentInvoices = async () => {
    setShowInvoicesModal(true);
    setLoadingInvoices(true);
    try {
      const res = await posApi.get('/sales', {
        params: {
          limit: 30,
          ...(activeShift?.id ? { shift_id: activeShift.id } : {}),
        },
      });
      setRecentInvoices(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      handleApiError(err, 'تعذر جلب سجل الفواتير');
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
      const res = await posApi.get(`/sales/${invoiceId}`);
      printToDefaultPrinter(res.data);
      showAlert('success', 'تم إرسال الفاتورة إلى الطابعة الافتراضية');
    } catch (err) {
      handleApiError(err, 'تعذر تحميل تفاصيل الفاتورة للطباعة');
    }
  };

  // --- تصفية المنتجات للعرض ---
  const filteredProducts = products.filter((p) => {
    const stock = getProductStock(p);
    if (stockFilter === 'in_stock' && stock <= 0) return false;
    if (stockFilter === 'low' && !(stock > 0 && stock <= 5)) return false;

    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name?.toLowerCase().includes(q) ||
      (p.barcode && String(p.barcode).toLowerCase().includes(q))
    );
  });

  const inStockCount = products.filter((p) => getProductStock(p) > 0).length;
  const lowStockCount = products.filter((p) => {
    const s = getProductStock(p);
    return s > 0 && s <= 5;
  }).length;

  return (
    <div className="df-pos-root">
      <style>{DAFTRA_POS_STYLES}</style>

      {/* الشريط العلوي بأسلوب دفترة */}
      <header className="df-pos-topbar">
        <div className="df-pos-brand">
          <div className="df-pos-brand-icon">
            <Calculator size={20} />
          </div>
          <div>
            <div className="df-pos-title-row">
              <h1 className="df-pos-title">فاتورة بيع (POS)</h1>
              {activeShift ? (
                <span className="df-pos-badge df-pos-badge-success">
                  <span className="df-pos-badge-dot" />
                  وردية مفتوحة #{activeShift.id}
                </span>
              ) : (
                <span className="df-pos-badge df-pos-badge-danger">
                  <span className="df-pos-badge-dot" />
                  لا توجد وردية مفتوحة
                </span>
              )}
            </div>
            {activeShift ? (
              <div className="df-pos-meta">
                <span className="df-pos-meta-item">
                  <Banknote size={14} color="#0b74de" />
                  الافتتاحي:{' '}
                  <strong className="df-pos-num" style={{ color: '#1b2a4a' }}>
                    {formatMoney(activeShift.opening_cash)} ج.م
                  </strong>
                </span>
                <span className="df-pos-meta-item">
                  <Clock size={14} />
                  {formatDateTime(activeShift.opened_at)}
                </span>
              </div>
            ) : (
              <div className="df-pos-meta">يرجى فتح وردية جديدة لبدء إصدار فواتير البيع</div>
            )}
          </div>
        </div>

        <div className="df-pos-actions">
          <button type="button" onClick={openRecentInvoices} className="df-pos-btn">
            <FileText size={15} />
            الفواتير
          </button>
          <button
            type="button"
            onClick={() => openReturnForInvoice('')}
            className="df-pos-btn df-pos-btn-soft-primary"
          >
            <RotateCcw size={15} />
            مرتجع فاتورة
          </button>
          {activeShift && (
            <>
              <button
                type="button"
                onClick={() => setShowHeldModal(true)}
                className="df-pos-btn df-pos-btn-warning"
              >
                <Pause size={15} />
                المعلقة
                <span className="df-pos-count-pill df-pos-num">{heldInvoices.length}</span>
              </button>
              <button
                type="button"
                onClick={openManualCloseModal}
                className="df-pos-btn df-pos-btn-soft-danger"
              >
                <Lock size={15} />
                إغلاق الوردية
              </button>
            </>
          )}
        </div>
      </header>

      {/* شريط التنبيهات */}
      {message.text && (
        <div
          className={`df-pos-alert ${
            message.type === 'error' ? 'df-pos-alert-error' : 'df-pos-alert-success'
          }`}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            {message.type === 'error' ? <ShieldAlert size={16} /> : <Check size={16} />}
            {message.text}
          </span>
          <button
            type="button"
            className="df-pos-alert-close"
            onClick={() => setMessage({ type: '', text: '' })}
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* المحتوى الرئيسي */}
      {initializing ? (
        <div className="df-pos-panel" style={{ padding: '70px 20px', textAlign: 'center' }}>
          <RefreshCw size={26} color="#0b74de" className="df-pos-spin" />
          <p style={{ marginTop: 10, color: '#64748b', fontWeight: 700 }}>
            جاري التحقق من حالة الوردية وتحميل الأصناف...
          </p>
        </div>
      ) : !activeShift ? (
        /* بطاقة فتح وردية جديدة */
        <div className="df-pos-panel df-pos-center-card">
          <div className="df-pos-panel-header">
            <h2 className="df-pos-panel-title">
              <KeyRound size={17} color="#38bdf8" />
              فتح جلسة / وردية بيع جديدة
            </h2>
          </div>

          <form onSubmit={handleOpenShift} className="df-pos-center-body">
            <div className="df-pos-alert df-pos-alert-info" style={{ margin: 0, alignItems: 'flex-start' }}>
              <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span style={{ fontWeight: 600 }}>
                أدخل عهدة الدرج الافتتاحية (الفكة) لبدء الوردية. لن يسمح النظام بفتح وردية أخرى قبل
                إغلاق هذه الوردية وجردها.
              </span>
            </div>

            <div>
              <label className="df-pos-label">الرصيد النقدي الافتتاحي بالدرج (ج.م)</label>
              <input
                type="number"
                step="any"
                min="0"
                required
                value={openingCashInput}
                onChange={(e) => setOpeningCashInput(e.target.value)}
                className="df-pos-input df-pos-num"
                style={{ fontSize: 16, padding: '10px 12px', fontWeight: 800 }}
              />
            </div>

            <button
              type="submit"
              disabled={openingShiftLoading}
              className="df-pos-btn df-pos-btn-success df-pos-btn-block"
            >
              {openingShiftLoading ? (
                <>
                  <RefreshCw size={16} className="df-pos-spin" />
                  جاري فتح الوردية...
                </>
              ) : (
                <>
                  <Check size={16} />
                  فتح الوردية وبدء البيع
                </>
              )}
            </button>
          </form>
        </div>
      ) : (
        /* شاشة الكاشير الرئيسية */
        <div className="df-pos-grid">
          {/* العمود الأيمن: البحث والأصناف */}
          <section className="df-pos-panel">
            <div className="df-pos-catalog-bar">
              <form onSubmit={handleBarcodeSubmit} className="df-pos-search-form">
                <div className="df-pos-input-wrap">
                  <span className="df-pos-input-icon">
                    <Search size={16} />
                  </span>
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="امسح الباركود أو ابحث باسم الصنف... (F2)"
                    className="df-pos-input df-pos-input-with-icon"
                  />
                </div>
                <button type="submit" className="df-pos-btn df-pos-btn-primary">
                  <Plus size={15} />
                  إضافة
                </button>
                <button
                  type="button"
                  onClick={fetchProducts}
                  title="تحديث المخزون"
                  className="df-pos-btn"
                >
                  <RefreshCw size={15} className={loadingProducts ? 'df-pos-spin' : ''} />
                </button>
              </form>

              <div className="df-pos-filter-row">
                <div className="df-pos-filter-tabs">
                  {[
                    { id: 'all', label: `الكل (${products.length})` },
                    { id: 'in_stock', label: `متوفر (${inStockCount})` },
                    { id: 'low', label: `منخفض المخزون (${lowStockCount})` },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setStockFilter(tab.id)}
                      className={`df-pos-tab ${stockFilter === tab.id ? 'active' : ''}`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="df-pos-view-switch">
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    title="عرض بطاقات"
                    className={`df-pos-view-btn ${viewMode === 'grid' ? 'active' : ''}`}
                  >
                    <LayoutGrid size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('table')}
                    title="عرض جدول"
                    className={`df-pos-view-btn ${viewMode === 'table' ? 'active' : ''}`}
                  >
                    <List size={15} />
                  </button>
                </div>
              </div>
            </div>

            <div className="df-pos-catalog-body">
              {loadingProducts && products.length === 0 ? (
                <div className="df-pos-empty">
                  <RefreshCw size={22} className="df-pos-spin" />
                  <span>جاري تحميل الأصناف...</span>
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="df-pos-empty">
                  <Package size={34} />
                  <strong>لا توجد أصناف مطابقة للبحث</strong>
                </div>
              ) : viewMode === 'grid' ? (
                <div className="df-pos-products-grid">
                  {filteredProducts.map((product) => {
                    const price = getProductPrice(product);
                    const stock = getProductStock(product);
                    const hasDiscount =
                      product.discount_price !== null &&
                      Number(product.discount_price) > 0 &&
                      Number(product.discount_price) < Number(product.sale_price);
                    const stockCls =
                      stock <= 0
                        ? 'df-pos-stock-out'
                        : stock <= 5
                        ? 'df-pos-stock-low'
                        : 'df-pos-stock-ok';

                    return (
                      <button
                        key={product.id}
                        type="button"
                        onClick={() => addToCart(product)}
                        disabled={stock <= 0}
                        className="df-pos-product-card"
                      >
                        <div className="df-pos-product-thumb">
                          {product.image_url ? (
                            <img
                              src={
                                String(product.image_url).startsWith('http')
                                  ? product.image_url
                                  : `${SERVER_URL}${product.image_url}`
                              }
                              alt={product.name}
                              loading="lazy"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                              }}
                            />
                          ) : (
                            <Package size={28} />
                          )}
                          <span className={`df-pos-stock-corner df-pos-num ${stockCls}`}>
                            {stock <= 0 ? 'نفد' : `متاح ${stock}`}
                          </span>
                        </div>

                        <div className="df-pos-product-info">
                          <div className="df-pos-product-name">{product.name}</div>
                          {product.barcode && (
                            <div className="df-pos-product-code">{product.barcode}</div>
                          )}
                        </div>

                        <div className="df-pos-product-footer">
                          <div className="df-pos-num">
                            <span className="df-pos-price">{formatMoney(price)} ج.م</span>
                            {hasDiscount && (
                              <span className="df-pos-old-price">
                                {formatMoney(product.sale_price)}
                              </span>
                            )}
                          </div>
                          <Plus size={14} color="#0b74de" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="df-pos-table-wrap">
                  <table className="df-pos-table">
                    <thead>
                      <tr>
                        <th>الصنف</th>
                        <th className="df-pos-text-center">الباركود</th>
                        <th className="df-pos-text-center">السعر</th>
                        <th className="df-pos-text-center">الرصيد</th>
                        <th className="df-pos-text-center">إجراء</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredProducts.map((product) => {
                        const price = getProductPrice(product);
                        const stock = getProductStock(product);
                        const stockBadge =
                          stock <= 0
                            ? 'df-pos-badge-danger'
                            : stock <= 5
                            ? 'df-pos-badge-warning'
                            : 'df-pos-badge-success';

                        return (
                          <tr key={product.id} className={stock <= 0 ? 'is-out' : ''}>
                            <td>
                              <strong>{product.name}</strong>
                            </td>
                            <td className="df-pos-text-center" style={{ fontFamily: 'monospace', color: '#64748b' }}>
                              {product.barcode || '-'}
                            </td>
                            <td className="df-pos-text-center df-pos-num">
                              <strong style={{ color: '#0b74de' }}>{formatMoney(price)} ج.م</strong>
                            </td>
                            <td className="df-pos-text-center df-pos-num">
                              <span className={`df-pos-badge ${stockBadge}`}>{stock}</span>
                            </td>
                            <td className="df-pos-text-center">
                              <button
                                type="button"
                                disabled={stock <= 0}
                                onClick={() => addToCart(product)}
                                className="df-pos-btn df-pos-btn-primary df-pos-btn-sm"
                              >
                                <Plus size={12} />
                                إضافة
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
          </section>

          {/* العمود الأيسر: الفاتورة الحالية والدفع */}
          <aside className="df-pos-panel df-pos-cart-panel">
            <div className="df-pos-panel-header">
              <h2 className="df-pos-panel-title">
                <ShoppingCart size={16} color="#38bdf8" />
                فاتورة البيع الحالية
                <span
                  className="df-pos-badge df-pos-badge-info df-pos-num"
                  style={{ background: '#0b74de', color: '#fff', borderColor: '#0b74de' }}
                >
                  {totalCartUnits}
                </span>
              </h2>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  style={{
                    background: 'transparent',
                    border: 0,
                    color: '#fca5a5',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    fontSize: 11.5,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <Trash2 size={13} />
                  إفراغ السلة
                </button>
              )}
            </div>

            {/* بيانات العميل */}
            <div className="df-pos-customer-bar">
              <div className="df-pos-input-wrap">
                <span className="df-pos-input-icon">
                  <User size={15} />
                </span>
                <input
                  ref={customerInputRef}
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="اسم العميل (افتراضي: عميل نقدي)"
                  className={`df-pos-input df-pos-input-with-icon ${
                    needsNamedCustomer ? 'is-required' : ''
                  }`}
                />
              </div>
              {needsNamedCustomer && (
                <div className="df-pos-field-hint">
                  <ShieldAlert size={13} />
                  مطلوب إدخال اسم العميل لتسجيل المبلغ الآجل على حسابه
                </div>
              )}
            </div>

            {/* جدول بنود الفاتورة */}
            <div className="df-pos-cart-scroll">
              {cart.length === 0 ? (
                <div className="df-pos-empty">
                  <Receipt size={32} />
                  <span>السلة فارغة — امسح الباركود أو اضغط على صنف لإضافته</span>
                </div>
              ) : (
                <table className="df-pos-table df-pos-table-light">
                  <thead>
                    <tr>
                      <th>الصنف</th>
                      <th className="df-pos-text-center">الكمية</th>
                      <th className="df-pos-text-left">الإجمالي</th>
                      <th style={{ width: 32 }} />
                    </tr>
                  </thead>
                  <tbody>
                    {cart.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <div style={{ fontWeight: 700, color: '#1e293b' }}>{item.name}</div>
                          <div className="df-pos-num" style={{ fontSize: 11, color: '#64748b' }}>
                            {formatMoney(item.price)} ج.م
                          </div>
                        </td>
                        <td className="df-pos-text-center">
                          <div className="df-pos-qty-box">
                            <button
                              type="button"
                              className="df-pos-qty-btn"
                              onClick={() => updateQuantity(item.id, -1)}
                            >
                              <Minus size={12} />
                            </button>
                            <input
                              type="number"
                              step="any"
                              min="0"
                              max={item.stock}
                              className="df-pos-qty-input df-pos-num"
                              value={item.quantity}
                              onChange={(e) => setDirectQuantity(item.id, e.target.value)}
                            />
                            <button
                              type="button"
                              className="df-pos-qty-btn"
                              onClick={() => updateQuantity(item.id, 1)}
                            >
                              <Plus size={12} />
                            </button>
                          </div>
                        </td>
                        <td
                          className="df-pos-text-left df-pos-num"
                          style={{ fontWeight: 800, color: '#0b74de' }}
                        >
                          {formatMoney(item.price * item.quantity)}
                        </td>
                        <td className="df-pos-text-center">
                          <button
                            type="button"
                            className="df-pos-icon-del"
                            onClick={() => removeFromCart(item.id)}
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

            {/* ملخص الحساب وطرق الدفع */}
            <div className="df-pos-checkout-body">
              <div className="df-pos-two-cols">
                <div>
                  <label className="df-pos-label">الخصم (ج.م)</label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value)}
                    placeholder="0.00"
                    className="df-pos-input df-pos-num"
                  />
                </div>
                <div>
                  <label className="df-pos-label">
                    {isPartialMode
                      ? 'المسدد الآن (ج.م)'
                      : isCreditMode
                      ? 'المدفوع (آجل)'
                      : 'المدفوع نقداً'}
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    disabled={!isCashMode && !isPartialMode}
                    value={isCashMode || isPartialMode ? paidAmount : ''}
                    onChange={(e) => setPaidAmount(e.target.value)}
                    placeholder={
                      isCreditMode
                        ? '0.00 (كامل الفاتورة آجل)'
                        : isPartialMode
                        ? 'أدخل الجزء المسدد...'
                        : isCashMode
                        ? formatMoney(finalTotal)
                        : 'مطابق للصافي'
                    }
                    className="df-pos-input df-pos-num"
                  />
                </div>
              </div>

              {/* اختصارات سريعة للنقدي */}
              {isCashMode && finalTotal > 0 && (
                <div className="df-pos-quick-cash">
                  <button
                    type="button"
                    className="df-pos-chip"
                    onClick={() => setPaidAmount(String(finalTotal))}
                  >
                    مطابق
                  </button>
                  {[50, 100, 200, 500].map((val) => (
                    <button
                      key={val}
                      type="button"
                      className="df-pos-chip df-pos-num"
                      onClick={() => setPaidAmount(String(val))}
                    >
                      {val} ج.م
                    </button>
                  ))}
                </div>
              )}

              {/* لوحة السداد الجزئي (عند اختيار زر "سداد") */}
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
                            className="df-pos-chip df-pos-num"
                            onClick={() =>
                              setPaidAmount(String(Number(((finalTotal * pct) / 100).toFixed(2))))
                            }
                          >
                            {pct}%
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="df-pos-label" style={{ color: '#92400e' }}>
                      طريقة استلام الجزء المسدد
                    </label>
                    <div className="df-pos-submethods">
                      {SETTLEMENT_METHODS.map(({ id, label, Icon }) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setPartialMethod(id)}
                          className={`df-pos-submethod-btn ${partialMethod === id ? 'active' : ''}`}
                        >
                          <Icon size={12} />
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* تنبيه عند اختيار البيع بالأجل */}
              {isCreditMode && (
                <div className="df-pos-subbox is-credit">
                  <span style={{ fontSize: 11.5, fontWeight: 800, color: '#b91c1c', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Clock size={14} />
                    فاتورة آجلة بالكامل — لن يُضاف أي مبلغ للدرج الآن
                  </span>
                </div>
              )}

              {/* أزرار طرق الدفع الستة (بما فيها الأجل وسداد) */}
              <div>
                <label className="df-pos-label">طريقة الدفع</label>
                <div className="df-pos-pay-grid">
                  {PAYMENT_MODES.map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setPaymentMode(id);
                        setPaidAmount('');
                        if (id !== 'partial') setPartialMethod('cash');
                      }}
                      className={`df-pos-pay-btn ${
                        id === 'credit' ? 'is-credit' : id === 'partial' ? 'is-partial' : ''
                      } ${paymentMode === id ? 'active' : ''}`}
                    >
                      <Icon size={15} />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* صندوق الإجماليات */}
              <div className="df-pos-totals-box df-pos-num">
                <div className="df-pos-total-row">
                  <span>الإجمالي الفرعي</span>
                  <strong>{formatMoney(subtotal)} ج.م</strong>
                </div>
                {discountValue > 0 && (
                  <div className="df-pos-total-row" style={{ color: '#b45309' }}>
                    <span>الخصم</span>
                    <strong>- {formatMoney(discountValue)} ج.م</strong>
                  </div>
                )}
                <div className="df-pos-total-row df-pos-net-row">
                  <span>الصافي المطلوب</span>
                  <span className="df-pos-net-val">{formatMoney(finalTotal)} ج.م</span>
                </div>
                {isPartialMode && (
                  <>
                    <div className="df-pos-total-row" style={{ color: '#15803d', fontWeight: 700 }}>
                      <span>المسدد الآن ({PAYMENT_LABELS[partialMethod]})</span>
                      <span>{formatMoney(Number.isFinite(partialPaidNumeric) ? partialPaidNumeric : 0)} ج.م</span>
                    </div>
                    <div className="df-pos-total-row df-pos-due-row">
                      <span>المتبقي (آجل على العميل)</span>
                      <span>{formatMoney(partialRemaining)} ج.م</span>
                    </div>
                  </>
                )}
                {isCreditMode && (
                  <div className="df-pos-total-row df-pos-due-row">
                    <span>المتبقي (آجل على العميل)</span>
                    <span>{formatMoney(finalTotal)} ج.م</span>
                  </div>
                )}
                {hasPaidInput && Number(paidAmount) >= finalTotal && (
                  <div className="df-pos-total-row df-pos-change-row">
                    <span>الباقي للعميل</span>
                    <span>{formatMoney(changeDue)} ج.م</span>
                  </div>
                )}
              </div>

              {/* أزرار الحفظ والإغلاق / الطباعة المباشرة */}
              <div className="df-pos-submit-grid">
                <button
                  type="button"
                  onClick={handleHoldInvoice}
                  disabled={Boolean(savingAction)}
                  className="df-pos-btn df-pos-btn-warning"
                >
                  <Pause size={15} />
                  تعليق
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveInvoice(false)}
                  disabled={Boolean(savingAction) || cart.length === 0}
                  className="df-pos-btn df-pos-btn-success df-pos-action-lg"
                  title="حفظ الفاتورة وإغلاقها (F9)"
                >
                  {savingAction === 'save' ? (
                    <>
                      <RefreshCw size={15} className="df-pos-spin" />
                      جاري الحفظ...
                    </>
                  ) : (
                    <>
                      <Save size={15} />
                      حفظ
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveInvoice(true)}
                  disabled={Boolean(savingAction) || cart.length === 0}
                  className="df-pos-btn df-pos-btn-primary df-pos-action-lg"
                  title="حفظ الفاتورة وإرسالها مباشرة إلى الطابعة الافتراضية (F10)"
                >
                  {savingAction === 'print' ? (
                    <>
                      <RefreshCw size={15} className="df-pos-spin" />
                      جاري الطباعة...
                    </>
                  ) : (
                    <>
                      <Printer size={15} />
                      طباعة
                    </>
                  )}
                </button>
              </div>
              <div className="df-pos-shortcut-hint">
                اختصارات: F2 البحث • F8 تعليق • F9 حفظ وإغلاق • F10 حفظ وطباعة مباشرة
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* نافذة إغلاق الوردية (إجبارية عند خطأ 409 أو عادية) */}
      {closeModalState.isOpen && closeModalState.shift && (
        <div className="df-pos-overlay">
          <div className="df-pos-modal">
            <div className="df-pos-panel-header">
              <h3 className="df-pos-panel-title">
                <Lock size={16} color={closeModalState.isForced ? '#fbbf24' : '#f87171'} />
                {closeModalState.isForced
                  ? 'توجد وردية مفتوحة بالفعل'
                  : 'إغلاق الوردية وجرد الدرج'}
              </h3>
              {!closeModalState.isForced && (
                <button
                  type="button"
                  className="df-pos-modal-close"
                  onClick={() =>
                    setCloseModalState({ isOpen: false, shift: null, isForced: false })
                  }
                >
                  <X size={17} />
                </button>
              )}
            </div>

            <div className="df-pos-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="df-pos-info-box">
                <div className="df-pos-total-row">
                  <span>رقم الوردية:</span>
                  <strong>#{closeModalState.shift.id}</strong>
                </div>
                <div className="df-pos-total-row">
                  <span>الرصيد الافتتاحي:</span>
                  <strong className="df-pos-num" style={{ color: '#0b74de' }}>
                    {formatMoney(closeModalState.shift.opening_cash)} ج.م
                  </strong>
                </div>
                <div className="df-pos-total-row">
                  <span>تاريخ الفتح:</span>
                  <span>{formatDateTime(closeModalState.shift.opened_at)}</span>
                </div>
              </div>

              {heldInvoices.length > 0 && (
                <div className="df-pos-alert df-pos-alert-warning" style={{ margin: 0 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <ShieldAlert size={15} />
                    لديك {heldInvoices.length} فواتير معلقة لم تُستكمل بعد.
                  </span>
                </div>
              )}

              {cart.length > 0 && !closeModalState.isForced && (
                <div className="df-pos-alert df-pos-alert-warning" style={{ margin: 0 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <ShieldAlert size={15} />
                    توجد أصناف في السلة؛ يُفضل حفظها أو تعليقها قبل الإغلاق.
                  </span>
                </div>
              )}

              <form onSubmit={handleCloseShiftSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div>
                  <label className="df-pos-label">النقدية الفعلية في الدرج (ج.م)</label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    required
                    value={actualCash}
                    onChange={(e) => setActualCash(e.target.value)}
                    placeholder="أدخل المبلغ الفعلي بعد عد الدرج..."
                    className="df-pos-input df-pos-num"
                    style={{ fontSize: 15, fontWeight: 800 }}
                  />
                </div>

                <div>
                  <label className="df-pos-label">ملاحظات الإغلاق (اختياري)</label>
                  <input
                    type="text"
                    value={closeNotes}
                    onChange={(e) => setCloseNotes(e.target.value)}
                    placeholder="سبب العجز أو الزيادة إن وجد..."
                    className="df-pos-input"
                  />
                </div>

                <button
                  type="submit"
                  disabled={closingShift}
                  className="df-pos-btn df-pos-btn-danger df-pos-btn-block"
                >
                  {closingShift ? 'جاري الإغلاق والحساب...' : 'إغلاق الوردية وجرد الدرج'}
                </button>

                {closeModalState.isForced ? (
                  <button
                    type="button"
                    onClick={handleResumePendingShift}
                    className="df-pos-btn df-pos-btn-success df-pos-btn-block"
                  >
                    استكمال العمل على الوردية المفتوحة
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      setCloseModalState({ isOpen: false, shift: null, isForced: false })
                    }
                    className="df-pos-btn df-pos-btn-block"
                  >
                    إلغاء والعودة للكاشير
                  </button>
                )}
              </form>
            </div>
          </div>
        </div>
      )}

      {/* نافذة تقرير إغلاق الوردية */}
      {closeSummary && (
        <div className="df-pos-overlay">
          <div className="df-pos-modal">
            <div className="df-pos-panel-header">
              <h3 className="df-pos-panel-title">
                <FileText size={16} color="#38bdf8" />
                ملخص إغلاق الوردية
              </h3>
            </div>
            <div className="df-pos-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ border: '1px solid #dce3ec', borderRadius: 6, overflow: 'hidden' }}>
                <table className="df-pos-summary-table df-pos-num">
                  <tbody>
                    <tr>
                      <td>الرصيد الافتتاحي</td>
                      <td>{formatMoney(closeSummary.opening_cash)} ج.م</td>
                    </tr>
                    <tr>
                      <td>مبيعات نقدية (محصَّلة)</td>
                      <td style={{ color: '#15803d' }}>{formatMoney(closeSummary.cash_sales)} ج.م</td>
                    </tr>
                    <tr>
                      <td style={{ color: '#b91c1c' }}>مرتجعات نقدية</td>
                      <td style={{ color: '#b91c1c' }}>- {formatMoney(closeSummary.cash_returns)} ج.م</td>
                    </tr>
                    <tr>
                      <td><strong>النقدية المتوقعة بالدرج</strong></td>
                      <td><strong>{formatMoney(closeSummary.expected_cash)} ج.م</strong></td>
                    </tr>
                    <tr>
                      <td><strong>النقدية الفعلية المدخلة</strong></td>
                      <td style={{ color: '#0b74de' }}><strong>{formatMoney(closeSummary.actual_cash)} ج.م</strong></td>
                    </tr>
                    <tr>
                      <td><strong>الفرق (عجز / زيادة)</strong></td>
                      <td
                        style={{
                          fontSize: 14,
                          color:
                            Number(closeSummary.difference) < 0
                              ? '#dc2626'
                              : Number(closeSummary.difference) > 0
                              ? '#0b74de'
                              : '#16a34a',
                        }}
                      >
                        {formatMoney(closeSummary.difference)} ج.م
                      </td>
                    </tr>
                    <tr>
                      <td>فيزا (محصَّل)</td>
                      <td>{formatMoney(closeSummary.visa_sales)} ج.م</td>
                    </tr>
                    <tr>
                      <td>إنستاباي (محصَّل)</td>
                      <td>{formatMoney(closeSummary.instapay_sales)} ج.م</td>
                    </tr>
                    <tr>
                      <td>محفظة إلكترونية (محصَّل)</td>
                      <td>{formatMoney(closeSummary.wallet_sales)} ج.م</td>
                    </tr>
                    <tr>
                      <td style={{ color: '#b45309' }}>آجل / متبقي على العملاء</td>
                      <td style={{ color: '#b45309' }}>{formatMoney(closeSummary.credit_sales)} ج.م</td>
                    </tr>
                    <tr className="df-pos-summary-total">
                      <td>إجمالي المبيعات ({closeSummary.invoice_count ?? 0} فاتورة)</td>
                      <td>{formatMoney(closeSummary.total_sales)} ج.م</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <button
                type="button"
                onClick={() => setCloseSummary(null)}
                className="df-pos-btn df-pos-btn-primary df-pos-btn-block"
              >
                إغلاق التقرير وبدء وردية جديدة
              </button>
            </div>
          </div>
        </div>
      )}

      {/* نافذة الفواتير المعلقة */}
      {showHeldModal && (
        <div className="df-pos-overlay">
          <div className="df-pos-modal">
            <div className="df-pos-panel-header">
              <h3 className="df-pos-panel-title">
                <Pause size={16} color="#fbbf24" />
                الفواتير المعلقة ({heldInvoices.length})
              </h3>
              <button
                type="button"
                className="df-pos-modal-close"
                onClick={() => setShowHeldModal(false)}
              >
                <X size={17} />
              </button>
            </div>
            <div className="df-pos-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {heldInvoices.length === 0 ? (
                <div className="df-pos-empty">لا توجد فواتير معلقة حالياً.</div>
              ) : (
                heldInvoices.map((inv) => (
                  <div key={inv.id} className="df-pos-held-item">
                    <div>
                      <div className="df-pos-num" style={{ fontWeight: 800, color: '#0b74de' }}>
                        {formatMoney(inv.total)} ج.م
                      </div>
                      <div style={{ fontSize: 11, color: '#64748b' }}>
                        {inv.customerName} | {inv.time} ({inv.items.length} أصناف)
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => restoreHeldInvoice(inv)}
                        className="df-pos-btn df-pos-btn-success df-pos-btn-sm"
                      >
                        استرجاع
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteHeldInvoice(inv.id)}
                        className="df-pos-btn df-pos-btn-soft-danger df-pos-btn-sm"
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
      )}

      {/* نافذة آخر الفواتير */}
      {showInvoicesModal && (
        <div className="df-pos-overlay">
          <div className="df-pos-modal df-pos-modal-lg">
            <div className="df-pos-panel-header">
              <h3 className="df-pos-panel-title">
                <FileText size={16} color="#38bdf8" />
                {activeShift ? `فواتير الوردية الحالية #${activeShift.id}` : 'أحدث الفواتير'}
              </h3>
              <button
                type="button"
                className="df-pos-modal-close"
                onClick={() => setShowInvoicesModal(false)}
              >
                <X size={17} />
              </button>
            </div>
            <div className="df-pos-modal-body">
              {loadingInvoices ? (
                <div className="df-pos-empty">
                  <RefreshCw size={20} className="df-pos-spin" />
                  <span>جاري تحميل الفواتير...</span>
                </div>
              ) : recentInvoices.length === 0 ? (
                <div className="df-pos-empty">لا توجد فواتير مسجلة بعد.</div>
              ) : (
                <div className="df-pos-table-wrap">
                  <table className="df-pos-table df-pos-table-light">
                    <thead>
                      <tr>
                        <th>رقم الفاتورة</th>
                        <th>العميل</th>
                        <th className="df-pos-text-center">السداد</th>
                        <th className="df-pos-text-center">الحالة</th>
                        <th className="df-pos-text-center">الإجمالي</th>
                        <th className="df-pos-text-center">المتبقي</th>
                        <th className="df-pos-text-center">إجراء</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentInvoices.map((inv) => {
                        const statusInfo = INVOICE_STATUS_META[inv.status] || {
                          text: inv.status,
                          cls: 'df-pos-badge-muted',
                        };
                        const payStatusKey =
                          inv.payment_status ||
                          (String(inv.payment_method).toLowerCase() === 'credit'
                            ? 'UNPAID'
                            : Number(inv.remaining_amount || 0) > 0
                            ? 'PARTIAL'
                            : 'PAID');
                        const payStatusInfo =
                          PAYMENT_STATUS_META[payStatusKey] || PAYMENT_STATUS_META.PAID;
                        const rem = Number(inv.remaining_amount || 0);

                        return (
                          <tr key={inv.id}>
                            <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>
                              <div>{inv.invoice_number || `#${inv.id}`}</div>
                              <div style={{ fontFamily: 'inherit', fontSize: 10.5, color: '#94a3b8' }}>
                                {formatDateTime(inv.created_at)}
                              </div>
                            </td>
                            <td>{inv.customer_name || 'عميل نقدي'}</td>
                            <td className="df-pos-text-center">
                              <span className={`df-pos-badge ${payStatusInfo.cls}`}>
                                {payStatusInfo.text}
                              </span>
                              <div style={{ fontSize: 10.5, color: '#64748b', marginTop: 2 }}>
                                {PAYMENT_LABELS[String(inv.payment_method).toLowerCase()] ||
                                  inv.payment_method}
                              </div>
                            </td>
                            <td className="df-pos-text-center">
                              <span className={`df-pos-badge ${statusInfo.cls}`}>
                                {statusInfo.text}
                              </span>
                            </td>
                            <td className="df-pos-text-center df-pos-num">
                              <strong style={{ color: '#0b74de' }}>
                                {formatMoney(inv.total_amount ?? inv.total)} ج.م
                              </strong>
                            </td>
                            <td className="df-pos-text-center df-pos-num">
                              {rem > 0 ? (
                                <strong style={{ color: '#dc2626' }}>{formatMoney(rem)} ج.م</strong>
                              ) : (
                                <span style={{ color: '#94a3b8' }}>—</span>
                              )}
                            </td>
                            <td className="df-pos-text-center">
                              <div style={{ display: 'inline-flex', gap: 5 }}>
                                <button
                                  type="button"
                                  onClick={() => handleReprintFromList(inv.id)}
                                  className="df-pos-btn df-pos-btn-sm"
                                  title="طباعة مباشرة على الطابعة الافتراضية"
                                >
                                  <Printer size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openReturnForInvoice(inv.invoice_number || inv.id)}
                                  className="df-pos-btn df-pos-btn-soft-primary df-pos-btn-sm"
                                >
                                  <RotateCcw size={12} />
                                  مرتجع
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
      )}

      {/* مكون المرتجع الجزئي والكلي */}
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
};

export default PosPage;
