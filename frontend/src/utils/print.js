/**
 * مركز الطباعة الموحد للنظام (إيصال حراري 80mm وفواتير A4)
 * المسار المقترح: frontend/src/utils/print.js
 *
 * عند ربط الطابعة الافتراضية عبر خدمة أو API خاص في المستقبل،
 * يكفي تعديل كائن DEFAULT_PRINTER_CONFIG هنا فقط دون لمس أي صفحة أخرى.
 */

import { api } from '../api/client';
import {
  PAYMENT_LABELS,
  escapeHtml,
  formatDateOnly,
  formatDateTime,
  formatMoney,
  formatQty,
  resolveAssetUrl,
} from './format';

/** إعدادات الطابعة الافتراضية للنظام */
export const DEFAULT_PRINTER_CONFIG = {
  // القيم المتاحة: 'browser_default' (حالي) | 'backend_api' (عند برمجة خادم الطباعة لاحقاً)
  mode: 'browser_default',
  printerName: 'DEFAULT',
  apiEndpoint: null, // مثال مستقبلي: '/pos/print'
};

/** مهلة تنظيف الـ iframe المخفي بعد إطلاق الطباعة */
const IFRAME_PRINT_DELAY_MS = 150;
const IFRAME_CLEANUP_AFTER_PRINT_MS = 1200;
const IFRAME_FALLBACK_CLEANUP_MS = 6000;

/** بيانات افتراضية تُستخدم فقط إذا لم تُمرَّر بيانات الشركة من /api/company */
const FALLBACK_COMPANY = {
  company_name: 'هيلثي دمنهور',
  currency: 'ج.م',
  receipt_footer: 'شكراً لتسوقكم معنا',
};

/**
 * تحديد نص حالة السداد للطباعة
 */
const getPaymentStatusLabel = (invoice) => {
  const payMethod = String(invoice.payment_method || '').toLowerCase();
  const status =
    invoice.payment_status ||
    (payMethod === 'credit'
      ? 'UNPAID'
      : Number(invoice.remaining_amount || 0) > 0
      ? 'PARTIAL'
      : 'PAID');

  if (status === 'UNPAID') return 'آجل (غير مسددة)';
  if (status === 'PARTIAL') return 'سداد جزئي';
  return 'مدفوعة بالكامل';
};

/**
 * طباعة أي كود HTML مباشرة عبر iframe مخفي (بدون نوافذ منبثقة توقف الكاشير)
 */
export function printHtmlSilently(html) {
  return new Promise((resolve, reject) => {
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

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, IFRAME_CLEANUP_AFTER_PRINT_MS);
    };

    const doc = iframe.contentWindow?.document;
    if (!doc) {
      cleanup();
      reject(new Error('تعذر تجهيز الطباعة المباشرة على الطابعة الافتراضية'));
      return;
    }

    doc.open();
    doc.write(html);
    doc.close();

    setTimeout(() => {
      try {
        const win = iframe.contentWindow;
        if (!win) {
          cleanup();
          reject(new Error('تعذر الوصول إلى نافذة الطباعة'));
          return;
        }
        win.addEventListener('afterprint', cleanup, { once: true });
        win.focus();
        win.print();
        // تنظيف احتياطي في حال لم يُطلق المتصفح حدث afterprint
        setTimeout(cleanup, IFRAME_FALLBACK_CLEANUP_MS);
        resolve();
      } catch (err) {
        cleanup();
        reject(err);
      }
    }, IFRAME_PRINT_DELAY_MS);
  });
}

/**
 * بناء كود HTML لإيصال حراري مقاس 80mm موحّد لفواتير البيع والشراء
 * options.kind: 'sale' (افتراضي) | 'purchase'
 */
export function buildThermalReceiptHtml(doc, companyInfo = null, options = {}) {
  const kind = options.kind === 'purchase' ? 'purchase' : 'sale';
  const isPurchase = kind === 'purchase';

  const company = { ...FALLBACK_COMPANY, ...(companyInfo || {}) };
  const currency = company.currency || 'ج.م';
  const payMethod = String(doc.payment_method || 'cash').toLowerCase();
  const payStatusText = getPaymentStatusLabel(doc);

  const items = Array.isArray(doc.items) ? doc.items : [];
  const itemsCount = items.length;
  const totalUnits = Number(
    items.reduce((sum, item) => sum + Number(item.quantity || 0), 0).toFixed(3)
  );

  const subtotal = Number(doc.subtotal ?? doc.total_amount ?? doc.total ?? 0);
  const discount = Number(doc.discount ?? doc.discount_amount ?? 0);
  const deliveryFee = isPurchase ? 0 : Number(doc.delivery_fee || 0);
  const extraChargeAmount = Number(doc.extra_charge_amount || 0);
  const extraChargeName = String(doc.extra_charge_name || 'إضافة').trim() || 'إضافة';
  const netTotal = Number(doc.total_amount ?? doc.total ?? subtotal);
  const paidAmount = Number(doc.paid_amount ?? (payMethod === 'credit' ? 0 : netTotal));
  const remaining = Number(doc.remaining_amount ?? Math.max(0, netTotal - paidAmount));
  const change = isPurchase ? 0 : Number(doc.change_amount || 0);

  const logoUrl = company.logo_url ? resolveAssetUrl(company.logo_url) : '';
  const phones = [company.phone, company.secondary_phone].filter(Boolean).join(' - ');
  const fullAddress = [company.address, company.city].filter(Boolean).join(' - ');

  const titleText = isPurchase ? 'فاتورة شراء' : 'فاتورة مبيعات';
  const partyLabel = isPurchase ? 'المورد' : 'العميل';
  const partyName = isPurchase
    ? doc.supplier_name || 'مورد نقدي'
    : doc.customer_name || 'عميل نقدي';
  const priceHeader = isPurchase ? 'التكلفة' : 'السعر';

  const rowsHtml = items
    .map((item) => {
      const name = item.product_name || item.name || '';
      const unitPrice = item.unit_price ?? item.unit_cost ?? item.price ?? 0;
      const lineTotal = item.subtotal ?? Number(unitPrice) * Number(item.quantity || 0);
      return `
        <tr>
          <td style="text-align:right;padding:4px 0;">${escapeHtml(name)}</td>
          <td style="text-align:center;">${escapeHtml(formatQty(item.quantity))}</td>
          <td style="text-align:center;">${formatMoney(unitPrice)}</td>
          <td style="text-align:left;font-weight:bold;">${formatMoney(lineTotal)}</td>
        </tr>`;
    })
    .join('');

  return `<!doctype html>
<html dir="rtl" lang="ar">
  <head>
    <meta charset="utf-8" />
    <title>إيصال ${escapeHtml(doc.invoice_number || doc.id || '')}</title>
    <style>
      @page { size: 80mm auto; margin: 2mm; }
      body { font-family: 'Cairo', Arial, sans-serif; width: 74mm; margin: 0 auto; padding: 6px; font-size: 12px; color: #000; }
      .logo { display: block; max-height: 52px; max-width: 130px; margin: 0 auto 4px; object-fit: contain; }
      h2 { text-align: center; margin: 0 0 3px; font-size: 17px; }
      p { margin: 2px 0; }
      .center { text-align: center; }
      .small { font-size: 10.5px; }
      .line { border-top: 1px dashed #333; margin: 7px 0; }
      table { width: 100%; border-collapse: collapse; font-size: 11px; }
      th { border-bottom: 1.5px solid #000; padding: 4px 0; }
      .row { display: flex; justify-content: space-between; margin: 3px 0; }
      .net { font-size: 14px; font-weight: bold; border-top: 1px solid #000; padding-top: 4px; margin-top: 4px; }
      .due { font-size: 13px; font-weight: bold; border: 1px solid #000; padding: 3px 5px; margin-top: 5px; }
    </style>
  </head>
  <body>
    ${logoUrl ? `<img class="logo" src="${escapeHtml(logoUrl)}" alt="" />` : ''}
    <h2>${escapeHtml(company.company_name)}</h2>
    ${fullAddress ? `<p class="center small">${escapeHtml(fullAddress)}</p>` : ''}
    ${phones ? `<p class="center small" dir="ltr">${escapeHtml(phones)}</p>` : ''}
    ${company.tax_number ? `<p class="center small">الرقم الضريبي: ${escapeHtml(company.tax_number)}</p>` : ''}
    ${company.receipt_header ? `<p class="center small">${escapeHtml(company.receipt_header)}</p>` : ''}
    <div class="line"></div>
    <p class="center">${escapeHtml(titleText)}: <strong>${escapeHtml(doc.invoice_number || doc.id || '')}</strong></p>
    <p class="center small">${escapeHtml(formatDateTime(doc.created_at || new Date().toISOString()))}</p>
    <div class="line"></div>
    <p>${escapeHtml(partyLabel)}: <strong>${escapeHtml(partyName)}</strong></p>
    <p>طريقة الدفع: <strong>${escapeHtml(PAYMENT_LABELS[payMethod] || doc.payment_method || 'نقدي')}</strong> — (${escapeHtml(payStatusText)})</p>
    <div class="line"></div>
    <table>
      <thead>
        <tr>
          <th style="text-align:right;">الصنف</th>
          <th>الكمية</th>
          <th>${escapeHtml(priceHeader)}</th>
          <th style="text-align:left;">الإجمالي</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div class="line"></div>
    <div class="row"><span>عدد الأصناف:</span><span>${itemsCount} صنف (${formatQty(totalUnits)} وحدة)</span></div>
    <div class="row"><span>الإجمالي الفرعي:</span><span>${formatMoney(subtotal, currency)}</span></div>
    ${discount > 0 ? `<div class="row"><span>الخصم:</span><span>${formatMoney(discount, currency)}</span></div>` : ''}
    ${deliveryFee > 0 ? `<div class="row"><span>مصاريف التوصيل:</span><span>${formatMoney(deliveryFee, currency)}</span></div>` : ''}
    ${extraChargeAmount > 0 ? `<div class="row"><span>${escapeHtml(extraChargeName)}:</span><span>${formatMoney(extraChargeAmount, currency)}</span></div>` : ''}
    <div class="row net"><span>الصافي:</span><span>${formatMoney(netTotal, currency)}</span></div>
    <div class="row"><span>المسدد:</span><span>${formatMoney(paidAmount, currency)}</span></div>
    ${remaining > 0 ? `<div class="row due"><span>المتبقي (آجل):</span><span>${formatMoney(remaining, currency)}</span></div>` : ''}
    ${change > 0 ? `<div class="row"><span>الباقي:</span><span>${formatMoney(change, currency)}</span></div>` : ''}
    ${doc.notes ? `<div class="line"></div><p class="small">ملاحظات: ${escapeHtml(doc.notes)}</p>` : ''}
    <div class="line"></div>
    ${company.payment_notes ? `<p class="center small">${escapeHtml(company.payment_notes)}</p>` : ''}
    ${company.receipt_footer ? `<p class="center" style="margin-top:6px;">${escapeHtml(company.receipt_footer)}</p>` : ''}
  </body>
</html>`;
}

/**
 * طباعة فاتورة بيع على الطابعة الافتراضية مباشرة
 * - إذا كان mode = 'backend_api' تُرسل للخادم أولاً
 * - وإذا لم ينجح أو كان الوضع 'browser_default' تُطبع فوراً عبر iframe مخفي
 */
export async function printSaleReceipt(invoice, companyInfo = null) {
  if (!invoice) return;

  if (DEFAULT_PRINTER_CONFIG.mode === 'backend_api' && DEFAULT_PRINTER_CONFIG.apiEndpoint) {
    try {
      await api.post(DEFAULT_PRINTER_CONFIG.apiEndpoint, {
        invoice,
        company: companyInfo,
        printer: DEFAULT_PRINTER_CONFIG.printerName,
      });
      return;
    } catch (err) {
      console.error('DEFAULT PRINTER API ERROR:', err);
      // نكمل بالطباعة الاحتياطية عبر المتصفح حتى لا يتوقف الكاشير
    }
  }

  const html = buildThermalReceiptHtml(invoice, companyInfo);
  await printHtmlSilently(html);
}

/**
 * بناء كود HTML لفاتورة شراء وتوريد مخزون (A4)
 */
export function buildPurchaseInvoiceHtml(invoice, items = [], companyInfo = null) {
  const company = { ...FALLBACK_COMPANY, ...(companyInfo || {}) };
  const currency = company.currency || 'ج.م';

  const rowsHtml = items
    .map((item) => {
      const name = item.product_name || `#${item.product_id}`;
      const expiry = item.expiry_date ? formatDateOnly(item.expiry_date) : 'بدون';
      return `
        <tr>
          <td>${escapeHtml(name)}</td>
          <td style="text-align:center;">${escapeHtml(formatQty(item.quantity))} ${escapeHtml(item.unit || '')}</td>
          <td style="text-align:center;">${formatMoney(item.unit_cost)}</td>
          <td style="text-align:center;">${escapeHtml(expiry)}</td>
          <td style="text-align:left;font-weight:bold;">${formatMoney(item.subtotal)}</td>
        </tr>`;
    })
    .join('');

  return `<!doctype html>
<html dir="rtl" lang="ar">
  <head>
    <meta charset="utf-8" />
    <title>فاتورة شراء ${escapeHtml(invoice.invoice_number)}</title>
    <style>
      body { font-family: 'Cairo', Arial, sans-serif; padding: 24px; color: #1e293b; font-size: 13px; }
      h2 { margin: 0 0 4px; color: #1b2a4a; }
      .sub { margin: 0; color: #64748b; }
      .meta { display: flex; flex-wrap: wrap; gap: 18px; margin: 14px 0; padding: 10px 14px; background: #f8fafc; border: 1px solid #dce3ec; border-radius: 6px; }
      table { width: 100%; border-collapse: collapse; margin-top: 12px; }
      th { background: #1b2a4a; color: #fff; padding: 8px 10px; text-align: right; }
      td { border-bottom: 1px solid #e2e8f0; padding: 8px 10px; }
      .total { margin-top: 16px; text-align: left; font-size: 16px; font-weight: bold; color: #0b74de; }
    </style>
  </head>
  <body>
    <h2>فاتورة شراء وتوريد مخزون</h2>
    <p class="sub">${escapeHtml(company.company_name)}</p>
    <div class="meta">
      <div><strong>رقم الفاتورة:</strong> ${escapeHtml(invoice.invoice_number)}</div>
      <div><strong>التاريخ:</strong> ${escapeHtml(formatDateTime(invoice.created_at))}</div>
      <div><strong>المورد:</strong> ${escapeHtml(invoice.supplier_name || 'مورد نقدي')}</div>
      <div><strong>المستخدم:</strong> ${escapeHtml(invoice.created_by || '—')}</div>
      ${invoice.notes ? `<div><strong>ملاحظات:</strong> ${escapeHtml(invoice.notes)}</div>` : ''}
    </div>
    <table>
      <thead>
        <tr>
          <th>الصنف</th>
          <th style="text-align:center;">الكمية</th>
          <th style="text-align:center;">سعر الشراء</th>
          <th style="text-align:center;">تاريخ الصلاحية</th>
          <th style="text-align:left;">الإجمالي</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div class="total">إجمالي الفاتورة: ${formatMoney(invoice.total_amount, currency)}</div>
  </body>
</html>`;
}

/**
 * طباعة فاتورة شراء مباشرة عبر الطابعة الافتراضية
 */
/**
 * طباعة فاتورة شراء بنفس تصميم الإيصال الحراري (افتراضي)، أو A4 عند تمرير { format: 'a4' }
 */
export async function printPurchaseInvoice(invoice, items = [], companyInfo = null, options = {}) {
  if (!invoice) return;
  const docWithItems = { ...invoice, items };
  const html =
    options.format === 'a4'
      ? buildPurchaseInvoiceHtml(invoice, items, companyInfo)
      : buildThermalReceiptHtml(docWithItems, companyInfo, { kind: 'purchase' });
  await printHtmlSilently(html);
}
