import { useState, useEffect, useCallback } from 'react';
import {
  Package,
  ShoppingBag,
  Users,
  LogOut,
  LayoutDashboard,
  TrendingUp,
  ShoppingCart,
  RotateCcw,
  Undo2,
  ArrowDownCircle,
  ArrowUpCircle,
  FileText,
  Receipt,
  Wallet,
  BarChart3,
  ChevronDown,
  ChevronLeft,
  Truck,
  ClipboardCheck,
  ClipboardList,
  Clock,
  ArrowRight,
  Banknote,
  ShieldCheck,
  Building2,
  X,
} from 'lucide-react';
import { api, clearAuthSession, UNAUTHORIZED_EVENT } from './api/client';
import { formatDateTime } from './utils/format';
import ProductsPage from './pages/ProductsPage';
import PurchasesPage from './pages/PurchasesPage';
import ReplenishmentPage from './pages/ReplenishmentPage';
import PosPage from './pages/PosPage';
import PurchaseReturnsPage from './pages/PurchaseReturnsPage';
import CompanySettingsPage from './pages/CompanySettingsPage';

/* --------------------------------------------------------------------------
   1. تنسيقات خاصة بلوحة التحكم والقائمة الجانبية فقط
      (باقي الأزرار والجداول والبطاقات والتنبيهات تأتي من styles/daftra.css)
   -------------------------------------------------------------------------- */
const DASHBOARD_STYLES = `
.df-dash-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 10px;
}
.df-dash-grid.is-compact {
  grid-template-columns: repeat(auto-fill, minmax(195px, 1fr));
}
.df-tile {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  min-height: 92px;
  padding: 13px 14px;
  border-radius: var(--df-radius-lg);
  border: 1px solid var(--df-border);
  border-right: 4px solid var(--df-primary);
  background: var(--df-bg-surface);
  color: var(--df-text);
  font-family: inherit;
  text-align: right;
  cursor: pointer;
  transition: transform 0.14s ease, box-shadow 0.14s ease, background-color 0.14s ease;
}
.df-tile:hover {
  transform: translateY(-2px);
  box-shadow: var(--df-shadow-md);
  background: var(--df-bg-hover);
}
.df-tile.tone-success { border-right-color: var(--df-success); }
.df-tile.tone-danger  { border-right-color: var(--df-danger); }
.df-tile.tone-warning { border-right-color: var(--df-warning); }
.df-tile.tone-navy    { border-right-color: var(--df-navy); }

.df-tile-top {
  width: 100%;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}
.df-tile-icon {
  width: 36px;
  height: 36px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  background: var(--df-primary-soft);
  color: var(--df-primary);
}
.tone-success .df-tile-icon { background: var(--df-success-soft); color: var(--df-success); }
.tone-danger  .df-tile-icon { background: var(--df-danger-soft);  color: var(--df-danger); }
.tone-warning .df-tile-icon { background: var(--df-warning-soft); color: var(--df-warning-text); }
.tone-navy    .df-tile-icon { background: #e9edf4; color: var(--df-navy); }

.df-tile-title {
  font-size: 13.5px;
  font-weight: 800;
  color: var(--df-navy);
  line-height: 1.3;
}
.df-tile-desc {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--df-text-muted);
  margin-top: 2px;
}
.df-tile-dashed {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 92px;
  padding: 13px 14px;
  border-radius: var(--df-radius-lg);
  border: 1.5px dashed var(--df-border-strong);
  background: #f8fafc;
  color: var(--df-text-muted);
  text-align: center;
  font-size: 12px;
  font-weight: 600;
}

.df-stub-card { max-width: 780px; }
.df-stub-list {
  margin: 0;
  padding: 0 18px 0 0;
  font-size: 12.5px;
  color: #334155;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.df-nav-parent { justify-content: space-between; width: 100%; }
.df-nav-parent-label { display: inline-flex; align-items: center; gap: 8px; }
.df-nav-sub {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 2px 14px 6px 6px;
  padding-right: 10px;
  border-right: 2px solid rgba(148, 163, 184, 0.35);
}
.df-nav-sub-item { font-size: 12.5px !important; padding: 7px 10px !important; }
.df-nav-divider {
  margin: 8px 10px 4px;
  padding-top: 8px;
  border-top: 1px solid rgba(148, 163, 184, 0.22);
  font-size: 10.5px;
  font-weight: 700;
  opacity: 0.65;
}
`;

/* --------------------------------------------------------------------------
   2. تعريف الشاشات المبدئية (المفاتيح التي ستُبرمَج تباعاً)
   -------------------------------------------------------------------------- */
const PLACEHOLDER_MODULES = {
  'new-order': {
    title: 'طلبية جديدة',
    subtitle: 'تسجيل طلبية جديدة (طلب عميل أو أمر توريد) ومتابعة تجهيزها قبل تحويلها لفاتورة',
    category: 'إصدار حركة جديدة',
    Icon: ClipboardList,
    tone: 'primary',
    points: [
      'إضافة أصناف الطلبية وتحديد الكميات والأسعار والملاحظات',
      'ربط الطلبية بعميل (توصيل / استلام من المحل) أو بمورد (أمر توريد)',
      'متابعة حالة الطلبية وتحويلها مباشرة إلى فاتورة بيع أو فاتورة شراء',
    ],
  },
  'sales-return-new': {
    title: 'فاتورة مرتجع بيع',
    subtitle: 'إنشاء فاتورة مرتجع بيع جديدة واسترداد الأصناف للمخزون وحساب العميل',
    category: 'إصدار حركة جديدة',
    Icon: Undo2,
    tone: 'warning',
    points: [
      'اختيار فاتورة بيع سابقة أو إضافة الأصناف المرتجعة مباشرة',
      'إرجاع الكميات تلقائياً للمخزون وتسجيل الحركة في كارت الصنف',
      'تحديد طريقة الرد (نقدي / فيزا / إنستاباي / خصم من حساب العميل)',
    ],
    shortcut: { tab: 'pos', label: 'الانتقال مؤقتاً إلى فاتورة بيع (للمرتجع السريع)' },
  },
  'cash-in': {
    title: 'توريد مبلغ للمحل (سند قبض)',
    subtitle: 'تسجيل مبلغ وارد للخزينة من حساب عميل أو مورد',
    category: 'حركة نقدية',
    Icon: ArrowDownCircle,
    tone: 'success',
    points: [
      'تحديد نوع الحساب (عميل أو مورد) ثم اختيار الحساب المطلوب',
      'تحديد الخزينة المستلمة وطريقة التحصيل والتاريخ والملاحظات',
      'تحديث رصيد الخزينة وكشف حساب العميل أو المورد تلقائياً',
    ],
  },
  'cash-out': {
    title: 'صرف مبلغ (سند صرف)',
    subtitle: 'تسجيل مبلغ منصرف من الخزينة لحساب مورد أو عميل',
    category: 'حركة نقدية',
    Icon: ArrowUpCircle,
    tone: 'danger',
    points: [
      'تحديد نوع الحساب (مورد أو عميل) ثم اختيار الحساب المصروف له',
      'تحديد الخزينة المصروف منها وتاريخ وسبب الصرف',
      'خصم المبلغ تلقائياً من رصيد الخزينة وتسجيله في كشف الحساب',
    ],
  },
  'purchase-invoices': {
    title: 'فواتير المشتريات',
    subtitle: 'عرض والبحث في فواتير المشتريات المسجلة في تاريخ معين أو خلال فترة',
    category: 'الفواتير والسجلات',
    Icon: FileText,
    tone: 'primary',
    points: [
      'تصفية فواتير المشتريات حسب تاريخ معين أو فترة (من / إلى)',
      'تصفية حسب المورد أو رقم الفاتورة أو المستخدم',
      'عرض تفاصيل أصناف كل فاتورة مع إمكانية الطباعة',
    ],
    shortcut: { tab: 'purchases', label: 'فتح شاشة المشتريات الحالية' },
  },
  'sales-invoices': {
    title: 'فواتير البيع',
    subtitle: 'عرض والبحث في فواتير البيع المسجلة في تاريخ معين أو خلال فترة',
    category: 'الفواتير والسجلات',
    Icon: Receipt,
    tone: 'primary',
    points: [
      'تصفية فواتير البيع حسب تاريخ معين أو وردية أو كاشير',
      'تصفية حسب العميل أو طريقة الدفع أو حالة الفاتورة',
      'استعراض البنود وإعادة طباعة الإيصال أو فتح مرتجع',
    ],
    shortcut: { tab: 'pos', label: 'فتح شاشة فاتورة البيع الحالية' },
  },
  'sales-returns-list': {
    title: 'فواتير مرتجع البيع',
    subtitle: 'عرض سجل فواتير مرتجع البيع في تاريخ معين أو خلال فترة',
    category: 'الفواتير والسجلات',
    Icon: Undo2,
    tone: 'warning',
    points: [
      'تصفية المرتجعات حسب تاريخ معين أو رقم الفاتورة الأصلية',
      'عرض الأصناف المرتجعة وقيمة الرد وطريقة الاسترداد',
      'حساب إجمالي مرتجعات البيع خلال الفترة المختارة',
    ],
  },
  'purchase-returns-list': {
    title: 'مرتجع الشراء (السجل)',
    subtitle: 'عرض فواتير وإشعارات مرتجع الشراء في تاريخ معين أو خلال فترة',
    category: 'الفواتير والسجلات',
    Icon: RotateCcw,
    tone: 'danger',
    points: [
      'تصفية إشعارات مرتجع الشراء حسب تاريخ معين أو مورد',
      'عرض تفاصيل الأصناف المرتجعة والسبب وقيمة الإشعار',
      'إعادة طباعة إشعار المرتجع وتصديره',
    ],
    shortcut: { tab: 'purchase-returns', label: 'فتح شاشة مرتجع الشراء الحالية' },
  },
  'receipts-list': {
    title: 'المبالغ المقبوضة',
    subtitle: 'عرض سجل سندات القبض والمبالغ الموردة للمحل في تاريخ معين',
    category: 'الفواتير والسجلات',
    Icon: ArrowDownCircle,
    tone: 'success',
    points: [
      'تصفية المبالغ المقبوضة حسب تاريخ محدد أو فترة (من / إلى)',
      'تصفية حسب الخزينة أو الحساب (عميل / مورد)',
      'عرض إجمالي المقبوضات وتفاصيل كل سند قبض',
    ],
  },
  'payments-list': {
    title: 'المبالغ المصروفة',
    subtitle: 'عرض سجل سندات الصرف والمبالغ الخارجة من المحل في تاريخ معين',
    category: 'الفواتير والسجلات',
    Icon: ArrowUpCircle,
    tone: 'danger',
    points: [
      'تصفية المبالغ المصروفة حسب تاريخ محدد أو فترة (من / إلى)',
      'تصفية حسب الخزينة أو الحساب (مورد / عميل)',
      'عرض إجمالي المصروفات وتفاصيل كل سند صرف',
    ],
  },
  'inventory-report': {
    title: 'تقرير الجرد',
    subtitle: 'عرض أرصدة وقيمة المخزون والجرد الفعلي في تاريخ معين',
    category: 'التقارير والسجلات',
    Icon: ClipboardCheck,
    tone: 'navy',
    points: [
      'تحديد تاريخ الجرد وعرض الرصيد الدفتري وقيمة المخزون بالتكلفة وسعر البيع',
      'تصفية حسب التصنيف أو الماركة أو الأصناف المنخفضة / المنتهية',
      'طباعة كشف الجرد وتصديره للمراجعة الدورية',
    ],
    shortcut: { tab: 'products', label: 'فتح شاشة المخزون والأصناف الحالية' },
  },
  suppliers: {
    title: 'الموردين',
    subtitle: 'إدارة بيانات الموردين وأرصدتهم وكشوف حساباتهم (منفصلة عن المشتريات)',
    category: 'الحسابات والإدارة',
    Icon: Truck,
    tone: 'navy',
    points: [
      'إضافة وتعديل بيانات الموردين وأرقام التواصل والعناوين',
      'عرض الرصيد الحالي لكل مورد (فواتير شراء، مرتجعات، سندات صرف وقبض)',
      'استخراج كشف حساب تفصيلي للمورد خلال أي فترة زمنية',
    ],
    shortcut: { tab: 'purchases', label: 'الانتقال مؤقتاً إلى شاشة المشتريات الحالية' },
  },
  customers: {
    title: 'حسابات العملاء',
    subtitle: 'إدارة بيانات العملاء وأرصدتهم وكشوف حساباتهم',
    category: 'الحسابات والإدارة',
    Icon: Users,
    tone: 'primary',
    points: [
      'إضافة وتعديل بيانات العملاء وأرقام الهواتف والحد الائتماني',
      'عرض المديونيات والأرصدة وربطها بالفواتير والمرتجعات وسندات القبض',
      'استخراج كشف حساب تفصيلي للعميل مع طباعته',
    ],
  },
  treasury: {
    title: 'النقدية (الخزائن)',
    subtitle: 'عرض أرصدة الخزائن المتاحة واستعراض حركة كل خزينة بالتفصيل',
    category: 'الحسابات والإدارة',
    Icon: Wallet,
    tone: 'success',
    points: [
      'تعريف وإدارة الخزائن (درج الكاشير، الخزينة الرئيسية، المحافظ والحسابات)',
      'عرض الرصيد اللحظي لكل خزينة وإجمالي النقدية المتاحة',
      'استعراض سجل حركة الخزينة (داخل / خارج) حسب التاريخ ونوع الحركة',
    ],
  },
};

/* --------------------------------------------------------------------------
   3. دوال ومكوّنات صغيرة قابلة لإعادة الاستخدام داخل الصفحة
   -------------------------------------------------------------------------- */
const readSavedUser = () => {
  try {
    const saved = localStorage.getItem('user');
    return saved ? JSON.parse(saved) : null;
  } catch {
    clearAuthSession();
    return null;
  }
};

function TileBadge({ ready }) {
  if (ready === true) return <span className="df-badge df-badge-success">جاهز</span>;
  if (ready === 'partial') return <span className="df-badge df-badge-info">متاح</span>;
  return <span className="df-badge df-badge-muted">قريباً</span>;
}

function DashboardTile({ item, onSelect }) {
  const { id, title, desc, Icon, tone, ready } = item;
  return (
    <button
      type="button"
      className={`df-tile tone-${tone}`}
      onClick={() => onSelect(id)}
    >
      <div className="df-tile-top">
        <span className="df-tile-icon">
          <Icon size={20} />
        </span>
        <TileBadge ready={ready} />
      </div>
      <div>
        <div className="df-tile-title">{title}</div>
        <div className="df-tile-desc">{desc}</div>
      </div>
    </button>
  );
}

function DashboardSection({ title, hint, Icon, light = false, compact = false, tiles, onSelect }) {
  if (!tiles.length) return null;
  return (
    <section className="df-panel">
      <div className={`df-panel-header ${light ? 'is-light' : ''}`}>
        <h3 className="df-panel-title">
          <Icon size={17} color={light ? '#0b74de' : '#38bdf8'} />
          {title}
        </h3>
        {hint && (
          <span style={{ fontSize: 11.5, opacity: light ? 1 : 0.85, color: light ? '#64748b' : undefined }}>
            {hint}
          </span>
        )}
      </div>
      <div className="df-panel-body">
        <div className={`df-dash-grid ${compact ? 'is-compact' : ''}`}>
          {tiles.map((tile) => (
            <DashboardTile key={tile.id} item={tile} onSelect={onSelect} />
          ))}
        </div>
      </div>
    </section>
  );
}

function PlaceholderScreen({ info, onGoHome, onOpenTab }) {
  const { Icon, title, subtitle, category, points, shortcut } = info;
  return (
    <div className="df-page">
      <div className="df-panel df-stub-card">
        <div className="df-panel-header is-light">
          <div className="df-topbar-brand">
            <span className="df-topbar-icon">
              <Icon size={22} />
            </span>
            <div>
              <h2 className="df-topbar-title">{title}</h2>
              <p className="df-topbar-subtitle">{subtitle}</p>
            </div>
          </div>
          <span className="df-badge df-badge-muted">
            <Clock size={12} /> قيد البرمجة — {category}
          </span>
        </div>

        <div className="df-panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ background: '#f4f7fb', border: '1px solid #dce3ec', borderRadius: 7, padding: '12px 16px' }}>
            <h4 style={{ margin: '0 0 8px', fontSize: 12.5, color: '#1b2a4a' }}>
              ما سيتم تنفيذه في هذه الشاشة:
            </h4>
            <ul className="df-stub-list">
              {points.map((point, index) => (
                <li key={index}>{point}</li>
              ))}
            </ul>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="button" className="df-btn df-btn-primary" onClick={onGoHome}>
              <ArrowRight size={15} /> العودة إلى لوحة التحكم
            </button>
            {shortcut && (
              <button
                type="button"
                className="df-btn df-btn-soft-primary"
                onClick={() => onOpenTab(shortcut.tab)}
              >
                {shortcut.label}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------------------
   4. المكوّن الرئيسي للتطبيق
   -------------------------------------------------------------------------- */
function App() {
  const [token, setToken] = useState(() => localStorage.getItem('token') || '');
  const [user, setUser] = useState(() => readSavedUser());

  const [activeTab, setActiveTab] = useState('dashboard');
  const [reportsExpanded, setReportsExpanded] = useState(true);

  // حالة نموذج تسجيل الدخول
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  // حالة شاشة إدارة المستخدمين
  const [usersList, setUsersList] = useState([]);
  const [roles, setRoles] = useState([]);
  const [logs, setLogs] = useState([]);
  const [adminAlert, setAdminAlert] = useState({ type: '', text: '' });
  const [newUser, setNewUser] = useState({ full_name: '', username: '', password: '', role_id: '' });

  const handleLogout = useCallback((message = '') => {
    clearAuthSession();
    setToken('');
    setUser(null);
    setActiveTab('dashboard');
    setUsersList([]);
    setRoles([]);
    setLogs([]);
    setAdminAlert({ type: '', text: '' });
    setLoginError(message);
  }, []);

  // تسجيل الخروج تلقائياً عند انتهاء صلاحية الجلسة (HTTP 401) من أي صفحة بالنظام
  useEffect(() => {
    const onUnauthorized = (event) => {
      handleLogout(event.detail?.message || 'انتهت جلسة تسجيل الدخول، يرجى تسجيل الدخول مرة أخرى');
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, [handleLogout]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError('');
    setLoggingIn(true);
    try {
      const data = await api.post(
        '/auth/login',
        { username: username.trim(), password },
        { skipAuthRedirect: true }
      );
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      setToken(data.token);
      setUser(data.user);
      setActiveTab('dashboard');
      setUsername('');
      setPassword('');
    } catch (err) {
      setLoginError(err.message || 'فشل تسجيل الدخول');
    } finally {
      setLoggingIn(false);
    }
  };

  const loadAdminData = useCallback(async () => {
    setAdminAlert({ type: '', text: '' });
    try {
      const [usersData, rolesData, logsData] = await Promise.all([
        api.get('/users'),
        api.get('/users/roles'),
        api.get('/users/audit-logs'),
      ]);

      const safeRoles = Array.isArray(rolesData) ? rolesData : [];
      setUsersList(Array.isArray(usersData) ? usersData : []);
      setRoles(safeRoles);
      setLogs(Array.isArray(logsData) ? logsData : []);
      setNewUser((prev) =>
        prev.role_id || safeRoles.length === 0
          ? prev
          : { ...prev, role_id: safeRoles[1]?.id ?? safeRoles[0]?.id ?? '' }
      );
    } catch (err) {
      if (err.status !== 401) {
        setAdminAlert({ type: 'error', text: err.message || 'تعذر تحميل بيانات المستخدمين وسجل الحركات' });
      }
    }
  }, []);

  useEffect(() => {
    if (token && activeTab === 'users' && user?.permissions?.includes('users.manage')) {
      loadAdminData();
    }
  }, [token, activeTab, user, loadAdminData]);

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setAdminAlert({ type: '', text: '' });
    try {
      await api.post('/users', {
        ...newUser,
        full_name: newUser.full_name.trim(),
        username: newUser.username.trim(),
      });
      setAdminAlert({ type: 'success', text: 'تم إنشاء المستخدم بنجاح' });
      setNewUser({
        full_name: '',
        username: '',
        password: '',
        role_id: roles[1]?.id ?? roles[0]?.id ?? '',
      });
      loadAdminData();
    } catch (err) {
      if (err.status !== 401) {
        setAdminAlert({ type: 'error', text: err.message || 'تعذر إنشاء المستخدم' });
      }
    }
  };

  // شاشة تسجيل الدخول
  if (!token || !user) {
    return (
      <div
        className="df-page"
        style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      >
        <div className="df-panel" style={{ width: 380, maxWidth: '92vw' }}>
          <div className="df-panel-header" style={{ justifyContent: 'center' }}>
            <h2 className="df-panel-title" style={{ fontSize: 16 }}>نظام ERP المتكامل</h2>
          </div>
          <div className="df-panel-body">
            {loginError && <div className="df-alert df-alert-error">{loginError}</div>}
            <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <input
                className="df-input"
                placeholder="اسم المستخدم"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
              <input
                className="df-input"
                type="password"
                placeholder="كلمة المرور"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button type="submit" className="df-btn df-btn-primary df-btn-block" disabled={loggingIn}>
                {loggingIn ? 'جاري تسجيل الدخول...' : 'تسجيل الدخول'}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // الصلاحيات
  const permissions = Array.isArray(user.permissions) ? user.permissions : [];
  const canManageInventory = permissions.includes('inventory.manage');
  const canManageUsers = permissions.includes('users.manage');
  const canSellPos = permissions.includes('pos.sell');
  const canManageFinance = canManageUsers || canManageInventory;

  // تعريف مفاتيح لوحة التحكم حسب الأقسام الثلاثة
  const dashboardSections = [
    {
      title: 'إصدار فاتورة أو حركة جديدة',
      hint: 'البيع • الطلبيات • الشراء • المرتجعات • القبض والصرف',
      Icon: Banknote,
      tiles: [
        canSellPos && { id: 'pos', title: 'فاتورة بيع', desc: 'فتح شاشة الكاشير وإصدار فاتورة بيع جديدة', Icon: ShoppingCart, tone: 'primary', ready: true },
        (canSellPos || canManageInventory) && { id: 'new-order', title: 'طلبية جديدة', desc: 'تسجيل طلبية جديدة وتجهيزها قبل تحويلها لفاتورة', Icon: ClipboardList, tone: 'primary', ready: false },
        canManageInventory && { id: 'purchases', title: 'فاتورة شراء', desc: 'عمل فاتورة شراء جديدة وزيادة المخزون', Icon: ShoppingBag, tone: 'navy', ready: true },
        canSellPos && { id: 'sales-return-new', title: 'فاتورة مرتجع بيع', desc: 'فتح فاتورة مرتجع بيع جديدة واسترداد الأصناف', Icon: Undo2, tone: 'warning', ready: false },
        canManageInventory && { id: 'purchase-returns', title: 'مرتجع شراء', desc: 'إصدار مرتجع مشتريات لمورد والخصم من المخزون', Icon: RotateCcw, tone: 'danger', ready: true },
        canManageFinance && { id: 'cash-in', title: 'توريد مبلغ للمحل', desc: 'سند قبض من حساب معين (مورد أو عميل)', Icon: ArrowDownCircle, tone: 'success', ready: false },
        canManageFinance && { id: 'cash-out', title: 'صرف مبلغ', desc: 'سند صرف لحساب معين (مورد أو عميل)', Icon: ArrowUpCircle, tone: 'danger', ready: false },
      ].filter(Boolean),
    },
    {
      title: 'الفواتير والسجلات (عرض حسب تاريخ معين)',
      hint: 'بحث ومراجعة الفواتير والمقبوضات والمصروفات والجرد',
      Icon: FileText,
      light: true,
      compact: true,
      tiles: [
        canManageInventory && { id: 'purchase-invoices', title: 'فواتير المشتريات', desc: 'عرض فواتير المشتريات في تاريخ معين', Icon: FileText, tone: 'navy', ready: false },
        canSellPos && { id: 'sales-invoices', title: 'فواتير البيع', desc: 'عرض فواتير البيع في تاريخ معين', Icon: Receipt, tone: 'primary', ready: false },
        canSellPos && { id: 'sales-returns-list', title: 'فواتير مرتجع البيع', desc: 'عرض فواتير مرتجع البيع في تاريخ معين', Icon: Undo2, tone: 'warning', ready: false },
        canManageInventory && { id: 'purchase-returns-list', title: 'مرتجع الشراء', desc: 'عرض إشعارات مرتجع الشراء في تاريخ معين', Icon: RotateCcw, tone: 'danger', ready: false },
        canManageFinance && { id: 'receipts-list', title: 'المبالغ المقبوضة', desc: 'عرض سندات القبض في تاريخ معين', Icon: ArrowDownCircle, tone: 'success', ready: false },
        canManageFinance && { id: 'payments-list', title: 'المبالغ المصروفة', desc: 'عرض سندات الصرف في تاريخ معين', Icon: ArrowUpCircle, tone: 'danger', ready: false },
        canManageInventory && { id: 'inventory-report', title: 'تقرير الجرد', desc: 'عرض أرصدة وجرد المخزون في تاريخ معين', Icon: ClipboardCheck, tone: 'navy', ready: false },
      ].filter(Boolean),
    },
    {
      title: 'الحسابات والمخزون والخزائن والتقارير',
      Icon: LayoutDashboard,
      light: true,
      tiles: [
        canManageInventory && { id: 'products', title: 'المخزون والأصناف', desc: 'إدارة الأصناف والأسعار والتصنيفات وكارت الصنف', Icon: Package, tone: 'navy', ready: true },
        canManageInventory && { id: 'suppliers', title: 'الموردين', desc: 'إدارة بيانات الموردين وكشوف الحسابات', Icon: Truck, tone: 'primary', ready: false },
        canManageFinance && { id: 'customers', title: 'حسابات العملاء', desc: 'عرض بيانات العملاء والأرصدة وكشوف الحسابات', Icon: Users, tone: 'primary', ready: false },
        canManageFinance && { id: 'treasury', title: 'النقدية (الخزائن)', desc: 'عرض أرصدة الخزائن واستعراض حركتها بالتفصيل', Icon: Wallet, tone: 'success', ready: false },
        canManageInventory && { id: 'reports', title: 'التقارير', desc: 'معدلات البيع للأصناف وتقارير أخرى لاحقاً', Icon: BarChart3, tone: 'navy', ready: 'partial' },
        canManageUsers && { id: 'company-settings', title: 'بيانات الشركة', desc: 'الاسم، الشعار، التليفون، العنوان، خرائط جوجل والرقم الضريبي', Icon: Building2, tone: 'navy', ready: true },
        canManageUsers && { id: 'users', title: 'المستخدمين والصلاحيات', desc: 'إدارة الحسابات والأدوار وسجل الحركات', Icon: ShieldCheck, tone: 'navy', ready: true },
      ].filter(Boolean),
    },
  ];

  // تعريف عناصر القائمة الجانبية كبيانات منظّمة
  const mainNavItems = [
    { id: 'company-settings', label: 'بيانات الشركة', Icon: Building2, visible: canManageUsers },
    { id: 'dashboard', label: 'لوحة التحكم', Icon: LayoutDashboard, visible: true },
    { id: 'pos', label: 'فاتورة بيع', Icon: ShoppingCart, visible: canSellPos },
    { id: 'new-order', label: 'طلبية جديدة', Icon: ClipboardList, visible: canSellPos || canManageInventory },
    { id: 'products', label: 'المخزون والأصناف', Icon: Package, visible: canManageInventory },
    { id: 'suppliers', label: 'الموردين', Icon: Truck, visible: canManageInventory },
    { id: 'purchases', label: 'المشتريات', Icon: ShoppingBag, visible: canManageInventory },
    { id: 'purchase-returns', label: 'مرتجع شراء', Icon: RotateCcw, visible: canManageInventory },
  ].filter((item) => item.visible);

  const reportTiles = [
    { id: 'replenishment', title: 'معدلات البيع للأصناف', desc: 'معدلات البيع اليومية والموسمية وإعادة الطلب', Icon: TrendingUp, tone: 'primary', ready: true },
    { id: 'inventory-report', title: 'تقرير الجرد', desc: 'جرد وتقييم المخزون في تاريخ محدد', Icon: ClipboardCheck, tone: 'navy', ready: false },
  ];

  const isReportChildActive =
    activeTab === 'reports' || activeTab === 'replenishment' || activeTab === 'inventory-report';

  const activePlaceholder = PLACEHOLDER_MODULES[activeTab] || null;

  const openTab = (tabId) => {
    setActiveTab(tabId);
    if (tabId === 'reports') setReportsExpanded(true);
  };

  return (
    <div className="layout">
      <style>{DASHBOARD_STYLES}</style>

      <aside className="sidebar">
        <div className="sidebar-brand">ERP System</div>
        <nav className="sidebar-menu">
          {mainNavItems.map(({ id, label, Icon }) => (
            <button
              key={id}
              className={`menu-item ${activeTab === id ? 'active' : ''}`}
              onClick={() => openTab(id)}
            >
              <Icon size={18} /> {label}
            </button>
          ))}

          {canManageFinance && (
            <>
              <div className="df-nav-divider">الحسابات والنقدية</div>
              <button
                className={`menu-item ${activeTab === 'customers' ? 'active' : ''}`}
                onClick={() => openTab('customers')}
              >
                <Users size={18} /> حسابات العملاء
              </button>
              <button
                className={`menu-item ${activeTab === 'treasury' ? 'active' : ''}`}
                onClick={() => openTab('treasury')}
              >
                <Wallet size={18} /> النقدية والخزائن
              </button>
            </>
          )}

          {canManageInventory && (
            <div>
              <div className="df-nav-divider">التحليلات والتقارير</div>
              <button
                className={`menu-item df-nav-parent ${isReportChildActive ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab('reports');
                  setReportsExpanded((prev) => !prev);
                }}
              >
                <span className="df-nav-parent-label">
                  <BarChart3 size={18} /> التقارير
                </span>
                {reportsExpanded ? <ChevronDown size={15} /> : <ChevronLeft size={15} />}
              </button>

              {reportsExpanded && (
                <div className="df-nav-sub">
                  <button
                    className={`menu-item df-nav-sub-item ${activeTab === 'replenishment' ? 'active' : ''}`}
                    onClick={() => openTab('replenishment')}
                  >
                    <TrendingUp size={15} /> معدلات البيع للأصناف
                  </button>
                  <button
                    className={`menu-item df-nav-sub-item ${activeTab === 'inventory-report' ? 'active' : ''}`}
                    onClick={() => openTab('inventory-report')}
                  >
                    <ClipboardCheck size={15} /> تقرير الجرد
                  </button>
                </div>
              )}
            </div>
          )}

          {canManageUsers && (
            <>
              <div className="df-nav-divider">الإدارة</div>
              <button
                className={`menu-item ${activeTab === 'users' ? 'active' : ''}`}
                onClick={() => openTab('users')}
              >
                <ShieldCheck size={18} /> المستخدمين والصلاحيات
              </button>
            </>
          )}
        </nav>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div>
            <strong>مرحباً، {user.full_name}</strong>{' '}
            <span className="badge badge-green">{user.role_desc}</span>
          </div>
          <button className="btn btn-danger" onClick={() => handleLogout()}>
            <LogOut size={16} /> خروج
          </button>
        </header>

        <main className="content">
          {activeTab === 'dashboard' && (
            <div className="df-page">
              <div className="df-topbar">
                <div>
                  <h2 className="df-topbar-title">لوحة التحكم الرئيسية</h2>
                  <p className="df-topbar-subtitle">
                    جميع مفاتيح العمليات والفواتير والحسابات والتقارير — المفاتيح الموسومة بـ «قريباً» جاهزة للبرمجة تباعاً.
                  </p>
                </div>
                <div className="df-topbar-actions">
                  <span className="df-badge df-badge-success">جاهز للعمل</span>
                  <span className="df-badge df-badge-muted">قيد البرمجة</span>
                </div>
              </div>

              {dashboardSections.map((section) => (
                <DashboardSection key={section.title} {...section} onSelect={openTab} />
              ))}
            </div>
          )}

          {activeTab === 'reports' && canManageInventory && (
            <div className="df-page">
              <div className="df-topbar">
                <div>
                  <h2 className="df-topbar-title">مركز التقارير</h2>
                  <p className="df-topbar-subtitle">
                    اختر التقرير المطلوب — سنضيف هنا باقي التقارير التحليلية تباعاً حسب تحديدك.
                  </p>
                </div>
                <button type="button" className="df-btn" onClick={() => openTab('dashboard')}>
                  <ArrowRight size={15} /> العودة للوحة التحكم
                </button>
              </div>

              <section className="df-panel">
                <div className="df-panel-header">
                  <h3 className="df-panel-title">
                    <BarChart3 size={17} color="#38bdf8" />
                    التقارير المتاحة والقادمة
                  </h3>
                </div>
                <div className="df-panel-body">
                  <div className="df-dash-grid">
                    {reportTiles.map((tile) => (
                      <DashboardTile key={tile.id} item={tile} onSelect={openTab} />
                    ))}
                    <div className="df-tile-dashed">
                      <Clock size={20} />
                      <span>مساحة مخصصة لتقارير أخرى سنحددها ونبرمجها لاحقاً</span>
                    </div>
                  </div>
                </div>
              </section>
            </div>
          )}

          {activePlaceholder && (
            <PlaceholderScreen
              info={activePlaceholder}
              onGoHome={() => openTab('dashboard')}
              onOpenTab={openTab}
            />
          )}

          {activeTab === 'pos' && canSellPos && <PosPage token={token} user={user} />}
          {activeTab === 'products' && canManageInventory && <ProductsPage token={token} />}
          {activeTab === 'replenishment' && canManageInventory && <ReplenishmentPage token={token} />}
          {activeTab === 'purchases' && canManageInventory && <PurchasesPage token={token} />}
          {activeTab === 'purchase-returns' && canManageInventory && <PurchaseReturnsPage token={token} />}
          {activeTab === 'company-settings' && canManageUsers && <CompanySettingsPage token={token} />}

          {activeTab === 'users' && canManageUsers && (
            <div className="df-page">
              {adminAlert.text && (
                <div className={`df-alert df-alert-${adminAlert.type === 'success' ? 'success' : 'error'}`}>
                  <span>{adminAlert.text}</span>
                  <button
                    type="button"
                    className="df-alert-close"
                    onClick={() => setAdminAlert({ type: '', text: '' })}
                  >
                    <X size={15} />
                  </button>
                </div>
              )}

              <section className="df-panel">
                <div className="df-panel-header is-light">
                  <h3 className="df-panel-title">إضافة مستخدم جديد</h3>
                </div>
                <div className="df-panel-body">
                  <form onSubmit={handleCreateUser} className="df-form-grid">
                    <input
                      className="df-input"
                      placeholder="الاسم الكامل"
                      value={newUser.full_name}
                      onChange={(e) => setNewUser({ ...newUser, full_name: e.target.value })}
                      required
                    />
                    <input
                      className="df-input"
                      placeholder="اسم المستخدم"
                      value={newUser.username}
                      onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
                      required
                    />
                    <input
                      className="df-input"
                      type="password"
                      placeholder="كلمة المرور"
                      value={newUser.password}
                      onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                      required
                    />
                    <select
                      className="df-select"
                      value={newUser.role_id}
                      onChange={(e) => setNewUser({ ...newUser, role_id: e.target.value })}
                      required
                    >
                      {roles.length === 0 && <option value="">لا توجد أدوار</option>}
                      {roles.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.description}
                        </option>
                      ))}
                    </select>
                    <button type="submit" className="df-btn df-btn-success">
                      حفظ المستخدم
                    </button>
                  </form>
                </div>
              </section>

              <section className="df-panel">
                <div className="df-panel-header is-light">
                  <h3 className="df-panel-title">المستخدمون ({usersList.length})</h3>
                </div>
                <div className="df-panel-body">
                  <div className="df-table-wrap">
                    <table className="df-table df-table-light">
                      <thead>
                        <tr>
                          <th>الاسم</th>
                          <th>اسم المستخدم</th>
                          <th>الدور</th>
                        </tr>
                      </thead>
                      <tbody>
                        {usersList.length === 0 ? (
                          <tr>
                            <td colSpan="3" className="df-empty">لا يوجد مستخدمون مسجلون.</td>
                          </tr>
                        ) : (
                          usersList.map((u) => (
                            <tr key={u.id}>
                              <td>{u.full_name}</td>
                              <td>{u.username}</td>
                              <td>{u.role_desc}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>

              <section className="df-panel">
                <div className="df-panel-header is-light">
                  <h3 className="df-panel-title">سجل الحركات (Audit Log)</h3>
                </div>
                <div className="df-panel-body">
                  <div className="df-table-wrap df-table-scroll">
                    <table className="df-table df-table-light">
                      <thead>
                        <tr>
                          <th>المستخدم</th>
                          <th>العملية</th>
                          <th>التفاصيل</th>
                          <th>التوقيت</th>
                        </tr>
                      </thead>
                      <tbody>
                        {logs.length === 0 ? (
                          <tr>
                            <td colSpan="4" className="df-empty">لا توجد حركات مسجلة حتى الآن.</td>
                          </tr>
                        ) : (
                          logs.map((l) => (
                            <tr key={l.id}>
                              <td>{l.username}</td>
                              <td>{l.action}</td>
                              <td>{l.details}</td>
                              <td>{formatDateTime(l.created_at)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
