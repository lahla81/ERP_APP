import { useEffect, useState } from 'react';
import { History, RefreshCw } from 'lucide-react';
import { api } from '../api/client';
import { formatDateTime, formatMoney, formatQty } from '../utils/format';
import { useCompany } from '../context/CompanyContext';
import { Modal } from './ui';

const TYPE_LABELS = {
  PURCHASE: { text: 'فاتورة شراء', cls: 'df-badge-success' },
  SALE: { text: 'فاتورة بيع', cls: 'df-badge-danger' },
  ADJUSTMENT: { text: 'تسوية مخزنية', cls: 'df-badge-warning' },
  SALE_RETURN: { text: 'مرتجع مبيعات', cls: 'df-badge-info' },
  PURCHASE_RETURN: { text: 'مرتجع مشتريات', cls: 'df-badge-warning' },
};

export default function StockCardModal({ product, onClose }) {
  const { currency } = useCompany();
  const activeCurrency = currency || 'ج.م';
  const [movements, setMovements] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!product?.id) return;
    setLoading(true);
    api
      .get(`/inventory/products/${product.id}/movements`)
      .then((data) => {
        setMovements(Array.isArray(data) ? data : []);
      })
      .catch(() => setMovements([]))
      .finally(() => setLoading(false));
  }, [product?.id]);

  if (!product) return null;

  return (
    <Modal
      isOpen
      size="lg"
      title={`كارت الصنف: ${product.name}`}
      icon={<History size={18} color="#38bdf8" />}
      onClose={onClose}
      footer={
        <button type="button" className="df-btn df-btn-primary" onClick={onClose}>
          إغلاق
        </button>
      }
    >
      <div
        style={{
          display: 'flex',
          gap: 18,
          flexWrap: 'wrap',
          padding: 12,
          background: '#f8fafc',
          borderRadius: 8,
          border: '1px solid var(--df-border)',
        }}
      >
        <div>
          <strong>الباركود:</strong> <span className="df-mono">{product.barcode || '—'}</span>
        </div>
        <div>
          <strong>الرصيد الحالي:</strong>{' '}
          <span className="df-badge df-badge-success df-num">
            {formatQty(product.stock_qty)} {product.unit || ''}
          </span>
        </div>
        {product.cost_price !== undefined && (
          <div className="df-num">
            <strong>سعر التكلفة:</strong> {formatMoney(product.cost_price, activeCurrency)}
          </div>
        )}
        <div className="df-num">
          <strong>سعر البيع:</strong> {formatMoney(product.sale_price, activeCurrency)}
        </div>
      </div>

      {loading ? (
        <div className="df-empty">
          <RefreshCw size={20} className="df-spin" />
          <span>جاري تحميل سجل الحركات...</span>
        </div>
      ) : movements.length === 0 ? (
        <div className="df-empty">لا توجد حركات مسجلة لهذا الصنف حتى الآن.</div>
      ) : (
        <div className="df-table-wrap df-table-scroll">
          <table className="df-table df-table-light">
            <thead>
              <tr>
                <th>التاريخ والوقت</th>
                <th className="df-text-center">نوع الحركة</th>
                <th className="df-text-center">الكمية</th>
                <th>بواسطة</th>
                <th>ملاحظات / مرجع</th>
              </tr>
            </thead>
            <tbody>
              {movements.map((m) => {
                const qty = Number(m.change_qty || 0);
                const meta = TYPE_LABELS[m.movement_type] || {
                  text: m.movement_type,
                  cls: 'df-badge-muted',
                };
                return (
                  <tr key={m.id}>
                    <td>{formatDateTime(m.created_at)}</td>
                    <td className="df-text-center">
                      <span className={`df-badge ${meta.cls}`}>{meta.text}</span>
                    </td>
                    <td
                      className="df-text-center df-num"
                      style={{ fontWeight: 700, color: qty >= 0 ? '#16a34a' : '#dc2626' }}
                    >
                      {qty > 0 ? `+${formatQty(qty)}` : formatQty(qty)}
                    </td>
                    <td>{m.user_name || 'النظام'}</td>
                    <td>{m.notes || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}
