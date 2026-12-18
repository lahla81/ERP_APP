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
} from 'lucide-react';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
const ASSET_BASE = API.replace(/\/api\/?$/, '');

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

const normalizeCompany = (data) => {
  const out = { ...EMPTY_FORM };
  if (!data || typeof data !== 'object') return out;
  Object.keys(EMPTY_FORM).forEach((key) => {
    out[key] = data[key] ?? EMPTY_FORM[key];
  });
  return out;
};

const safeExternalUrl = (url) => {
  const s = String(url || '').trim();
  if (!s || /^(javascript|data|vbscript):/i.test(s)) return '';
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
};

const styles = `
.df-comp-wrap, .df-comp-wrap *, .df-comp-wrap *::before, .df-comp-wrap *::after {
  box-sizing: border-box;
}
.df-comp-wrap {
  direction: rtl;
  font-family: 'Cairo', 'Segoe UI', Tahoma, Arial, sans-serif;
  background: #eef2f6;
  color: #1e293b;
  padding: 16px;
  border-radius: 10px;
}
.df-comp-header {
  background: #1b2a4a;
  color: #fff;
  padding: 16px 20px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}
.df-comp-title {
  display: flex;
  align-items: center;
  gap: 10px;
}
.df-comp-title h2 {
  margin: 0;
  font-size: 19px;
  font-weight: 800;
}
.df-comp-title p {
  margin: 2px 0 0;
  font-size: 12.5px;
  color: #cbd5e1;
}
.df-comp-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.df-comp-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 1px solid transparent;
  border-radius: 8px;
  padding: 9px 16px;
  font-family: inherit;
  font-size: 13.5px;
  font-weight: 700;
  cursor: pointer;
  transition: 0.15s ease;
}
.df-comp-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.df-comp-btn-primary {
  background: #0b74de;
  color: #fff;
}
.df-comp-btn-primary:hover:not(:disabled) {
  background: #095fb7;
}
.df-comp-btn-light {
  background: #fff;
  color: #1e293b;
  border-color: #dce3ec;
}
.df-comp-btn-light:hover:not(:disabled) {
  background: #f8fafc;
}
.df-comp-btn-danger {
  background: #fef2f2;
  color: #dc2626;
  border-color: #fecaca;
}
.df-comp-btn-danger:hover:not(:disabled) {
  background: #fee2e2;
}
.df-comp-alert {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 11px 14px;
  border-radius: 8px;
  font-size: 13.5px;
  font-weight: 700;
  margin-bottom: 14px;
}
.df-comp-alert-success {
  background: #ecfdf5;
  color: #065f46;
  border: 1px solid #a7f3d0;
}
.df-comp-alert-error {
  background: #fef2f2;
  color: #991b1b;
  border: 1px solid #fecaca;
}
.df-comp-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  gap: 16px;
  align-items: start;
}
@media (max-width: 980px) {
  .df-comp-layout {
    grid-template-columns: 1fr;
  }
}
.df-comp-col {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.df-comp-card {
  background: #fff;
  border: 1px solid #dce3ec;
  border-radius: 10px;
  overflow: hidden;
}
.df-comp-card-head {
  padding: 12px 16px;
  background: #f8fafc;
  border-bottom: 1px solid #dce3ec;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14.5px;
  font-weight: 800;
  color: #1b2a4a;
}
.df-comp-card-body {
  padding: 16px;
}
.df-comp-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
@media (max-width: 640px) {
  .df-comp-grid {
    grid-template-columns: 1fr;
  }
}
.df-comp-full {
  grid-column: 1 / -1;
}
.df-comp-field label {
  display: block;
  font-size: 12.5px;
  font-weight: 700;
  color: #334155;
  margin-bottom: 5px;
}
.df-comp-req {
  color: #dc2626;
}
.df-comp-input,
.df-comp-textarea {
  width: 100%;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  padding: 9px 11px;
  font-family: inherit;
  font-size: 13.5px;
  color: #0f172a;
  background: #fff;
  outline: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.df-comp-input:focus,
.df-comp-textarea:focus {
  border-color: #0b74de;
  box-shadow: 0 0 0 3px rgba(11, 116, 222, 0.12);
}
.df-comp-ltr {
  direction: ltr;
  text-align: left;
}
.df-comp-textarea {
  resize: vertical;
  min-height: 70px;
}
.df-comp-map-row {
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
  border-radius: 10px;
  border: 1.5px dashed #cbd5e1;
  background: #f8fafc;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  color: #94a3b8;
  font-size: 12.5px;
}
.df-comp-logo-preview img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  padding: 6px;
}
.df-comp-receipt {
  border: 1px dashed #64748b;
  border-radius: 8px;
  padding: 14px;
  background: #fff;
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
  border-top: 1px dashed #94a3b8;
  margin: 8px 0;
}
.df-comp-hint {
  font-size: 11.5px;
  color: #64748b;
  margin-top: 4px;
}
.df-comp-sticky {
  position: sticky;
  top: 14px;
}
`;

export default function CompanySettingsPage({ token }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  const authToken = token || localStorage.getItem('token') || '';

  const showMessage = useCallback((type, text) => {
    setMessage({ type, text });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API}/company`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        showMessage('error', 'انتهت جلسة تسجيل الدخول، يرجى إعادة تسجيل الدخول.');
        return;
      }
      if (!res.ok) {
        showMessage('error', data.message || 'تعذر تحميل معلومات الشركة.');
        return;
      }
      setForm(normalizeCompany(data));
    } catch (err) {
      console.error('LOAD COMPANY ERROR:', err);
      showMessage('error', 'تعذر الاتصال بالسيرفر أثناء جلب البيانات.');
    } finally {
      setLoading(false);
    }
  }, [authToken, showMessage]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleChange = (field, value) => {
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
      const res = await fetch(`${API}/company`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        showMessage('error', 'انتهت جلسة تسجيل الدخول، يرجى إعادة تسجيل الدخول.');
        return;
      }
      if (!res.ok) {
        showMessage('error', data.message || 'فشل حفظ معلومات الشركة.');
        return;
      }
      if (data.company) {
        setForm(normalizeCompany(data.company));
      }
      showMessage('success', data.message || 'تم حفظ معلومات الشركة بنجاح.');
    } catch (err) {
      console.error('SAVE COMPANY ERROR:', err);
      showMessage('error', 'تعذر الاتصال بالسيرفر أثناء الحفظ.');
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const fd = new FormData();
    fd.append('logo', file);

    setUploading(true);
    setMessage({ type: '', text: '' });
    try {
      const res = await fetch(`${API}/company/logo`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showMessage('error', data.message || 'فشل رفع صورة الشعار.');
        return;
      }
      setForm((prev) => ({ ...prev, logo_url: data.logo_url || '' }));
      showMessage('success', data.message || 'تم رفع الشعار بنجاح.');
    } catch (err) {
      console.error('LOGO UPLOAD ERROR:', err);
      showMessage('error', 'تعذر رفع الشعار حالياً.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleLogoDelete = async () => {
    if (!form.logo_url) return;
    setUploading(true);
    try {
      const res = await fetch(`${API}/company/logo`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showMessage('error', data.message || 'تعذر حذف الشعار.');
        return;
      }
      setForm((prev) => ({ ...prev, logo_url: '' }));
      showMessage('success', 'تم حذف الشعار بنجاح.');
    } catch (err) {
      console.error('LOGO DELETE ERROR:', err);
      showMessage('error', 'تعذر الاتصال بالسيرفر أثناء حذف الشعار.');
    } finally {
      setUploading(false);
    }
  };

  const logoPreviewUrl = form.logo_url
    ? /^https?:\/\//i.test(form.logo_url)
      ? form.logo_url
      : `${ASSET_BASE}${form.logo_url}`
    : '';

  const mapHref = safeExternalUrl(form.google_maps_url);

  return (
    <div className="df-comp-wrap">
      <style>{styles}</style>

      <div className="df-comp-header">
        <div className="df-comp-title">
          <Building2 size={24} />
          <div>
            <h2>معلومات الشركة وإعدادات الفاتورة</h2>
            <p>الاسم، الشعار، أرقام التواصل، خرائط جوجل، وسائل التواصل، والبيانات الضريبية</p>
          </div>
        </div>
        <div className="df-comp-actions">
          <button
            type="button"
            className="df-comp-btn df-comp-btn-light"
            onClick={loadSettings}
            disabled={loading || saving}
          >
            <RefreshCw size={15} /> تحديث
          </button>
          <button
            type="submit"
            form="company-settings-form"
            className="df-comp-btn df-comp-btn-primary"
            disabled={loading || saving}
          >
            <Save size={15} /> {saving ? 'جاري الحفظ...' : 'حفظ البيانات'}
          </button>
        </div>
      </div>

      {message.text && (
        <div
          className={`df-comp-alert ${
            message.type === 'success' ? 'df-comp-alert-success' : 'df-comp-alert-error'
          }`}
        >
          {message.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
          <span>{message.text}</span>
        </div>
      )}

      {loading ? (
        <div className="df-comp-card">
          <div className="df-comp-card-body" style={{ textAlign: 'center', color: '#64748b' }}>
            جاري تحميل معلومات الشركة...
          </div>
        </div>
      ) : (
        <form id="company-settings-form" onSubmit={handleSave} noValidate>
          <div className="df-comp-layout">
            {/* العمود الرئيسي: النماذج */}
            <div className="df-comp-col">
              {/* 1. البيانات الأساسية */}
              <div className="df-comp-card">
                <div className="df-comp-card-head">
                  <Building2 size={17} /> البيانات الأساسية
                </div>
                <div className="df-comp-card-body">
                  <div className="df-comp-grid">
                    <div className="df-comp-field">
                      <label>
                        اسم الشركة / المحل <span className="df-comp-req">*</span>
                      </label>
                      <input
                        className="df-comp-input"
                        value={form.company_name}
                        onChange={(e) => handleChange('company_name', e.target.value)}
                        placeholder="مثال: هيلثي دمنهور"
                      />
                    </div>

                    <div className="df-comp-field">
                      <label>الاسم التجاري / الوصف المختصر</label>
                      <input
                        className="df-comp-input"
                        value={form.commercial_name}
                        onChange={(e) => handleChange('commercial_name', e.target.value)}
                        placeholder="مثال: لبيع الأغذية الصحية ومنتجات الألبان"
                      />
                    </div>

                    <div className="df-comp-field">
                      <label>مواعيد العمل</label>
                      <input
                        className="df-comp-input"
                        value={form.working_hours}
                        onChange={(e) => handleChange('working_hours', e.target.value)}
                        placeholder="مثال: يومياً من 10 صباحاً حتى 11 مساءً"
                      />
                    </div>

                    <div className="df-comp-field">
                      <label>العملة</label>
                      <input
                        className="df-comp-input"
                        value={form.currency}
                        onChange={(e) => handleChange('currency', e.target.value)}
                        placeholder="ج.م"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. بيانات التواصل والعنوان والخريطة */}
              <div className="df-comp-card">
                <div className="df-comp-card-head">
                  <Phone size={17} /> بيانات التواصل والعنوان والموقع
                </div>
                <div className="df-comp-card-body">
                  <div className="df-comp-grid">
                    <div className="df-comp-field">
                      <label>رقم التليفون الأساسي</label>
                      <input
                        className="df-comp-input df-comp-ltr"
                        value={form.phone}
                        onChange={(e) => handleChange('phone', e.target.value)}
                        placeholder="01010433229"
                      />
                    </div>

                    <div className="df-comp-field">
                      <label>رقم تليفون إضافي / أرضي</label>
                      <input
                        className="df-comp-input df-comp-ltr"
                        value={form.secondary_phone}
                        onChange={(e) => handleChange('secondary_phone', e.target.value)}
                        placeholder="0453289677"
                      />
                    </div>

                    <div className="df-comp-field">
                      <label>واتساب (رقم أو رابط wa.me)</label>
                      <input
                        className="df-comp-input df-comp-ltr"
                        value={form.whatsapp}
                        onChange={(e) => handleChange('whatsapp', e.target.value)}
                        placeholder="https://wa.me/201010433229"
                      />
                    </div>

                    <div className="df-comp-field">
                      <label>البريد الإلكتروني</label>
                      <input
                        type="email"
                        className="df-comp-input df-comp-ltr"
                        value={form.email}
                        onChange={(e) => handleChange('email', e.target.value)}
                        placeholder="info@example.com"
                      />
                    </div>

                    <div className="df-comp-field">
                      <label>الموقع الإلكتروني</label>
                      <input
                        className="df-comp-input df-comp-ltr"
                        value={form.website}
                        onChange={(e) => handleChange('website', e.target.value)}
                        placeholder="https://healthydam.com"
                      />
                    </div>

                    <div className="df-comp-field">
                      <label>المدينة / المحافظة</label>
                      <input
                        className="df-comp-input"
                        value={form.city}
                        onChange={(e) => handleChange('city', e.target.value)}
                        placeholder="دمنهور - البحيرة"
                      />
                    </div>

                    <div className="df-comp-field df-comp-full">
                      <label>العنوان التفصيلي</label>
                      <input
                        className="df-comp-input"
                        value={form.address}
                        onChange={(e) => handleChange('address', e.target.value)}
                        placeholder="الشارع، رقم المبنى، علامة مميزة..."
                      />
                    </div>

                    <div className="df-comp-field df-comp-full">
                      <label>
                        <MapPin size={13} style={{ verticalAlign: 'middle' }} /> رابط الموقع على خرائط جوجل (Google Maps)
                      </label>
                      <div className="df-comp-map-row">
                        <input
                          className="df-comp-input df-comp-ltr"
                          value={form.google_maps_url}
                          onChange={(e) => handleChange('google_maps_url', e.target.value)}
                          placeholder="https://maps.google.com/..."
                        />
                        {mapHref && (
                          <a
                            href={mapHref}
                            target="_blank"
                            rel="noreferrer"
                            className="df-comp-btn df-comp-btn-light"
                            style={{ textDecoration: 'none', whiteSpace: 'nowrap' }}
                          >
                            <ExternalLink size={14} /> فتح
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 3. وسائل التواصل الاجتماعي */}
              <div className="df-comp-card">
                <div className="df-comp-card-head">
                  <Share2 size={17} /> وسائل التواصل الاجتماعي
                </div>
                <div className="df-comp-card-body">
                  <div className="df-comp-grid">
                    <div className="df-comp-field">
                      <label>فيسبوك (Facebook)</label>
                      <input
                        className="df-comp-input df-comp-ltr"
                        value={form.facebook_url}
                        onChange={(e) => handleChange('facebook_url', e.target.value)}
                        placeholder="https://facebook.com/..."
                      />
                    </div>

                    <div className="df-comp-field">
                      <label>إنستجرام (Instagram)</label>
                      <input
                        className="df-comp-input df-comp-ltr"
                        value={form.instagram_url}
                        onChange={(e) => handleChange('instagram_url', e.target.value)}
                        placeholder="https://instagram.com/..."
                      />
                    </div>

                    <div className="df-comp-field">
                      <label>تيك توك (TikTok)</label>
                      <input
                        className="df-comp-input df-comp-ltr"
                        value={form.tiktok_url}
                        onChange={(e) => handleChange('tiktok_url', e.target.value)}
                        placeholder="https://tiktok.com/@..."
                      />
                    </div>

                    <div className="df-comp-field">
                      <label>يوتيوب (YouTube)</label>
                      <input
                        className="df-comp-input df-comp-ltr"
                        value={form.youtube_url}
                        onChange={(e) => handleChange('youtube_url', e.target.value)}
                        placeholder="https://youtube.com/@..."
                      />
                    </div>

                    <div className="df-comp-field">
                      <label>منصة X (تويتر)</label>
                      <input
                        className="df-comp-input df-comp-ltr"
                        value={form.twitter_url}
                        onChange={(e) => handleChange('twitter_url', e.target.value)}
                        placeholder="https://x.com/..."
                      />
                    </div>

                    <div className="df-comp-field">
                      <label>حساب تواصل آخر (تليجرام / غيره)</label>
                      <input
                        className="df-comp-input df-comp-ltr"
                        value={form.other_social}
                        onChange={(e) => handleChange('other_social', e.target.value)}
                        placeholder="https://t.me/..."
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* 4. البيانات الضريبية وإعدادات الإيصال */}
              <div className="df-comp-card">
                <div className="df-comp-card-head">
                  <FileText size={17} /> البيانات الضريبية وإعدادات الإيصال
                </div>
                <div className="df-comp-card-body">
                  <div className="df-comp-grid">
                    <div className="df-comp-field">
                      <label>الرقم الضريبي (رقم التسجيل الضريبي)</label>
                      <input
                        className="df-comp-input df-comp-ltr"
                        value={form.tax_number}
                        onChange={(e) => handleChange('tax_number', e.target.value)}
                        placeholder="مثال: 123-456-789"
                      />
                    </div>

                    <div className="df-comp-field">
                      <label>السجل التجاري</label>
                      <input
                        className="df-comp-input df-comp-ltr"
                        value={form.commercial_register}
                        onChange={(e) => handleChange('commercial_register', e.target.value)}
                        placeholder="رقم السجل التجاري"
                      />
                    </div>

                    <div className="df-comp-field df-comp-full">
                      <label>ملاحظات طرق الدفع</label>
                      <input
                        className="df-comp-input"
                        value={form.payment_notes}
                        onChange={(e) => handleChange('payment_notes', e.target.value)}
                        placeholder="مثال: متاح دفع بالفيزا وإنستاباي"
                      />
                    </div>

                    <div className="df-comp-field df-comp-full">
                      <label>ترويسة إضافية أعلى الفاتورة / الإيصال</label>
                      <textarea
                        className="df-comp-textarea"
                        value={form.receipt_header}
                        onChange={(e) => handleChange('receipt_header', e.target.value)}
                        placeholder="أي نص تود ظهوره أسفل اسم الشركة في الفاتورة"
                      />
                    </div>

                    <div className="df-comp-field df-comp-full">
                      <label>تذييل الفاتورة / الإيصال (رسالة الشكر أو سياسة الاسترجاع)</label>
                      <textarea
                        className="df-comp-textarea"
                        value={form.receipt_footer}
                        onChange={(e) => handleChange('receipt_footer', e.target.value)}
                        placeholder="مثال: شكراً لتسوقكم معنا — الاسترجاع خلال 14 يوماً بالفاتورة"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* العمود الجانبي: الشعار + معاينة الإيصال */}
            <div className="df-comp-col df-comp-sticky">
              <div className="df-comp-card">
                <div className="df-comp-card-head">
                  <Upload size={17} /> شعار الشركة (اللوجو)
                </div>
                <div className="df-comp-card-body">
                  <div className="df-comp-logo-box">
                    <div className="df-comp-logo-preview">
                      {logoPreviewUrl ? (
                        <img src={logoPreviewUrl} alt="شعار الشركة" />
                      ) : (
                        <span>لا يوجد شعار مرفوع</span>
                      )}
                    </div>

                    <label className="df-comp-btn df-comp-btn-primary" style={{ margin: 0 }}>
                      <Upload size={14} /> {uploading ? 'جاري الرفع...' : 'رفع / تغيير الشعار'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        style={{ display: 'none' }}
                        onChange={handleLogoUpload}
                        disabled={uploading}
                      />
                    </label>

                    {form.logo_url && (
                      <button
                        type="button"
                        className="df-comp-btn df-comp-btn-danger"
                        onClick={handleLogoDelete}
                        disabled={uploading}
                      >
                        <Trash2 size={14} /> حذف الشعار
                      </button>
                    )}

                    <div className="df-comp-hint">
                      يدعم JPG, PNG, WEBP, GIF — الحد الأقصى 5 ميجابايت
                    </div>
                  </div>
                </div>
              </div>

              <div className="df-comp-card">
                <div className="df-comp-card-head">
                  <Receipt size={17} /> معاينة ترويسة الإيصال
                </div>
                <div className="df-comp-card-body">
                  <div className="df-comp-receipt">
                    {logoPreviewUrl && <img src={logoPreviewUrl} alt="Logo" />}
                    <h4>{form.company_name || 'اسم الشركة'}</h4>
                    {form.commercial_name && <p>{form.commercial_name}</p>}
                    {(form.address || form.city) && (
                      <p>{[form.address, form.city].filter(Boolean).join(' - ')}</p>
                    )}
                    {(form.phone || form.secondary_phone) && (
                      <p dir="ltr">{[form.phone, form.secondary_phone].filter(Boolean).join(' - ')}</p>
                    )}
                    {form.website && <p dir="ltr">{form.website}</p>}
                    {form.tax_number && <p>الرقم الضريبي: {form.tax_number}</p>}
                    {form.commercial_register && <p>س.ت: {form.commercial_register}</p>}
                    {form.receipt_header && <p>{form.receipt_header}</p>}
                    <div className="df-comp-receipt-line" />
                    <p style={{ color: '#64748b' }}>[ تفاصيل الأصناف والإجمالي ]</p>
                    <div className="df-comp-receipt-line" />
                    {form.payment_notes && <p>{form.payment_notes}</p>}
                    {form.receipt_footer && (
                      <p style={{ fontWeight: 700, marginTop: 4 }}>{form.receipt_footer}</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}