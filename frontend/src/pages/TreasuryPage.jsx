import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Wallet,
  RefreshCw,
  Printer,
  Search,
  PlusCircle,
  MinusCircle,
  Pencil,
  Trash2,
  ArrowLeftRight,
  ListChecks,
  FileSpreadsheet,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { formatDateOnly, formatMoney } from '../utils/format';
import { useCompany } from '../context/CompanyContext';
import TreasuryVoucherForm from '../components/TreasuryVoucherForm';
import DateRangePresetSelect, {
  getDateRangeForPreset,
} from '../components/DateRangePresetSelect';
import '../styles/treasury.css';
import { printTreasuryLedgerReport } from '../utils/reportPrint';
const MOVEMENTS_LIMIT = 500;

const EMPTY_EDIT_FORM = {
  amount: '',
  treasury_id: '',
  notes: '',
  voucher_datetime: '',
};

const EMPTY_TRANSFER_FORM = {
  to_treasury_id: '',
  amount: '',
  notes: '',
};

const toList = (res) =>
  Array.isArray(res)
    ? res
    : Array.isArray(res?.data)
    ? res.data
    : Array.isArray(res?.items)
    ? res.items
    : [];

const formatSignedMoney = (value, currency) => {
  const num = Number(value || 0);
  if (!Number.isFinite(num)) return formatMoney(0, currency);
  const absFormatted = Math.abs(num).toFixed(2);
  const sign = num < 0 ? '-' : '';
  return currency ? `${sign}${absFormatted} ${currency}` : `${sign}${absFormatted}`;
};

const formatTime12h = (value) => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
};

const formatDayLabel = (value) => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  const day = date.toLocaleDateString('en-US', { weekday: 'short' });
  return `${day} ${formatDateOnly(date)}`;
};

const toDatetimeLocal = (value) => {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const getMovementTimestamp = (movement) =>
  new Date(movement.voucher_datetime || movement.created_at).getTime();

const buildBoundaryTs = (dateStr, timeStr, isEnd) => {
  if (!dateStr) return null;
  const normalizedTime = timeStr
    ? `${timeStr.length === 5 ? `${timeStr}:00` : timeStr}${isEnd ? '.999' : '.000'}`
    : isEnd
    ? '23:59:59.999'
    : '00:00:00.000';
  const ts = new Date(`${dateStr}T${normalizedTime}`).getTime();
  return Number.isFinite(ts) ? ts : null;
};

export default function TreasuryPage({ canEditDatetime = true, onOpenTab }) {
  const { currency } = useCompany();
  const activeCurrency = currency || 'ج.م';

  const initialRange = useMemo(() => getDateRangeForPreset('today'), []);
  const [periodPreset, setPeriodPreset] = useState('today');
  const [fromDate, setFromDate] = useState(initialRange.from);
  const [toDate, setToDate] = useState(initialRange.to);
  const [refFilter, setRefFilter] = useState('');
  const [notesFilter, setNotesFilter] = useState('');
  const [fromTime, setFromTime] = useState('00:00');
  const [toTime, setToTime] = useState('23:59');
  const [accounts, setAccounts] = useState([]);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [accountBalance, setAccountBalance] = useState(0);
  const [serverOpeningBalance, setServerOpeningBalance] = useState(null);
  const [movements, setMovements] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);

  const [activeSubTab, setActiveSubTab] = useState('movements');
  const [analyticsType, setAnalyticsType] = useState(null); // null | 'out' | 'in'
  const [voucherModalMode, setVoucherModalMode] = useState(null);

  const [loading, setLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState('');

  const [editingVoucher, setEditingVoucher] = useState(null);
  const [editForm, setEditForm] = useState(EMPTY_EDIT_FORM);

  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferError, setTransferError] = useState('');
  const [transferForm, setTransferForm] = useState(EMPTY_TRANSFER_FORM);

  const loadAccounts = useCallback(async () => {
    try {
      const data = await api.get('/treasury/accounts');
      const list = toList(data);

      setAccounts(list);
      setSelectedAccountId((prev) => {
        if (prev && list.some((account) => String(account.id) === String(prev))) {
          return prev;
        }
        return list[0]?.id ? String(list[0].id) : '';
      });
    } catch (err) {
      if (err?.status !== 401) {
        setError(err?.message || 'تعذر تحميل حسابات الخزينة');
      }
    }
  }, []);

  const loadReport = useCallback(
    async (accountIdOverride) => {
      const targetId = accountIdOverride ?? selectedAccountId;
      const fromParam = fromDate ? `${fromDate}T${fromTime || '00:00'}:00` : '';
      const toParam = toDate ? `${toDate}T${toTime || '23:59'}:59` : '';
      if (!targetId) return;

      setLoading(true);
      setError('');
      try {
        const res = await api.get(`/treasury/accounts/${targetId}/movements`, {
          params: {
            limit: MOVEMENTS_LIMIT,
            ...(fromDate ? { from: fromDate, from_datetime: fromParam } : {}),
            ...(toDate ? { to: toDate, to_datetime: toParam } : {}),
          },
        });

        const account = res?.account || {};
        const list = Array.isArray(res?.movements) ? res.movements : [];
        const opening =
          res?.opening_balance !== undefined && res?.opening_balance !== null
            ? Number(res.opening_balance)
            : null;

        setAccountBalance(Number(account.balance || 0));
        setServerOpeningBalance(Number.isFinite(opening) ? opening : null);
        setMovements(list);
        setSelectedIds([]);
      } catch (err) {
        if (err?.status !== 401) {
          setError(err?.message || 'تعذر جلب حركة الخزينة');
        }
        setMovements([]);
      } finally {
        setLoading(false);
      }
    },
    [selectedAccountId, fromDate, fromTime, toDate, toTime]
  );

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  useEffect(() => {
    if (selectedAccountId) {
      loadReport(selectedAccountId);
    }
  }, [selectedAccountId, loadReport]);

  const filteredMovements = useMemo(() => {
   const fromTs = buildBoundaryTs(fromDate, fromTime, false);
    const toTs = buildBoundaryTs(toDate, toTime, true);
    const refQuery = refFilter.trim().toLowerCase();
    const notesQuery = notesFilter.trim().toLowerCase();

    return movements.filter((movement) => {
      const ts = getMovementTimestamp(movement);
      if (fromTs !== null && Number.isFinite(ts) && ts < fromTs) return false;
      if (toTs !== null && Number.isFinite(ts) && ts > toTs) return false;

      if (refQuery && !String(movement.id ?? '').toLowerCase().includes(refQuery)) {
        return false;
      }

      if (notesQuery) {
        const haystack = `${movement.notes || ''} ${movement.category_name || ''} ${
          movement.party_name || ''
        }`.toLowerCase();
        if (!haystack.includes(notesQuery)) return false;
      }
      return true;
    });
  }, [movements, fromDate, fromTime, toDate, toTime, refFilter, notesFilter]);

  const computedLedger = useMemo(() => {
    const sortedAsc = [...filteredMovements].sort(
      (a, b) => getMovementTimestamp(a) - getMovementTimestamp(b)
    );

    let totalIn = 0;
    let totalOut = 0;

    sortedAsc.forEach((movement) => {
      const amount = Number(movement.amount || 0);
      if (movement.voucher_type === 'in') totalIn += amount;
      else totalOut += amount;
    });

    const roundedIn = Number(totalIn.toFixed(2));
    const roundedOut = Number(totalOut.toFixed(2));
    const netPeriod = Number((roundedIn - roundedOut).toFixed(2));

    const hasTextFilter = Boolean(refFilter.trim() || notesFilter.trim());
    const openingBalance =
      !hasTextFilter && serverOpeningBalance !== null
        ? Number(serverOpeningBalance.toFixed(2))
        : Number((accountBalance - netPeriod).toFixed(2));

    let runningBalance = openingBalance;
    const rows = sortedAsc.map((movement) => {
      const amount = Number(movement.amount || 0);
      const isIncoming = movement.voucher_type === 'in';
      runningBalance = Number(
        (runningBalance + (isIncoming ? amount : -amount)).toFixed(2)
      );

      return {
        ...movement,
        inAmount: isIncoming ? amount : 0,
        outAmount: isIncoming ? 0 : amount,
        runningBalance,
      };
    });

    return {
      openingBalance,
      totalIn: roundedIn,
      totalOut: roundedOut,
      netPeriod,
      rows,
    };
  }, [filteredMovements, accountBalance, serverOpeningBalance, refFilter, notesFilter]);

  const categoryAnalytics = useMemo(() => {
    if (!analyticsType) return { total: 0, items: [] };

    const grouped = new Map();
    let total = 0;

    filteredMovements.forEach((row) => {
      if (row.voucher_type !== analyticsType) return;
      const amount = Number(row.amount || 0);
      if (!Number.isFinite(amount) || amount <= 0) return;

      const category = (row.category_name || '').trim() || 'بدون بند';
      const entry = grouped.get(category) || { category, count: 0, total: 0 };
      entry.count += 1;
      entry.total = Number((entry.total + amount).toFixed(2));
      grouped.set(category, entry);
      total = Number((total + amount).toFixed(2));
    });

    const items = Array.from(grouped.values())
      .sort((a, b) => b.total - a.total)
      .map((entry) => ({
        ...entry,
        share: total > 0 ? Number(((entry.total / total) * 100).toFixed(1)) : 0,
      }));

    return { total, items };
  }, [filteredMovements, analyticsType]);

  const selectedAccount = useMemo(
    () => accounts.find((account) => String(account.id) === String(selectedAccountId)),
    [accounts, selectedAccountId]
  );

  const switchSubTab = (tabName) => {
    setAnalyticsType(null);
    setActiveSubTab(tabName);
  };

  const openAnalyticsTab = (type) => {
    setAnalyticsType(type);
    setActiveSubTab('analytics');
  };

  const toggleSelectRow = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === computedLedger.rows.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(computedLedger.rows.map((row) => row.id));
    }
  };

  const handleOpenEdit = () => {
    if (selectedIds.length !== 1) return;
    const row = movements.find((item) => Number(item.id) === Number(selectedIds[0]));
    if (!row) return;

    if (row.transfer_group_id) {
      setError('لا يمكن تعديل سند تحويل مباشرة؛ احذف التحويل وأعد إنشاؤه.');
      return;
    }

    setError('');
    setEditingVoucher(row);
    setEditForm({
      amount: String(row.amount ?? ''),
      treasury_id: String(row.treasury_id ?? selectedAccountId ?? ''),
      notes: row.notes || '',
      voucher_datetime: toDatetimeLocal(row.voucher_datetime || row.created_at),
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingVoucher) return;

    setActionBusy(true);
    setError('');
    try {
      await api.put(`/treasury/vouchers/${editingVoucher.id}`, {
        amount: Number(editForm.amount),
        treasury_id: Number(editForm.treasury_id),
        notes: editForm.notes,
        voucher_datetime: editForm.voucher_datetime
          ? new Date(editForm.voucher_datetime).toISOString()
          : undefined,
      });
      setEditingVoucher(null);
      setEditForm(EMPTY_EDIT_FORM);
      await Promise.all([loadAccounts(), loadReport()]);
    } catch (err) {
      setError(err?.message || 'تعذر تعديل السند');
    } finally {
      setActionBusy(false);
    }
  };

  const handleDeleteSelected = async () => {
    if (!selectedIds.length) return;
    const confirmed = window.confirm(
      `هل أنت متأكد من حذف ${selectedIds.length} سند محدد؟ سيتم عكس الأرصدة وتخصيصات الفواتير (وفي التحويلات يُحذف الطرفان معاً).`
    );
    if (!confirmed) return;

    setActionBusy(true);
    setError('');
    try {
      const remaining = new Set(movements.map((item) => Number(item.id)));
      let deletedCount = 0;
      const failedIds = [];
      for (const rawId of selectedIds) {
        const id = Number(rawId);
        if (!remaining.has(id)) continue;
        try {
          const res = await api.delete(`/treasury/vouchers/${id}`);
          const deletedIds = Array.isArray(res?.ids) ? res.ids : [id];
          deletedIds.forEach((deletedId) => remaining.delete(Number(deletedId)));
          deletedCount += 1;
        } catch {
          failedIds.push(id);
        }
      }
      setSelectedIds(failedIds);
      await Promise.all([loadAccounts(), loadReport()]);
      if (failedIds.length > 0) {
        setError(`تم حذف ${deletedCount} سند، وتعذر حذف السندات التالية: ${failedIds.join(', ')}`);
      }
    } catch (err) {
      setError(err?.message || 'تعذر حذف السند المحدد');
    } finally {
      setActionBusy(false);
    }
  };

  const handleOpenTransfer = () => {
    const targetAccount = accounts.find(
      (account) => String(account.id) !== String(selectedAccountId)
    );
    setError('');
    setTransferError('');
    setTransferForm({
      to_treasury_id: targetAccount ? String(targetAccount.id) : '',
      amount: '',
      notes: '',
    });
    setTransferModalOpen(true);
  };

  const handleSubmitTransfer = async (e) => {
    e.preventDefault();
    if (!selectedAccountId || !transferForm.to_treasury_id) return;

    setActionBusy(true);
    setTransferError('');
    try {
      await api.post('/treasury/transfers', {
        from_treasury_id: Number(selectedAccountId),
        to_treasury_id: Number(transferForm.to_treasury_id),
        amount: Number(transferForm.amount),
        notes: transferForm.notes,
      });
      setTransferModalOpen(false);
      setTransferForm(EMPTY_TRANSFER_FORM);
      await Promise.all([loadAccounts(), loadReport()]);
    } catch (err) {
      setTransferError(err?.message || 'تعذر تنفيذ التحويل بين الخزائن');
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="df-page">
      <header className="df-topbar">
        <div className="df-topbar-brand">
          <div className="df-topbar-icon">
            <Wallet size={20} />
          </div>
          <div>
            <h1 className="df-topbar-title" style={{ color: 'var(--df-success-hover)' }}>
              حركة الخزينة
            </h1>
            <div className="df-topbar-subtitle">
              متابعة الأرصدة والوارد والمنصرف والرصيد التراكمي لكل خزينة
            </div>
          </div>
        </div>
        <div className="df-topbar-actions">
          <button
            type="button"
            className="df-btn"
            onClick={() => {
              loadAccounts();
              loadReport();
            }}
            disabled={loading}
          >
            <RefreshCw size={15} className={loading ? 'df-spin' : ''} /> تحديث
          </button>
          {typeof onOpenTab === 'function' && (
            <button
              type="button"
              className="df-btn df-btn-soft-danger"
              onClick={() => onOpenTab('pos')}
            >
              <X size={15} /> إغلاق
            </button>
          )}
        </div>
      </header>

      {movements.length >= MOVEMENTS_LIMIT && (
        <div className="df-alert df-alert-warning">
          <span>
            تم الوصول للحد الأقصى للعرض ({MOVEMENTS_LIMIT} حركة). ضيّق نطاق التاريخ لضمان دقة الرصيد الافتتاحي والتقرير.
          </span>
        </div>
      )}

      {error && (
        <div className="df-alert df-alert-error">
          <span>{error}</span>
          <button type="button" className="df-alert-close" onClick={() => setError('')}>
            <X size={15} />
          </button>
        </div>
      )}

      <section className="df-panel">
        <div className="df-panel-body">
          <div className="df-tr-filters-grid">
            <DateRangePresetSelect
              value={periodPreset}
              onChange={(nextPreset) => {
                setPeriodPreset(nextPreset);
                if (nextPreset === 'all') {
                  setFromDate('');
                  setToDate('');
                  setFromTime('');
                  setToTime('');
                } else if (nextPreset !== 'custom') {
                  setFromTime('00:00');
                  setToTime('23:59');
                }
              }}
              onRangeChange={({ from, to }) => {
                setFromDate(from || '');
                setToDate(to || '');
                if (from) setFromTime((prev) => prev || '00:00');
                if (to) setToTime((prev) => prev || '23:59');
              }}
            />

            <div>
            <label className="df-label">من التاريخ</label>
            <input
              type="date"
              className="df-input df-num"
              value={fromDate}
              onChange={(e) => {
                setPeriodPreset('custom');
                setFromDate(e.target.value);
                if (e.target.value && !fromTime) setFromTime('00:00');
              }}
            />
            <label className="df-label" style={{ marginTop: 6 }}>الوقت</label>
            <input
              type="time"
              step="60"
              className="df-input df-num"
              value={fromTime}
              onChange={(e) => {
                setPeriodPreset('custom');
                setFromTime(e.target.value);
              }}
            />
          </div>

          <div>
            <label className="df-label">إلى التاريخ</label>
            <input
              type="date"
              className="df-input df-num"
              value={toDate}
              onChange={(e) => {
                setPeriodPreset('custom');
                setToDate(e.target.value);
                if (e.target.value && !toTime) setToTime('23:59');
              }}
            />
            <label className="df-label" style={{ marginTop: 6 }}>الوقت</label>
            <input
              type="time"
              step="60"
              className="df-input df-num"
              value={toTime}
              onChange={(e) => {
                setPeriodPreset('custom');
                setToTime(e.target.value);
              }}
            />
          </div>

            <div>
              <label className="df-label">رقم الحركة / المرجع</label>
              <input
                type="text"
                className="df-input df-num"
                placeholder="مثال: 15"
                value={refFilter}
                onChange={(e) => setRefFilter(e.target.value)}
              />
            </div>

            <div>
              <label className="df-label">ملاحظات / حساب</label>
              <input
                type="text"
                className="df-input"
                placeholder="بحث في الملاحظات أو العميل/المورد..."
                value={notesFilter}
                onChange={(e) => setNotesFilter(e.target.value)}
              />
            </div>
          </div>

          <div className="df-tr-filters-row-bottom">
            <div>
              <label className="df-label">الخزينة</label>
              <select
                className="df-select"
                value={selectedAccountId}
                onChange={(e) => setSelectedAccountId(e.target.value)}
              >
                {accounts.length === 0 && <option value="">لا توجد خزائن</option>}
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="df-tr-filter-actions">
            <button type="button" className="df-btn df-btn-warning" onClick={() => loadReport()}>
              <Search size={15} /> عرض التقرير
            </button>
            <button
              type="button"
              className="df-btn"
              onClick={() =>
                printTreasuryLedgerReport({
                  account: selectedAccount,
                  rows: computedLedger.rows,
                  openingBalance: computedLedger.openingBalance,
                  totalIn: computedLedger.totalIn,
                  totalOut: computedLedger.totalOut,
                  closingBalance: accountBalance,
                  fromDate,
                  fromTime,
                  toDate,
                  toTime,
                  currencyLabel: activeCurrency,
                  formatMoney,
                })
              }
            >
              <Printer size={15} /> طباعة
            </button>
          </div>
        </div>
      </section>

      <div className="df-tr-kpi-strip">
        <div className="df-tr-kpi-box is-balance">
          <div className="df-tr-kpi-label">
            رصيد الخزينة الحالي {selectedAccount ? `(${selectedAccount.name})` : ''}
          </div>
          <div className="df-tr-kpi-value df-num">
            {formatMoney(accountBalance, activeCurrency)}
          </div>
        </div>

        <div className="df-tr-kpi-box is-net">
          <div className="df-tr-kpi-label">صافي حركة الخزينة للفترة</div>
          <div className="df-tr-kpi-value df-num">
            {formatSignedMoney(computedLedger.netPeriod, activeCurrency)}
          </div>
        </div>
      </div>

      <div className="df-tr-tabs">
        <button
          type="button"
          className={`df-tr-tab ${activeSubTab === 'summary' ? 'active' : ''}`}
          onClick={() => switchSubTab('summary')}
        >
          ملخص
        </button>
        <button
          type="button"
          className={`df-tr-tab ${activeSubTab === 'movements' ? 'active' : ''}`}
          onClick={() => switchSubTab('movements')}
        >
          حركات
        </button>
      </div>

      <div className="df-tr-layout">
        <aside className="df-tr-sidebar">
          <div className="df-tr-side-grid">
            <button
              type="button"
              className="df-tr-side-btn is-in"
              onClick={() => setVoucherModalMode('in')}
            >
              <PlusCircle size={20} color="var(--df-primary)" />
              <span>قبض</span>
            </button>
            <button
              type="button"
              className="df-tr-side-btn is-out"
              onClick={() => setVoucherModalMode('out')}
            >
              <MinusCircle size={20} color="var(--df-success)" />
              <span>صرف</span>
            </button>
            <button
              type="button"
              className="df-tr-side-btn is-warning"
              disabled={selectedIds.length !== 1 || actionBusy}
              onClick={handleOpenEdit}
              title="تعديل السند المحدد"
            >
              <Pencil size={20} color="var(--df-warning)" />
              <span>تعديل</span>
            </button>
            <button
              type="button"
              className="df-tr-side-btn is-danger"
              disabled={selectedIds.length === 0 || actionBusy}
              onClick={handleDeleteSelected}
              title="حذف السندات المحددة"
            >
              <Trash2 size={20} color="var(--df-danger)" />
              <span>حذف</span>
            </button>
          </div>

          <button
            type="button"
            className="df-tr-side-btn is-wide"
            disabled={accounts.length < 2 || !selectedAccountId || actionBusy}
            onClick={handleOpenTransfer}
            title="تحويل رصيد من الخزينة الحالية إلى خزينة أخرى"
          >
            <ArrowLeftRight size={18} color="var(--df-primary)" />
            <span>تحويل من خزينة أخرى</span>
          </button>

          <button
            type="button"
            className="df-tr-side-btn is-wide"
            onClick={() => setVoucherModalMode('in')}
          >
            <ListChecks size={18} color="var(--df-navy)" />
            <span>إدخال حركة الخزينة اليومية</span>
          </button>

          <button
            type="button"
            className={`df-tr-side-btn is-wide ${analyticsType === 'out' ? 'active' : ''}`}
            onClick={() => openAnalyticsTab('out')}
            title="تحليل المصروفات حسب البند للفترة المحددة"
          >
            <FileSpreadsheet size={18} color="var(--df-warning)" />
            <span>تحليل المصروفات</span>
          </button>

          <button
            type="button"
            className={`df-tr-side-btn is-wide ${analyticsType === 'in' ? 'active' : ''}`}
            onClick={() => openAnalyticsTab('in')}
            title="تحليل المقبوضات حسب البند للفترة المحددة"
          >
            <FileSpreadsheet size={18} color="var(--df-warning)" />
            <span>تحليل المقبوضات</span>
          </button>
        </aside>

        <section className="df-panel" style={{ marginBottom: 0 }}>
          <div className="df-panel-body" style={{ padding: 0 }}>
            {activeSubTab === 'summary' ? (
              <div style={{ padding: 14 }}>
                <div className="df-stats-grid" style={{ marginBottom: 0 }}>
                  <div className="df-stat-card is-navy">
                    <div className="df-stat-label">رصيد سابق (بداية الفترة)</div>
                    <div className="df-stat-value df-num">
                      {formatMoney(computedLedger.openingBalance, activeCurrency)}
                    </div>
                  </div>
                  <div className="df-stat-card is-success">
                    <div className="df-stat-label">إجمالي الوارد</div>
                    <div className="df-stat-value df-num">
                      {formatMoney(computedLedger.totalIn, activeCurrency)}
                    </div>
                  </div>
                  <div className="df-stat-card is-danger">
                    <div className="df-stat-label">إجمالي المنصرف</div>
                    <div className="df-stat-value df-num">
                      {formatMoney(computedLedger.totalOut, activeCurrency)}
                    </div>
                  </div>
                  <div className="df-stat-card is-warning">
                    <div className="df-stat-label">صافي الفترة</div>
                    <div className="df-stat-value df-num">
                      {formatSignedMoney(computedLedger.netPeriod, activeCurrency)}
                    </div>
                  </div>
                </div>
              </div>
            ) : activeSubTab === 'analytics' ? (
              <div style={{ padding: 14 }}>
                <div className="df-panel-header" style={{ marginBottom: 12, padding: 0 }}>
                  <h3 className="df-panel-title">
                    {analyticsType === 'in'
                      ? 'تحليل المقبوضات حسب البند'
                      : 'تحليل المصروفات حسب البند'}
                  </h3>
                  <button
                    type="button"
                    className="df-btn"
                    onClick={() => switchSubTab('movements')}
                  >
                    العودة للحركات
                  </button>
                </div>

                <div className="df-stats-grid" style={{ marginBottom: 12 }}>
                  <div className="df-stat-card is-navy">
                    <div className="df-stat-label">إجمالي الفترة</div>
                    <div className="df-stat-value df-num">
                      {formatMoney(categoryAnalytics.total, activeCurrency)}
                    </div>
                  </div>
                  <div className="df-stat-card is-warning">
                    <div className="df-stat-label">عدد البنود</div>
                    <div className="df-stat-value df-num">{categoryAnalytics.items.length}</div>
                  </div>
                </div>

                <div className="df-table-wrap">
                  <table className="df-table df-table-light df-num">
                    <thead>
                      <tr>
                        <th>البند</th>
                        <th className="df-text-center">عدد الحركات</th>
                        <th className="df-text-left">الإجمالي</th>
                        <th className="df-text-center">النسبة</th>
                      </tr>
                    </thead>
                    <tbody>
                      {categoryAnalytics.items.length === 0 ? (
                        <tr>
                          <td colSpan="4" className="df-empty">
                            لا توجد حركات مصنفة في هذه الفترة.
                          </td>
                        </tr>
                      ) : (
                        categoryAnalytics.items.map((item) => (
                          <tr key={item.category}>
                            <td>{item.category}</td>
                            <td className="df-text-center">{item.count}</td>
                            <td className="df-text-left">
                              {formatMoney(item.total, activeCurrency)}
                            </td>
                            <td className="df-text-center">{item.share}%</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : loading ? (
              <div className="df-empty">
                <RefreshCw size={22} className="df-spin" />
                <span>جاري تحميل حركة الخزينة...</span>
              </div>
            ) : (
              <div className="df-table-wrap df-table-scroll">
                <table className="df-table df-table-light df-num">
                  <thead>
                    <tr>
                      <th className="df-text-center" style={{ width: 38 }}>
                        <input
                          type="checkbox"
                          checked={
                            computedLedger.rows.length > 0 &&
                            selectedIds.length === computedLedger.rows.length
                          }
                          onChange={toggleSelectAll}
                        />
                      </th>
                      <th>الحركة</th>
                      <th>التاريخ</th>
                      <th>الوقت</th>
                      <th className="df-text-left">وارد</th>
                      <th className="df-text-left">منصرف</th>
                      <th className="df-text-left">الرصيد</th>
                      <th className="df-text-left">القيمة</th>
                      <th className="df-text-center">رقم الحركة</th>
                      <th>الحساب / البيان</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="df-tr-opening-row">
                      <td className="df-text-center">—</td>
                      <td>رصيد سابق</td>
                      <td>{fromDate ? `${fromDate}${fromTime ? ` ${fromTime}` : ''}` : 'الكل'}</td>
                      <td>-</td>
                      <td className="df-text-left">{formatMoney(0, activeCurrency)}</td>
                      <td className="df-text-left">{formatMoney(0, activeCurrency)}</td>
                      <td className="df-text-left">
                        {formatMoney(computedLedger.openingBalance, activeCurrency)}
                      </td>
                      <td className="df-text-left">
                        {formatMoney(computedLedger.openingBalance, activeCurrency)}
                      </td>
                      <td className="df-text-center">—</td>
                      <td>رصيد افتتاحي للفترة</td>
                    </tr>

                    {computedLedger.rows.length === 0 ? (
                      <tr>
                        <td colSpan="10" className="df-empty">
                          لا توجد حركات مسجلة في هذه الفترة.
                        </td>
                      </tr>
                    ) : (
                      computedLedger.rows.map((row) => (
                        <tr key={row.id}>
                          <td className="df-text-center">
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(row.id)}
                              onChange={() => toggleSelectRow(row.id)}
                            />
                          </td>
                          <td>
                            <span
                              className={`df-badge ${
                                row.voucher_type === 'in' ? 'df-badge-info' : 'df-badge-success'
                              }`}
                            >
                              {row.voucher_type === 'in' ? 'قبض' : 'صرف'}
                            </span>
                            {row.transfer_group_id && (
                              <span className="df-badge" style={{ marginRight: 4 }}>
                                تحويل
                              </span>
                            )}
                          </td>
                          <td>{formatDayLabel(row.voucher_datetime || row.created_at)}</td>
                          <td className="df-ltr">
                            {formatTime12h(row.voucher_datetime || row.created_at)}
                          </td>
                          <td className="df-text-left">
                            {row.inAmount ? formatMoney(row.inAmount, activeCurrency) : '0.00'}
                          </td>
                          <td className="df-text-left">
                            {row.outAmount ? formatMoney(row.outAmount, activeCurrency) : '0.00'}
                          </td>
                          <td className="df-text-left" style={{ fontWeight: 800 }}>
                            {formatMoney(row.runningBalance, activeCurrency)}
                          </td>
                          <td className="df-text-left">
                            {formatMoney(row.amount, activeCurrency)}
                          </td>
                          <td className="df-text-center df-mono">{row.id}</td>
                          <td>
                            {row.party_name || row.category_name || row.notes || 'حركة خزينة'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="df-tr-footer-row">
                      <td className="df-text-center">{computedLedger.rows.length}</td>
                      <td colSpan="3">الإجمالي</td>
                      <td className="df-text-left">
                        {formatMoney(computedLedger.totalIn, activeCurrency)}
                      </td>
                      <td className="df-text-left">
                        {formatMoney(computedLedger.totalOut, activeCurrency)}
                      </td>
                      <td className="df-text-left df-tr-footer-balance">
                        {formatMoney(accountBalance, activeCurrency)}
                      </td>
                      <td className="df-text-left">
                        {formatMoney(
                          computedLedger.totalIn + computedLedger.totalOut,
                          activeCurrency
                        )}
                      </td>
                      <td colSpan="2" />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>

      {voucherModalMode && (
        <div
          className="df-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) setVoucherModalMode(null);
          }}
        >
          <div className="df-modal df-modal-lg">
            <div className="df-panel-header">
              <h3 className="df-panel-title">
                {voucherModalMode === 'in' ? 'تسجيل سند قبض / توريد' : 'تسجيل سند صرف'}
              </h3>
              <button
                type="button"
                className="df-modal-close"
                onClick={() => setVoucherModalMode(null)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="df-modal-body" style={{ padding: 0 }}>
              <TreasuryVoucherForm
                mode={voucherModalMode}
                canEditDatetime={canEditDatetime}
                onSaved={() => {
                  loadAccounts();
                  loadReport();
                  setVoucherModalMode(null);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {editingVoucher && (
        <div
          className="df-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget && !actionBusy) setEditingVoucher(null);
          }}
        >
          <div className="df-modal">
            <div className="df-panel-header">
              <h3 className="df-panel-title">تعديل سند #{editingVoucher.id}</h3>
              <button
                type="button"
                className="df-modal-close"
                disabled={actionBusy}
                onClick={() => setEditingVoucher(null)}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="df-panel-body">
              <div style={{ display: 'grid', gap: 10 }}>
                <div>
                  <label className="df-label">المبلغ ({activeCurrency})</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    className="df-input df-num"
                    value={editForm.amount}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, amount: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="df-label">الخزينة</label>
                  <select
                    className="df-select"
                    value={editForm.treasury_id}
                    onChange={(e) =>
                      setEditForm((prev) => ({ ...prev, treasury_id: e.target.value }))
                    }
                  >
                    {accounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="df-label">التاريخ والوقت</label>
                  <input
                    type="datetime-local"
                    className="df-input df-num"
                    disabled={!canEditDatetime}
                    value={editForm.voucher_datetime}
                    onChange={(e) =>
                      setEditForm((prev) => ({ ...prev, voucher_datetime: e.target.value }))
                    }
                  />
                </div>
                <div>
                  <label className="df-label">ملاحظات / بيان</label>
                  <input
                    type="text"
                    className="df-input"
                    value={editForm.notes}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, notes: e.target.value }))}
                  />
                </div>
              </div>
              <div className="df-tr-filter-actions">
                <button
                  type="button"
                  className="df-btn"
                  disabled={actionBusy}
                  onClick={() => setEditingVoucher(null)}
                >
                  إلغاء
                </button>
                <button type="submit" className="df-btn df-btn-warning" disabled={actionBusy}>
                  حفظ التعديل
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {transferModalOpen && (
        <div
          className="df-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget && !actionBusy) {
              setTransferError('');
              setTransferModalOpen(false);
            }
          }}
        >
          <div className="df-modal">
            <div className="df-panel-header">
              <h3 className="df-panel-title">
                تحويل من {selectedAccount?.name || 'الخزينة الحالية'}
              </h3>
              <button
                type="button"
                className="df-modal-close"
                disabled={actionBusy}
                onClick={() => {
                  setTransferError('');
                  setTransferModalOpen(false);
                }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmitTransfer} className="df-panel-body">
              {transferError && (
                <div className="df-alert df-alert-error" style={{ marginBottom: 10 }}>
                  <span>{transferError}</span>
                  <button
                    type="button"
                    className="df-alert-close"
                    onClick={() => setTransferError('')}
                  >
                    <X size={15} />
                  </button>
                </div>
              )}

              <div style={{ display: 'grid', gap: 10 }}>
                <div>
                  <label className="df-label">إلى خزينة</label>
                  <select
                    required
                    className="df-select"
                    value={transferForm.to_treasury_id}
                    onChange={(e) =>
                      setTransferForm((prev) => ({ ...prev, to_treasury_id: e.target.value }))
                    }
                  >
                    <option value="">اختر الخزينة الهدف</option>
                    {accounts
                      .filter((account) => String(account.id) !== String(selectedAccountId))
                      .map((account) => (
                        <option key={account.id} value={account.id}>
                          {account.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="df-label">المبلغ ({activeCurrency})</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    className="df-input df-num"
                    value={transferForm.amount}
                    onChange={(e) =>
                      setTransferForm((prev) => ({ ...prev, amount: e.target.value }))
                    }
                  />
                </div>
                <div>
                  <label className="df-label">ملاحظات</label>
                  <input
                    type="text"
                    className="df-input"
                    placeholder="مثال: توريد نقدية للبنك"
                    value={transferForm.notes}
                    onChange={(e) =>
                      setTransferForm((prev) => ({ ...prev, notes: e.target.value }))
                    }
                  />
                </div>
              </div>

              <div className="df-tr-filter-actions">
                <button
                  type="button"
                  className="df-btn"
                  disabled={actionBusy}
                  onClick={() => {
                    setTransferError('');
                    setTransferModalOpen(false);
                  }}
                >
                  إلغاء
                </button>
                <button type="submit" className="df-btn df-btn-warning" disabled={actionBusy}>
                  تأكيد التحويل
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}