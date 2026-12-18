import { useEffect, useState } from 'react';
import { X, RotateCcw } from 'lucide-react';

const API = 'http://localhost:5000/api';

export default function PartialReturnModal({ saleId, token, onClose, onSuccess }) {
  const [invoice, setInvoice] = useState(null);
  const [items, setItems] = useState([]);
  const [returnQtys, setReturnQtys] = useState({});
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

  useEffect(() => {
    fetch(`${API}/pos/sales/${saleId}/items`, { headers })
      .then((res) => res.json())
      .then((data) => {
        setInvoice(data.invoice);
        setItems(data.items || []);
        const init = {};
        (data.items || []).forEach((it) => {
          init[it.id] = 0;
        });
        setReturnQtys(init);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [saleId]);

  const selectAllRemaining = () => {
    const next = {};
    items.forEach((it) => {
      next[it.id] = Math.max(0, Number(it.quantity) - Number(it.returned_qty));
    });
    setReturnQtys(next);
  };

  const totalRefund = items.reduce((sum, it) => {
    const q = Number(returnQtys[it.id]) || 0;
    return sum + q * Number(it.unit_price);
  }, 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const selected = items
      .map((it) => ({ sale_item_id: it.id, quantity: Number(returnQtys[it.id]) || 0 }))
      .filter((x) => x.quantity > 0);

    if (selected.length === 0) return alert('حدد كمية لصنف واحد على الأقل للاسترجاع');

    setSubmitting(true);
    try {
      const res = await fetch(`${API}/pos/sales/${saleId}/return-items`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ items: selected, reason }),
      });
      const data = await res.json();
      if (!res.ok) return alert(data.message);
      alert(`✅ ${data.message}`);
      onSuccess();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.6)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, padding: '16px',
      }}
    >
      <div className="card" style={{ width: '100%', maxWidth: '680px', maxHeight: '85vh', overflowY: 'auto', margin: 0 }}>
        <div className="card-header">
          <h3 style={{ margin: 0 }}>
            مرتجع فاتورة: {invoice?.invoice_number || `#${saleId}`}
          </h3>
          <button className="btn btn-light" onClick={onClose}><X size={16} /></button>
        </div>

        {loading ? (
          <p style={{ textAlign: 'center' }}>جاري تحميل أصناف الفاتورة...</p>
        ) : (
          <form onSubmit={handleSubmit}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <span style={{ color: '#64748b', fontSize: '13px' }}>
                حدد الكمية المراد إرجاعها لكل صنف (أو اضغط تحديد الكل لمرتجع كامل):
              </span>
              <button type="button" className="btn btn-light" style={{ fontSize: '12px', padding: '5px 10px' }} onClick={selectAllRemaining}>
                تحديد كل المتبقي
              </button>
            </div>

            <table className="table">
              <thead>
                <tr>
                  <th>الصنف</th>
                  <th>السعر</th>
                  <th>المباع</th>
                  <th>تم إرجاعه</th>
                  <th>كمية المرتجع الآن</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it) => {
                  const remaining = Math.max(0, Number(it.quantity) - Number(it.returned_qty));
                  return (
                    <tr key={it.id}>
                      <td><strong>{it.product_name}</strong></td>
                      <td>{Number(it.unit_price).toFixed(2)}</td>
                      <td>{Number(it.quantity)}</td>
                      <td>{Number(it.returned_qty)}</td>
                      <td>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          max={remaining}
                          disabled={remaining <= 0}
                          className="input"
                          style={{ width: '85px', padding: '5px' }}
                          value={returnQtys[it.id] ?? 0}
                          onChange={(e) =>
                            setReturnQtys((prev) => ({
                              ...prev,
                              [it.id]: Math.min(remaining, Math.max(0, Number(e.target.value))),
                            }))
                          }
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div style={{ marginTop: '14px' }}>
              <input
                className="input"
                style={{ width: '100%' }}
                placeholder="سبب المرتجع (اختياري — مثال: تبديل صنف / عدم مطابقة)"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '16px', paddingTop: '12px', borderTop: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '18px', fontWeight: 700, color: '#dc2626' }}>
                المبلغ المسترد للعميل: {totalRefund.toFixed(2)} ج.م
              </div>
              <button type="submit" className="btn btn-danger" disabled={submitting || totalRefund <= 0}>
                <RotateCcw size={16} /> تأكيد المرتجع
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}