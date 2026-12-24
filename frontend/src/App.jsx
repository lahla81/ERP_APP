import { useState, useEffect, useCallback } from 'react';
import {
  Package,
  ShoppingBag,
  Users,
  LogOut,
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
  Banknote,
  ShieldCheck,
  Building2,
  Settings,
  SlidersHorizontal,
  Scale,
  LineChart,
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
import CustomersPage from './pages/CustomersPage';
import PaymentVoucherPage from './pages/PaymentVoucherPage';
import ReceiptVoucherPage from './pages/ReceiptVoucherPage';
import TreasuryPage from './pages/TreasuryPage';
/* --------------------------------------------------------------------------
   1. تنسيقات خاصة بالقائمة الجانبية وشاشات الانتظار فقط
      (باقي الأزرار والجداول والبطاقات والتنبيهات تأتي من styles/daftra.css)
   -------------------------------------------------------------------------- */
const SIDEBAR_STYLES = `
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
    category: 'ابدأ فاتورة',
    Icon: ClipboardList,
    points: [
      'إضافة أصناف الطلبية وتحديد الكميات والأسعار والملاحظات',
      'ربط الطلبية بعميل (توصيل / استلام من المحل) أو بمورد (أمر توريد)',
      'متابعة حالة الطلبية وتحويلها مباشرة إلى فاتورة بيع أو فاتورة شراء',
    ],
  },
  'sales-return-new': {
    title: 'مرتجع بيع',
    subtitle: 'إنشاء فاتورة مرتجع بيع جديدة واسترداد الأصناف للمخزون وحساب العميل',
    category: 'ابدأ فاتورة',
    Icon: Undo2,
    points: [
      'اختيار فاتورة بيع سابقة أو إضافة الأصناف المرتجعة مباشرة',
      'إرجاع الكميات تلقائياً للمخزون وتسجيل الحركة في كارت الصنف',
      'تحديد طريقة الرد (نقدي / فيزا / إنستاباي / خصم من حساب العميل)',
    ],
    shortcut: { tab: 'pos', label: 'الانتقال مؤقتاً إلى فاتورة بيع (للمرتجع السريع)' },
  },

  'sales-invoices': {
    title: 'فواتير البيع',
    subtitle: 'عرض والبحث في فواتير البيع المسجلة خلال مدة محددة (من / إلى)',
    category: 'عرض الفواتير',
    Icon: Receipt,
    points: [
      'تصفية فواتير البيع حسب الفترة (من تاريخ / إلى تاريخ) أو وردية أو كاشير',
      'تصفية حسب العميل أو طريقة الدفع أو حالة الفاتورة',
      'استعراض البنود وإعادة طباعة الإيصال أو فتح مرتجع',
    ],
    shortcut: { tab: 'pos', label: 'فتح شاشة فاتورة البيع الحالية' },
  },
  'purchase-invoices': {
    title: 'فواتير الشراء',
    subtitle: 'عرض والبحث في فواتير المشتريات المسجلة خلال مدة محددة (من / إلى)',
    category: 'عرض الفواتير',
    Icon: FileText,
    points: [
      'تصفية فواتير المشتريات حسب الفترة (من تاريخ / إلى تاريخ)',
      'تصفية حسب المورد أو رقم الفاتورة أو المستخدم',
      'عرض تفاصيل أصناف كل فاتورة مع إمكانية الطباعة',
    ],
    shortcut: { tab: 'purchases', label: 'فتح شاشة فاتورة الشراء الحالية' },
  },
  'payments-list': {
    title: 'المبالغ المصروفة',
    subtitle: 'عرض سجل سندات الصرف والمبالغ الخارجة من المحل خلال مدة محددة (من / إلى)',
    category: 'عرض الفواتير',
    Icon: ArrowUpCircle,
    points: [
      'تصفية المبالغ المصروفة حسب الفترة (من تاريخ / إلى تاريخ)',
      'تصفية حسب الخزينة أو الحساب (مورد / عميل)',
      'عرض إجمالي المصروفات وتفاصيل كل سند صرف',
    ],
  },
  'receipts-list': {
    title: 'المبالغ المقبوضة',
    subtitle: 'عرض سجل سندات القبض والمبالغ الموردة للمحل خلال مدة محددة (من / إلى)',
    category: 'عرض الفواتير',
    Icon: ArrowDownCircle,
    points: [
      'تصفية المبالغ المقبوضة حسب الفترة (من تاريخ / إلى تاريخ)',
      'تصفية حسب الخزينة أو الحساب (عميل / مورد)',
      'عرض إجمالي المقبوضات وتفاصيل كل سند قبض',
    ],
  },
  'sales-returns-list': {
    title: 'مرتجعات البيع',
    subtitle: 'عرض سجل فواتير مرتجع البيع خلال مدة محددة (من / إلى)',
    category: 'عرض الفواتير',
    Icon: Undo2,
    points: [
      'تصفية المرتجعات حسب الفترة (من تاريخ / إلى تاريخ) أو رقم الفاتورة الأصلية',
      'عرض الأصناف المرتجعة وقيمة الرد وطريقة الاسترداد',
      'حساب إجمالي مرتجعات البيع خلال الفترة المختارة',
    ],
  },
  'purchase-returns-list': {
    title: 'مرتجعات الشراء',
    subtitle: 'عرض فواتير وإشعارات مرتجع الشراء خلال مدة محددة (من / إلى)',
    category: 'عرض الفواتير',
    Icon: RotateCcw,
    points: [
      'تصفية إشعارات مرتجع الشراء حسب الفترة (من تاريخ / إلى تاريخ) أو المورد',
      'عرض تفاصيل الأصناف المرتجعة والسبب وقيمة الإشعار',
      'إعادة طباعة إشعار المرتجع وتصديره',
    ],
    shortcut: { tab: 'purchase-returns', label: 'فتح شاشة مرتجع الشراء الحالية' },
  },
  'orders-list': {
    title: 'الطلبيات',
    subtitle: 'عرض ومتابعة الطلبيات المسجلة خلال مدة محددة (من / إلى)',
    category: 'عرض الفواتير',
    Icon: ClipboardList,
    points: [
      'تصفية الطلبيات حسب الفترة والحالة (جديدة / قيد التجهيز / محوّلة لفاتورة)',
      'عرض بيانات العميل أو المورد وتفاصيل الأصناف المطلوبة',
      'تحويل الطلبية مباشرة إلى فاتورة بيع أو فاتورة شراء',
    ],
  },
  'stock-adjustment': {
    title: 'تسوية مخزون',
    subtitle: 'إضافة أو خصم كميات من المخزون (تالف / عجز / زيادة / رصيد أول مدة)',
    category: 'المخزون والأصناف',
    Icon: SlidersHorizontal,
    points: [
      'اختيار الأصناف بالباركود أو البحث وتحديد التشغيلة وتاريخ الصلاحية',
      'إدخال الكمية الفعلية أو فرق الزيادة/العجز مع سبب التسوية',
      'حفظ إذن التسوية في سجل فواتير التسوية وتحديث الأرصدة تلقائياً',
    ],
    shortcut: { tab: 'products', label: 'فتح شاشة إدارة الأصناف (للتسوية السريعة)' },
  },
  'stock-count': {
    title: 'جرد المخزون',
    subtitle: 'تنفيذ جلسة جرد فعلي ومطابقة الرصيد الدفتري بالرصيد الفعلي',
    category: 'المخزون والأصناف',
    Icon: ClipboardCheck,
    points: [
      'مسح الأصناف بالباركود وإدخال الكميات الفعلية في المحل',
      'مقارنة الكمية الفعلية بالرصيد الدفتري وإظهار العجز والزيادة لكل صنف',
      'اعتماد الجرد وترحيل الفروقات كفاتورة جرد رسمية',
    ],
  },
  'adjustment-invoices': {
    title: 'فواتير التسوية',
    subtitle: 'عرض سجل أذون وفواتير التسوية المخزنية خلال مدة محددة',
    category: 'المخزون والأصناف',
    Icon: FileText,
    points: [
      'تصفية فواتير التسوية حسب الفترة أو المستخدم أو سبب التسوية',
      'عرض تفاصيل الأصناف المعدّلة والكميات قبل وبعد التسوية',
      'طباعة إذن التسوية للمراجعة والتدقيق',
    ],
  },
  'inventory-report': {
    title: 'فواتير الجرد',
    subtitle: 'عرض أرصدة وقيمة المخزون وفواتير الجرد الفعلي في تاريخ معين أو خلال مدة',
    category: 'المخزون والأصناف',
    Icon: ClipboardCheck,
    points: [
      'تحديد تاريخ الجرد وعرض الرصيد الدفتري وقيمة المخزون بالتكلفة وسعر البيع',
      'تصفية حسب التصنيف أو الماركة أو الأصناف المنخفضة / المنتهية',
      'طباعة كشف الجرد وتصديره للمراجعة الدورية',
    ],
    shortcut: { tab: 'products', label: 'فتح شاشة إدارة الأصناف الحالية' },
  },
  'balance-sheet': {
    title: 'تقرير الميزانية',
    subtitle: 'عرض المركز المالي للمحل (الأصول والالتزامات وحقوق الملكية)',
    category: 'التقارير',
    Icon: Scale,
    points: [
      'عرض الأصول المتداولة (النقدية بالخزائن، قيمة المخزون، مستحقات العملاء)',
      'عرض الالتزامات (مستحقات الموردين وأي التزامات أخرى)',
      'حساب صافي المركز المالي وحقوق الملكية مع إمكانية الطباعة',
    ],
  },
  'income-statement': {
    title: 'قائمة الدخل (الأرباح والخسائر)',
    subtitle: 'حساب صافي الربح أو الخسارة خلال مدة محددة (من / إلى)',
    category: 'التقارير',
    Icon: LineChart,
    points: [
      'إجمالي المبيعات مطروحاً منها مرتجعات البيع والخصومات',
      'تكلفة البضاعة المباعة لحساب مجمل الربح',
      'خصم المصروفات التشغيلية للوصول إلى صافي الربح مع الطباعة',
    ],
  },
  'sales-report': {
    title: 'تقرير المبيعات',
    subtitle: 'تحليل شامل للمبيعات خلال مدة محددة حسب الصنف، العميل، أو طريقة الدفع',
    category: 'التقارير',
    Icon: Receipt,
    points: [
      'مقارنة المبيعات اليومية والأسبوعية والشهرية خلال فترة (من / إلى)',
      'ترتيب الأصناف الأكثر والأقل مبيعاً والأكثر ربحية',
      'توزيع المبيعات حسب طريقة الدفع (نقدي / فيزا / إنستاباي / محفظة / آجل)',
    ],
  },
  'purchases-report': {
    title: 'تقرير المشتريات',
    subtitle: 'تحليل شامل للمشتريات والتوريدات خلال مدة محددة حسب المورد أو الصنف',
    category: 'التقارير',
    Icon: ShoppingBag,
    points: [
      'إجمالي المشتريات والمرتجعات خلال فترة (من / إلى)',
      'توزيع المشتريات حسب كل مورد ومقارنة الأسعار عبر الزمن',
      'طباعة وتصدير التقرير للمراجعة المالية',
    ],
  },
  'shifts-report': {
    title: 'سجل الورديات',
    subtitle: 'متابعة الورديات المفتوحة والمغلقة وفروقات الدرج (عجز / زيادة)',
    category: 'التقارير',
    Icon: Clock,
    points: [
      'تصفية الورديات حسب التاريخ أو الكاشير أو الحالة',
      'مقارنة النقدية المتوقعة بالدرج مع النقدية الفعلية المدخلة',
      'عرض تفاصيل مبيعات كل وردية حسب طريقة الدفع والمرتجعات',
    ],
  },
  suppliers: {
    title: 'الموردين',
    subtitle: 'إدارة بيانات الموردين وأرصدتهم وكشوف حساباتهم (منفصلة عن المشتريات)',
    category: 'الحسابات والإدارة',
    Icon: Truck,
    points: [
      'إضافة وتعديل بيانات الموردين وأرقام التواصل والعناوين',
      'عرض الرصيد الحالي لكل مورد (فواتير شراء، مرتجعات، سندات صرف وقبض)',
      'استخراج كشف حساب تفصيلي للمورد خلال أي فترة زمنية',
    ],
    shortcut: { tab: 'purchases', label: 'الانتقال مؤقتاً إلى شاشة فاتورة الشراء' },
  },
  customers: {
    title: 'حسابات العملاء',
    subtitle: 'إدارة بيانات العملاء وأرصدتهم وكشوف حساباتهم',
    category: 'الحسابات والإدارة',
    Icon: Users,
    points: [
      'إضافة وتعديل بيانات العملاء وأرقام الهواتف والحد الائتماني',
      'عرض المديونيات والأرصدة وربطها بالفواتير والمرتجعات وسندات القبض',
      'استخراج كشف حساب تفصيلي للعميل مع طباعته',
    ],
  },
  treasury: {
    title: 'النقدية والخزائن',
    subtitle: 'عرض أرصدة الخزائن المتاحة واستعراض حركة كل خزينة بالتفصيل',
    category: 'الحسابات والإدارة',
    Icon: Wallet,
    points: [
      'تعريف وإدارة الخزائن (درج الكاشير، الخزينة الرئيسية، المحافظ والحسابات)',
      'عرض الرصيد اللحظي لكل خزينة وإجمالي النقدية المتاحة',
      'استعراض سجل حركة الخزينة (داخل / خارج) حسب التاريخ ونوع الحركة',
    ],
  },
};

/* --------------------------------------------------------------------------
   3. دوال ومكوّنات صغيرة قابلة لإعادة الاستخدام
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

// تحديد الشاشة الافتراضية التي يبدأ بها المستخدم بعد تسجيل الدخول حسب صلاحياته
const getDefaultTab = (userObj) => {
  const perms = Array.isArray(userObj?.permissions) ? userObj.permissions : [];
  if (perms.includes('pos.sell')) return 'pos';
  if (perms.includes('inventory.manage')) return 'products';
  if (perms.includes('users.manage')) return 'company-settings';
  return 'pos';
};

function SidebarGroup({ label, Icon, items, activeTab, expanded, onToggle, onSelect }) {
  if (!items.length) return null;
  const isChildActive = items.some((item) => item.id === activeTab);

  return (
    <div>
      <button
        type="button"
        className={`menu-item df-nav-parent ${isChildActive ? 'active' : ''}`}
        onClick={onToggle}
      >
        <span className="df-nav-parent-label">
          <Icon size={18} /> {label}
        </span>
        {expanded ? <ChevronDown size={15} /> : <ChevronLeft size={15} />}
      </button>

      {expanded && (
        <div className="df-nav-sub">
          {items.map(({ id, label: itemLabel, Icon: ItemIcon }) => (
            <button
              key={id}
              type="button"
              className={`menu-item df-nav-sub-item ${activeTab === id ? 'active' : ''}`}
              onClick={() => onSelect(id)}
            >
              <ItemIcon size={15} /> {itemLabel}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function PlaceholderScreen({ info, onOpenTab }) {
  const { Icon, title, subtitle, category, points, shortcut } = info;
  return (
    <div className="df-page">
  
    </div>
  );
}

/* --------------------------------------------------------------------------
   4. المكوّن الرئيسي للتطبيق
   -------------------------------------------------------------------------- */
function App() {
  const [token, setToken] = useState(() => localStorage.getItem('token') || '');
  const [user, setUser] = useState(() => readSavedUser());

  const [activeTab, setActiveTab] = useState(() => getDefaultTab(readSavedUser()));

  // حالة فتح وطيّ القوائم الفرعية في الشريط الجانبي
  const [expandedGroups, setExpandedGroups] = useState({
    settings: false,
    newInvoice: true,
    viewInvoices: false,
    inventory: false,
    reports: false,
  });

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
    setActiveTab('pos');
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
      setActiveTab(getDefaultTab(data.user));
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
        setAdminAlert({
          type: 'error',
          text: err.message || 'تعذر تحميل بيانات المستخدمين وسجل الحركات',
        });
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
            <h2 className="df-panel-title" style={{ fontSize: 16 }}>
              نظام ERP المتكامل
            </h2>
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
              <button
                type="submit"
                className="df-btn df-btn-primary df-btn-block"
                disabled={loggingIn}
              >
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
  const canManageTreasury = permissions.includes('treasury.manage');
  const canEditTreasuryDatetime =
    canManageUsers || permissions.includes('treasury.edit_datetime');
  const canManageFinance = canManageUsers || canManageInventory || canManageTreasury;

  // 1. الإعدادات (أول تاب في الشريط الجانبي — وبداخله بيانات الشركة)
  const settingsItems = [
    { id: 'company-settings', label: 'بيانات الشركة', Icon: Building2, visible: canManageUsers },
  ].filter((item) => item.visible);

  // 2. ابدأ فاتورة
  const newInvoiceItems = [
    { id: 'pos', label: 'فاتورة بيع', Icon: ShoppingCart, visible: canSellPos },
    { id: 'purchases', label: 'فاتورة شراء', Icon: ShoppingBag, visible: canManageInventory },
    { id: 'cash-out', label: 'صرف مبلغ', Icon: ArrowUpCircle, visible: canManageFinance },
    { id: 'cash-in', label: 'توريد مبلغ', Icon: ArrowDownCircle, visible: canManageFinance },
    { id: 'sales-return-new', label: 'مرتجع بيع', Icon: Undo2, visible: canSellPos },
    { id: 'purchase-returns', label: 'مرتجع شراء', Icon: RotateCcw, visible: canManageInventory },
    {
      id: 'new-order',
      label: 'طلبية جديدة',
      Icon: ClipboardList,
      visible: canSellPos || canManageInventory,
    },
  ].filter((item) => item.visible);

  // 3. عرض الفواتير (خلال مدة من / إلى)
  const viewInvoicesItems = [
    { id: 'sales-invoices', label: 'فواتير البيع', Icon: Receipt, visible: canSellPos },
    { id: 'purchase-invoices', label: 'فواتير الشراء', Icon: FileText, visible: canManageInventory },
    { id: 'payments-list', label: 'المبالغ المصروفة', Icon: ArrowUpCircle, visible: canManageFinance },
    { id: 'receipts-list', label: 'المبالغ المقبوضة', Icon: ArrowDownCircle, visible: canManageFinance },
    { id: 'sales-returns-list', label: 'مرتجعات البيع', Icon: Undo2, visible: canSellPos },
    { id: 'purchase-returns-list', label: 'مرتجعات الشراء', Icon: RotateCcw, visible: canManageInventory },
    {
      id: 'orders-list',
      label: 'الطلبيات',
      Icon: ClipboardList,
      visible: canSellPos || canManageInventory,
    },
  ].filter((item) => item.visible);

  // 4. المخزون والأصناف
  const inventoryItems = [
    { id: 'products', label: 'إدارة الأصناف', Icon: Package, visible: canManageInventory },
    { id: 'stock-adjustment', label: 'تسوية مخزون', Icon: SlidersHorizontal, visible: canManageInventory },
    { id: 'stock-count', label: 'جرد المخزون', Icon: ClipboardCheck, visible: canManageInventory },
    { id: 'adjustment-invoices', label: 'فواتير التسوية', Icon: FileText, visible: canManageInventory },
    { id: 'inventory-report', label: 'فواتير الجرد', Icon: ClipboardCheck, visible: canManageInventory },
  ].filter((item) => item.visible);

  // 5. التقارير (بدون تقرير الجرد — وإضافة الميزانية، قائمة الدخل، المبيعات، المشتريات)
  const reportItems = [
    { id: 'balance-sheet', label: 'الميزانية', Icon: Scale, visible: canManageFinance },
    { id: 'income-statement', label: 'قائمة الدخل', Icon: LineChart, visible: canManageFinance },
    { id: 'sales-report', label: 'المبيعات', Icon: Receipt, visible: canSellPos || canManageFinance },
    { id: 'purchases-report', label: 'المشتريات', Icon: ShoppingBag, visible: canManageInventory },
    { id: 'replenishment', label: 'معدلات البيع للأصناف', Icon: TrendingUp, visible: canManageInventory },
    { id: 'shifts-report', label: 'سجل الورديات', Icon: Clock, visible: canSellPos || canManageUsers },
  ].filter((item) => item.visible);

  const toggleGroup = (key) => {
    setExpandedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const openTab = (tabId) => {
    setActiveTab(tabId);
    if (settingsItems.some((item) => item.id === tabId)) {
      setExpandedGroups((prev) => ({ ...prev, settings: true }));
    } else if (newInvoiceItems.some((item) => item.id === tabId)) {
      setExpandedGroups((prev) => ({ ...prev, newInvoice: true }));
    } else if (viewInvoicesItems.some((item) => item.id === tabId)) {
      setExpandedGroups((prev) => ({ ...prev, viewInvoices: true }));
    } else if (inventoryItems.some((item) => item.id === tabId)) {
      setExpandedGroups((prev) => ({ ...prev, inventory: true }));
    } else if (reportItems.some((item) => item.id === tabId)) {
      setExpandedGroups((prev) => ({ ...prev, reports: true }));
    }
  };

  const activePlaceholder = PLACEHOLDER_MODULES[activeTab] || null;

  return (
    <div className="layout">
      <style>{SIDEBAR_STYLES}</style>

      <aside className="sidebar">
        <div className="sidebar-brand">ERP System</div>
        <nav className="sidebar-menu">
          {/* 1. الإعدادات (أول تاب — وبداخله بيانات الشركة) */}
          <SidebarGroup
            label="الإعدادات"
            Icon={Settings}
            items={settingsItems}
            activeTab={activeTab}
            expanded={expandedGroups.settings}
            onToggle={() => toggleGroup('settings')}
            onSelect={openTab}
          />

          {/* 2. النقدية والخزائن */}
          {canManageFinance && (
            <button
              type="button"
              className={`menu-item ${activeTab === 'treasury' ? 'active' : ''}`}
              onClick={() => openTab('treasury')}
            >
              <Wallet size={18} /> النقدية والخزائن
            </button>
          )}

          {/* 3. ابدأ فاتورة */}
          <SidebarGroup
            label="ابدأ فاتورة"
            Icon={Banknote}
            items={newInvoiceItems}
            activeTab={activeTab}
            expanded={expandedGroups.newInvoice}
            onToggle={() => toggleGroup('newInvoice')}
            onSelect={openTab}
          />

          {/* 4. عرض الفواتير */}
          <SidebarGroup
            label="عرض الفواتير"
            Icon={FileText}
            items={viewInvoicesItems}
            activeTab={activeTab}
            expanded={expandedGroups.viewInvoices}
            onToggle={() => toggleGroup('viewInvoices')}
            onSelect={openTab}
          />

          {/* 5. المخزون والأصناف */}
          <SidebarGroup
            label="المخزون والأصناف"
            Icon={Package}
            items={inventoryItems}
            activeTab={activeTab}
            expanded={expandedGroups.inventory}
            onToggle={() => toggleGroup('inventory')}
            onSelect={openTab}
          />

          {/* 6. الموردين */}
          {canManageInventory && (
            <button
              type="button"
              className={`menu-item ${activeTab === 'suppliers' ? 'active' : ''}`}
              onClick={() => openTab('suppliers')}
            >
              <Truck size={18} /> الموردين
            </button>
          )}

          {/* 7. حسابات العملاء */}
          {canManageFinance && (
            <button
              type="button"
              className={`menu-item ${activeTab === 'customers' ? 'active' : ''}`}
              onClick={() => openTab('customers')}
            >
              <Users size={18} /> حسابات العملاء
            </button>
          )}

          {/* 8. التقارير */}
          <SidebarGroup
            label="التقارير"
            Icon={BarChart3}
            items={reportItems}
            activeTab={activeTab}
            expanded={expandedGroups.reports}
            onToggle={() => toggleGroup('reports')}
            onSelect={openTab}
          />

          {/* 9. المستخدمين والصلاحيات */}
          {canManageUsers && (
            <>
              <div className="df-nav-divider">الإدارة</div>
              <button
                type="button"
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
          {activeTab === 'pos' && canSellPos && <PosPage token={token} user={user} />}
          {activeTab === 'products' && canManageInventory && <ProductsPage token={token} />}
          {activeTab === 'replenishment' && canManageInventory && <ReplenishmentPage token={token} />}
          {activeTab === 'purchases' && canManageInventory && <PurchasesPage token={token} />}
          {activeTab === 'purchase-returns' && canManageInventory && <PurchaseReturnsPage token={token} />}
          {activeTab === 'company-settings' && canManageUsers && <CompanySettingsPage token={token} />}
          {activeTab === 'customers' && canManageFinance && <CustomersPage token={token} user={user} />}
          {activeTab === 'cash-out' && canManageFinance && <PaymentVoucherPage />}
          {activeTab === 'cash-in' && canManageFinance && <ReceiptVoucherPage />}
          {activeTab === 'users' && canManageUsers && (
            <div className="df-page">
              {adminAlert.text && (
                <div
                  className={`df-alert df-alert-${
                    adminAlert.type === 'success' ? 'success' : 'error'
                  }`}
                >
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
                            <td colSpan="3" className="df-empty">
                              لا يوجد مستخدمون مسجلون.
                            </td>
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
                            <td colSpan="4" className="df-empty">
                              لا توجد حركات مسجلة حتى الآن.
                            </td>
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
          {activeTab === 'cash-out' && canManageFinance && (
            <PaymentVoucherPage canEditDatetime={canEditTreasuryDatetime} />
          )}
          {activeTab === 'cash-in' && canManageFinance && (
            <ReceiptVoucherPage canEditDatetime={canEditTreasuryDatetime} />
          )}
          {activeTab === 'treasury' && canManageFinance && (
            <TreasuryPage canEditDatetime={canEditTreasuryDatetime} onOpenTab={openTab} />
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
