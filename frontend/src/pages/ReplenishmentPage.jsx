import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle,
  RefreshCw,
  Save,
  TrendingUp,
} from 'lucide-react';
import { api } from '../api/client';
import { useCompany } from '../context/CompanyContext';
import { formatMoney, formatQty } from '../utils/format';
import { useAlert } from '../hooks/useAlert';
import { AlertBanner, PageHeader, StatCard } from '../components/ui';

/* --------------------------------------------------------------------------
   1. تنسيقات خاصة بشاشة معدلات البيع وإعادة الطلب فقط
      (الهيدر، البطاقات، اللوحات، الأزرار، الجداول، والتنبيهات من daftra.css)
   -------------------------------------------------------------------------- */
const REPLENISHMENT_STYLES = `
.df-rep-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.df-rep-row-urgent {
  background: #fff5f5 !important;
}
.df-rep-lead-box {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.df-rep-day-input {
  width: 56px !important;
  padding: 5px 6px !important;
  text-align: center;
}
`;

/* --------------------------------------------------------------------------
   2. دوال مساعدة صغيرة
   -------------------------------------------------------------------------- */
const buildInitialEdits = (items) => {
  const edits = {};
  items.forEach((item) => {
    edits[item.id] = {
      lead_time_days: item.lead_time_days ?? 0,
      safety_days: item.safety_days ?? 0,
    };
  });
  return edits;
};

/* --------------------------------------------------------------------------
   3. صف واحد داخل جدول تحليل الأصناف (سهل القراءة والتعديل)
   -------------------------------------------------------------------------- */
function ReplenishmentRow({ item, editValues, saving, currency, onFieldChange, onSave }) {
  const leadDays = editValues?.lead_time_days ?? item.lead_time_days ?? 0;
  const safetyDays = editValues?.safety_days ?? item.safety_days ?? 0;
  const hasStockout = item.days_until_stockout !== null && item.days_until_stockout !== undefined;
  const isCriticalStockout = hasStockout && Number(item.days_until_stockout) <= Number(item.lead_time_days || 0);
  const recommendedQty = Number(item.recommended_order_qty || 0);

  return (
    <tr className={item.needs_reorder ? 'df-rep-row-urgent' : undefined}>
      <td>
        <strong>{item.name}</strong>
        <div className="df-hint" style={{ display: 'block' }}>
          المورد: {item.supplier_name || 'غير محدد'}
        </div>
      </td>

      <td className="df-text-center df-num">
        <strong>{formatQty(item.stock_qty)}</strong> {item.unit || ''}
        {hasStockout && (
          <div className={`df-hint ${isCriticalStockout ? 'is-danger' : ''}`} style={{ display: 'block' }}>
            يكفي ~{item.days_until_stockout} يوم
          </div>
        )}
      </td>

      <td className="df-text-center df-num">
        {formatQty(item.sold_recent_30d)} {item.unit || ''}
      </td>

      <td className="df-text-center df-num">
        {formatQty(item.sold_last_year_30d)} {item.unit || ''}
      </td>

      <td className="df-text-center df-num">
        <strong style={{ color: 'var(--df-primary)' }}>{item.effective_daily_rate}</strong> / يوم
        {item.forecast_basis && (
          <div className="df-hint" style={{ display: 'block' }}>
            {item.forecast_basis}
          </div>
        )}
      </td>

      <td className="df-text-center">
        <div className="df-rep-lead-box">
          <input
            type="number"
            min="0"
            step="1"
            title="مدة التوريد من المورد بالأيام"
            aria-label="مدة التوريد بالأيام"
            className="df-input df-num df-rep-day-input"
            value={leadDays}
            onChange={(e) => onFieldChange(item.id, 'lead_time_days', e.target.value)}
          />
          <span className="df-hint" style={{ marginTop: 0 }}>+</span>
          <input
            type="number"
            min="0"
            step="1"
            title="أيام الأمان الإضافية"
            aria-label="أيام الأمان الإضافية"
            className="df-input df-num df-rep-day-input"
            value={safetyDays}
            onChange={(e) => onFieldChange(item.id, 'safety_days', e.target.value)}
          />
          <button
            type="button"
            className="df-btn df-btn-primary df-btn-sm"
            title="حفظ وإعادة الحساب"
            disabled={saving}
            onClick={() => onSave(item.id)}
          >
            {saving ? <RefreshCw size={13} className="df-spin" /> : <Save size={13} />}
          </button>
        </div>
      </td>

      <td className="df-text-center df-num">
        <span className="df-badge df-badge-warning">
          {formatQty(item.dynamic_min_stock)} {item.unit || ''}
        </span>
      </td>

      <td className="df-text-center df-num">
        {recommendedQty > 0 ? (
          <>
            <strong style={{ color: 'var(--df-success-hover)', fontSize: 13.5 }}>
              اطلب {formatQty(recommendedQty)} {item.unit || ''}
            </strong>
            <div className="df-hint" style={{ display: 'block' }}>
              ~{formatMoney(item.estimated_order_cost, currency)}
            </div>
          </>
        ) : (
          <span className="df-hint">لا يلزم طلب</span>
        )}
      </td>

      <td className="df-text-center">
        {item.needs_reorder ? (
          <span className="df-badge df-badge-danger">اطلب الآن</span>
        ) : (
          <span className="df-badge df-badge-success">
            <CheckCircle size={12} /> آمن
          </span>
        )}
      </td>
    </tr>
  );
}

/* --------------------------------------------------------------------------
   4. المكوّن الرئيسي: معدلات البيع وإعادة الطلب الذكية
   -------------------------------------------------------------------------- */
export default function ReplenishmentPage() {
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState('all'); // 'all' | 'reorder'
  const [loading, setLoading] = useState(true);
  const [edits, setEdits] = useState({});
  const [savingId, setSavingId] = useState(null);

  const { currency } = useCompany();
  const { alert, showAlert, clearAlert } = useAlert({ autoClearMs: 4500, scrollOnError: true });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get('/inventory/replenishment');
      const list = Array.isArray(data) ? data : [];
      setItems(list);
      setEdits(buildInitialEdits(list));
    } catch (err) {
      if (err.status !== 401) {
        showAlert('error', err.message || 'تعذر تحميل تحليل معدلات البيع.');
      }
    } finally {
      setLoading(false);
    }
  }, [showAlert]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleFieldChange = (id, field, value) => {
    setEdits((prev) => ({
      ...prev,
      [id]: { ...prev[id], [field]: value },
    }));
  };

  const handleSaveSettings = async (id) => {
    const raw = edits[id] || {};
    const leadDays = Number(raw.lead_time_days);
    const safetyDays = Number(raw.safety_days);

    if (
      raw.lead_time_days === '' ||
      raw.safety_days === '' ||
      !Number.isFinite(leadDays) ||
      !Number.isFinite(safetyDays) ||
      leadDays < 0 ||
      safetyDays < 0
    ) {
      return showAlert('error', 'أدخل قيماً صحيحة (0 أو أكثر) لمدة التوريد وأيام الأمان.');
    }

    setSavingId(id);
    try {
      await api.patch(`/inventory/replenishment/${id}/settings`, {
        lead_time_days: leadDays,
        safety_days: safetyDays,
      });
      await loadData();
      showAlert('success', 'تم حفظ إعدادات التوريد وإعادة الحساب بنجاح.');
    } catch (err) {
      if (err.status !== 401) {
        showAlert('error', err.message || 'فشل حفظ إعدادات التوريد.');
      }
    } finally {
      setSavingId(null);
    }
  };

  const displayedItems = useMemo(
    () => (filter === 'reorder' ? items.filter((item) => item.needs_reorder) : items),
    [items, filter]
  );

  const urgentCount = useMemo(
    () => items.filter((item) => item.needs_reorder).length,
    [items]
  );

  const totalEstimatedCost = useMemo(
    () => displayedItems.reduce((sum, item) => sum + Number(item.estimated_order_cost || 0), 0),
    [displayedItems]
  );

  return (
    <div className="df-page">
      <style>{REPLENISHMENT_STYLES}</style>

      {/* الشريط العلوي */}
      <PageHeader
        title="معدلات البيع وإعادة الطلب الذكية"
        subtitle="تحليل مبيعات آخر 30 يوماً ومقارنتها بالعام السابق لحساب الحد الأدنى والكمية المقترحة للتوريد"
        icon={<TrendingUp size={20} />}
        actions={
          <button type="button" className="df-btn" onClick={loadData} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'df-spin' : ''} /> تحديث الحسابات
          </button>
        }
      />

      {/* رسائل التنبيه */}
      <AlertBanner type={alert.type} text={alert.text} onClose={clearAlert} />

      {/* بطاقات ملخص سريعة */}
      <div className="df-stats-grid">
        <StatCard
          label="إجمالي الأصناف المحللة"
          value={`${items.length} صنف`}
          tone="navy"
        />
        <StatCard
          label="أصناف وصلت للحد الأدنى (تحتاج طلب)"
          value={`${urgentCount} صنف`}
          tone="danger"
        />
        <StatCard
          label="التكلفة التقديرية لطلبات الشهر"
          value={formatMoney(totalEstimatedCost, currency)}
        />
      </div>

      {/* جدول التحليل والتوصيات */}
      <section className="df-panel">
        <div className="df-panel-header">
          <h3 className="df-panel-title">
            <TrendingUp size={16} color="#38bdf8" />
            تحليل الأصناف وتوصيات التوريد ({displayedItems.length})
          </h3>

          <div className="df-rep-filters">
            <button
              type="button"
              className={`df-btn df-btn-sm ${filter === 'all' ? 'df-btn-primary' : ''}`}
              onClick={() => setFilter('all')}
            >
              كل الأصناف ({items.length})
            </button>
            <button
              type="button"
              className={`df-btn df-btn-sm ${filter === 'reorder' ? 'df-btn-danger' : ''}`}
              onClick={() => setFilter('reorder')}
            >
              <AlertTriangle size={13} /> تحتاج إعادة طلب ({urgentCount})
            </button>
          </div>
        </div>

        <div className="df-panel-body">
          {loading ? (
            <div className="df-empty">
              <RefreshCw size={22} color="#0b74de" className="df-spin" />
              <span>جاري تحليل معدلات البيع...</span>
            </div>
          ) : displayedItems.length === 0 ? (
            <div className="df-empty">
              <CheckCircle size={28} color={filter === 'reorder' ? '#16a34a' : '#94a3b8'} />
              <span>
                {filter === 'reorder'
                  ? 'ممتاز — لا توجد أصناف وصلت لحد إعادة الطلب حالياً.'
                  : 'لا توجد أصناف مسجلة للتحليل بعد.'}
              </span>
            </div>
          ) : (
            <div className="df-table-wrap">
              <table className="df-table df-table-light">
                <thead>
                  <tr>
                    <th>الصنف والمورد</th>
                    <th className="df-text-center">الرصيد الحالي</th>
                    <th className="df-text-center">مبيعات آخر 30 يوم</th>
                    <th className="df-text-center">نفس الفترة العام السابق</th>
                    <th className="df-text-center">المعدل اليومي المعتمد</th>
                    <th className="df-text-center">مدة التوريد / أمان (أيام)</th>
                    <th className="df-text-center">الحد الأدنى الذكي</th>
                    <th className="df-text-center">التوصية (تكفي شهر)</th>
                    <th className="df-text-center">الحالة</th>
                  </tr>
                </thead>
                <tbody>
                  {displayedItems.map((item) => (
                    <ReplenishmentRow
                      key={item.id}
                      item={item}
                      editValues={edits[item.id]}
                      saving={savingId === item.id}
                      currency={currency}
                      onFieldChange={handleFieldChange}
                      onSave={handleSaveSettings}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
