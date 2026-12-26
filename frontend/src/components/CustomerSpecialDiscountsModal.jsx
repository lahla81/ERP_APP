import { useEffect, useState, useCallback } from 'react';
import { Tag, Plus, Trash2, X, RefreshCw } from 'lucide-react';
import { api } from '../api/client';
import { formatMoney } from '../utils/format';

const EMPTY_FORM = {
  product_id: '',
  discount_type: 'percent',
  discount_value: '',
};

export default function CustomerSpecialDiscountsModal({ customer, onClose, currency = 'ج.م' }) {
  const [discounts, setDiscounts] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);

  const loadData = useCallback(async () => {
    if (!customer?.id) return;
    setLoading(true);
    setError('');
    try {
      const [discRes, prodRes] = await Promise.all([
        api.get(`/customers/${customer.id}/discounts`),
        api.get('/inventory/products', { params: { status: 'active' } }),
      ]);
      const discList = Array.isArray(discRes) ? discRes : [];
      const prods = Array.isArray(prodRes) ? prodRes : [];
      setDiscounts(discList);
      setProducts(prods);
      setForm((prev) => ({
        product_id:
          prev.product_id && prods.some((p) => String(p.id) === String(prev.product_id))
            ? prev.product_id
            : prods[0]?.id
            ? String(prods[0].id)
            : '',
        discount_type: prev.discount_type || 'percent',
        discount_value: '',
      }));
    } catch (err) {
      setError(err?.message || 'تعذر تحميل الخصومات الخاصة');
    } finally {
      setLoading(false);
    }
  }, [customer?.id]);

  useEffect(() => {
    setDiscounts([]);
    setError('');
    setForm(EMPTY_FORM);
    loadData();
  }, [customer?.id, loadData]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.product_id || form.discount_value === '') return;
    setSaving(true);
    setError('');
    try {
      await api.post(`/customers/${customer.id}/discounts`, {
        product_id: Number(form.product_id),
        discount_type: form.discount_type,
        discount_value: Number(form.discount_value),
      });
      setForm((prev) => ({ ...prev, discount_value: '' }));
      await loadData();
    } catch (err) {
      setError(err?.message || 'تعذر حفظ الخصم');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (discountId) => {
    setError('');
    try {
      await api.delete(`/customers/${customer.id}/discounts/${discountId}`);
      await loadData();
    } catch (err) {
      setError(err?.message || 'تعذر حذف الخصم');
    }
  };

  return (
    <div className="df-overlay" style={{ zIndex: 1200 }}>
      <div className="df-modal" style={{ maxWidth: 680 }}>
        <div className="df-panel-header">
          <h3 className="df-panel-title">
            <Tag size={16} color="#38bdf8" /> خصومات خاصة — {customer?.name}
          </h3>
          <button type="button" className="df-modal-close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="df-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {error && <div className="df-alert df-alert-error">{error}</div>}

          <form onSubmit={handleSave} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
            <div style={{ flex: 2, minWidth: 190 }}>
              <label className="df-label">الصنف</label>
              <select
                className="df-select"
                value={form.product_id}
                onChange={(e) => setForm((p) => ({ ...p, product_id: e.target.value }))}
                required
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatMoney(p.sale_price, currency)})
                  </option>
                ))}
              </select>
            </div>
            <div style={{ width: 130 }}>
              <label className="df-label">نوع الخصم</label>
              <select
                className="df-select"
                value={form.discount_type}
                onChange={(e) => setForm((p) => ({ ...p, discount_type: e.target.value }))}
              >
                <option value="percent">نسبة %</option>
                <option value="amount">مبلغ ({currency})</option>
              </select>
            </div>
            <div style={{ width: 120 }}>
              <label className="df-label">القيمة</label>
              <input
                type="number"
                step="any"
                min="0"
                max={form.discount_type === 'percent' ? 100 : undefined}
                className="df-input df-num"
                placeholder="0"
                value={form.discount_value}
                onChange={(e) => setForm((p) => ({ ...p, discount_value: e.target.value }))}
                required
              />
            </div>
            <button type="submit" className="df-btn df-btn-primary" disabled={saving}>
              {saving ? <RefreshCw size={14} className="df-spin" /> : <Plus size={14} />} حفظ
            </button>
          </form>

          {loading ? (
            <div className="df-empty">جاري التحميل...</div>
          ) : discounts.length === 0 ? (
            <div className="df-empty">لا توجد خصومات خاصة مسجلة لهذا العميل.</div>
          ) : (
            <div className="df-table-wrap">
              <table className="df-table df-table-light">
                <thead>
                  <tr>
                    <th>الصنف</th>
                    <th className="df-text-center">السعر الأساسي</th>
                    <th className="df-text-center">الخصم</th>
                    <th className="df-text-center">حذف</th>
                  </tr>
                </thead>
                <tbody>
                  {discounts.map((d) => (
                    <tr key={d.id}>
                      <td><strong>{d.product_name}</strong></td>
                      <td className="df-text-center df-num">{formatMoney(d.sale_price, currency)}</td>
                      <td className="df-text-center df-num">
                        {d.discount_type === 'percent'
                          ? `${d.discount_value}%`
                          : formatMoney(d.discount_value, currency)}
                      </td>
                      <td className="df-text-center">
                        <button
                          type="button"
                          className="df-btn df-btn-soft-danger df-btn-sm"
                          onClick={() => handleDelete(d.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
