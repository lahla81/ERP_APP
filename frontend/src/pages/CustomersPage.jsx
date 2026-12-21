import { useEffect, useState, useCallback, useRef } from 'react';
import {
  Users,
  Search,
  Plus,
  RefreshCw,
  Pencil,
  Trash2,
  FileText,
  DollarSign,
  X,
  Check,
  ShieldAlert,
  AlertTriangle,
  Phone,
  MapPin,
  Clock,
  Tags,
} from 'lucide-react';
import { api } from '../api/client';
import { formatDateTime, formatMoney, formatQty, PAYMENT_LABELS } from '../utils/format';

const CUSTOMERS_STYLES = `
.df-cust-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
  padding: 10px 12px;
  background: #f8fafc;
  border: 1px solid var(--df-border);
  border-radius: var(--df-radius-md);
  margin-top: 10px;
}
.df-cust-check {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--df-navy);
  cursor: pointer;
}
.df-cust-check input { width: 16px; height: 16px; cursor: pointer; }
.df-cust-actions { display: inline-flex; gap: 4px; align-items: center; justify-content: center; }
.df-cust-inv-card {
  border: 1px solid var(--df-border);
  border-radius: var(--df-radius-md);
  overflow: hidden;
  margin-bottom: 10px;
}
.df-cust-inv-head {
  background: #f1f5f9;
  padding: 8px 12px;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
}
.df-cust-cat-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}
.df-cust-cat-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: #f1f5f9;
  border: 1px solid var(--df-border);
  border-radius: 999px;
  padding: 4px 10px;
  font-size: 12px;
  font-weight: 700;
  color: var(--df-navy);
}
.df-cust-cat-chip button {
  border: 0;
  background: transparent;
  color: #dc2626;
  cursor: pointer;
  display: inline-flex;
  padding: 0;
}
.df-cust-select { position: relative; width: 100%; }
.df-cust-select-trigger {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 38px;
  padding: 6px 10px;
  background: #fff;
  border: 1px solid var(--df-border-strong);
  border-radius: var(--df-radius-md);
  font-family: inherit;
  font-size: 13px;
  color: var(--df-navy);
  cursor: pointer;
  text-align: right;
}
.df-cust-select-trigger.is-empty { color: #94a3b8; }
.df-cust-select-menu {
  position: absolute;
  bottom: calc(100% + 4px);
  left: 0;
  right: 0;
  z-index: 60;
  background: #fff;
  border: 1px solid var(--df-border-strong);
  border-radius: var(--df-radius-md);
  box-shadow: 0 -10px 25px rgba(15, 23, 42, 0.14);
  max-height: 240px;
  overflow-y: auto;
  padding: 4px;
}
.df-cust-select-new {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  border: 0;
  border-bottom: 1px solid #e2e8f0;
  background: #f0f9ff;
  color: #0369a1;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 700;
  border-radius: 6px 6px 0 0;
  cursor: pointer;
  text-align: right;
}
.df-cust-select-new:hover { background: #e0f2fe; }
.df-cust-select-add-box {
  display: flex;
  gap: 6px;
  padding: 6px;
  border-bottom: 1px solid #e2e8f0;
  background: #f8fafc;
}
.df-cust-select-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 6px 8px;
  border-radius: 6px;
}
.df-cust-select-row:hover { background: #f1f5f9; }
.df-cust-select-name {
  flex: 1;
  border: 0;
  background: transparent;
  text-align: right;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--df-navy);
  cursor: pointer;
  padding: 2px 0;
}
.df-cust-select-icons { display: inline-flex; gap: 4px; align-items: center; }
.df-cust-icon-btn {
  border: 0;
  background: transparent;
  cursor: pointer;
  padding: 3px;
  border-radius: 4px;
  display: inline-flex;
  color: #64748b;
}
.df-cust-icon-btn:hover { background: #e2e8f0; color: var(--df-navy); }
.df-cust-icon-btn.is-danger:hover { background: #fee2e2; color: #dc2626; }
`;

const EMPTY_FORM = {
  name: '',
  phone1: '',
  phone2: '',
  address: '',
  category: '',
  opening_balance: '0',
  notes: '',
};

const DEFAULT_CATEGORIES = ['عادي', 'VIP', 'جملة', 'توصيل', 'صحي / كيتو'];
const CATEGORIES_STORAGE_KEY = 'erp_customer_categories';

export default function CustomersPage() {
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  // اختيار واحد فقط من خانات Checkbox (أو 'all' عند إلغاء التحديد)
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'creditors' | 'debtors' | 'inactive'

  // إدارة التصنيفات اليدوية + قائمة منسدلة مخصصة
  const [categories, setCategories] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(CATEGORIES_STORAGE_KEY) || 'null');
      return Array.isArray(saved) && saved.length ? saved : DEFAULT_CATEGORIES;
    } catch {
      return DEFAULT_CATEGORIES;
    }
  });
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');

  const [catDropdownOpen, setCatDropdownOpen] = useState(false);
  const [addingNewCat, setAddingNewCat] = useState(false);
  const [inlineNewCat, setInlineNewCat] = useState('');
  const [editingCat, setEditingCat] = useState(null);
  const [editingCatValue, setEditingCatValue] = useState('');
  const catSelectRef = useRef(null);

  const [message, setMessage] = useState({ type: '', text: '' });

  // نافذة إضافة / تعديل عميل
  const [formModal, setFormModal] = useState({ open: false, editing: null });
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [savingForm, setSavingForm] = useState(false);

  // نافذة حذف عميل
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // نافذة تحصيل / سداد
  const [paymentTarget, setPaymentTarget] = useState(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [savingPayment, setSavingPayment] = useState(false);

  // نافذة كشف الحساب بالأصناف
  const [statementState, setStatementState] = useState({
    open: false,
    loading: false,
    customer: null,
    invoices: [],
    payments: [],
  });

  const showAlert = useCallback((type, text) => {
    setMessage({ type, text });
    if (type === 'error') window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    if (!catDropdownOpen) return;
    const onDocClick = (e) => {
      if (catSelectRef.current && !catSelectRef.current.contains(e.target)) {
        setCatDropdownOpen(false);
        setAddingNewCat(false);
        setEditingCat(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [catDropdownOpen]);

  const toggleFilterMode = (mode) => {
    setFilterMode((prev) => (prev === mode ? 'all' : mode));
  };

  const saveCategoriesList = (nextList) => {
    setCategories(nextList);
    try {
      localStorage.setItem(CATEGORIES_STORAGE_KEY, JSON.stringify(nextList));
    } catch {
      // تجاهل أخطاء التخزين المحلي
    }
  };

  const handleAddCategory = (e) => {
    e.preventDefault();
    const clean = newCategoryName.trim();
    if (!clean) return;
    if (!categories.includes(clean)) {
      saveCategoriesList([...categories, clean]);
    }
    setNewCategoryName('');
  };

  const handleRemoveCategory = (cat) => {
    saveCategoriesList(categories.filter((item) => item !== cat));
  };

  const handleCreateInlineCat = () => {
    const clean = inlineNewCat.trim();
    if (!clean) return;
    if (!categories.includes(clean)) {
      saveCategoriesList([clean, ...categories]);
    }
    setFormData((p) => ({ ...p, category: clean }));
    setInlineNewCat('');
    setAddingNewCat(false);
    setCatDropdownOpen(false);
  };

  const handleSaveEditCat = (oldCat) => {
    const clean = editingCatValue.trim();
    if (!clean) return;
    const next = categories.map((item) => (item === oldCat ? clean : item));
    saveCategoriesList(Array.from(new Set(next)));
    if (formData.category === oldCat) {
      setFormData((p) => ({ ...p, category: clean }));
    }
    setEditingCat(null);
    setEditingCatValue('');
  };

  const handleDeleteInlineCat = (cat) => {
    saveCategoriesList(categories.filter((item) => item !== cat));
    if (formData.category === cat) {
      setFormData((p) => ({ ...p, category: '' }));
    }
  };

  const closeFormModal = () => {
    setFormModal({ open: false, editing: null });
    setCatDropdownOpen(false);
    setAddingNewCat(false);
    setEditingCat(null);
  };

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get('/customers', {
        params: {
          q: searchTerm.trim(),
          creditors_only: filterMode === 'creditors' ? 'true' : 'false',
          debtors_only: filterMode === 'debtors' ? 'true' : 'false',
          inactive_only: filterMode === 'inactive' ? 'true' : 'false',
        },
      });
      setCustomers(Array.isArray(data) ? data : []);
    } catch (err) {
      if (err.status !== 401) {
        showAlert('error', err.message || 'تعذر تحميل حسابات العملاء');
      }
    } finally {
      setLoading(false);
    }
  }, [searchTerm, filterMode, showAlert]);

  useEffect(() => {
    const t = setTimeout(loadCustomers, 200);
    return () => clearTimeout(t);
  }, [loadCustomers]);

  const totalDebtors = customers
    .filter((c) => Number(c.balance) > 0)
    .reduce((sum, c) => sum + Number(c.balance), 0);
  const totalCreditors = customers
    .filter((c) => Number(c.balance) < 0)
    .reduce((sum, c) => sum + Math.abs(Number(c.balance)), 0);
  const inactiveCount = customers.filter((c) => c.is_inactive).length;

  const openAddModal = () => {
    setFormData(EMPTY_FORM);
    setCatDropdownOpen(false);
    setAddingNewCat(false);
    setEditingCat(null);
    setFormModal({ open: true, editing: null });
  };

  const openEditModal = (cust) => {
    setFormData({
      name: cust.name || '',
      phone1: cust.phone1 || '',
      phone2: cust.phone2 || '',
      address: cust.address || '',
      category: cust.category || '',
      opening_balance: String(cust.opening_balance ?? 0),
      notes: cust.notes || '',
    });
    setCatDropdownOpen(false);
    setAddingNewCat(false);
    setEditingCat(null);
    setFormModal({ open: true, editing: cust });
  };

  const handleSaveCustomer = async (e) => {
    e.preventDefault();
    const cleanName = formData.name.trim();
    const cleanCategory = formData.category.trim() || 'عادي';
    if (!cleanName) return showAlert('error', 'اسم العميل مطلوب');

    setSavingForm(true);
    try {
      const payload = { ...formData, name: cleanName, category: cleanCategory };
      if (formModal.editing) {
        await api.put(`/customers/${formModal.editing.id}`, payload);
        showAlert('success', 'تم تحديث بيانات العميل بنجاح');
      } else {
        await api.post('/customers', payload);
        showAlert('success', 'تم إضافة العميل بنجاح');
      }
      if (!categories.includes(cleanCategory)) {
        saveCategoriesList([...categories, cleanCategory]);
      }
      closeFormModal();
      loadCustomers();
    } catch (err) {
      if (err.status !== 401) showAlert('error', err.message || 'تعذر حفظ بيانات العميل');
    } finally {
      setSavingForm(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await api.delete(`/customers/${deleteTarget.id}`);
      showAlert('success', res?.message || 'تم حذف العميل بنجاح');
      setDeleteTarget(null);
      loadCustomers();
    } catch (err) {
      if (err.status !== 401) showAlert('error', err.message || 'تعذر حذف العميل');
    } finally {
      setDeleting(false);
    }
  };

  const handleSavePayment = async (e) => {
    e.preventDefault();
    if (!paymentTarget) return;
    const amt = Number(paymentAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      return showAlert('error', 'أدخل مبلغاً صحيحاً أكبر من صفر');
    }
    setSavingPayment(true);
    try {
      await api.post(`/customers/${paymentTarget.id}/payments`, {
        amount: amt,
        payment_method: paymentMethod,
        notes: paymentNotes.trim(),
      });
      showAlert('success', `تم تسجيل تحصيل ${formatMoney(amt, 'ج.م')} من "${paymentTarget.name}"`);
      setPaymentTarget(null);
      setPaymentAmount('');
      setPaymentNotes('');
      loadCustomers();
    } catch (err) {
      if (err.status !== 401) showAlert('error', err.message || 'تعذر تسجيل الدفعة');
    } finally {
      setSavingPayment(false);
    }
  };

  const openStatement = async (cust) => {
    setStatementState({ open: true, loading: true, customer: cust, invoices: [], payments: [] });
    try {
      const data = await api.get(`/customers/${cust.id}/statement`);
      setStatementState({
        open: true,
        loading: false,
        customer: data?.customer || cust,
        invoices: Array.isArray(data?.invoices) ? data.invoices : [],
        payments: Array.isArray(data?.payments) ? data.payments : [],
      });
    } catch (err) {
      setStatementState((p) => ({ ...p, loading: false }));
      if (err.status !== 401) showAlert('error', err.message || 'تعذر جلب كشف الحساب');
    }
  };

  return (
    <div className="df-page">
      <style>{CUSTOMERS_STYLES}</style>

      <header className="df-topbar">
        <div className="df-topbar-brand">
          <div className="df-topbar-icon"><Users size={20} /></div>
          <div>
            <h1 className="df-topbar-title">حسابات العملاء</h1>
            <div className="df-topbar-subtitle">
              متابعة الدائنين والمدينين، الحسابات غير النشطة، آخر فاتورة بيع، وكشف الحساب التفصيلي بالأصناف
            </div>
          </div>
        </div>
        <div className="df-topbar-actions">
          <button type="button" className="df-btn" onClick={() => setCatModalOpen(true)}>
            <Tags size={15} /> إدارة التصنيفات
          </button>
          <button type="button" className="df-btn df-btn-primary" onClick={openAddModal}>
            <Plus size={15} /> إضافة عميل
          </button>
          <button type="button" className="df-btn" onClick={loadCustomers} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'df-spin' : ''} /> تحديث
          </button>
        </div>
      </header>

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

      <div className="df-stats-grid">
        <div className="df-stat-card is-navy">
          <div className="df-stat-label">عدد العملاء المعروضين</div>
          <div className="df-stat-value df-num">{customers.length}</div>
        </div>
        <div className="df-stat-card is-danger">
          <div className="df-stat-label">إجمالي المدينين (لنا عند العملاء)</div>
          <div className="df-stat-value df-num">{formatMoney(totalDebtors, 'ج.م')}</div>
        </div>
        <div className="df-stat-card is-success">
          <div className="df-stat-label">إجمالي الدائنين (للعملاء عندنا)</div>
          <div className="df-stat-value df-num">{formatMoney(totalCreditors, 'ج.م')}</div>
        </div>
        <div className="df-stat-card">
          <div className="df-stat-label">حسابات غير نشطة (+6 أشهر)</div>
          <div className="df-stat-value df-num">{inactiveCount}</div>
        </div>
      </div>

      {/* البحث + 3 Checkbox (اختيار واحد فقط) */}
      <section className="df-panel" style={{ marginBottom: 12 }}>
        <div className="df-panel-body">
          <div className="df-input-wrap">
            <span className="df-input-icon"><Search size={16} /></span>
            <input
              type="text"
              className="df-input df-input-with-icon"
              placeholder="بحث باسم العميل أو رقم الحساب أو رقم الهاتف..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="df-cust-filters">
            <label className="df-cust-check">
              <input
                type="checkbox"
                checked={filterMode === 'creditors'}
                onChange={() => toggleFilterMode('creditors')}
              />
              إظهار الدائنين فقط (لهم رصيد)
            </label>

            <label className="df-cust-check">
              <input
                type="checkbox"
                checked={filterMode === 'debtors'}
                onChange={() => toggleFilterMode('debtors')}
              />
              إظهار المدينين فقط (عليهم رصيد)
            </label>

            <label className="df-cust-check">
              <input
                type="checkbox"
                checked={filterMode === 'inactive'}
                onChange={() => toggleFilterMode('inactive')}
              />
              إظهار الحسابات غير النشطة (أكثر من 6 أشهر)
            </label>
          </div>
        </div>
      </section>

      {/* جدول العملاء */}
      <section className="df-panel">
        <div className="df-panel-body">
          <div className="df-table-wrap">
            <table className="df-table df-table-light">
              <thead>
                <tr>
                  <th className="df-text-center" style={{ width: 90 }}>رقم العميل</th>
                  <th>اسم العميل</th>
                  <th className="df-text-center">تليفون 1</th>
                  <th className="df-text-center">تليفون 2</th>
                  <th>العنوان</th>
                  <th className="df-text-center">الرصيد (دائن / مدين)</th>
                  <th className="df-text-center">التصنيف</th>
                  <th className="df-text-center">آخر فاتورة بيع</th>
                  <th className="df-text-center" style={{ width: 220 }}>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading && customers.length === 0 ? (
                  <tr>
                    <td colSpan="9" className="df-empty"><RefreshCw size={20} className="df-spin" /></td>
                  </tr>
                ) : customers.length === 0 ? (
                  <tr>
                    <td colSpan="9" className="df-empty">لا توجد حسابات مطابقة للبحث أو التصفية.</td>
                  </tr>
                ) : (
                  customers.map((c) => {
                    const bal = Number(c.balance || 0);
                    const balBadge =
                      bal > 0
                        ? { cls: 'df-badge-danger', text: `مدين: ${formatMoney(bal, 'ج.م')}` }
                        : bal < 0
                        ? { cls: 'df-badge-success', text: `دائن: ${formatMoney(Math.abs(bal), 'ج.م')}` }
                        : { cls: 'df-badge-muted', text: '0.00 (متوازن)' };
                    return (
                      <tr key={c.id}>
                        <td className="df-text-center df-mono" style={{ fontWeight: 800 }}>#{c.id}</td>
                        <td>
                          <strong style={{ color: '#1b2a4a' }}>{c.name}</strong>
                          {c.is_inactive && (
                            <span className="df-badge df-badge-warning" style={{ marginRight: 6 }}>
                              <Clock size={11} /> غير نشط
                            </span>
                          )}
                        </td>
                        <td className="df-text-center df-ltr">{c.phone1 || '—'}</td>
                        <td className="df-text-center df-ltr">{c.phone2 || '—'}</td>
                        <td>{c.address || '—'}</td>
                        <td className="df-text-center df-num">
                          <span className={`df-badge ${balBadge.cls}`}>{balBadge.text}</span>
                        </td>
                        <td className="df-text-center">
                          <span className="df-badge df-badge-info">{c.category || 'عادي'}</span>
                        </td>
                        <td className="df-text-center">
                          {c.last_invoice_at ? (
                            <div className="df-num">
                              <div className="df-mono" style={{ fontSize: 11.5, fontWeight: 700, color: '#1b2a4a' }}>
                                {c.last_invoice_number || 'فاتورة'}
                              </div>
                              <div style={{ fontSize: 10.5, color: '#64748b' }}>
                                {formatDateTime(c.last_invoice_at)}
                              </div>
                            </div>
                          ) : (
                            <span style={{ color: '#94a3b8' }}>لا يوجد</span>
                          )}
                        </td>
                        <td className="df-text-center">
                          <div className="df-cust-actions">
                            <button type="button" className="df-btn df-btn-soft-primary df-btn-sm" onClick={() => openStatement(c)} title="كشف حساب بالأصناف">
                              <FileText size={13} /> كشف
                            </button>
                            <button type="button" className="df-btn df-btn-success df-btn-sm" onClick={() => { setPaymentTarget(c); setPaymentAmount(''); setPaymentNotes(''); }} title="تسجيل سداد">
                              <DollarSign size={13} />
                            </button>
                            <button type="button" className="df-btn df-btn-sm" onClick={() => openEditModal(c)} title="تعديل">
                              <Pencil size={13} />
                            </button>
                            <button type="button" className="df-btn df-btn-soft-danger df-btn-sm" onClick={() => setDeleteTarget(c)} title="حذف العميل">
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* نافذة إضافة / تعديل عميل */}
      {formModal.open && (
        <div className="df-overlay">
          <div className="df-modal">
            <div className="df-panel-header">
              <h3 className="df-panel-title">
                <Users size={16} color="#38bdf8" />
                {formModal.editing ? `تعديل العميل #${formModal.editing.id}` : 'إضافة عميل جديد'}
              </h3>
              <button type="button" className="df-modal-close" onClick={closeFormModal}><X size={18} /></button>
            </div>
            <form onSubmit={handleSaveCustomer}>
              <div className="df-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div>
                  <label className="df-label">اسم العميل <span className="df-required">*</span></label>
                  <input type="text" required className="df-input" value={formData.name} onChange={(e) => setFormData((p) => ({ ...p, name: e.target.value }))} />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <div>
                    <label className="df-label"><Phone size={12} /> تليفون 1</label>
                    <input type="text" className="df-input df-ltr" value={formData.phone1} onChange={(e) => setFormData((p) => ({ ...p, phone1: e.target.value }))} />
                  </div>
                  <div>
                    <label className="df-label"><Phone size={12} /> تليفون 2</label>
                    <input type="text" className="df-input df-ltr" value={formData.phone2} onChange={(e) => setFormData((p) => ({ ...p, phone2: e.target.value }))} />
                  </div>
                </div>
                <div>
                  <label className="df-label"><MapPin size={12} /> العنوان</label>
                  <input type="text" className="df-input" value={formData.address} onChange={(e) => setFormData((p) => ({ ...p, address: e.target.value }))} />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <div className="df-cust-select" ref={catSelectRef}>
                    <label className="df-label">التصنيف</label>
                    <button
                      type="button"
                      className={`df-cust-select-trigger ${!formData.category ? 'is-empty' : ''}`}
                      onClick={() => {
                        setCatDropdownOpen((prev) => !prev);
                        setAddingNewCat(false);
                        setEditingCat(null);
                      }}
                    >
                      <span>{formData.category || 'اختر التصنيف...'}</span>
                      <span style={{ fontSize: 11, color: '#64748b' }}>▾</span>
                    </button>

                    {catDropdownOpen && (
                      <div className="df-cust-select-menu">
                        {!addingNewCat ? (
                          <button
                            type="button"
                            className="df-cust-select-new"
                            onClick={() => {
                              setAddingNewCat(true);
                              setEditingCat(null);
                            }}
                          >
                            <Plus size={14} /> تصنيف جديد
                          </button>
                        ) : (
                          <div className="df-cust-select-add-box">
                            <input
                              type="text"
                              className="df-input"
                              style={{ padding: '4px 8px', fontSize: 12 }}
                              placeholder="اسم التصنيف الجديد..."
                              value={inlineNewCat}
                              onChange={(e) => setInlineNewCat(e.target.value)}
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleCreateInlineCat();
                                }
                              }}
                            />
                            <button
                              type="button"
                              className="df-btn df-btn-primary df-btn-sm"
                              onClick={handleCreateInlineCat}
                            >
                              <Check size={13} />
                            </button>
                            <button
                              type="button"
                              className="df-btn df-btn-sm"
                              onClick={() => {
                                setAddingNewCat(false);
                                setInlineNewCat('');
                              }}
                            >
                              <X size={13} />
                            </button>
                          </div>
                        )}

                        {categories.map((cat) => (
                          <div key={cat} className="df-cust-select-row">
                            {editingCat === cat ? (
                              <>
                                <input
                                  type="text"
                                  className="df-input"
                                  style={{ padding: '3px 8px', fontSize: 12 }}
                                  value={editingCatValue}
                                  onChange={(e) => setEditingCatValue(e.target.value)}
                                  autoFocus
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleSaveEditCat(cat);
                                    }
                                  }}
                                />
                                <div className="df-cust-select-icons">
                                  <button
                                    type="button"
                                    className="df-cust-icon-btn"
                                    style={{ color: '#15803d' }}
                                    onClick={() => handleSaveEditCat(cat)}
                                    title="حفظ"
                                  >
                                    <Check size={14} />
                                  </button>
                                  <button
                                    type="button"
                                    className="df-cust-icon-btn"
                                    onClick={() => setEditingCat(null)}
                                    title="إلغاء"
                                  >
                                    <X size={14} />
                                  </button>
                                </div>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  className="df-cust-select-name"
                                  onClick={() => {
                                    setFormData((p) => ({ ...p, category: cat }));
                                    setCatDropdownOpen(false);
                                  }}
                                >
                                  {cat}
                                </button>
                                <div className="df-cust-select-icons">
                                  <button
                                    type="button"
                                    className="df-cust-icon-btn"
                                    onClick={() => {
                                      setEditingCat(cat);
                                      setEditingCatValue(cat);
                                      setAddingNewCat(false);
                                    }}
                                    title="تعديل التصنيف"
                                  >
                                    <Pencil size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    className="df-cust-icon-btn is-danger"
                                    onClick={() => handleDeleteInlineCat(cat)}
                                    title="حذف التصنيف"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="df-label">رصيد افتتاحي (+ مدين / - دائن)</label>
                    <input type="number" step="any" className="df-input df-num" value={formData.opening_balance} onChange={(e) => setFormData((p) => ({ ...p, opening_balance: e.target.value }))} />
                  </div>
                </div>
              </div>
              <div className="df-modal-footer">
                <button type="button" className="df-btn" onClick={closeFormModal}>إلغاء</button>
                <button type="submit" className="df-btn df-btn-primary" disabled={savingForm}>
                  {savingForm ? 'جاري الحفظ...' : 'حفظ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* نافذة إدارة التصنيفات المحفوظة */}
      {catModalOpen && (
        <div className="df-overlay">
          <div className="df-modal">
            <div className="df-panel-header">
              <h3 className="df-panel-title"><Tags size={16} color="#38bdf8" /> إدارة تصنيفات العملاء</h3>
              <button type="button" className="df-modal-close" onClick={() => setCatModalOpen(false)}><X size={18} /></button>
            </div>
            <div className="df-modal-body">
              <form onSubmit={handleAddCategory} style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  className="df-input"
                  placeholder="اسم تصنيف جديد..."
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                />
                <button type="submit" className="df-btn df-btn-primary">
                  <Plus size={14} /> إضافة
                </button>
              </form>
              <div className="df-cust-cat-chips">
                {categories.map((cat) => (
                  <span key={cat} className="df-cust-cat-chip">
                    {cat}
                    <button type="button" onClick={() => handleRemoveCategory(cat)} title="حذف التصنيف">
                      <X size={13} />
                    </button>
                  </span>
                ))}
              </div>
            </div>
            <div className="df-modal-footer">
              <button type="button" className="df-btn" onClick={() => setCatModalOpen(false)}>إغلاق</button>
            </div>
          </div>
        </div>
      )}

      {/* نافذة تأكيد حذف العميل */}
      {deleteTarget && (
        <div className="df-overlay">
          <div className="df-modal">
            <div className="df-panel-header">
              <h3 className="df-panel-title"><AlertTriangle size={16} color="#fbbf24" /> تأكيد حذف العميل</h3>
              <button type="button" className="df-modal-close" onClick={() => setDeleteTarget(null)}><X size={18} /></button>
            </div>
            <div className="df-modal-body">
              <p style={{ margin: 0 }}>
                هل أنت متأكد من حذف العميل <strong>{deleteTarget.name}</strong> (#{deleteTarget.id})؟
                سيتم حذف سجل المدفوعات اليدوية المرتبط به (تظل فواتير المبيعات محفوظة في السجل العام).
              </p>
            </div>
            <div className="df-modal-footer">
              <button type="button" className="df-btn" onClick={() => setDeleteTarget(null)}>إلغاء</button>
              <button type="button" className="df-btn df-btn-danger" disabled={deleting} onClick={handleConfirmDelete}>
                {deleting ? 'جاري الحذف...' : 'حذف نهائي'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* نافذة تسجيل دفعة سداد */}
      {paymentTarget && (
        <div className="df-overlay">
          <div className="df-modal">
            <div className="df-panel-header">
              <h3 className="df-panel-title"><DollarSign size={16} color="#4ade80" /> تسجيل دفعة من: {paymentTarget.name}</h3>
              <button type="button" className="df-modal-close" onClick={() => setPaymentTarget(null)}><X size={18} /></button>
            </div>
            <form onSubmit={handleSavePayment}>
              <div className="df-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div>
                  <label className="df-label">المبلغ المحصّل (ج.م)</label>
                  <input type="number" step="any" min="0.01" required className="df-input df-num" value={paymentAmount} onChange={(e) => setPaymentAmount(e.target.value)} />
                </div>
                <div>
                  <label className="df-label">طريقة الدفع</label>
                  <select className="df-select" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                    <option value="cash">نقدي</option>
                    <option value="visa">فيزا</option>
                    <option value="instapay">إنستاباي</option>
                    <option value="wallet">محفظة</option>
                  </select>
                </div>
                <div>
                  <label className="df-label">ملاحظات</label>
                  <input type="text" className="df-input" value={paymentNotes} onChange={(e) => setPaymentNotes(e.target.value)} placeholder="اختياري..." />
                </div>
              </div>
              <div className="df-modal-footer">
                <button type="button" className="df-btn" onClick={() => setPaymentTarget(null)}>إلغاء</button>
                <button type="submit" className="df-btn df-btn-success" disabled={savingPayment}>
                  {savingPayment ? 'جاري التسجيل...' : 'تأكيد التحصيل'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* نافذة كشف الحساب بالأصناف */}
      {statementState.open && (
        <div className="df-overlay">
          <div className="df-modal df-modal-lg">
            <div className="df-panel-header">
              <h3 className="df-panel-title">
                <FileText size={16} color="#38bdf8" />
                كشف حساب بالأصناف — {statementState.customer?.name} (#{statementState.customer?.id})
              </h3>
              <button type="button" className="df-modal-close" onClick={() => setStatementState((p) => ({ ...p, open: false }))}><X size={18} /></button>
            </div>
            <div className="df-modal-body" style={{ maxHeight: '72vh', overflowY: 'auto' }}>
              {statementState.loading ? (
                <div className="df-empty"><RefreshCw size={20} className="df-spin" /></div>
              ) : (
                <>
                  <h4 style={{ margin: '0 0 8px', color: '#1b2a4a' }}>فواتير المبيعات وتفاصيل الأصناف ({statementState.invoices.length})</h4>
                  {statementState.invoices.length === 0 ? (
                    <div className="df-empty">لا توجد فواتير مبيعات مسجلة لهذا العميل.</div>
                  ) : (
                    statementState.invoices.map((inv) => (
                      <div key={inv.id} className="df-cust-inv-card">
                        <div className="df-cust-inv-head df-num">
                          <span><strong>{inv.invoice_number}</strong> • {formatDateTime(inv.created_at)}</span>
                          <span>
                            الإجمالي: <strong>{formatMoney(inv.total_amount, 'ج.م')}</strong> | المسدد: {formatMoney(inv.paid_amount, 'ج.م')} | المتبقي: <strong style={{ color: Number(inv.remaining_amount) > 0 ? '#dc2626' : '#15803d' }}>{formatMoney(inv.remaining_amount, 'ج.م')}</strong>
                          </span>
                        </div>
                        <table className="df-table df-table-light">
                          <thead>
                            <tr>
                              <th>الصنف</th>
                              <th className="df-text-center">الكمية</th>
                              <th className="df-text-center">السعر</th>
                              <th className="df-text-left">الإجمالي</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(inv.items || []).map((item) => (
                              <tr key={item.id}>
                                <td>{item.product_name}</td>
                                <td className="df-text-center df-num">{formatQty(item.quantity)}</td>
                                <td className="df-text-center df-num">{formatMoney(item.unit_price, 'ج.م')}</td>
                                <td className="df-text-left df-num">{formatMoney(item.subtotal, 'ج.م')}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ))
                  )}

                  <h4 style={{ margin: '14px 0 8px', color: '#1b2a4a' }}>سدادات العميل اليدوية ({statementState.payments.length})</h4>
                  {statementState.payments.length === 0 ? (
                    <div className="df-empty" style={{ padding: 14 }}>لا توجد سدادات يدوية مسجلة.</div>
                  ) : (
                    <table className="df-table df-table-light">
                      <thead>
                        <tr>
                          <th>التاريخ</th>
                          <th className="df-text-center">المبلغ</th>
                          <th className="df-text-center">طريقة الدفع</th>
                          <th>ملاحظات</th>
                        </tr>
                      </thead>
                      <tbody>
                        {statementState.payments.map((pay) => (
                          <tr key={pay.id}>
                            <td>{formatDateTime(pay.created_at)}</td>
                            <td className="df-text-center df-num" style={{ color: '#15803d', fontWeight: 700 }}>{formatMoney(pay.amount, 'ج.م')}</td>
                            <td className="df-text-center">{PAYMENT_LABELS[pay.payment_method] || pay.payment_method}</td>
                            <td>{pay.notes || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </>
              )}
            </div>
            <div className="df-modal-footer">
              <button type="button" className="df-btn" onClick={() => setStatementState((p) => ({ ...p, open: false }))}>إغلاق</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
