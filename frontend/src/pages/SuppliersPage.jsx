import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Search,
  Plus,
  RefreshCw,
  Pencil,
  Trash2,
  FileText,
  X,
  Check,
  ShieldAlert,
  AlertTriangle,
  Phone,
  MapPin,
} from 'lucide-react';
import { api } from '../api/client';
import { formatDateTime, formatMoney } from '../utils/format';
import { useCompany } from '../context/CompanyContext';
import '../styles/suppliers.css';

const EMPTY_FORM = {
  name: '',
  phone: '',
  address: '',
};

export default function SuppliersPage() {
  const { currency } = useCompany();
  const activeCurrency = currency || 'ج.م';

  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [message, setMessage] = useState({ type: '', text: '' });

  const [formModal, setFormModal] = useState({ open: false, editing: null });
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [savingForm, setSavingForm] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [statementState, setStatementState] = useState({
    open: false,
    loading: false,
    supplier: null,
    invoices: [],
    returns: [],
    vouchers: [],
  });

  const [invoiceModal, setInvoiceModal] = useState({
    open: false,
    loading: false,
    invoice: null,
    items: [],
  });

  const showAlert = useCallback((type, text) => {
    setMessage({ type, text });
    if (type === 'error') window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const loadSuppliers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get('/suppliers', { params: { q: searchTerm.trim() } });
      setSuppliers(Array.isArray(data) ? data : []);
    } catch (err) {
      if (err?.status !== 401) {
        showAlert('error', err?.message || 'تعذر تحميل قائمة الموردين');
      }
    } finally {
      setLoading(false);
    }
  }, [searchTerm, showAlert]);

  useEffect(() => {
    const t = setTimeout(loadSuppliers, 200);
    return () => clearTimeout(t);
  }, [loadSuppliers]);

  const totals = useMemo(() => {
    return suppliers.reduce(
      (acc, s) => {
        acc.purchased += Number(s.total_purchased || 0);
        acc.balance += Number(s.balance || 0);
        acc.returns += Number(s.total_returns || 0);
        return acc;
      },
      { purchased: 0, balance: 0, returns: 0 }
    );
  }, [suppliers]);

  const openAddModal = () => {
    setFormData(EMPTY_FORM);
    setFormModal({ open: true, editing: null });
  };

  const openEditModal = (sup) => {
    setFormData({
      name: sup.name || '',
      phone: sup.phone || '',
      address: sup.address || '',
    });
    setFormModal({ open: true, editing: sup });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const cleanName = formData.name.trim();
    if (!cleanName) return showAlert('error', 'اسم المورد مطلوب');

    setSavingForm(true);
    try {
      const payload = {
        name: cleanName,
        phone: formData.phone.trim(),
        address: formData.address.trim(),
      };
      if (formModal.editing) {
        await api.put(`/suppliers/${formModal.editing.id}`, payload);
        showAlert('success', 'تم تحديث بيانات المورد بنجاح');
      } else {
        await api.post('/suppliers', payload);
        showAlert('success', 'تم إضافة المورد بنجاح');
      }
      setFormModal({ open: false, editing: null });
      loadSuppliers();
    } catch (err) {
      if (err?.status !== 401) showAlert('error', err?.message || 'تعذر حفظ بيانات المورد');
    } finally {
      setSavingForm(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await api.delete(`/suppliers/${deleteTarget.id}`);
      showAlert('success', res?.message || 'تم حذف المورد بنجاح');
      setDeleteTarget(null);
      loadSuppliers();
    } catch (err) {
      if (err?.status !== 401) showAlert('error', err?.message || 'تعذر حذف المورد');
    } finally {
      setDeleting(false);
    }
  };

  const openStatement = async (sup) => {
    setInvoiceModal({ open: false, loading: false, invoice: null, items: [] });
    setStatementState({
      open: true,
      loading: true,
      supplier: sup,
      invoices: [],
      returns: [],
      vouchers: [],
    });
    try {
      const data = await api.get(`/suppliers/${sup.id}/statement`);
      setStatementState({
        open: true,
        loading: false,
        supplier: data?.supplier || sup,
        invoices: Array.isArray(data?.invoices) ? data.invoices : [],
        returns: Array.isArray(data?.returns) ? data.returns : [],
        vouchers: Array.isArray(data?.vouchers) ? data.vouchers : [],
      });
    } catch (err) {
      setStatementState((p) => ({ ...p, loading: false }));
      if (err?.status !== 401) showAlert('error', err?.message || 'تعذر جلب كشف الحساب');
    }
  };

  const handleOpenInvoiceModal = async (inv) => {
    setInvoiceModal({ open: true, loading: true, invoice: inv, items: [] });
    try {
      const items = await api.get(`/purchases/invoices/${inv.id}/items`);
      setInvoiceModal({
        open: true,
        loading: false,
        invoice: inv,
        items: Array.isArray(items) ? items : [],
      });
    } catch (err) {
      setInvoiceModal((prev) => ({ ...prev, loading: false }));
      if (err?.status !== 401) {
        showAlert('error', err?.message || 'تعذر جلب أصناف الفاتورة');
      }
    }
  };

  const closeInvoiceModal = () => {
    setInvoiceModal({ open: false, loading: false, invoice: null, items: [] });
  };

  return (
    <div className="df-page">
      <header className="df-topbar">
        <div className="df-topbar-brand">
          <div className="df-topbar-icon">
            <Building2 size={20} />
          </div>
          <div>
            <h1 className="df-topbar-title">إدارة الموردين</h1>
            <div className="df-topbar-subtitle">
              متابعة بيانات الموردين، فواتير الشراء، المرتجعات، وسندات الصرف من الخزينة
            </div>
          </div>
        </div>
        <div className="df-topbar-actions">
          <button type="button" className="df-btn df-btn-primary" onClick={openAddModal}>
            <Plus size={15} /> إضافة مورد
          </button>
          <button type="button" className="df-btn" onClick={loadSuppliers} disabled={loading}>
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
          <button
            type="button"
            className="df-alert-close"
            onClick={() => setMessage({ type: '', text: '' })}
          >
            <X size={16} />
          </button>
        </div>
      )}

      <div className="df-stats-grid">
        <div className="df-stat-card is-navy">
          <div className="df-stat-label">عدد الموردين</div>
          <div className="df-stat-value df-num">{suppliers.length}</div>
        </div>
        <div className="df-stat-card">
          <div className="df-stat-label">إجمالي المشتريات</div>
          <div className="df-stat-value df-num">{formatMoney(totals.purchased, activeCurrency)}</div>
        </div>
        <div className="df-stat-card is-warning">
          <div className="df-stat-label">إجمالي المرتجعات</div>
          <div className="df-stat-value df-num">{formatMoney(totals.returns, activeCurrency)}</div>
        </div>
        <div className="df-stat-card is-danger">
          <div className="df-stat-label">صافي الرصيد المفتوح</div>
          <div className="df-stat-value df-num">{formatMoney(totals.balance, activeCurrency)}</div>
        </div>
      </div>

      <section className="df-panel" style={{ marginBottom: 12 }}>
        <div className="df-panel-body">
          <div className="df-input-wrap">
            <span className="df-input-icon">
              <Search size={16} />
            </span>
            <input
              type="text"
              className="df-input df-input-with-icon"
              placeholder="بحث باسم المورد أو رقم الهاتف..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </div>
      </section>

      <section className="df-panel">
        <div className="df-panel-body">
          <div className="df-table-wrap">
            <table className="df-table df-table-light">
              <thead>
                <tr>
                  <th className="df-text-center" style={{ width: 90 }}>#</th>
                  <th>اسم المورد</th>
                  <th className="df-text-center">الهاتف</th>
                  <th>العنوان</th>
                  <th className="df-text-center">عدد الفواتير</th>
                  <th className="df-text-center">إجمالي المشتريات</th>
                  <th className="df-text-center">الرصيد المتبقي</th>
                  <th className="df-text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {loading && suppliers.length === 0 ? (
                  <tr>
                    <td colSpan="8" className="df-empty">
                      <RefreshCw size={20} className="df-spin" />
                    </td>
                  </tr>
                ) : suppliers.length === 0 ? (
                  <tr>
                    <td colSpan="8" className="df-empty">
                      لا توجد بيانات موردين مطابقة للبحث.
                    </td>
                  </tr>
                ) : (
                  suppliers.map((s) => (
                    <tr key={s.id}>
                      <td className="df-text-center df-mono">#{s.id}</td>
                      <td>
                        <strong>{s.name}</strong>
                      </td>
                      <td className="df-text-center df-ltr">{s.phone || '—'}</td>
                      <td>{s.address || '—'}</td>
                      <td className="df-text-center df-num">{s.invoice_count || 0}</td>
                      <td className="df-text-center df-num">
                        {formatMoney(s.total_purchased || 0, activeCurrency)}
                      </td>
                      <td className="df-text-center df-num">
                        <span
                          className={`df-badge ${
                            Number(s.balance || 0) > 0 ? 'df-badge-danger' : 'df-badge-success'
                          }`}
                        >
                          {formatMoney(s.balance || 0, activeCurrency)}
                        </span>
                      </td>
                      <td className="df-text-center">
                        <div className="df-sup-actions">
                          <button
                            type="button"
                            className="df-btn df-btn-soft-primary df-btn-sm"
                            onClick={() => openStatement(s)}
                          >
                            <FileText size={13} /> كشف حساب
                          </button>
                          <button
                            type="button"
                            className="df-btn df-btn-sm"
                            onClick={() => openEditModal(s)}
                            title="تعديل"
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            className="df-btn df-btn-soft-danger df-btn-sm"
                            onClick={() => setDeleteTarget(s)}
                            title="حذف"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {formModal.open && (
        <div className="df-overlay">
          <div className="df-modal">
            <div className="df-panel-header">
              <h3 className="df-panel-title">
                <Building2 size={16} color="#38bdf8" />
                {formModal.editing ? `تعديل المورد #${formModal.editing.id}` : 'إضافة مورد جديد'}
              </h3>
              <button
                type="button"
                className="df-modal-close"
                onClick={() => setFormModal({ open: false, editing: null })}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSave}>
              <div className="df-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div>
                  <label className="df-label">
                    اسم المورد <span className="df-required">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    className="df-input"
                    value={formData.name}
                    onChange={(e) => setFormData((p) => ({ ...p, name: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="df-label">
                    <Phone size={12} /> الهاتف
                  </label>
                  <input
                    type="text"
                    className="df-input df-ltr"
                    value={formData.phone}
                    onChange={(e) => setFormData((p) => ({ ...p, phone: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="df-label">
                    <MapPin size={12} /> العنوان
                  </label>
                  <input
                    type="text"
                    className="df-input"
                    value={formData.address}
                    onChange={(e) => setFormData((p) => ({ ...p, address: e.target.value }))}
                  />
                </div>
              </div>
              <div className="df-modal-footer">
                <button
                  type="button"
                  className="df-btn"
                  onClick={() => setFormModal({ open: false, editing: null })}
                >
                  إلغاء
                </button>
                <button type="submit" className="df-btn df-btn-primary" disabled={savingForm}>
                  {savingForm ? 'جاري الحفظ...' : 'حفظ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="df-overlay">
          <div className="df-modal">
            <div className="df-panel-header">
              <h3 className="df-panel-title">
                <AlertTriangle size={16} color="#fbbf24" /> تأكيد حذف المورد
              </h3>
              <button
                type="button"
                className="df-modal-close"
                onClick={() => setDeleteTarget(null)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="df-modal-body">
              <p style={{ margin: 0 }}>
                هل أنت متأكد من حذف المورد <strong>{deleteTarget.name}</strong>؟
                (يُمنع الحذف إذا كان مرتبطاً بفواتير مشتريات).
              </p>
            </div>
            <div className="df-modal-footer">
              <button type="button" className="df-btn" onClick={() => setDeleteTarget(null)}>
                إلغاء
              </button>
              <button
                type="button"
                className="df-btn df-btn-danger"
                disabled={deleting}
                onClick={handleConfirmDelete}
              >
                {deleting ? 'جاري الحذف...' : 'حذف نهائي'}
              </button>
            </div>
          </div>
        </div>
      )}

      {statementState.open && (
        <div className="df-overlay">
          <div className="df-modal df-modal-lg">
            <div className="df-panel-header">
              <h3 className="df-panel-title">
                <FileText size={16} color="#38bdf8" />
                كشف حساب المورد — {statementState.supplier?.name}
              </h3>
              <button
                type="button"
                className="df-modal-close"
                onClick={() => setStatementState((p) => ({ ...p, open: false }))}
              >
                <X size={18} />
              </button>
            </div>
            <div className="df-modal-body" style={{ maxHeight: '72vh', overflowY: 'auto' }}>
              {statementState.loading ? (
                <div className="df-empty">
                  <RefreshCw size={20} className="df-spin" />
                </div>
              ) : (
                <>
                  <h4 style={{ margin: 0 }}>فواتير الشراء ({statementState.invoices.length})</h4>
                  {statementState.invoices.length === 0 ? (
                    <div className="df-empty">لا توجد فواتير شراء مسجلة.</div>
                  ) : (
                    statementState.invoices.map((inv) => (
                      <div key={inv.id} className="df-sup-card">
                        <div className="df-sup-card-head df-num">
                          <span>
                            <strong>{inv.invoice_number}</strong> • {formatDateTime(inv.created_at)}
                          </span>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                            <span>
                              الإجمالي: <strong>{formatMoney(inv.total_amount, activeCurrency)}</strong>
                            </span>
                            <button
                              type="button"
                              className="df-btn df-btn-soft-primary df-btn-sm"
                              onClick={() => handleOpenInvoiceModal(inv)}
                            >
                              <FileText size={13} /> عرض الفاتورة
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}

                  <h4 style={{ margin: '10px 0 0' }}>مرتجعات المشتريات ({statementState.returns.length})</h4>
                  {statementState.returns.length === 0 ? (
                    <div className="df-empty">لا توجد مرتجعات مسجلة.</div>
                  ) : (
                    statementState.returns.map((ret) => (
                      <div key={ret.id} className="df-sup-card">
                        <div className="df-sup-card-head df-num">
                          <span>
                            <strong>{ret.return_number}</strong> • {formatDateTime(ret.created_at)}
                          </span>
                          <span>
                            القيمة: <strong>{formatMoney(ret.total_amount, activeCurrency)}</strong>
                          </span>
                        </div>
                      </div>
                    ))
                  )}

                  <h4 style={{ margin: '10px 0 0' }}>سندات الخزينة ({statementState.vouchers.length})</h4>
                  {statementState.vouchers.length === 0 ? (
                    <div className="df-empty">لا توجد سندات مسجلة.</div>
                  ) : (
                    statementState.vouchers.map((v) => (
                      <div key={v.id} className="df-sup-card">
                        <div className="df-sup-card-head df-num">
                          <span>
                            <strong>#{v.id}</strong> ({v.voucher_type === 'out' ? 'صرف' : 'قبض'}) •{' '}
                            {formatDateTime(v.voucher_datetime || v.created_at)}
                          </span>
                          <span>
                            المبلغ: <strong>{formatMoney(v.amount, activeCurrency)}</strong>
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </>
              )}
            </div>
            <div className="df-modal-footer">
              <button
                type="button"
                className="df-btn"
                onClick={() => setStatementState((p) => ({ ...p, open: false }))}
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {invoiceModal.open && (
        <div
          className="df-overlay"
          style={{ zIndex: 1200 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) closeInvoiceModal();
          }}
        >
          <div className="df-modal df-modal-lg">
            <div className="df-panel-header">
              <h3 className="df-panel-title">
                <FileText size={16} color="#38bdf8" />
                تفاصيل فاتورة الشراء {invoiceModal.invoice?.invoice_number || ''}
              </h3>
              <button type="button" className="df-modal-close" onClick={closeInvoiceModal}>
                <X size={18} />
              </button>
            </div>

            <div className="df-modal-body" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
              {invoiceModal.loading ? (
                <div className="df-empty">
                  <RefreshCw size={20} className="df-spin" />
                </div>
              ) : (
                <>
                  <div className="df-sup-card">
                    <div className="df-sup-card-head df-num">
                      <span>
                        المورد: <strong>{statementState.supplier?.name || '—'}</strong>
                      </span>
                      <span>
                        التاريخ: <strong>{formatDateTime(invoiceModal.invoice?.created_at)}</strong>
                      </span>
                      <span>
                        الإجمالي: <strong>{formatMoney(invoiceModal.invoice?.total_amount, activeCurrency)}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="df-table-wrap">
                    <table className="df-table df-table-light df-num">
                      <thead>
                        <tr>
                          <th>الصنف</th>
                          <th className="df-text-center">الكمية</th>
                          <th className="df-text-center">سعر الوحدة</th>
                          <th className="df-text-center">الصلاحية</th>
                          <th className="df-text-left">الإجمالي</th>
                        </tr>
                      </thead>
                      <tbody>
                        {invoiceModal.items.length === 0 ? (
                          <tr>
                            <td colSpan="5" className="df-empty">
                              لا توجد أصناف مسجلة لهذه الفاتورة.
                            </td>
                          </tr>
                        ) : (
                          invoiceModal.items.map((item) => (
                            <tr key={item.id}>
                              <td>
                                <strong>{item.product_name || `#${item.product_id}`}</strong>
                              </td>
                              <td className="df-text-center">{item.quantity}</td>
                              <td className="df-text-center">
                                {formatMoney(item.unit_cost, activeCurrency)}
                              </td>
                              <td className="df-text-center">{item.expiry_date || '—'}</td>
                              <td className="df-text-left">
                                {formatMoney(item.subtotal, activeCurrency)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>

            <div className="df-modal-footer">
              <button type="button" className="df-btn" onClick={closeInvoiceModal}>
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
