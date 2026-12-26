import { api } from '../api/client';

const COMPANY_CACHE_KEY = 'erp_company_name_cache';
const DEFAULT_COMPANY_NAME = 'هيلثي دمنهور';

let cachedCompanyName = null;

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const formatNowDate = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`;
};

const formatNowTime = () =>
  new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

const formatPeriodBoundary = (value, fallbackText, isEnd = false) => {
  if (!value) return fallbackText;
  const str = String(value).trim();
  if (str.includes('T') || str.includes(' ')) {
    const dt = new Date(str);
    if (!Number.isNaN(dt.getTime())) {
      const pad = (n) => String(n).padStart(2, '0');
      const datePart = `${pad(dt.getDate())}-${pad(dt.getMonth() + 1)}-${dt.getFullYear()}`;
      const timePart = dt.toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
      return `${datePart} ${timePart}`;
    }
  }
  return `${str} ${isEnd ? '11:59 PM' : '12:00 AM'}`;
};

export async function fetchCompanyNameFromDb({ forceRefresh = false } = {}) {
  if (!forceRefresh && cachedCompanyName) return cachedCompanyName;

  if (!forceRefresh) {
    try {
      const saved = localStorage.getItem(COMPANY_CACHE_KEY);
      if (saved && saved.trim()) {
        cachedCompanyName = saved.trim();
        return cachedCompanyName;
      }
    } catch {
      // تجاهل أخطاء التخزين المحلي
    }
  }

  const candidateEndpoints = ['/settings/company', '/company', '/settings'];
  for (const endpoint of candidateEndpoints) {
    try {
      const data = await api.get(endpoint);
      const resolved =
        data?.company_name ||
        data?.companyName ||
        data?.name ||
        data?.company?.name ||
        data?.settings?.company_name ||
        '';
      if (typeof resolved === 'string' && resolved.trim()) {
        cachedCompanyName = resolved.trim();
        try {
          localStorage.setItem(COMPANY_CACHE_KEY, cachedCompanyName);
        } catch {
          // تجاهل أخطاء التخزين المحلي
        }
        return cachedCompanyName;
      }
    } catch {
      // جرّب المسار التالي
    }
  }

  return DEFAULT_COMPANY_NAME;
}

const triggerPrintInIframe = (html) => {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    return false;
  }

  doc.open();
  doc.write(html);
  doc.close();

  const cleanup = () => {
    setTimeout(() => iframe.remove(), 1000);
  };

  iframe.contentWindow.onafterprint = cleanup;
  setTimeout(() => {
    iframe.contentWindow.focus();
    iframe.contentWindow.print();
    cleanup();
  }, 200);

  return true;
};

export function printFormalReport({
  systemName = 'النظام المحاسبي',
  companyName = DEFAULT_COMPANY_NAME,
  fiscalYear = String(new Date().getFullYear()),
  branchName = 'الفرع الرئيسي',
  showBranch = false,
  reportTitle = 'تقرير',
  metaItems = [],
  fromDate = '',
  toDate = '',
  currencyLabel = 'عملة محلية',
  columns = [],
  rows = [],
  openingRow = null,
  totals = null,
  notes = '',
}) {
  const win = window.open('', '_blank', 'width=1200,height=840');

  const metaHtml = metaItems
    .filter((item) => item && item.label)
    .map(
      (item) => `
        <span class="meta-item">
          <span class="meta-label">${escapeHtml(item.label)}:</span>
          <strong class="meta-value">${escapeHtml(item.value ?? '—')}</strong>
        </span>
      `
    )
    .join('');

  const headersHtml = columns
    .map(
      (col) => `
        <th class="${col.align === 'left' ? 'num' : col.align === 'center' ? 'center' : ''}"
            style="${col.width ? `width:${escapeHtml(col.width)};` : ''}">
          ${escapeHtml(col.label)}
        </th>
      `
    )
    .join('');

  const renderCells = (row, isOpening = false) =>
    columns
      .map((col) => {
        const rawVal = typeof col.render === 'function' ? col.render(row) : row?.[col.key];
        const alignClass =
          col.align === 'left' ? 'num' : col.align === 'center' ? 'center' : '';
        const boldClass = col.bold || isOpening ? 'bold' : '';
        return `<td class="${alignClass} ${boldClass}">${escapeHtml(rawVal ?? '')}</td>`;
      })
      .join('');

  const openingHtml = openingRow
    ? `<tr class="opening-row">${renderCells(openingRow, true)}</tr>`
    : '';

  const rowsHtml =
    rows.length > 0
      ? rows.map((row) => `<tr>${renderCells(row, false)}</tr>`).join('')
      : `<tr><td colspan="${Math.max(1, columns.length)}" class="empty">لا توجد حركات مسجلة في هذه الفترة</td></tr>`;

  const totalsHtml = totals
    ? `
      <div class="totals-bar">
        ${totals
          .map(
            (t) => `
              <div class="total-box">
                <span>${escapeHtml(t.label)}:</span>
                <strong>${escapeHtml(t.value)}</strong>
              </div>
            `
          )
          .join('')}
      </div>
    `
    : '';

  const fromText = formatPeriodBoundary(fromDate, 'البداية', false);
  const toText = formatPeriodBoundary(toDate, 'الآن', true);

  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(reportTitle)}</title>
  <style>
    @page {
      size: A4 landscape;
      margin: 7mm;
    }
    * { box-sizing: border-box; }
    html, body {
      width: 100%;
      margin: 0;
      padding: 0;
      font-family: Tahoma, Arial, sans-serif;
      font-size: 10.5px;
      color: #000;
      background: #fff;
      direction: rtl;
    }
    .sheet {
      width: 100%;
      max-width: 100%;
    }
    .top-header {
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      align-items: start;
      gap: 10px;
      margin-bottom: 6px;
      font-size: 10px;
    }
    .kv-table { border-collapse: collapse; }
    .kv-table td { padding: 1px 3px; vertical-align: top; }
    .report-title {
      text-align: center;
      font-size: 15.5px;
      font-weight: 700;
      text-decoration: underline;
      margin-top: 2px;
    }
    .meta-strip {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      border-top: 1.5px solid #000;
      border-bottom: 1.5px solid #000;
      padding: 5px 7px;
      margin-bottom: 6px;
      font-size: 10.5px;
    }
    .meta-group {
      display: flex;
      flex-wrap: wrap;
      gap: 14px;
      align-items: center;
    }
    .meta-item { display: inline-flex; gap: 4px; align-items: center; }
    .meta-label { color: #222; }
    .data-table {
      width: 100%;
      max-width: 100%;
      border-collapse: collapse;
      table-layout: auto;
    }
    .data-table th,
    .data-table td {
      border: 1px solid #000;
      padding: 3px 5px;
      word-break: break-word;
      vertical-align: middle;
    }
    .data-table thead th {
      background: #f2f2f2;
      font-weight: 700;
      text-align: right;
    }
    .data-table thead { display: table-header-group; }
    .data-table tr { break-inside: avoid; page-break-inside: avoid; }
    .opening-row td { background: #e5e7eb; font-weight: 700; }
    .num {
      text-align: left;
      direction: ltr;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .center { text-align: center; }
    .bold { font-weight: 700; }
    .empty { text-align: center; padding: 12px; }
    .totals-bar {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 16px;
      margin-top: 7px;
      padding: 5px 8px;
      border: 1px solid #000;
      background: #fafafa;
      font-size: 11px;
    }
    .total-box { display: inline-flex; gap: 6px; }
    .notes { margin-top: 6px; font-size: 10px; color: #333; }
    .page-num::after { content: counter(page); }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="top-header">
      <table class="kv-table">
        <tr><td>النظام</td><td>:</td><td><strong>${escapeHtml(systemName)}</strong></td></tr>
        <tr><td>الشركة</td><td>:</td><td><strong>${escapeHtml(companyName)}</strong></td></tr>
        <tr><td>السنة</td><td>:</td><td><strong>${escapeHtml(fiscalYear)}</strong></td></tr>
      </table>

      <div class="report-title">${escapeHtml(reportTitle)}</div>

      <table class="kv-table" style="margin-right:auto;">
        <tr><td>التاريخ</td><td>:</td><td>${escapeHtml(formatNowDate())}</td></tr>
        <tr><td>الوقت</td><td>:</td><td dir="ltr">${escapeHtml(formatNowTime())}</td></tr>
        <tr><td>صفحة</td><td>:</td><td><span class="page-num"></span></td></tr>
      </table>
    </div>

    <div class="meta-strip">
      <div class="meta-group">
        <span class="meta-item">
          <span class="meta-label">الفترة من</span>
          <strong>${escapeHtml(fromText)}</strong>
        </span>
        <span class="meta-item">
          <span class="meta-label">إلى</span>
          <strong>${escapeHtml(toText)}</strong>
        </span>
      </div>
      <div class="meta-group">
        ${metaHtml}
        ${
          showBranch
            ? `<span class="meta-item"><span class="meta-label">الفرع</span><strong>${escapeHtml(branchName)}</strong></span>`
            : ''
        }
        <span class="meta-item">
          <span class="meta-label">العملة</span>
          <strong>${escapeHtml(currencyLabel)}</strong>
        </span>
      </div>
    </div>

    <table class="data-table">
      <thead><tr>${headersHtml}</tr></thead>
      <tbody>
        ${openingHtml}
        ${rowsHtml}
      </tbody>
    </table>

    ${totalsHtml}
    ${notes ? `<div class="notes">${escapeHtml(notes)}</div>` : ''}
  </div>

  <script>
    window.onload = function () {
      setTimeout(function () {
        window.print();
      }, 150);
    };
  </script>
</body>
</html>`;

  if (!win) {
    const printed = triggerPrintInIframe(html);
    if (!printed) {
      alert('تعذر فتح نافذة الطباعة. يرجى السماح بالنوافذ المنبثقة لهذا الموقع.');
    }
    return printed;
  }

  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
}

export async function printCustomerLedgerReport({
  customer,
  rows = [],
  openingBalance = 0,
  totalDebit = 0,
  totalCredit = 0,
  closingBalance = 0,
  fromDate = '',
  toDate = '',
  companyName,
  formatMoney,
  formatDateTime,
}) {
  const resolvedCompanyName = companyName || (await fetchCompanyNameFromDb());
  const money = (v) =>
    typeof formatMoney === 'function' ? formatMoney(v, '') : Number(v || 0).toFixed(2);

  return printFormalReport({
    companyName: resolvedCompanyName,
    reportTitle: 'كشف حساب عميل',
    showBranch: false,
    fromDate,
    toDate,
    metaItems: [{ label: 'اسم العميل', value: customer?.name ?? '—' }],
    columns: [
      { key: 'date', label: 'التاريخ', width: '16%' },
      { key: 'refNo', label: 'مستند', width: '18%' },
      { key: 'typeLabel', label: 'حركة', width: '10%', align: 'center' },
      { key: 'notes', label: 'بيان', width: '26%' },
      { key: 'debitFmt', label: 'مدين', width: '10%', align: 'left' },
      { key: 'creditFmt', label: 'دائن', width: '10%', align: 'left' },
      { key: 'balanceFmt', label: 'رصيد', width: '10%', align: 'left', bold: true },
    ],
    openingRow: {
      date: '—',
      refNo: '—',
      typeLabel: 'افتتاحي',
      notes: 'الرصيد الافتتاحي',
      debitFmt: '',
      creditFmt: '',
      balanceFmt: money(openingBalance),
    },
    rows: rows.map((r) => ({
      date: typeof formatDateTime === 'function' ? formatDateTime(r.dateObj) : '',
      refNo: r.refNo || '',
      typeLabel: r.typeLabel || '',
      notes: r.notes || '',
      debitFmt: r.debit ? money(r.debit) : '',
      creditFmt: r.credit ? money(r.credit) : '',
      balanceFmt: money(r.balance),
    })),
    totals: [
      { label: 'إجمالي مدين', value: money(totalDebit) },
      { label: 'إجمالي دائن', value: money(totalCredit) },
      { label: 'الرصيد الختامي', value: money(closingBalance) },
    ],
  });
}

export async function printSupplierLedgerReport({
  supplier,
  rows = [],
  openingBalance = 0,
  totalDebit = 0,
  totalCredit = 0,
  closingBalance = 0,
  fromDate = '',
  toDate = '',
  companyName,
  showBranch = false,
  branchName,
  formatMoney,
  formatDateTime,
}) {
  const resolvedCompanyName = companyName || (await fetchCompanyNameFromDb());
  const money = (v) =>
    typeof formatMoney === 'function' ? formatMoney(v, '') : Number(v || 0).toFixed(2);

  return printFormalReport({
    companyName: resolvedCompanyName,
    reportTitle: 'كشف حساب مورد',
    showBranch,
    branchName,
    fromDate,
    toDate,
    metaItems: [{ label: 'اسم المورد', value: supplier?.name ?? '—' }],
    columns: [
      { key: 'date', label: 'التاريخ', width: '16%' },
      { key: 'refNo', label: 'مستند', width: '18%' },
      { key: 'typeLabel', label: 'حركة', width: '10%', align: 'center' },
      { key: 'notes', label: 'بيان', width: '26%' },
      { key: 'debitFmt', label: 'مدين', width: '10%', align: 'left' },
      { key: 'creditFmt', label: 'دائن', width: '10%', align: 'left' },
      { key: 'balanceFmt', label: 'رصيد', width: '10%', align: 'left', bold: true },
    ],
    openingRow: {
      date: '—',
      refNo: '—',
      typeLabel: 'افتتاحي',
      notes: 'الرصيد الافتتاحي',
      debitFmt: '',
      creditFmt: '',
      balanceFmt: money(openingBalance),
    },
    rows: rows.map((r) => ({
      date: typeof formatDateTime === 'function' ? formatDateTime(r.dateObj) : '',
      refNo: r.refNo || '',
      typeLabel: r.typeLabel || '',
      notes: r.notes || '',
      debitFmt: r.debit ? money(r.debit) : '',
      creditFmt: r.credit ? money(r.credit) : '',
      balanceFmt: money(r.balance),
    })),
    totals: [
      { label: 'إجمالي مدين', value: money(totalDebit) },
      { label: 'إجمالي دائن', value: money(totalCredit) },
      { label: 'الرصيد الختامي', value: money(closingBalance) },
    ],
  });
}

export async function printItemMovementReport({
  product,
  rows = [],
  openingQty = 0,
  closingQty = 0,
  fromDate = '',
  toDate = '',
  companyName,
  showBranch = false,
  branchName,
  formatQty,
  formatDateTime,
}) {
  const resolvedCompanyName = companyName || (await fetchCompanyNameFromDb());
  const qty = (v) => (typeof formatQty === 'function' ? formatQty(v) : Number(v || 0));

  return printFormalReport({
    companyName: resolvedCompanyName,
    reportTitle: 'تقرير حركة صنف',
    showBranch,
    branchName,
    fromDate,
    toDate,
    metaItems: [
      { label: 'اسم الصنف', value: product?.name ?? '—' },
      { label: 'الباركود', value: product?.barcode || '—' },
    ],
    columns: [
      { key: 'date', label: 'التاريخ', width: '18%' },
      { key: 'type', label: 'نوع الحركة', width: '14%', align: 'center' },
      { key: 'notes', label: 'بيان / مرجع', width: '38%' },
      { key: 'inQty', label: 'وارد', width: '10%', align: 'left' },
      { key: 'outQty', label: 'منصرف', width: '10%', align: 'left' },
      { key: 'balanceQty', label: 'الرصيد', width: '10%', align: 'left', bold: true },
    ],
    openingRow: {
      date: '—',
      type: 'افتتاحي',
      notes: 'رصيد بداية الفترة',
      inQty: '',
      outQty: '',
      balanceQty: qty(openingQty),
    },
    rows: rows.map((r) => ({
      date: typeof formatDateTime === 'function' ? formatDateTime(r.created_at) : '',
      type: r.movement_type || '',
      notes: r.notes || '',
      inQty: Number(r.change_qty) > 0 ? qty(r.change_qty) : '',
      outQty: Number(r.change_qty) < 0 ? qty(Math.abs(Number(r.change_qty))) : '',
      balanceQty: r.running_qty !== undefined ? qty(r.running_qty) : '',
    })),
    totals: [{ label: 'الرصيد الختامي', value: qty(closingQty) }],
  });
}

export async function printTreasuryLedgerReport({
  account,
  rows = [],
  openingBalance = 0,
  totalIn = 0,
  totalOut = 0,
  closingBalance = 0,
  fromDate = '',
  fromTime = '',
  toDate = '',
  toTime = '',
  currencyLabel = 'عملة محلية',
  companyName,
  formatMoney,
  formatDateTime,
}) {
  const resolvedCompanyName = companyName || (await fetchCompanyNameFromDb());
  const money = (v) =>
    typeof formatMoney === 'function' ? formatMoney(v, '') : Number(v || 0).toFixed(2);

  const fromBoundary = fromDate ? `${fromDate} ${fromTime || '00:00'}` : '';
  const toBoundary = toDate ? `${toDate} ${toTime || '23:59'}` : '';

  return printFormalReport({
    companyName: resolvedCompanyName,
    reportTitle: 'كشف حركة خزينة',
    showBranch: false,
    currencyLabel,
    fromDate: fromBoundary,
    toDate: toBoundary,
    metaItems: [{ label: 'الخزينة', value: account?.name ?? '—' }],
    columns: [
      { key: 'date', label: 'التاريخ والوقت', width: '18%' },
      { key: 'refNo', label: 'رقم الحركة', width: '10%', align: 'center' },
      { key: 'typeLabel', label: 'الحركة', width: '10%', align: 'center' },
      { key: 'notes', label: 'الحساب / البيان', width: '32%' },
      { key: 'inFmt', label: 'وارد', width: '10%', align: 'left' },
      { key: 'outFmt', label: 'منصرف', width: '10%', align: 'left' },
      { key: 'balanceFmt', label: 'الرصيد', width: '10%', align: 'left', bold: true },
    ],
    openingRow: {
      date: '—',
      refNo: '—',
      typeLabel: 'افتتاحي',
      notes: 'رصيد سابق (بداية الفترة)',
      inFmt: '',
      outFmt: '',
      balanceFmt: money(openingBalance),
    },
    rows: rows.map((r) => ({
      date:
        typeof formatDateTime === 'function'
          ? formatDateTime(r.voucher_datetime || r.created_at)
          : r.voucher_datetime || r.created_at || '',
      refNo: r.id ?? '',
      typeLabel: r.voucher_type === 'in' ? 'قبض' : 'صرف',
      notes: r.party_name || r.category_name || r.notes || 'حركة خزينة',
      inFmt: r.inAmount ? money(r.inAmount) : '',
      outFmt: r.outAmount ? money(r.outAmount) : '',
      balanceFmt: money(r.runningBalance),
    })),
    totals: [
      { label: 'إجمالي الوارد', value: money(totalIn) },
      { label: 'إجمالي المنصرف', value: money(totalOut) },
      { label: 'الرصيد الحالي', value: money(closingBalance) },
    ],
  });
}