import { useEffect, useState } from 'react';
import { TrendingUp, AlertTriangle, Save, RefreshCw, CheckCircle } from 'lucide-react';

const API = 'http://localhost:5000/api';

export default function ReplenishmentPage({ token }) {
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState('all'); // all | reorder
  const [loading, setLoading] = useState(true);
  const [edits, setEdits] = useState({});
  const [savingId, setSavingId] = useState(null);

  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API}/inventory/replenishment`, { headers });
      if (res.ok) {
        const data = await res.json();
        setItems(data);
        const initialEdits = {};
        data.forEach((it) => {
          initialEdits[it.id] = {
            lead_time_days: it.lead_time_days,
            safety_days: it.safety_days,
          };
        });
        setEdits(initialEdits);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleFieldChange = (id, field, value) => {
    setEdits((prev) => ({
      ...prev,
      [id]: { ...prev[id], [field]: value },
    }));
  };

  const handleSaveSettings = async (id) => {
    setSavingId(id);
    try {
      const res = await fetch(`${API}/inventory/replenishment/${id}/settings`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(edits[id]),
      });
      if (res.ok) {
        await loadData();
      } else {
        const data = await res.json();
        alert(data.message || 'فشل الحفظ');
      }
    } finally {
      setSavingId(null);
    }
  };

  const displayed = filter === 'reorder' ? items.filter((i) => i.needs_reorder) : items;
  const urgentCount = items.filter((i) => i.needs_reorder).length;
  const totalEstimatedCost = displayed.reduce((sum, i) => sum + i.estimated_order_cost, 0);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <TrendingUp size={24} color="#0284c7" />
          <h2 style={{ margin: 0 }}>معدلات البيع وإعادة الطلب الذكية</h2>
        </div>
        <button className="btn btn-light" onClick={loadData}>
          <RefreshCw size={16} /> تحديث الحسابات
        </button>
      </div>

      {/* بطاقات ملخص سريعة */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px', marginBottom: '18px' }}>
        <div className="card" style={{ margin: 0, borderRight: '4px solid #dc2626' }}>
          <div style={{ fontSize: '13px', color: '#64748b' }}>أصناف وصلت للحد الأدنى (تحتاج طلب)</div>
          <div style={{ fontSize: '26px', fontWeight: 700, color: '#dc2626' }}>{urgentCount} صنف</div>
        </div>
        <div className="card" style={{ margin: 0, borderRight: '4px solid #0284c7' }}>
          <div style={{ fontSize: '13px', color: '#64748b' }}>التكلفة التقديرية لطلبات الشهر</div>
          <div style={{ fontSize: '26px', fontWeight: 700, color: '#0284c7' }}>{totalEstimatedCost.toFixed(2)} ج.م</div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3 style={{ margin: 0 }}>تحليل الأصناف وتوصيات التوريد</h3>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              className={`btn ${filter === 'all' ? 'btn-primary' : 'btn-light'}`}
              onClick={() => setFilter('all')}
            >
              كل الأصناف ({items.length})
            </button>
            <button
              className={`btn ${filter === 'reorder' ? 'btn-danger' : 'btn-light'}`}
              onClick={() => setFilter('reorder')}
            >
              <AlertTriangle size={15} /> تحتاج إعادة طلب ({urgentCount})
            </button>
          </div>
        </div>

        {loading ? (
          <p style={{ textAlign: 'center', padding: '20px' }}>جاري تحليل معدلات البيع...</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead>
                <tr>
                  <th>الصنف والمورد</th>
                  <th>الرصيد الحالي</th>
                  <th>مبيعات آخر 30 يوم</th>
                  <th>نفس الفترة العام السابق</th>
                  <th>المعدل اليومي المعتمد</th>
                  <th>مدة التوريد / أمان (أيام)</th>
                  <th>الحد الأدنى الذكي</th>
                  <th>التوصية (تكفي شهر)</th>
                  <th>الحالة</th>
                </tr>
              </thead>
              <tbody>
                {displayed.map((it) => (
                  <tr key={it.id} style={{ background: it.needs_reorder ? '#fff5f5' : 'transparent' }}>
                    <td>
                      <strong>{it.name}</strong>
                      <div style={{ fontSize: '12px', color: '#64748b' }}>المورد: {it.supplier_name}</div>
                    </td>
                    <td>
                      <strong>{it.stock_qty}</strong> {it.unit}
                      {it.days_until_stockout !== null && (
                        <div style={{ fontSize: '11px', color: it.days_until_stockout <= it.lead_time_days ? '#dc2626' : '#64748b' }}>
                          يكفي ~{it.days_until_stockout} يوم
                        </div>
                      )}
                    </td>
                    <td>{it.sold_recent_30d} {it.unit}</td>
                    <td>{it.sold_last_year_30d} {it.unit}</td>
                    <td>
                      <strong style={{ color: '#0284c7' }}>{it.effective_daily_rate}</strong> / يوم
                      <div style={{ fontSize: '11px', color: '#64748b' }}>{it.forecast_basis}</div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <input
                          type="number"
                          min="0"
                          title="مدة التوريد من المورد بالأيام"
                          className="input"
                          style={{ width: '58px', padding: '5px' }}
                          value={edits[it.id]?.lead_time_days ?? it.lead_time_days}
                          onChange={(e) => handleFieldChange(it.id, 'lead_time_days', e.target.value)}
                        />
                        <span>+</span>
                        <input
                          type="number"
                          min="0"
                          title="أيام الأمان الإضافية"
                          className="input"
                          style={{ width: '52px', padding: '5px' }}
                          value={edits[it.id]?.safety_days ?? it.safety_days}
                          onChange={(e) => handleFieldChange(it.id, 'safety_days', e.target.value)}
                        />
                        <button
                          className="btn btn-primary"
                          style={{ padding: '5px 8px' }}
                          title="حفظ وإعادة الحساب"
                          disabled={savingId === it.id}
                          onClick={() => handleSaveSettings(it.id)}
                        >
                          <Save size={14} />
                        </button>
                      </div>
                    </td>
                    <td>
                      <span className="badge" style={{ background: '#fef3c7', color: '#92400e' }}>
                        {it.dynamic_min_stock} {it.unit}
                      </span>
                    </td>
                    <td>
                      {it.recommended_order_qty > 0 ? (
                        <div>
                          <strong style={{ color: '#16a34a', fontSize: '15px' }}>
                            اطلب {it.recommended_order_qty} {it.unit}
                          </strong>
                          <div style={{ fontSize: '11px', color: '#64748b' }}>
                            ~{it.estimated_order_cost.toFixed(2)} ج.م
                          </div>
                        </div>
                      ) : (
                        <span style={{ color: '#64748b' }}>لا يلزم طلب</span>
                      )}
                    </td>
                    <td>
                      {it.needs_reorder ? (
                        <span className="badge badge-red">اطلب الآن</span>
                      ) : (
                        <span className="badge badge-green" style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                          <CheckCircle size={12} /> آمن
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}