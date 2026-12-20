import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Phone,
  MapPin,
  FileText,
  Upload,
  Trash2,
  Save,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Share2,
  Receipt,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { resolveAssetUrl, safeExternalUrl } from '../utils/format';

/* --------------------------------------------------------------------------
   1. القيم الافتراضية وتعريف أقسام النموذج كبيانات منظّمة
      (لتعديل أو إضافة أي حقل جديد يكفي إضافة سطر واحد هنا)
   -------------------------------------------------------------------------- */
const EMPTY_FORM = {
  company_name: '',
  commercial_name: '',
  logo_url: '',
  phone: '',
  secondary_phone: '',
  whatsapp: '',
  email: '',
  website: '',
  address: '',
  city: '',
  google_maps_url: '',
  facebook_url: '',
  instagram_url: '',
  tiktok_url: '',
  youtube_url: '',
  twitter_url: '',
  other_social: '',
  tax_number: '',
  commercial_register: '',
  currency: 'ج.م',
  working_hours: '',
  payment_notes: '',
  receipt_header: '',
  receipt_footer: '',
};

const FORM_SECTIONS = [
  {
    id: 'basic',
    title: 'البيانات الأساسية',
    Icon: Building2,
    fields: [
      { name: 'company_name', label: 'اسم الشركة / المحل', placeholder: 'مثال: هيلثي دمنهور', required: true },
      { name: 'commercial_name', label: 'الاسم التجاري / الوصف المختصر', placeholder: 'مثال: لبيع الأغذية الصحية ومنتجات الألبان' },
      { name: 'working_hours', label: 'مواعيد العمل', placeholder: 'مثال: يومياً من 10 صباحاً حتى 11 مساءً' },
      { name: 'currency', label: 'العملة', placeholder: 'ج.م' },
    ],
  },
  {
    id: 'contact',
    title: 'بيانات التواصل والعنوان والموقع',
    Icon: Phone,
    fields: [
      { name: 'phone', label: 'رقم التليفون الأساسي', placeholder: '01010433229', dir: 'ltr' },
      { name: 'secondary_phone', label: 'رقم تليفون إضافي / أرضي', placeholder: '0453289677', dir: 'ltr' },
      { name: 'whatsapp', label: 'واتساب (رقم أو رابط wa.me)', placeholder: 'https://wa.me/201010433229', dir: 'ltr' },
      { name: 'email', label: 'البريد الإلكتروني', type: 'email', placeholder: 'info@example.com', dir: 'ltr' },
      { name: 'website', label: 'الموقع الإلكتروني', placeholder: 'https://healthydam.com', dir: 'ltr' },
      { name: 'city', label: 'المدينة / المحافظة', placeholder: 'دمنهور - البحيرة' },
      { name: 'address', label: 'العنوان التفصيلي', placeholder: 'الشارع، رقم المبنى، علامة مميزة...', fullWidth: true },
      {
        name: 'google_maps_url',
        label: 'رابط الموقع على خرائط جوجل (Google Maps)',
        LabelIcon: MapPin,
        placeholder: 'https://maps.google.com/...',
        dir: 'ltr',
        fullWidth: true,
        withOpenLink: true,
      },
    ],
  },
  {
    id: 'social',
    title: 'وسائل التواصل الاجتماعي',
    Icon: Share2,
    fields: [
      { name: 'facebook_url', label: 'فيسبوك (Facebook)', placeholder: 'https://facebook.com/...', dir: 'ltr' },
      { name: 'instagram_url', label: 'إنستجرام (Instagram)', placeholder: 'https://instagram.com/...', dir: 'ltr' },
      { name: 'tiktok_url', label: 'تيك توك (TikTok)', placeholder: 'https://tiktok.com/@...', dir: 'ltr' },
      { name: 'youtube_url', label: 'يوتيوب (YouTube)', placeholder: 'https://youtube.com/@...', dir: 'ltr' },
      { name: 'twitter_url', label: 'منصة X (تويتر)', placeholder: 'https://x.com/...', dir: 'ltr' },
      { name: 'other_social', label: 'حساب تواصل آخر (تليجرام / غيره)', placeholder: 'https://t.me/...', dir: 'ltr' },
    ],
  },
  {
    id: 'tax',
    title: 'البيانات الضريبية وإعدادات الإيصال',
    Icon: FileText,
    fields: [
      { name: 'tax_number', label: 'الرقم الضريبي (رقم التسجيل الضريبي)', placeholder: 'مثال: 123-456-789', dir: 'ltr' },
      { name: 'commercial_register', label: 'السجل التجاري', placeholder: 'رقم السجل التجاري', dir: 'ltr' },
      { name: 'payment_notes', label: 'ملاحظات طرق الدفع', placeholder: 'مثال: متاح دفع بالفيزا وإنستاباي', fullWidth: true },
      {
        name: 'receipt_header',
        label: 'ترويسة إضافية أعلى الفاتورة / الإيصال',
        type: 'textarea',
        placeholder: 'أي نص تود ظهوره أسفل اسم الشركة في الفاتورة',
        fullWidth: true,
      },
      {
        name: 'receipt_footer',
        label: 'تذييل الفاتورة / الإيصال (رسالة الشكر أو سياسة الاسترجاع)',
        type: 'textarea',
        placeholder: 'مثال: شكراً لتسوقكم معنا — الاسترجاع خلال 14 يوماً بالفاتورة',
        fullWidth: true,
      },
    ],
  },
];

const normalizeCompany = (data) => {
  const result = { ...EMPTY_FORM };
  if (!data || typeof data !== 'object') return result;
  Object.keys(EMPTY_FORM).forEach((key) => {
    result[key] = data[key] ?? EMPTY_FORM[key];
  });
  return result;
};

/* --------------------------------------------------------------------------
   2. تنسيقات خاصة بصفحة بيانات الشركة فقط
      (الأزرار، اللوحات، التنبيهات، والحقول تأتي من styles/daftra.css)
   -------------------------------------------------------------------------- */
const COMPANY_STYLES = `
.df-comp-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  gap: 14px;
  align-items: start;
}
.df-comp-col {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.df-comp-col > .df-panel {
  margin-bottom: 0;
}
.df-comp-sticky {
  position: sticky;
  top: 12px;
}
.df-comp-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.df-comp-full {
  grid-column: 1 / -1;
}
.df-comp-link-row {
  display: flex;
  gap: 8px;
  align-items: center;
}
.df-comp-logo-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  text-align: center;
}
.df-comp-logo-preview {
  width: 150px;
  height: 150px;
  border-radius: var(--df-radius-lg);
  border: 1.5px dashed var(--df-border-strong);
  background: #f8fafc;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  color: var(--df-text-faint);
  font-size: 12px;
}
.df-comp-logo-preview img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  padding: 6px;
}
.df-comp-receipt {
  border: 1px dashed var(--df-text-muted);
  border-radius: var(--df-radius-lg);
  padding: 14px;
  background: var(--df-bg-surface);
  font-size: 12px;
  color: #111827;
  text-align: center;
}
.df-comp-receipt img {
  max-height: 60px;
  max-width: 140px;
  object-fit: contain;
  margin-bottom: 6px;
}
.df-comp-receipt h4 {
  margin: 2px 0;
  font-size: 16px;
  font-weight: 800;
}
.df-comp-receipt p {
  margin: 2px 0;
  color: #334155;
}
.df-comp-receipt-line {
  border-top: 1px dashed var(--df-text-faint);
  margin: 8px 0;
}
@media (max-width: 980px) {
  .df-comp-layout { grid-template-columns: 1fr; }
  .df-comp-sticky { position: static; }
}
@media (max-width: 640px) {
  .df-comp-grid { grid-template-columns: 1fr; }
}
`;

/* --------------------------------------------------------------------------
   3. مكوّنات فرعية صغيرة وواضحة
   -------------------------------------------------------------------------- */
function CompanyField({ field, value, onChange }) {
  const { name, label, LabelIcon, placeholder, type = 'text', dir, required, fullWidth, withOpenLink } = field;
  const inputCls = `${type === 'textarea' ? 'df-textarea' : 'df-input'}${dir === 'ltr' ? ' df-ltr' : ''}`;
  const externalHref = withOpenLink ? safeExternalUrl(value) : '';

  const renderControl = () => {
    if (type === 'textarea') {
      return (
        <textarea
          className={inputCls}
          value={value}
          onChange={(e) => onChange(name, e.target.value)}
          placeholder={placeholder}
        />
      );
    }

    const inputEl = (
      <input
        type={type}
        className={inputCls}
        value={value}
        onChange={(e) => onChange(name, e.target.value)}
        placeholder={placeholder}
      />
    );

    if (!withOpenLink) return inputEl;

    return (
      <div className="df-comp-link-row">
        {inputEl}
        {externalHref && (
          <a href={externalHref} target="_blank" rel="noreferrer" className="df-btn">
            <ExternalLink size={14} /> فتح
          </a>
        )}
      </div>
    );
  };

  return (
    <div className={fullWidth ? 'df-comp-full' : ''}>
      <label className="df-label">
        {LabelIcon && <LabelIcon size={13} color="#0b74de" />}
        {label}
        {required && <span className="df-required">*</span>}
      </label>
      {renderControl()}
    </div>
  );
}

function CompanyFormSection({ section, form, onChange }) {
  const { title, Icon, fields } = section;
  return (
    <section className="df-panel">
      <div className="df-panel-header is-light">
        <h3 className="df-panel-title">
          <Icon size={16} color="#0b74de" /> {title}
        </h3>
      </div>
      <div className="df-panel-body">
        <div className="df-comp-grid">
          {fields.map((field) => (
            <CompanyField
              key={field.name}
              field={field}
              value={form[field.name]}
              onChange={onChange}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

function LogoCard({ logoUrl, previewUrl, uploading, onUpload, onDelete }) {
  return (
    <section className="df-panel">
      <div className="df-panel-header is-light">
        <h3 className="df-panel-title">
          <Upload size={16} color="#0b74de" /> شعار الشركة (اللوجو)
        </h3>
      </div>
      <div className="df-panel-body">
        <div className="df-comp-logo-box">
          <div className="df-comp-logo-preview">
            {previewUrl ? <img src={previewUrl} alt="شعار الشركة" /> : <span>لا يوجد شعار مرفوع</span>}
          </div>

          <label className="df-btn df-btn-primary" style={{ margin: 0 }}>
            <Upload size={14} /> {uploading ? 'جاري الرفع...' : 'رفع / تغيير الشعار'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              style={{ display: 'none' }}
              onChange={onUpload}
              disabled={uploading}
            />
          </label>

          {logoUrl && (
            <button
              type="button"
              className="df-btn df-btn-soft-danger"
              onClick={onDelete}
              disabled={uploading}
            >
              <Trash2 size={14} /> حذف الشعار
            </button>
          )}

          <div className="df-hint">يدعم JPG, PNG, WEBP, GIF — الحد الأقصى 5 ميجابايت</div>
        </div>
      </div>
    </section>
  );
}

function ReceiptPreviewCard({ form, logoPreviewUrl }) {
  const fullAddress = [form.address, form.city].filter(Boolean).join(' - ');
  const phones = [form.phone, form.secondary_phone].filter(Boolean).join(' - ');

  return (
    <section className="df-panel">
      <div className="df-panel-header is-light">
        <h3 className="df-panel-title">
          <Receipt size={16} color="#0b74de" /> معاينة ترويسة الإيصال
        </h3>
      </div>
      <div className="df-panel-body">
        <div className="df-comp-receipt">
          {logoPreviewUrl && <img src={logoPreviewUrl} alt="شعار الشركة" />}
          <h4>{form.company_name || 'اسم الشركة'}</h4>
          {form.commercial_name && <p>{form.commercial_name}</p>}
          {fullAddress && <p>{fullAddress}</p>}
          {phones && <p dir="ltr">{phones}</p>}
          {form.website && <p dir="ltr">{form.website}</p>}
          {form.tax_number && <p>الرقم الضريبي: {form.tax_number}</p>}
          {form.commercial_register && <p>س.ت: {form.commercial_register}</p>}
          {form.receipt_header && <p>{form.receipt_header}</p>}
          <div className="df-comp-receipt-line" />
          <p style={{ color: '#64748b' }}>[ تفاصيل الأصناف والإجمالي ]</p>
          <div className="df-comp-receipt-line" />
          {form.payment_notes && <p>{form.payment_notes}</p>}
          {form.receipt_footer && <p style={{ fontWeight: 700, marginTop: 4 }}>{form.receipt_footer}</p>}
        </div>
      </div>
    </section>
  );
}

/* --------------------------------------------------------------------------
   4. المكوّن الرئيسي: صفحة بيانات الشركة وإعدادات الفاتورة
   -------------------------------------------------------------------------- */
export default function CompanySettingsPage() {
  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  const showMessage = useCallback((type, text) => {
    setMessage({ type, text });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get('/company');
      setForm(normalizeCompany(data));
    } catch (err) {
      if (err.status !== 401) {
        showMessage('error', err.message || 'تعذر تحميل معلومات الشركة.');
      }
    } finally {
      setLoading(false);
    }
  }, [showMessage]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleFieldChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setMessage({ type: '', text: '' });

    if (!form.company_name.trim()) {
      showMessage('error', 'يرجى إدخال اسم الشركة أو المحل.');
      return;
    }

    setSaving(true);
    try {
      const data = await api.put('/company', form);
      if (data?.company) setForm(normalizeCompany(data.company));
      showMessage('success', data?.message || 'تم حفظ معلومات الشركة بنجاح.');
    } catch (err) {
      if (err.status !== 401) {
        showMessage('error', err.message || 'فشل حفظ معلومات الشركة.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('logo', file);

    setUploading(true);
    setMessage({ type: '', text: '' });
    try {
      const data = await api.post('/company/logo', formData);
      setForm((prev) => ({ ...prev, logo_url: data?.logo_url || '' }));
      showMessage('success', data?.message || 'تم رفع الشعار بنجاح.');
    } catch (err) {
      if (err.status !== 401) {
        showMessage('error', err.message || 'فشل رفع صورة الشعار.');
      }
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleLogoDelete = async () => {
    if (!form.logo_url) return;
    setUploading(true);
    try {
      const data = await api.delete('/company/logo');
      setForm((prev) => ({ ...prev, logo_url: '' }));
      showMessage('success', data?.message || 'تم حذف الشعار بنجاح.');
    } catch (err) {
      if (err.status !== 401) {
        showMessage('error', err.message || 'تعذر حذف الشعار.');
      }
    } finally {
      setUploading(false);
    }
  };

  const logoPreviewUrl = resolveAssetUrl(form.logo_url);

  return (
    <div className="df-page">
      <style>{COMPANY_STYLES}</style>

      {/* الشريط العلوي */}
      <header className="df-topbar">
        <div className="df-topbar-brand">
          <div className="df-topbar-icon">
            <Building2 size={20} />
          </div>
          <div>
            <h2 className="df-topbar-title">بيانات الشركة وإعدادات الفاتورة</h2>
            <p className="df-topbar-subtitle">
              الاسم، الشعار، أرقام التواصل، خرائط جوجل، وسائل التواصل، والبيانات الضريبية
            </p>
          </div>
        </div>
        <div className="df-topbar-actions">
          <button
            type="button"
            className="df-btn"
            onClick={loadSettings}
            disabled={loading || saving}
          >
            <RefreshCw size={15} className={loading ? 'df-spin' : ''} /> تحديث
          </button>
          <button
            type="submit"
            form="company-settings-form"
            className="df-btn df-btn-primary"
            disabled={loading || saving}
          >
            <Save size={15} /> {saving ? 'جاري الحفظ...' : 'حفظ البيانات'}
          </button>
        </div>
      </header>

      {/* التنبيهات */}
      {message.text && (
        <div className={`df-alert df-alert-${message.type === 'success' ? 'success' : 'error'}`}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            {message.type === 'success' ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
            {message.text}
          </span>
          <button
            type="button"
            className="df-alert-close"
            onClick={() => setMessage({ type: '', text: '' })}
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* المحتوى الرئيسي */}
      {loading ? (
        <div className="df-panel">
          <div className="df-empty">
            <RefreshCw size={22} color="#0b74de" className="df-spin" />
            <span>جاري تحميل بيانات الشركة...</span>
          </div>
        </div>
      ) : (
        <form id="company-settings-form" onSubmit={handleSave} noValidate>
          <div className="df-comp-layout">
            <div className="df-comp-col">
              {FORM_SECTIONS.map((section) => (
                <CompanyFormSection
                  key={section.id}
                  section={section}
                  form={form}
                  onChange={handleFieldChange}
                />
              ))}
            </div>

            <aside className="df-comp-col df-comp-sticky">
              <LogoCard
                logoUrl={form.logo_url}
                previewUrl={logoPreviewUrl}
                uploading={uploading}
                onUpload={handleLogoUpload}
                onDelete={handleLogoDelete}
              />
              <ReceiptPreviewCard form={form} logoPreviewUrl={logoPreviewUrl} />
            </aside>
          </div>
        </form>
      )}
    </div>
  );
}
