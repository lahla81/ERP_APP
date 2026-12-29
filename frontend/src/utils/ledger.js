export function buildCustomerLedger(
  customer,
  invoices = [],
  payments = [],
  vouchers = [],
  fromDate = '',
  toDate = '',
  paymentLabels = {}
) {
  const opening = Number(customer?.opening_balance || 0);
  const events = [];

  for (const inv of invoices) {
    if (String(inv.status || '').toUpperCase() === 'CANCELLED') continue;
    const dt = new Date(inv.created_at);
    const total = Number(inv.total_amount || 0);
    events.push({
      key: `inv-${inv.id}`,
      dateObj: dt,
      typeLabel: 'بيع آجل',
      badgeCls: 'df-badge-success',
      debit: total,
      credit: 0,
      refNo: inv.invoice_number || `#${inv.id}`,
      notes: '',
    });
  }

  for (const pay of payments) {
    const dt = new Date(pay.created_at);
    const amt = Number(pay.amount || 0);
    const methodKey = String(pay.payment_method || '').toLowerCase();
    const isCreditReturn = methodKey === 'credit_return' || methodKey === 'credit';
    events.push({
      key: `pay-${pay.id}`,
      dateObj: dt,
      typeLabel: isCreditReturn ? 'مرتجع آجل' : 'قبض',
      badgeCls: isCreditReturn ? 'df-badge-warning' : 'df-badge-info',
      debit: 0,
      credit: amt,
      refNo: pay.voucher_id ? `V-${pay.voucher_id}` : `P-${pay.id}`,
      notes: pay.notes || paymentLabels[pay.payment_method] || pay.payment_method || '',
    });
  }

  for (const v of vouchers) {
    const vType = String(v.voucher_type || '').toLowerCase();
    const amt = Number(v.amount || 0);
    const dt = new Date(v.voucher_datetime || v.created_at);
    if (vType === 'in') {
      const isDup = payments.some(
        (p) =>
          Number(p.amount) === amt &&
          Math.abs(new Date(p.created_at).getTime() - dt.getTime()) < 60_000
      );
      if (isDup) continue;
      events.push({
        key: `v-in-${v.id}`,
        dateObj: dt,
        typeLabel: 'قبض',
        badgeCls: 'df-badge-info',
        debit: 0,
        credit: amt,
        refNo: `V-${v.id}`,
        notes: v.notes || 'سند قبض',
      });
    } else if (vType === 'out') {
      events.push({
        key: `v-out-${v.id}`,
        dateObj: dt,
        typeLabel: 'صرف',
        badgeCls: 'df-badge-warning',
        debit: amt,
        credit: 0,
        refNo: `V-${v.id}`,
        notes: v.notes || 'سند صرف',
      });
    }
  }

  events.sort((a, b) => a.dateObj - b.dateObj);

  const fromTs = fromDate ? new Date(`${fromDate}T00:00:00`).getTime() : null;
  const toTs = toDate ? new Date(`${toDate}T23:59:59`).getTime() : null;

  let running = opening;
  let rangeOpening = opening;
  const filteredRows = [];
  let totalDebit = 0;
  let totalCredit = 0;

  for (const ev of events) {
    const ts = ev.dateObj.getTime();
    if (fromTs !== null && ts < fromTs) {
      running = Number((running + ev.debit - ev.credit).toFixed(2));
      rangeOpening = running;
      continue;
    }
    if (toTs !== null && ts > toTs) continue;

    running = Number((running + ev.debit - ev.credit).toFixed(2));
    totalDebit = Number((totalDebit + ev.debit).toFixed(2));
    totalCredit = Number((totalCredit + ev.credit).toFixed(2));

    filteredRows.push({
      ...ev,
      balance: running,
    });
  }

  return {
    openingBalance: rangeOpening,
    rows: filteredRows,
    totalDebit,
    totalCredit,
    closingBalance: running,
  };
}