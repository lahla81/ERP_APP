import { useCallback, useEffect, useState } from 'react';
import { Settings, Wallet, Plus, RefreshCw, Lock, CheckCircle2, AlertCircle, Save } from 'lucide-react';
import { api } from '../api/client';
import { formatMoney } from '../utils/format';
import { useCompany } from '../context/CompanyContext';
import '../styles/settings.css';

const STORAGE_KEY = 'erp_system_settings_v1';

const DEFAULT_PREFS = {
  date_format: 'YYYY-MM-DD',
  time_format: '12h',
  printer_size: '80mm',
  batch_policy: 'FEFO_FIFO',
  expiry_alert_days: 30,
  require_open_shift: true,
  require_drawer_count: true,
  hide_cost_from_cashier: true,
};

export default function SettingsPage() {
  const { currency } = useCompany();
  const activeCurrency = currency || 'ج.م';

  const [tab, setTab] = useState('treasuries');
  const [prefs, setPrefs] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      return { ...DEFAULT_PREFS, ...(saved || {}) };
    } catch {
      return DEFAULT_PREFS;
    }
  });

  const [accounts, setAccounts] = useState([]);
  const [loadingAcc, setLoadingAcc] = useState(false);
  const [newName, setNewName] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [savingAcc, setSavingAcc] = useState(false);
  const [alert, setAlert] = useState(null);

  const loadAccounts = useCallback(async () => {
    setLoadingAcc(true);
    try {
      const data = await api.get('/treasury/accounts', { params: { include_inactive: 'true' } });
      setAccounts(Array.isArray(data) ? data : []);
    } catch (err) {
      if (err?.status !== 401) {
        setAlert({ type: 'error', text: err?.message || 'تعذر تحميل الخزائن' });
      }
    } finally {
      setLoadingAcc(false);
    }
  }, []);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  const handleAddAccount = async (e) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean) return setAlert({ type: 'error', text: 'أدخل اسم الخزينة الجديدة' });
    setSavingAcc(true);
    setAlert(null);
    try {
      await api.post('/treasury/accounts', {
        name: clean,
        opening_balance: Number(openingBalance || 0),
      });
      setNewName('');
      setOpeningBalance('0');
      setAlert({ type: 'success', text: `تمت إضافة الخزينة "${clean}" بنجاح` });
      await loadAccounts();
    } catch (err) {
      if (err?.status !== 401) {
        setAlert({ type: 'error', text: err?.message || 'تعذر إضافة الخزينة' });
      }
    } finally {
      setSavingAcc(false);
    }
  };

  const handleToggleAccount = async (acc) => {
    if (acc.is_system_default) return;
    setAlert(null);
    try {
      await api.patch(`/treasury/accounts/${acc.id}/toggle-active`);
      setAlert({ type: 'success', text: `تم تحديث حالة الخزينة "${acc.name}"` });
      await loadAccounts();
    } catch (err) {
      if (err?.status !== 401) {
        setAlert({ type: 'error', text: err?.message || 'تعذر تغيير حالة الخزينة' });
      }
    }
  };

  const handleSavePrefs = (e) => {
    e.preventDefault();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
      setAlert({ type: 'success', text: 'تم حفظ الإعدادات التشغيلية بنجاح' });
    } catch {
      setAlert({ type: 'error', text: 'تعذر حفظ الإعدادات محلياً' });
    }
  };

  return (
    <div className="df-page">
      <header className="df-topbar">
        <div className="df-topbar-brand">
          <div className="df-topbar-icon">
            <Settings size={20} />
          </div>
          <div>
            <h1 className="df-topbar-title">إعدادات النظام</h1>
            <div className="df-topbar-subtitle">
              إدارة الخزائن (مع ثبات درج النقدية الافتراضي)، تنسيق التاريخ والوقت، والطباعة
            </div>
          </div>
        </div>
        <div className="df-topbar-actions">
          <button type="button" className="df-btn" onClick={loadAccounts} disabled={loadingAcc}>
            <RefreshCw size={15} className={loadingAcc ? 'df-spin' : ''} /> تحديث
          </button>
        </div>
      </header>

      {alert && (
        <div className={`df-alert df-alert-${alert.type === 'success' ? 'success' : 'error'}`}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            {alert.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            {alert.text}
          </span>
        </div>
      )}

      <div className="df-set-tabs">
        <button
          type="button"
          className={`df-set-tab ${tab === 'treasuries' ? 'active' : ''}`}
          onClick={() => setTab('treasuries')}
        >
          <Wallet size={14} style={{ verticalAlign: 'middle', marginLeft: 6 }} />
          الخزائن وطرق الدفع
        </button>
        <button
          type="button"
          className={`df-set-tab ${tab === 'general' ? 'active' : ''}`}
          onClick={() => setTab('general')}
        >
          التاريخ والوقت والطباعة
        </button>
      </div>

      {tab === 'treasuries' ? (
        <section className="df-panel">
          <div className="df-panel-header is-light">
            <h3 className="df-panel-title">الخزائن المسجلة</h3>
            <span className="df-badge df-badge-info">درج النقدية ثابت ولا يُحذف</span>
          </div>
          <div className="df-panel-body">
            <form onSubmit={handleAddAccount} className="df-set-add-row">
              <div>
                <label className="df-label">اسم خزينة جديدة (مثل: فيزا، إنستاباي، محفظة)</label>
                <input
                  type="text"
                  className="df-input"
                  placeholder="أدخل اسم الخزينة..."
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
              </div>
              <div>
                <label className="df-label">رصيد افتتاحي ({activeCurrency})</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="df-input df-num"
                  value={openingBalance}
                  onChange={(e) => setOpeningBalance(e.target.value)}
                />
              </div>
              <button type="submit" className="df-btn df-btn-primary" disabled={savingAcc}>
                <Plus size={15} /> إضافة خزينة
              </button>
            </form>

            <div className="df-table-wrap">
              <table className="df-table df-table-light">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>اسم الخزينة</th>
                    <th className="df-text-center">النوع</th>
                    <th className="df-text-center">الرصيد الحالي</th>
                    <th className="df-text-center">الحالة</th>
                    <th className="df-text-center">إجراء</th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.length === 0 ? (
                    <tr>
                      <td colSpan="6" className="df-empty">
                        لا توجد خزائن مسجلة.
                      </td>
                    </tr>
                  ) : (
                    accounts.map((acc) => (
                      <tr key={acc.id}>
                        <td className="df-mono">#{acc.id}</td>
                        <td>
                          <strong>{acc.name}</strong>
                        </td>
                        <td className="df-text-center">
                          {acc.is_system_default ? (
                            <span className="df-badge df-badge-info">
                              <Lock size={11} /> افتراضية ثابتة
                            </span>
                          ) : (
                            <span className="df-badge df-badge-muted">مضافة</span>
                          )}
                        </td>
                        <td className="df-text-center df-num">
                          {formatMoney(acc.balance, activeCurrency)}
                        </td>
                        <td className="df-text-center">
                          <span className={`df-badge ${acc.is_active ? 'df-badge-success' : 'df-badge-danger'}`}>
                            {acc.is_active ? 'نشطة' : 'معطلة'}
                          </span>
                        </td>
                        <td className="df-text-center">
                          {acc.is_system_default ? (
                            <span style={{ fontSize: 12, color: '#64748b' }}>ثابتة</span>
                          ) : (
                            <button
                              type="button"
                              className="df-btn df-btn-sm"
                              onClick={() => handleToggleAccount(acc)}
                            >
                              {acc.is_active ? 'تعطيل' : 'تفعيل'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ) : (
        <form onSubmit={handleSavePrefs} className="df-panel">
          <div className="df-panel-header is-light">
            <h3 className="df-panel-title">تنسيق التاريخ والوقت وإعدادات التشغيل</h3>
          </div>
          <div className="df-panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="df-set-grid">
              <div>
                <label className="df-label">تنسيق التاريخ</label>
                <select
                  className="df-select"
                  value={prefs.date_format}
                  onChange={(e) => setPrefs((p) => ({ ...p, date_format: e.target.value }))}
                >
                  <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                  <option value="DD-MM-YYYY">DD-MM-YYYY</option>
                </select>
              </div>
              <div>
                <label className="df-label">تنسيق الوقت</label>
                <select
                  className="df-select"
                  value={prefs.time_format}
                  onChange={(e) => setPrefs((p) => ({ ...p, time_format: e.target.value }))}
                >
                  <option value="12h">12 ساعة (AM/PM)</option>
                  <option value="24h">24 ساعة</option>
                </select>
              </div>
              <div>
                <label className="df-label">مقاس الطابعة</label>
                <select
                  className="df-select"
                  value={prefs.printer_size}
                  onChange={(e) => setPrefs((p) => ({ ...p, printer_size: e.target.value }))}
                >
                  <option value="80mm">حرارية 80mm</option>
                  <option value="A4">A4</option>
                </select>
              </div>
              <div>
                <label className="df-label">سياسة صرف التشغيلات</label>
                <select
                  className="df-select"
                  value={prefs.batch_policy}
                  onChange={(e) => setPrefs((p) => ({ ...p, batch_policy: e.target.value }))}
                >
                  <option value="FEFO_FIFO">الأقرب انتهاءً ثم الأقدم (FEFO ← FIFO)</option>
                  <option value="FIFO">الأقدم شراءً (FIFO)</option>
                </select>
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={prefs.require_open_shift}
                  onChange={(e) => setPrefs((p) => ({ ...p, require_open_shift: e.target.checked }))}
                />
                إلزام فتح وردية قبل البيع
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={prefs.require_drawer_count}
                  onChange={(e) => setPrefs((p) => ({ ...p, require_drawer_count: e.target.checked }))}
                />
                إلزام جرد الدرج عند إغلاق الوردية
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={prefs.hide_cost_from_cashier}
                  onChange={(e) => setPrefs((p) => ({ ...p, hide_cost_from_cashier: e.target.checked }))}
                />
                إخفاء سعر التكلفة عن الكاشير
              </label>
            </div>

            <div>
              <button type="submit" className="df-btn df-btn-primary">
                <Save size={15} /> حفظ الإعدادات
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
