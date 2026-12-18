import { useEffect, useState } from 'react';
import {
  Plus, Search, X, Barcode, Edit, Power,
  SlidersHorizontal, Upload, Globe, EyeOff,
  History, Printer, AlertTriangle,
} from 'lucide-react';
import StockCardModal from '../components/StockCardModal';
import BarcodeModal from '../components/BarcodeModal';

const SERVER = 'http://localhost:5000';
const API = `${SERVER}/api`;
const UNITS = ['قطعة', 'علبة', 'كيلو', 'جرام', 'لتر', 'كرتونة', 'باكت'];

const emptyForm = {
  name: '', barcode: '', category_ids: [], brand_id: '', supplier_id: '',
  unit: 'قطعة', cost_price: '', sale_price: '', discount_price: '',
  min_stock_alert: '5', description: '', show_online: true, image_url: '', expiry_date: '',
};

// دالة مساعدة لحساب حالة الصلاحية
function getExpiryStatus(expiryDate) {
  if (!expiryDate) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const exp = new Date(expiryDate);
  const diffDays = Math.ceil((exp - today) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return { label: 'منتهي الصلاحية', type: 'expired', days: diffDays };
  if (diffDays <= 30) return { label: `ينتهي خلال ${diffDays} يوم`, type: 'soon', days: diffDays };
  return { label: expiryDate.slice(0, 10), type: 'ok', days: diffDays };
}

export default function ProductsPage({ token }) {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [uploading, setUploading] = useState(false);

  const [adjustProduct, setAdjustProduct] = useState(null);
  const [adjustForm, setAdjustForm] = useState({ mode: 'add', quantity: '', reason: '' });
  const [stockCardProduct, setStockCardProduct] = useState(null);
  const [barcodeProduct, setBarcodeProduct] = useState(null);

  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

  const loadData = async (q = search, st = statusFilter) => {
    const [pRes, cRes, bRes, sRes] = await Promise.all([
      fetch(`${API}/inventory/products?search=${encodeURIComponent(q)}&status=${st}`, { headers }),
      fetch(`${API}/inventory/categories`, { headers }),
      fetch(`${API}/inventory/brands`, { headers }),
      fetch(`${API}/purchases/suppliers`, { headers }),
    ]);

    if (pRes.ok) setProducts(await pRes.json());
    if (cRes.ok) setCategories(await cRes.json());
    if (bRes.ok) setBrands(await bRes.json());
    if (sRes.ok) setSuppliers(await sRes.json());
  };

  useEffect(() => {
    loadData();
  }, []);

  const generateBarcode = () => {
    const randomCode = '622' + Math.floor(1000000000 + Math.random() * 9000000000);
    setForm((prev) => ({ ...prev, barcode: randomCode }));
  };

  const toggleCategory = (catId) => {
    setForm((prev) => {
      const exists = prev.category_ids.includes(catId);
      return {
        ...prev,
        category_ids: exists ? prev.category_ids.filter((id) => id !== catId) : [...prev.category_ids, catId],
      };
    });
  };

  const quickAddCategory = async () => {
    const name = prompt('اكتب اسم التصنيف الجديد:');
    if (!name?.trim()) return;
    const res = await fetch(`${API}/inventory/categories`, { method: 'POST', headers, body: JSON.stringify({ name }) });
    const data = await res.json();
    if (!res.ok) return alert(data.message);
    await loadData();
    setForm((prev) => ({ ...prev, category_ids: [...prev.category_ids, data.id] }));
  };

  const quickAddBrand = async () => {
    const name = prompt('اكتب اسم الماركة الجديدة:');
    if (!name?.trim()) return;
    const res = await fetch(`${API}/inventory/brands`, { method: 'POST', headers, body: JSON.stringify({ name }) });
    const data = await res.json();
    if (!res.ok) return alert(data.message);
    await loadData();
    setForm((prev) => ({ ...prev, brand_id: data.id }));
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await fetch(`${API}/inventory/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) return alert(data.message || 'فشل رفع الصورة');
      setForm((prev) => ({ ...prev, image_url: data.image_url }));
    } finally {
      setUploading(false);
    }
  };

  const openCreateForm = () => {
    setEditingId(null);
    setForm(emptyForm);
    setShowForm(true);
  };

  const openEditForm = (p) => {
    setEditingId(p.id);
    setForm({
      name: p.name || '',
      barcode: p.barcode || '',
      category_ids: (p.categories || []).map((c) => c.id),
      brand_id: p.brand_id || '',
      supplier_id: p.supplier_id || '',
      unit: p.unit || 'قطعة',
      cost_price: p.cost_price ?? '',
      sale_price: p.sale_price ?? '',
      discount_price: p.discount_price ?? '',
      min_stock_alert: p.min_stock_alert ?? '5',
      description: p.description || '',
      show_online: p.show_online !== false,
      image_url: p.image_url || '',
      expiry_date: p.expiry_date ? p.expiry_date.slice(0, 10) : '',
    });
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const url = editingId ? `${API}/inventory/products/${editingId}` : `${API}/inventory/products`;
    const method = editingId ? 'PUT' : 'POST';
    const res = await fetch(url, { method, headers, body: JSON.stringify(form) });
    const data = await res.json();
    if (!res.ok) return alert(data.message || 'حدث خطأ أثناء الحفظ');

    alert(editingId ? '✅ تم تحديث بيانات الصنف بنجاح' : '✅ تم إضافة الصنف بنجاح');
    setShowForm(false);
    setEditingId(null);
    setForm(emptyForm);
    loadData();
  };

  const handleToggleActive = async (p) => {
    const actionText = p.is_active ? 'أرشفة (إيقاف)' : 'إعادة تفعيل';
    if (!confirm(`هل أنت متأكد من ${actionText} الصنف "${p.name}"؟`)) return;
    const res = await fetch(`${API}/inventory/products/${p.id}/toggle-active`, { method: 'PATCH', headers });
    if (res.ok) loadData();
  };

  const handleAdjustSubmit = async (e) => {
    e.preventDefault();
    const res = await fetch(`${API}/inventory/products/${adjustProduct.id}/adjust-stock`, {
      method: 'POST', headers, body: JSON.stringify(adjustForm),
    });
    const data = await res.json();
    if (!res.ok) return alert(data.message);

    alert(`✅ ${data.message} — الرصيد الجديد: ${data.stock_qty}`);
    setAdjustProduct(null);
    setAdjustForm({ mode: 'add', quantity: '', reason: '' });
    loadData();
  };

  // حساب عدد الأصناف القريبة من انتهاء الصلاحية أو المنتهية
  const expiringCount = products.filter((p) => {
    const st = getExpiryStatus(p.expiry_date);
    return st && (st.type === 'expired' || st.type === 'soon');
  }).length;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
        <h2 style={{ margin: 0 }}>إدارة الأصناف والمخزون</h2>
        <button
          className={`btn ${showForm ? 'btn-light' : 'btn-success'}`}
          onClick={() => (showForm ? setShowForm(false) : openCreateForm())}
        >
          {showForm ? <><X size={16} /> إغلاق النموذج</> : <><Plus size={18} /> إضافة صنف جديد</>}
        </button>
      </div>

      {/* شريط تنبيه الصلاحية */}
      {expiringCount > 0 && statusFilter !== 'expiring' && (
        <div
          style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            padding: '12px 16px', marginBottom: '16px', borderRadius: '8px',
            background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}>
            <AlertTriangle size={18} />
            تنبيه: يوجد {expiringCount} صنف منتهي الصلاحية أو ينتهي خلال 30 يوماً!
          </div>
          <button
            className="btn btn-danger"
            style={{ padding: '5px 12px', fontSize: '13px' }}
            onClick={() => { setStatusFilter('expiring'); loadData(search, 'expiring'); }}
          >
            عرض الأصناف
          </button>
        </div>
      )}

      {/* نموذج الإضافة / التعديل */}
      {showForm && (
        <div className="card" style={{ borderTop: `4px solid ${editingId ? '#0284c7' : '#16a34a'}` }}>
          <div className="card-header">
            <h3 style={{ margin: 0 }}>{editingId ? 'تعديل بيانات الصنف' : 'إضافة صنف جديد'}</h3>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="form-grid">
              <div>
                <label style={{ display: 'block', marginBottom: '5px', fontWeight: 600 }}>اسم الصنف *</label>
                <input className="input" style={{ width: '100%' }} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '5px', fontWeight: 600 }}>الباركود</label>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input className="input" style={{ flex: 1 }} value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} />
                  <button type="button" className="btn btn-light" title="توليد باركود" onClick={generateBarcode}><Barcode size={16} /></button>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '5px', fontWeight: 600 }}>وحدة القياس</label>
                <select className="select" style={{ width: '100%' }} value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}>
                  {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '5px', fontWeight: 600 }}>تاريخ الصلاحية (اختياري)</label>
                <input className="input" style={{ width: '100%' }} type="date" value={form.expiry_date} onChange={(e) => setForm({ ...form, expiry_date: e.target.value })} />
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '5px', fontWeight: 600 }}>الماركة</label>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <select className="select" style={{ flex: 1 }} value={form.brand_id} onChange={(e) => setForm({ ...form, brand_id: e.target.value })}>
                    <option value="">-- اختر الماركة --</option>
                    {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                  <button type="button" className="btn btn-primary" onClick={quickAddBrand}>+</button>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '5px', fontWeight: 600 }}>المورد</label>
                <select className="select" style={{ width: '100%' }} value={form.supplier_id} onChange={(e) => setForm({ ...form, supplier_id: e.target.value })}>
                  <option value="">-- اختر المورد --</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '5px', fontWeight: 600 }}>سعر التكلفة</label>
                <input className="input" style={{ width: '100%' }} type="number" step="0.01" value={form.cost_price} onChange={(e) => setForm({ ...form, cost_price: e.target.value })} />
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '5px', fontWeight: 600 }}>سعر البيع *</label>
                <input className="input" style={{ width: '100%' }} type="number" step="0.01" value={form.sale_price} onChange={(e) => setForm({ ...form, sale_price: e.target.value })} required />
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '5px', fontWeight: 600 }}>سعر العرض / الخصم</label>
                <input className="input" style={{ width: '100%' }} type="number" step="0.01" value={form.discount_price} onChange={(e) => setForm({ ...form, discount_price: e.target.value })} />
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '5px', fontWeight: 600 }}>حد التنبيه للنقص</label>
                <input className="input" style={{ width: '100%' }} type="number" value={form.min_stock_alert} onChange={(e) => setForm({ ...form, min_stock_alert: e.target.value })} />
              </div>
            </div>

            <div style={{ marginTop: '14px', padding: '12px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <label style={{ fontWeight: 600 }}>التصنيفات (اختر واحداً أو أكثر):</label>
                <button type="button" className="btn btn-primary" style={{ padding: '5px 10px', fontSize: '13px' }} onClick={quickAddCategory}>+ تصنيف جديد</button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {categories.map((c) => {
                  const selected = form.category_ids.includes(c.id);
                  return (
                    <button
                      key={c.id} type="button" onClick={() => toggleCategory(c.id)}
                      style={{
                        padding: '6px 14px', borderRadius: '20px', cursor: 'pointer', fontWeight: 600, fontSize: '13px',
                        border: selected ? '1px solid #0284c7' : '1px solid #cbd5e1',
                        background: selected ? '#0284c7' : '#fff', color: selected ? '#fff' : '#334155',
                      }}
                    >
                      {selected ? '✓ ' : ''}{c.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div style={{ marginTop: '14px', padding: '14px', background: '#f0f9ff', borderRadius: '8px', border: '1px solid #bae6fd' }}>
              <h4 style={{ margin: '0 0 12px 0', color: '#0369a1' }}>بيانات المتجر الإلكتروني</h4>
              <div className="form-grid">
                <div>
                  <label style={{ display: 'block', marginBottom: '5px', fontWeight: 600 }}>صورة المنتج</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <label className="btn btn-light" style={{ cursor: 'pointer' }}>
                      <Upload size={15} /> {uploading ? 'جاري الرفع...' : 'اختر صورة'}
                      <input type="file" accept="image/*" onChange={handleImageUpload} style={{ display: 'none' }} />
                    </label>
                    {form.image_url && <img src={`${SERVER}${form.image_url}`} alt="preview" style={{ width: '48px', height: '48px', objectFit: 'cover', borderRadius: '6px' }} />}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingTop: '22px' }}>
                  <input id="showOnlineCheck" type="checkbox" checked={form.show_online} onChange={(e) => setForm({ ...form, show_online: e.target.checked })} style={{ width: '18px', height: '18px' }} />
                  <label htmlFor="showOnlineCheck" style={{ fontWeight: 600, cursor: 'pointer' }}>إظهار الصنف في المتجر الإلكتروني</label>
                </div>
              </div>
              <textarea className="input" rows="2" style={{ width: '100%' }} placeholder="وصف المنتج..." value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>

            <div style={{ display: 'flex', gap: '10px', marginTop: '16px' }}>
              <button type="submit" className={`btn ${editingId ? 'btn-primary' : 'btn-success'}`}>{editingId ? 'حفظ التعديلات' : 'حفظ الصنف'}</button>
              <button type="button" className="btn btn-light" onClick={() => setShowForm(false)}>إلغاء</button>
            </div>
          </form>
        </div>
      )}

      {/* نافذة التسوية المخزنية */}
      {adjustProduct && (
        <div className="card" style={{ borderTop: '4px solid #f59e0b', background: '#fffbeb' }}>
          <div className="card-header">
            <h3 style={{ margin: 0 }}>تسوية مخزنية: {adjustProduct.name} (الرصيد: {adjustProduct.stock_qty} {adjustProduct.unit})</h3>
            <button className="btn btn-light" onClick={() => setAdjustProduct(null)}><X size={16} /></button>
          </div>
          <form onSubmit={handleAdjustSubmit} className="form-grid">
            <select className="select" value={adjustForm.mode} onChange={(e) => setAdjustForm({ ...adjustForm, mode: e.target.value })}>
              <option value="add">إضافة للرصيد (أول مدة / زيادة)</option>
              <option value="subtract">خصم من الرصيد (تالف / عجز)</option>
              <option value="set">تعيين الرصيد الفعلي (جرد)</option>
            </select>
            <input className="input" type="number" step="0.01" min="0" placeholder="الكمية *" value={adjustForm.quantity} onChange={(e) => setAdjustForm({ ...adjustForm, quantity: e.target.value })} required />
            <input className="input" placeholder="السبب *" value={adjustForm.reason} onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })} required />
            <button type="submit" className="btn btn-success">تنفيذ التسوية</button>
          </form>
        </div>
      )}

      {/* جدول الأصناف */}
      <div className="card">
        <div className="card-header">
          <h3 style={{ margin: 0 }}>قائمة الأصناف ({products.length})</h3>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <select className="select" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); loadData(search, e.target.value); }}>
              <option value="all">الكل</option>
              <option value="active">النشطة فقط</option>
              <option value="archived">المؤرشفة</option>
              <option value="expiring">قاربت على الانتهاء / منتهية</option>
            </select>
            <input className="input" placeholder="بحث بالاسم أو الباركود..." value={search} onChange={(e) => { setSearch(e.target.value); loadData(e.target.value, statusFilter); }} />
            <button className="btn btn-light" onClick={() => loadData()}><Search size={16} /></button>
          </div>
        </div>

        <table className="table">
          <thead>
            <tr>
              <th>الصورة</th>
              <th>الصنف</th>
              <th>السعر</th>
              <th>الرصيد</th>
              <th>الصلاحية</th>
              <th>المتجر</th>
              <th>إجراءات</th>
            </tr>
          </thead>
         <tbody>
            {products.length === 0 ? (
              <tr>
                <td colSpan="7" style={{ textAlign: 'center', color: '#64748b', padding: '24px' }}>
                  لا توجد أصناف مطابقة.
                </td>
              </tr>
            ) : (
              products.map((p) => {
                const isLow = Number(p.stock_qty) <= Number(p.min_stock_alert);
                const exp = getExpiryStatus(p.expiry_date);
                return (
                  <tr key={p.id} style={{ opacity: p.is_active ? 1 : 0.55 }}>
                    <td>
                      {p.image_url ? (
                        <img
                          src={`${SERVER}${p.image_url}`}
                          alt={p.name}
                          style={{ width: '42px', height: '42px', objectFit: 'cover', borderRadius: '6px' }}
                        />
                      ) : (
                        <div
                          style={{
                            width: '42px',
                            height: '42px',
                            background: '#e2e8f0',
                            borderRadius: '6px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '11px',
                            color: '#64748b',
                          }}
                        >
                          بدون
                        </div>
                      )}
                    </td>
                    <td>
                      <strong>{p.name}</strong>
                      {!p.is_active && (
                        <span className="badge badge-red" style={{ marginRight: '6px' }}>
                          مؤرشف
                        </span>
                      )}
                      <div style={{ fontSize: '12px', color: '#64748b' }}>
                        {p.barcode || 'بدون باركود'} {p.brand_name ? `• ${p.brand_name}` : ''}
                      </div>
                    </td>
                    <td>
                      {p.discount_price ? (
                        <>
                          <span
                            style={{
                              textDecoration: 'line-through',
                              color: '#94a3b8',
                              fontSize: '12px',
                              marginLeft: '5px',
                            }}
                          >
                            {Number(p.sale_price).toFixed(2)}
                          </span>
                          <strong style={{ color: '#16a34a' }}>
                            {Number(p.discount_price).toFixed(2)}
                          </strong>
                        </>
                      ) : (
                        <strong>{Number(p.sale_price).toFixed(2)}</strong>
                      )}
                    </td>
                    <td>
                      <span className={`badge ${isLow ? 'badge-red' : 'badge-green'}`}>
                        {Number(p.stock_qty)} {p.unit}
                      </span>
                    </td>
                    <td>
                      {exp ? (
                        <span
                          className="badge"
                          style={{
                            background:
                              exp.type === 'expired'
                                ? '#fee2e2'
                                : exp.type === 'soon'
                                ? '#fef3c7'
                                : '#f1f5f9',
                            color:
                              exp.type === 'expired'
                                ? '#991b1b'
                                : exp.type === 'soon'
                                ? '#92400e'
                                : '#334155',
                          }}
                        >
                          {exp.label}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>
                      {p.show_online ? (
                        <span
                          style={{
                            color: '#16a34a',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontSize: '13px',
                          }}
                        >
                          <Globe size={15} /> ظاهر
                        </span>
                      ) : (
                        <span
                          style={{
                            color: '#94a3b8',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontSize: '13px',
                          }}
                        >
                          <EyeOff size={15} /> مخفي
                        </span>
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                        <button
                          className="btn btn-primary"
                          style={{ padding: '6px 8px' }}
                          title="تعديل"
                          onClick={() => openEditForm(p)}
                        >
                          <Edit size={14} />
                        </button>
                        <button
                          className="btn btn-light"
                          style={{ padding: '6px 8px' }}
                          title="كارت الصنف (سجل الحركة)"
                          onClick={() => setStockCardProduct(p)}
                        >
                          <History size={14} />
                        </button>
                        <button
                          className="btn btn-light"
                          style={{ padding: '6px 8px' }}
                          title="طباعة ملصق الباركود"
                          onClick={() => setBarcodeProduct(p)}
                        >
                          <Printer size={14} />
                        </button>
                        <button
                          className="btn btn-light"
                          style={{ padding: '6px 8px' }}
                          title="تسوية مخزنية"
                          onClick={() => setAdjustProduct(p)}
                        >
                          <SlidersHorizontal size={14} />
                        </button>
                        <button
                          className={`btn ${p.is_active ? 'btn-danger' : 'btn-success'}`}
                          style={{ padding: '6px 8px' }}
                          title={p.is_active ? 'أرشفة' : 'تفعيل'}
                          onClick={() => handleToggleActive(p)}
                        >
                          <Power size={14} />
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

      {/* النوافذ المنبثقة */}
      {stockCardProduct && (
        <StockCardModal
          product={stockCardProduct}
          token={token}
          onClose={() => setStockCardProduct(null)}
        />
      )}
      {barcodeProduct && (
        <BarcodeModal
          product={barcodeProduct}
          onClose={() => setBarcodeProduct(null)}
        />
      )}
    </div>
  );
}