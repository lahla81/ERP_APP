import { useEffect, useState } from 'react';
import { X, History } from 'lucide-react';

const API = 'http://localhost:5000/api';

const TYPE_LABELS = {
  PURCHASE: { text: 'فاتورة شراء', color: '#166534', bg: '#dcfce7' },
  SALE: { text: 'فاتورة بيع', color: '#991b1b', bg: '#fee2e2' },
  ADJUSTMENT: { text: 'تسوية مخزنية', color: '#92400e', bg: '#fef3c7' },
  SALE_RETURN: { text: 'مرتجع مبيعات', color: '#0369a1', bg: '#e0f2fe' },
  PURCHASE_RETURN: { text: 'مرتجع مشتريات', color: '#7c2d12', bg: '#ffedd5' },
};

export default function StockCardModal({ product, token, onClose }) {
  const [movements, setMovements] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`${API}/inventory/products/${product.id}/movements`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((data) => {
        setMovements(Array.isArray(data) ? data : []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [product.id]);

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px' }}>
      <div className="card" style={{ width: '100%', maxWidth: '780px', maxHeight: '85vh', overflowY: 'auto', margin: 0 }}>
        <div className="card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <History size={20} color="#0284c7" />
            <h3 style={{ margin: 0 }}>كارت الصنف: {product.name}</h3>
          </div>
          <button className="btn btn-light" onClick={onClose}><X size={16} /></button>
        </div>

        <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap', marginBottom: '16px', padding: '12px', background: '#f8fafc', borderRadius: '8px' }}>
          <div><strong>الباركود:</strong> {product.barcode || '—'}</div>
          <div><strong>الرصيد الحالي:</strong> <span className="badge badge-green">{Number(product.stock_qty)} {product.unit}</span></div>
          <div><strong>سعر التكلفة:</strong> {Number(product.cost_price).toFixed(2)} ج.م</div>
          <div><strong>سعر البيع:</strong> {Number(product.sale_price).toFixed(2)} ج.م</div>
        </div>

        {loading ? (
          <p style={{ textAlign: 'center' }}>جاري تحميل سجل الحركات...</p>
        ) : movements.length === 0 ? (
          <p style={{ textAlign: 'center', color: '#64748b', padding: '20px' }}>لا توجد حركات مسجلة لهذا الصنف حتى الآن.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>التاريخ والوقت</th>
                <th>نوع الحركة</th>
                <th>الكمية</th>
                <th>بواسطة</th>
                <th>ملاحظات / مرجع</th>
              </tr>
            </thead>
            <tbody>
              {movements.map((m) => {
                const qty = Number(m.change_qty);
                const meta = TYPE_LABELS[m.movement_type] || { text: m.movement_type, color: '#334155', bg: '#e2e8f0' };
                return (
                  <tr key={m.id}>
                    <td>{new Date(m.created_at).toLocaleString('ar-EG')}</td>
                    <td><span className="badge" style={{ background: meta.bg, color: meta.color }}>{meta.text}</span></td>
                    <td style={{ fontWeight: 700, color: qty >= 0 ? '#16a34a' : '#dc2626', direction: 'ltr', textAlign: 'right' }}>
                      {qty > 0 ? `+${qty}` : qty}
                    </td>
                    <td>{m.user_name || 'النظام'}</td>
                    <td>{m.notes || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}