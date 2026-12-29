import { useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { formatMoney } from '../utils/format';
import { useCompany } from '../context/CompanyContext';

const toList = (res) =>
  Array.isArray(res)
    ? res
    : Array.isArray(res?.data)
    ? res.data
    : Array.isArray(res?.items)
    ? res.items
    : [];

const toLocalDatetimeInput = (d = new Date()) => {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export default function TreasuryVoucherForm({ mode = 'out', canEditDatetime = true, onSaved }) {
  const normalizedMode = mode === 'in' ? 'in' : 'out';
  const isOut = normalizedMode === 'out';
  const { currency } = useCompany();
  const activeCurrency = currency || 'ج.م';

  const [amount, setAmount] = useState('');
  const [partyType, setPartyType] = useState(isOut ? 'supplier' : 'customer');
  const [partyId, setPartyId] = useState('');
  const [parties, setParties] = useState([]);

  const [categoryId, setCategoryId] = useState('');
  const [categories, setCategories] = useState([]);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [categoryBusy, setCategoryBusy] = useState(false);

  const [treasuryId, setTreasuryId] = useState('');
  const [treasuries, setTreasuries] = useState([]);
  const [notes, setNotes] = useState('');
  const [voucherDatetime, setVoucherDatetime] = useState(() => toLocalDatetimeInput());

  const [invoices, setInvoices] = useState([]);
  const [allocMap, setAllocMap] = useState({});
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    setPartyType(isOut ? 'supplier' : 'customer');
    setPartyId('');
    setCategoryId('');
    setInvoices([]);
    setAllocMap({});
    setMsg(null);
  }, [isOut]);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get('/treasury/accounts'),
      api.get(`/treasury/categories?type=${normalizedMode}`),
      api.get(partyType === 'supplier' ? '/purchases/suppliers' : '/customers'),
    ])
      .then(([tr, cats, pts]) => {
        if (!active) return;
        const listTr = toList(tr);
        setTreasuries(listTr);
        setTreasuryId((prev) => {
          const stillExists = listTr.some((t) => String(t.id) === String(prev));
          if (stillExists) return prev;
          const defaultCash = listTr.find((x) => x.is_system_default) || listTr[0];
          return defaultCash?.id ? String(defaultCash.id) : '';
        });

        setCategories(toList(cats));
        setParties(toList(pts));
      })
      .catch((err) => {
        if (!active || err?.status === 401) return;
        setMsg({ type: 'error', text: err?.message || 'تعذر تحميل بيانات الخزينة أو الحسابات.' });
      });

    return () => {
      active = false;
    };
  }, [normalizedMode, partyType]);

  useEffect(() => {
    let active = true;
    setInvoices([]);
    setAllocMap({});
    if (!partyId) return;

    api
      .get('/treasury/open-invoices', { params: { party_type: partyType, party_id: partyId } })
      .then((rows) => {
        if (active) setInvoices(toList(rows));
      })
      .catch(() => {
        if (active) setInvoices([]);
      });

    return () => {
      active = false;
    };
  }, [partyType, partyId]);

  const allocatedTotal = useMemo(
    () =>
      Number(
        Object.values(allocMap)
          .reduce((sum, val) => {
            const num = Number(val);
            return sum + (Number.isFinite(num) && num > 0 ? num : 0);
          }, 0)
          .toFixed(2)
      ),
    [allocMap]
  );

  const autoDistribute = () => {
    const amtNum = Number(amount);
    if (!Number.isFinite(amtNum) || amtNum <= 0) {
      return setMsg({ type: 'error', text: 'أدخل المبلغ أولاً لتوزيعه تلقائياً على الفواتير.' });
    }
    let rem = Number(amtNum.toFixed(2));
    const next = {};
    for (const inv of invoices) {
      if (rem <= 0) break;
      const invRemaining = Math.max(0, Number(inv.remaining || 0));
      if (invRemaining <= 0) continue;
      const take = Math.min(rem, invRemaining);
      next[inv.id] = take.toFixed(2);
      rem = Number((rem - take).toFixed(2));
    }
    setAllocMap(next);
  };

  const handleAddCategory = async () => {
    const name = newCategoryName.trim();
    if (!name) return;
    setCategoryBusy(true);
    setMsg(null);
    try {
      const created = await api.post('/treasury/categories', { voucher_type: normalizedMode, name });
      const item = created?.data || created;
      setCategories((prev) => [...prev, item]);
      if (item?.id) setCategoryId(String(item.id));
      setNewCategoryName('');
    } catch (err) {
      if (err?.status !== 401) {
        setMsg({ type: 'error', text: err?.message || 'تعذر إضافة البند.' });
      }
    } finally {
      setCategoryBusy(false);
    }
  };

  const handleDeleteCategory = async (catId) => {
    setCategoryBusy(true);
    setMsg(null);
    try {
      await api.delete(`/treasury/categories/${catId}`);
      setCategories((prev) => prev.filter((c) => c.id !== catId));
      if (String(categoryId) === String(catId)) setCategoryId('');
    } catch (err) {
      if (err?.status !== 401) {
        setMsg({ type: 'error', text: err?.message || 'تعذر حذف البند.' });
      }
    } finally {
      setCategoryBusy(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMsg(null);

    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      return setMsg({ type: 'error', text: 'يرجى إدخال مبلغ صحيح أكبر من صفر.' });
    }

    const selectedTreasury = treasuries.find((t) => String(t.id) === String(treasuryId));
    if (!selectedTreasury) {
      return setMsg({ type: 'error', text: 'يرجى التأكد من تهيئة جدول الخزائن في قاعدة البيانات.' });
    }

    const availableBal = Number(selectedTreasury.balance || 0);
    if (isOut && amt - availableBal > 0.01) {
      return setMsg({ type: 'error', text: 'المبلغ المطلوب صرفه أكبر من رصيد الخزينة المتاح.' });
    }

    const allocations = Object.entries(allocMap)
      .map(([invoiceId, val]) => ({
        invoice_id: Number(invoiceId),
        amount: Number(val),
      }))
      .filter((a) => Number.isInteger(a.invoice_id) && a.invoice_id > 0 && Number.isFinite(a.amount) && a.amount > 0);

    const allocSum = Number(allocations.reduce((s, a) => s + a.amount, 0).toFixed(2));
    if (partyId && invoices.length > 0 && allocSum <= 0) {
      return setMsg({ type: 'error', text: 'إجباري: حدد الفواتير المسددة على اليمين قبل الحفظ.' });
    }
    if (allocSum - amt > 0.01) {
      return setMsg({ type: 'error', text: 'مجموع التوزيع على الفواتير يتجاوز مبلغ المستند.' });
    }

    setSaving(true);
    try {
      const parsedDt = voucherDatetime ? new Date(voucherDatetime) : new Date();
      const isoDatetime = Number.isNaN(parsedDt.getTime())
        ? new Date().toISOString()
        : parsedDt.toISOString();

      await api.post('/treasury/vouchers', {
        voucher_type: normalizedMode,
        amount: Number(amt.toFixed(2)),
        treasury_id: Number(treasuryId),
        party_type: partyId ? partyType : null,
        party_id: partyId ? Number(partyId) : null,
        category_id: categoryId ? Number(categoryId) : null,
        notes: notes.trim(),
        voucher_datetime: isoDatetime,
        allocations,
      });

      setAmount('');
      setNotes('');
      setAllocMap({});
      setMsg({
        type: 'success',
        text: isOut ? 'تم حفظ فاتورة الصرف بنجاح.' : 'تم حفظ فاتورة القبض بنجاح.',
      });
      onSaved?.();
    } catch (err) {
      if (err?.status !== 401) {
        setMsg({ type: 'error', text: err?.message || 'تعذر حفظ المستند.' });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="df-page">
      <h2 className="df-title">{isOut ? 'فاتورة صرف مبلغ' : 'فاتورة قبض / توريد مبلغ'}</h2>
      {msg && (
        <div className={`df-alert df-alert-${msg.type === 'error' ? 'error' : 'info'}`}>
          {msg.text}
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
          gap: 16,
          alignItems: 'start',
        }}
      >
        <section className="df-panel">
          <div className="df-panel-header">
            <h3 className="df-panel-title">
              الفواتير المسددة {partyId && invoices.length > 0 ? '(إجباري)' : ''}
            </h3>
            {invoices.length > 0 && (
              <button type="button" className="df-btn df-btn-sm" onClick={autoDistribute}>
                توزيع تلقائي
              </button>
            )}
          </div>
          <div className="df-panel-body">
            {!partyId ? (
              <div className="df-hint">اختر مورداً أو عميلاً لعرض الفواتير المستحقة.</div>
            ) : invoices.length === 0 ? (
              <div className="df-hint">
                لا توجد فواتير مفتوحة — يُحفظ المبلغ كدفعة تحت الحساب في سجل سندات الخزينة{partyType === 'supplier' ? ' (تظهر في كشف حساب المورد)' : ' وتُزامن مع سدادات العميل'}.
              </div>
            ) : (
              <table className="df-table df-table-light">
                <thead>
                  <tr>
                    <th>الفاتورة</th>
                    <th>المتبقي</th>
                    <th>السداد</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="df-mono">{inv.invoice_number || `#${inv.id}`}</td>
                      <td className="df-num">{formatMoney(inv.remaining, activeCurrency)}</td>
                      <td>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          max={inv.remaining}
                          className="df-input df-num"
                          value={allocMap[inv.id] ?? ''}
                          onChange={(e) =>
                            setAllocMap((prev) => ({ ...prev, [inv.id]: e.target.value }))
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {partyId && invoices.length > 0 && (
              <div
                className={`df-hint ${
                  Number(amount || 0) > 0 && allocatedTotal - Number(amount || 0) > 0.01
                    ? 'is-danger'
                    : ''
                }`}
                style={{ marginTop: 8 }}
              >
                إجمالي الموزع: {formatMoney(allocatedTotal, activeCurrency)}
                {Number(amount || 0) > 0 && allocatedTotal - Number(amount || 0) > 0.01
                  ? ' — تنبيه: الموزع يتجاوز مبلغ المستند!'
                  : ''}
              </div>
            )}
          </div>
        </section>

        <form onSubmit={handleSubmit} className="df-panel">
          <div className="df-panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label className="df-label">
                {isOut ? 'المبلغ المصروف' : 'المبلغ المقبوض / المورد'} *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                className="df-input df-num"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </div>

            <div className="df-form-grid">
              <div>
                <label className="df-label">نوع الحساب</label>
                <select
                  className="df-select"
                  value={partyType}
                  onChange={(e) => {
                    setPartyType(e.target.value);
                    setPartyId('');
                  }}
                >
                  <option value="supplier">مورد</option>
                  <option value="customer">عميل</option>
                </select>
              </div>
              <div>
                <label className="df-label">الحساب (اختياري = مصروف/إيراد عام)</label>
                <select
                  className="df-select"
                  value={partyId}
                  onChange={(e) => setPartyId(e.target.value)}
                >
                  <option value="">-- بدون حساب (عام على المحل) --</option>
                  {parties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="df-label">{isOut ? 'بند الصرف' : 'بند التوريد / القبض'}</label>
              <select
                className="df-select"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                <option value="">-- اختر البند --</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                <input
                  type="text"
                  className="df-input"
                  placeholder={isOut ? 'إضافة بند صرف جديد...' : 'إضافة بند قبض جديد...'}
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                />
                <button
                  type="button"
                  className="df-btn df-btn-sm"
                  disabled={categoryBusy || !newCategoryName.trim()}
                  onClick={handleAddCategory}
                >
                  إضافة
                </button>
              </div>

              {categories.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                  {categories.map((c) => (
                    <span
                      key={c.id}
                      className="df-badge df-badge-muted"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                    >
                      <span>{c.name}</span>
                      <button
                        type="button"
                        disabled={categoryBusy}
                        onClick={() => handleDeleteCategory(c.id)}
                        title="حذف البند"
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#dc2626',
                          cursor: 'pointer',
                          padding: 0,
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="df-label">الملاحظات</label>
              <textarea
                className="df-textarea"
                rows="2"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <hr />

            <div className="df-form-grid">
              <div>
                <label className="df-label">طريقة الدفع (الخزينة)</label>
                <select
                  className="df-select"
                  value={treasuryId}
                  onChange={(e) => setTreasuryId(e.target.value)}
                >
                  {treasuries.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({formatMoney(Number(t.balance || 0), activeCurrency)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="df-label">التاريخ والوقت</label>
                <input
                  type="datetime-local"
                  className="df-input df-num"
                  value={voucherDatetime}
                  disabled={!canEditDatetime}
                  onChange={(e) => setVoucherDatetime(e.target.value)}
                />
              </div>
            </div>

            <button type="submit" disabled={saving} className="df-btn df-btn-primary">
              {saving ? 'جاري الحفظ...' : isOut ? 'اعتماد فاتورة الصرف' : 'اعتماد فاتورة القبض'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}