import { useEffect, useState } from 'react';
import { Plus, Trash2, CheckCircle } from 'lucide-react';

const API = 'http://localhost:5000/api';

export default function PurchasesPage({ token }) {
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [invoices, setInvoices] = useState([]);

  const [newSupplier, setNewSupplier] = useState({ name: '', phone: '' });
  const [supplierId, setSupplierId] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState([{ product_id: '', quantity: 1, unit_cost: 0 }]);

  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

  const loadData = async () => {
    const [sRes, pRes, iRes] = await Promise.all([
      fetch(`${API}/purchases/suppliers`, { headers }),
      fetch(`${API}/inventory/products`, { headers }),
      fetch(`${API}/purchases/invoices`, { headers }),
    ]);
    if (sRes.ok) {
      const sData = await sRes.json();
      setSuppliers(sData);
      if (sData.length > 0 && !supplierId) setSupplierId(sData[0].id);
    }
    if (pRes.ok) setProducts(await pRes.json());
    if (iRes.ok) setInvoices(await iRes.json());
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleAddSupplier = async (e) => {
    e.preventDefault();
    const res = await fetch(`${API}/purchases/suppliers`, {
      method: 'POST',
      headers,
      body: JSON.stringify(newSupplier),
    });
    if (res.ok) {
      setNewSupplier({ name: '', phone: '' });
      loadData();
    }
  };

  const updateItem = (index, field, value) => {
    const copy = [...items];
    copy[index][field] = value;
    if (field === 'product_id') {
      const prod = products.find((p) => String(p.id) === String(value));
      if (prod) copy[index].unit_cost = Number(prod.cost_price);
    }
    setItems(copy);
  };

  const totalAmount = items.reduce((sum, i) => sum + Number(i.quantity || 0) * Number(i.unit_cost || 0), 0);

  const handleSaveInvoice = async (e) => {
    e.preventDefault();
    const validItems = items.filter((i) => i.product_id && Number(i.quantity) > 0);
    if (validItems.length === 0) return alert('اختر صنفاً واحداً على الأقل');

    const res = await fetch(`${API}/purchases/invoices`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ supplier_id: supplierId || null, notes, items: validItems }),
    });
    const data = await res.json();
    if (!res.ok) return alert(data.message);

    alert(data.message);
    setNotes('');
    setItems([{ product_id: '', quantity: 1, unit_cost: 0 }]);
    loadData();
  };

  return (
    <div>
      {/* إضافة مورد سريع */}
      <div className="card">
        <div className="card-header"><h3 style={{ margin: 0 }}>إضافة مورد جديد</h3></div>
        <form onSubmit={handleAddSupplier} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <input className="input" placeholder="اسم المورد *" value={newSupplier.name} onChange={(e) => setNewSupplier({ ...newSupplier, name: e.target.value })} required />
          <input className="input" placeholder="رقم الهاتف" value={newSupplier.phone} onChange={(e) => setNewSupplier({ ...newSupplier, phone: e.target.value })} />
          <button type="submit" className="btn btn-primary"><Plus size={16} /> حفظ المورد</button>
        </form>
      </div>

      {/* فاتورة شراء جديدة */}
      <div className="card">
        <div className="card-header"><h3 style={{ margin: 0 }}>إنشاء فاتورة شراء (توريد للمخزون)</h3></div>
        <form onSubmit={handleSaveInvoice}>
          <div className="form-grid">
            <select className="select" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              <option value="">-- اختر المورد --</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <input className="input" placeholder="ملاحظات الفاتورة (اختياري)" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>

          <table className="table" style={{ marginBottom: '14px' }}>
            <thead>
              <tr>
                <th>الصنف</th>
                <th>الكمية</th>
                <th>سعر الشراء للوحدة</th>
                <th>الإجمالي</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, idx) => (
                <tr key={idx}>
                  <td>
                    <select className="select" style={{ width: '100%' }} value={item.product_id} onChange={(e) => updateItem(idx, 'product_id', e.target.value)} required>
                      <option value="">-- اختر الصنف --</option>
                      {products.map((p) => <option key={p.id} value={p.id}>{p.name} (الرصيد: {p.stock_qty})</option>)}
                    </select>
                  </td>
                  <td><input className="input" type="number" step="0.01" min="0.01" value={item.quantity} onChange={(e) => updateItem(idx, 'quantity', e.target.value)} style={{ width: '90px' }} /></td>
                  <td><input className="input" type="number" step="0.01" min="0" value={item.unit_cost} onChange={(e) => updateItem(idx, 'unit_cost', e.target.value)} style={{ width: '110px' }} /></td>
                  <td><strong>{(Number(item.quantity) * Number(item.unit_cost)).toFixed(2)}</strong></td>
                  <td>
                    {items.length > 1 && (
                      <button type="button" className="btn btn-danger" onClick={() => setItems(items.filter((_, i) => i !== idx))}><Trash2 size={14} /></button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <button type="button" className="btn btn-light" onClick={() => setItems([...items, { product_id: '', quantity: 1, unit_cost: 0 }])}>
              + إضافة صنف آخر
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
              <span style={{ fontSize: '18px', fontWeight: 700 }}>الإجمالي: {totalAmount.toFixed(2)} ج.م</span>
              <button type="submit" className="btn btn-success"><CheckCircle size={16} /> اعتماد الفاتورة وتوريد المخزون</button>
            </div>
          </div>
        </form>
      </div>

      {/* سجل فواتير الشراء */}
      <div className="card">
        <div className="card-header"><h3 style={{ margin: 0 }}>فواتير الشراء السابقة</h3></div>
        <table className="table">
          <thead>
            <tr>
              <th>رقم الفاتورة</th>
              <th>المورد</th>
              <th>الإجمالي</th>
              <th>بواسطة</th>
              <th>التاريخ</th>
            </tr>
          </thead>
          <tbody>
            {invoices.map((inv) => (
              <tr key={inv.id}>
                <td><strong>{inv.invoice_number}</strong></td>
                <td>{inv.supplier_name || 'مورد نقدي'}</td>
                <td>{Number(inv.total_amount).toFixed(2)} ج.م</td>
                <td>{inv.created_by}</td>
                <td>{new Date(inv.created_at).toLocaleString('ar-EG')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}