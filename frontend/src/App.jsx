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
} from 'lucide-react';
import ProductsPage from './pages/ProductsPage';
import PurchasesPage from './pages/PurchasesPage';
import ReplenishmentPage from './pages/ReplenishmentPage';
import PosPage from './pages/PosPage';
import PurchaseReturnsPage from './pages/PurchaseReturnsPage';
import CompanySettingsPage from './pages/CompanySettingsPage';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const readSavedUser = () => {
  try {
    const saved = localStorage.getItem('user');
    return saved ? JSON.parse(saved) : null;
  } catch {
    localStorage.removeItem('user');
    localStorage.removeItem('token');
    return null;
  }
};

// تعريف الشاشات الجديدة التي ستُبرمَج تباعاً (المفاتيح فقط حالياً)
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
      'تحديد طريقة الرد (نقدي من الخزينة / فيزا / إنستاباي / خصم من حساب العميل)',
    ],
    shortcut: { tab: 'pos', label: 'الانتقال مؤقتاً إلى فاتورة بيع (للمرتجع السريع من الكاشير)' },
  },
  'cash-in': {
    title: 'توريد مبلغ للمحل (سند قبض)',
    subtitle: 'تسجيل مبلغ وارد للخزينة من حساب عميل أو مورد',
    category: 'حركة نقدية',
    Icon: ArrowDownCircle,
    tone: 'success',
    points: [
      'تحديد نوع الحساب (عميل أو مورد) ثم اختيار الحساب المطلوب',
      'تحديد الخزينة المستلمة للمبلغ وطريقة التحصيل والتاريخ والملاحظات',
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
      'تحديد الخزينة المصروف منها المبلغ وتاريخ الصرف وسبب الصرف',
      'خصم المبلغ تلقائياً من رصيد الخزينة وتسجيله في كشف الحساب',
    ],
  },
  'purchase-invoices': {
    title: 'فواتير المشتريات',
    subtitle: 'عرض والبحث في فواتير المشتريات المسجلة في تاريخ محدد أو خلال فترة',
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
    subtitle: 'عرض والبحث في فواتير البيع المسجلة في تاريخ محدد أو خلال فترة',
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
    subtitle: 'عرض سجل فواتير مرتجع البيع في تاريخ محدد أو خلال فترة',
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
    subtitle: 'عرض فواتير وإشعارات مرتجع الشراء في تاريخ محدد أو خلال فترة',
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
    title: 'المبالغ الموردة',
    subtitle: 'عرض سجل سندات القبض والمبالغ الموردة للمحل في تاريخ معين',
    category: 'الفواتير والسجلات',
    Icon: ArrowDownCircle,
    tone: 'success',
    points: [
      'تصفية المبالغ الموردة حسب تاريخ محدد أو فترة (من / إلى)',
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
      'عرض المديونيات والأرصدة لكل عميل وربطها بفواتير البيع والمرتجعات وسندات القبض',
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
      'تعريف وإدارة الخزائن (درج الكاشير، الخزينة الرئيسية، المحافظ والحسابات البنكية)',
      'عرض الرصيد اللحظي لكل خزينة وإجمالي النقدية المتاحة',
      'استعراض سجل حركة الخزينة (داخل / خارج) حسب التاريخ ونوع الحركة',
    ],
  },
};

const DAFTRA_DASH_STYLES = `
.df-dash-root, .df-dash-root *, .df-dash-root *::before, .df-dash-root *::after {
  box-sizing: border-box;
}
.df-dash-root {
  direction: rtl;
  font-family: 'Cairo', 'Segoe UI', Tahoma, Arial, sans-serif;
  color: #1e293b;
  font-size: 13px;
  line-height: 1.45;
}

/* شريط رأس لوحة التحكم */
.df-dash-hero {
  background: #ffffff;
  border: 1px solid #dce3ec;
  border-top: 3px solid #0b74de;
  border-radius: 8px;
  padding: 14px 18px;
  margin-bottom: 14px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.05);
}
.df-dash-hero-title {
  margin: 0;
  font-size: 18px;
  font-weight: 800;
  color: #1b2a4a;
}
.df-dash-hero-sub {
  margin: 3px 0 0;
  font-size: 12.5px;
  color: #64748b;
}
.df-dash-legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

/* الأقسام والبطاقات */
.df-dash-section {
  background: #ffffff;
  border: 1px solid #dce3ec;
  border-radius: 8px;
  overflow: hidden;
  margin-bottom: 14px;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.05);
}
.df-dash-section-header {
  background: #1b2a4a;
  color: #ffffff;
  padding: 10px 16px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.df-dash-section-header.is-light {
  background: #f4f7fb;
  color: #1b2a4a;
  border-bottom: 1px solid #dce3ec;
}
.df-dash-section-title {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  gap: 7px;
}
.df-dash-section-hint {
  font-size: 11.5px;
  opacity: 0.85;
}
.df-dash-section-body {
  padding: 14px;
}

/* شبكة المفاتيح */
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
  border-radius: 8px;
  border: 1px solid #dce3ec;
  border-right-width: 4px;
  border-right-color: #0b74de;
  background: #ffffff;
  color: #1e293b;
  font-family: inherit;
  text-align: right;
  cursor: pointer;
  transition: transform 0.14s ease, box-shadow 0.14s ease, border-color 0.14s ease, background-color 0.14s ease;
}
.df-tile:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 14px rgba(15, 23, 42, 0.08);
  background: #f8fbff;
}
.df-tile.tone-primary { border-right-color: #0b74de; }
.df-tile.tone-success { border-right-color: #16a34a; }
.df-tile.tone-danger { border-right-color: #dc2626; }
.df-tile.tone-warning { border-right-color: #d97706; }
.df-tile.tone-navy { border-right-color: #1b2a4a; }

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
}
.tone-primary .df-tile-icon { background: #eaf4ff; color: #0b74de; }
.tone-success .df-tile-icon { background: #e8f8ee; color: #16a34a; }
.tone-danger .df-tile-icon { background: #fef2f2; color: #dc2626; }
.tone-warning .df-tile-icon { background: #fff7e6; color: #b45309; }
.tone-navy .df-tile-icon { background: #e9edf4; color: #1b2a4a; }

.df-tile-title {
  font-size: 13.5px;
  font-weight: 800;
  color: #1b2a4a;
  line-height: 1.3;
}
.df-tile-desc {
  font-size: 11.5px;
  color: #64748b;
  margin-top: 2px;
  font-weight: 600;
}

/* الشارات */
.df-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 700;
  border: 1px solid transparent;
  white-space: nowrap;
}
.df-pill-ready {
  background: #e8f8ee;
  color: #15803d;
  border-color: #b8e6c9;
}
.df-pill-pending {
  background: #f1f5f9;
  color: #475569;
  border-color: #dce3ec;
}
.df-pill-partial {
  background: #eaf4ff;
  color: #0b74de;
  border-color: #bfdbfe;
}

/* شاشة الانتظار للشاشات غير المبرمجة بعد */
.df-stub-card {
  background: #ffffff;
  border: 1px solid #dce3ec;
  border-top: 3px solid #0b74de;
  border-radius: 8px;
  overflow: hidden;
  max-width: 780px;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.06);
}
.df-stub-head {
  padding: 18px 20px;
  background: #f8fafc;
  border-bottom: 1px solid #dce3ec;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.df-stub-head-main {
  display: flex;
  align-items: center;
  gap: 12px;
}
.df-stub-icon {
  width: 48px;
  height: 48px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.df-stub-icon.tone-primary { background: #eaf4ff; color: #0b74de; }
.df-stub-icon.tone-success { background: #e8f8ee; color: #16a34a; }
.df-stub-icon.tone-danger { background: #fef2f2; color: #dc2626; }
.df-stub-icon.tone-warning { background: #fff7e6; color: #b45309; }
.df-stub-icon.tone-navy { background: #1b2a4a; color: #ffffff; }

.df-stub-title {
  margin: 0;
  font-size: 18px;
  font-weight: 800;
  color: #1b2a4a;
}
.df-stub-sub {
  margin: 3px 0 0;
  font-size: 12.5px;
  color: #64748b;
}
.df-stub-body {
  padding: 18px 20px;
}
.df-stub-box {
  background: #f4f7fb;
  border: 1px solid #dce3ec;
  border-radius: 7px;
  padding: 12px 16px;
  margin-bottom: 16px;
}
.df-stub-box-title {
  font-size: 12.5px;
  font-weight: 800;
  color: #1b2a4a;
  margin: 0 0 8px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.df-stub-list {
  margin: 0;
  padding: 0 18px 0 0;
  font-size: 12.5px;
  color: #334155;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.df-stub-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

/* القائمة الفرعية للتقارير في الشريط الجانبي */
.df-nav-group {
  display: flex;
  flex-direction: column;
}
.df-nav-parent {
  justify-content: space-between;
  width: 100%;
}
.df-nav-parent-label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.df-nav-sub {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 2px 14px 6px 6px;
  padding-right: 10px;
  border-right: 2px solid rgba(148, 163, 184, 0.35);
}
.df-nav-sub-item {
  font-size: 12.5px !important;
  padding: 7px 10px !important;
}
.df-nav-divider {
  margin: 8px 10px 4px;
  padding-top: 8px;
  border-top: 1px solid rgba(148, 163, 184, 0.22);
  font-size: 10.5px;
  font-weight: 700;
  opacity: 0.65;
  letter-spacing: 0.2px;
}

/* زر متسق مع أسلوب دفترة */
.df-dash-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 8px 14px;
  border-radius: 6px;
  font-size: 12.5px;
  font-weight: 700;
  font-family: inherit;
  border: 1px solid #dce3ec;
  background: #ffffff;
  color: #1e293b;
  cursor: pointer;
}
.df-dash-btn:hover { background: #f1f5f9; }
.df-dash-btn-primary {
  background: #0b74de;
  border-color: #0b74de;
  color: #ffffff;
}
.df-dash-btn-primary:hover { background: #085db4; border-color: #085db4; }
.df-dash-btn-soft {
  background: #eaf4ff;
  border-color: #bfdbfe;
  color: #0b74de;
}
.df-dash-btn-soft:hover { background: #dbeafe; }

/* خانة التقارير المستقبلية */
.df-tile-dashed {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 92px;
  padding: 13px 14px;
  border-radius: 8px;
  border: 1.5px dashed #cbd5e1;
  background: #f8fafc;
  color: #64748b;
  text-align: center;
  font-size: 12px;
  font-weight: 600;
}
`;

function App() {
  const [token, setToken] = useState(() => localStorage.getItem('token') || '');
  const [user, setUser] = useState(() => readSavedUser());

  const [activeTab, setActiveTab] = useState('dashboard');
  const [reportsExpanded, setReportsExpanded] = useState(true);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const [usersList, setUsersList] = useState([]);
  const [roles, setRoles] = useState([]);
  const [logs, setLogs] = useState([]);
  const [adminError, setAdminError] = useState('');
  const [newUser, setNewUser] = useState({ full_name: '', username: '', password: '', role_id: '' });

  const handleLogout = useCallback((message = '') => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setToken('');
    setUser(null);
    setActiveTab('dashboard');
    setUsersList([]);
    setRoles([]);
    setLogs([]);
    setAdminError('');
    setError(message);
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoggingIn(true);
    try {
      const res = await fetch(`${API}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || 'فشل تسجيل الدخول');
        return;
      }
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      setToken(data.token);
      setUser(data.user);
      setActiveTab('dashboard');
      setUsername('');
      setPassword('');
    } catch {
      setError('تعذر الاتصال بالخادم، تأكد من تشغيل الـ Backend');
    } finally {
      setLoggingIn(false);
    }
  };

  const loadAdminData = useCallback(async () => {
    setAdminError('');
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const [uRes, rRes, lRes] = await Promise.all([
        fetch(`${API}/users`, { headers }),
        fetch(`${API}/users/roles`, { headers }),
        fetch(`${API}/users/audit-logs`, { headers }),
      ]);

      if (uRes.status === 401 || rRes.status === 401 || lRes.status === 401) {
        handleLogout('انتهت جلسة تسجيل الدخول، يرجى تسجيل الدخول مرة أخرى');
        return;
      }

      if (uRes.ok) {
        const uData = await uRes.json();
        setUsersList(Array.isArray(uData) ? uData : []);
      }
      if (rRes.ok) {
        const rData = await rRes.json();
        const safeRoles = Array.isArray(rData) ? rData : [];
        setRoles(safeRoles);
        setNewUser((p) => {
          if (p.role_id || safeRoles.length === 0) return p;
          return { ...p, role_id: safeRoles[1]?.id ?? safeRoles[0]?.id ?? '' };
        });
      }
      if (lRes.ok) {
        const lData = await lRes.json();
        setLogs(Array.isArray(lData) ? lData : []);
      }
    } catch {
      setAdminError('تعذر تحميل بيانات المستخدمين وسجل الحركات');
    }
  }, [token, handleLogout]);

  useEffect(() => {
    if (token && activeTab === 'users' && user?.permissions?.includes('users.manage')) {
      loadAdminData();
    }
  }, [token, activeTab, user, loadAdminData]);

  const handleCreateUser = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch(`${API}/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          ...newUser,
          full_name: newUser.full_name.trim(),
          username: newUser.username.trim(),
        }),
      });
      if (res.status === 401) {
        handleLogout('انتهت جلسة تسجيل الدخول، يرجى تسجيل الدخول مرة أخرى');
        return;
      }
      const data = await res.json();
      if (!res.ok) return alert(data.message || 'تعذر إنشاء المستخدم');
      alert('تم إنشاء المستخدم بنجاح');
      setNewUser({
        full_name: '',
        username: '',
        password: '',
        role_id: roles[1]?.id ?? roles[0]?.id ?? '',
      });
      loadAdminData();
    } catch {
      alert('تعذر الاتصال بالخادم أثناء حفظ المستخدم');
    }
  };

  if (!token || !user) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#eef2f6' }}>
        <div className="card" style={{ width: '380px', maxWidth: '92vw' }}>
          <h2 style={{ textAlign: 'center', marginTop: 0, color: '#0b74de' }}>نظام ERP المتكامل</h2>
          {error && <p style={{ color: '#dc2626', textAlign: 'center', fontSize: '13px', fontWeight: 600 }}>{error}</p>}
          <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <input
              className="input"
              placeholder="اسم المستخدم"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
            <input
              className="input"
              type="password"
              placeholder="كلمة المرور"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button type="submit" className="btn btn-primary" disabled={loggingIn} style={{ justifyContent: 'center' }}>
              {loggingIn ? 'جاري تسجيل الدخول...' : 'تسجيل الدخول'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const permissions = Array.isArray(user.permissions) ? user.permissions : [];
  const canManageInventory = permissions.includes('inventory.manage');
  const canManageUsers = permissions.includes('users.manage');
  const canSellPos = permissions.includes('pos.sell');
  const canManageFinance = canManageUsers || canManageInventory;

  // مفاتيح القسم 1: العمليات السريعة (إصدار فاتورة / حركة جديدة)
  const quickActionTiles = [
    canSellPos && {
      id: 'pos',
      title: 'فاتورة بيع',
      desc: 'فتح شاشة الكاشير وإصدار فاتورة بيع جديدة',
      Icon: ShoppingCart,
      tone: 'primary',
      ready: true,
    },
    (canSellPos || canManageInventory) && {
      id: 'new-order',
      title: 'طلبية جديدة',
      desc: 'تسجيل طلبية جديدة ',
      Icon: ClipboardList,
      tone: 'primary',
      ready: false,
    },
    canManageInventory && {
      id: 'purchases',
      title: 'فاتورة شراء',
      desc: 'عمل فاتورة شراء جديدة وزيادة المخزون',
      Icon: ShoppingBag,
      tone: 'navy',
      ready: true,
    },
    canSellPos && {
      id: 'sales-return-new',
      title: 'فاتورة مرتجع بيع',
      desc: 'فتح فاتورة مرتجع بيع جديدة ',
      Icon: Undo2,
      tone: 'warning',
      ready: false,
    },
    canManageInventory && {
      id: 'purchase-returns',
      title: 'مرتجع شراء',
      desc: 'إصدار مرتجع مشتريات لمورد',
      Icon: RotateCcw,
      tone: 'danger',
      ready: true,
    },
    canManageFinance && {
      id: 'cash-in',
      title: 'توريد مبلغ للمحل',
      desc: 'سند قبض من حساب معين (مورد أو عميل)',
      Icon: ArrowDownCircle,
      tone: 'success',
      ready: false,
    },
    canManageFinance && {
      id: 'cash-out',
      title: 'صرف مبلغ',
      desc: 'سند صرف لحساب معين (مورد أو عميل)',
      Icon: ArrowUpCircle,
      tone: 'danger',
      ready: false,
    },
  ].filter(Boolean);

  // مفاتيح القسم 2: الفواتير والسجلات (عرض في تاريخ معين)
  const registerTiles = [
    canManageInventory && {
      id: 'purchase-invoices',
      title: 'فواتير المشتريات',
      desc: 'عرض فواتير المشتريات ',
      Icon: FileText,
      tone: 'navy',
      ready: false,
    },
    canSellPos && {
      id: 'sales-invoices',
      title: 'فواتير البيع',
      desc: 'عرض فواتير البيع في تاريخ معين',
      Icon: Receipt,
      tone: 'primary',
      ready: false,
    },
    canSellPos && {
      id: 'sales-returns-list',
      title: 'فواتير مرتجع البيع',
      desc: 'عرض فواتير مرتجع البيع ',
      Icon: Undo2,
      tone: 'warning',
      ready: false,
    },
    canManageInventory && {
      id: 'purchase-returns-list',
      title: 'مرتجع الشراء',
      desc: 'عرض إشعارات مرتجع الشراء',
      Icon: RotateCcw,
      tone: 'danger',
      ready: false,
    },
    canManageFinance && {
      id: 'receipts-list',
      title: 'المبالغ الموردة',
      desc: 'عرض سندات القبض',
      Icon: ArrowDownCircle,
      tone: 'success',
      ready: false,
    },
    canManageFinance && {
      id: 'payments-list',
      title: 'المبالغ المصروفة',
      desc: 'عرض سندات الصرف',
      Icon: ArrowUpCircle,
      tone: 'danger',
      ready: false,
    },
    canManageInventory && {
      id: 'inventory-report',
      title: 'تقرير الجرد',
      desc: 'عرض أرصدة وجرد المخزون',
      Icon: ClipboardCheck,
      tone: 'navy',
      ready: false,
    },
  ].filter(Boolean);

  // مفاتيح القسم 3: الحسابات والإدارة والتقارير
  const managementTiles = [
    canManageUsers && {
      id: 'company-settings',
      title: 'معلومات الشركة',
      desc: 'الاسم، الشعار، التليفون، العنوان، خرائط جوجل والرقم الضريبي',
      Icon: Building2,
      tone: 'navy',
      ready: true,
    },
    canManageInventory && {
      id: 'products',
      title: 'المخزون والأصناف',
      desc: 'إدارة الأصناف والأسعار والتصنيفات وكارت الصنف',
      Icon: Package,
      tone: 'navy',
      ready: true,
    },
    canManageInventory && {
      id: 'suppliers',
      title: 'الموردين',
      desc: 'إدارة بيانات الموردين وكشوف الحسابات (مفصول عن المشتريات)',
      Icon: Truck,
      tone: 'primary',
      ready: false,
    },
    canManageFinance && {
      id: 'customers',
      title: 'حسابات العملاء',
      desc: 'عرض بيانات العملاء والأرصدة وكشوف الحسابات',
      Icon: Users,
      tone: 'primary',
      ready: false,
    },
    canManageFinance && {
      id: 'treasury',
      title: 'النقدية (الخزائن)',
      desc: 'عرض أرصدة الخزائن واستعراض حركتها بالتفصيل',
      Icon: Wallet,
      tone: 'success',
      ready: false,
    },
    canManageInventory && {
      id: 'reports',
      title: 'التقارير',
      desc: 'يحتوي على معدلات البيع للأصناف وتقارير أخرى لاحقاً',
      Icon: BarChart3,
      tone: 'navy',
      ready: 'partial',
    },
    canManageUsers && {
      id: 'users',
      title: 'المستخدمين والصلاحيات',
      desc: 'إدارة الحسابات والأدوار وسجل الحركات',
      Icon: ShieldCheck,
      tone: 'navy',
      ready: true,
    },
  ].filter(Boolean);

  const isReportChildActive =
    activeTab === 'reports' || activeTab === 'replenishment' || activeTab === 'inventory-report';

  const activePlaceholder = PLACEHOLDER_MODULES[activeTab] || null;

  const renderTileBadge = (ready) => {
    if (ready === true) return <span className="df-pill df-pill-ready">جاهز</span>;
    if (ready === 'partial') return <span className="df-pill df-pill-partial">متاح</span>;
    return <span className="df-pill df-pill-pending">قريباً</span>;
  };

  return (
    <div className="layout">
      <style>{DAFTRA_DASH_STYLES}</style>

      <aside className="sidebar">
        <div className="sidebar-brand">ERP System</div>
        <nav className="sidebar-menu">
          <button
            className={`menu-item ${activeTab === 'company-settings' ? 'active' : ''}`}
            onClick={() => setActiveTab('company-settings')}
            >
            <Building2 size={18} /> معلومات الشركة
          </button>
          <button
            className={`menu-item ${activeTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('dashboard')}
          >
            <LayoutDashboard size={18} /> لوحة التحكم
          </button>

          {canSellPos && (
            <button
              className={`menu-item ${activeTab === 'pos' ? 'active' : ''}`}
              onClick={() => setActiveTab('pos')}
            >
              <ShoppingCart size={18} /> فاتورة بيع
            </button>
          )}

          {(canSellPos || canManageInventory) && (
            <button
              className={`menu-item ${activeTab === 'new-order' ? 'active' : ''}`}
              onClick={() => setActiveTab('new-order')}
            >
              <ClipboardList size={18} /> طلبية جديدة
            </button>
          )}

          {canManageInventory && (
            <>
              <button
                className={`menu-item ${activeTab === 'products' ? 'active' : ''}`}
                onClick={() => setActiveTab('products')}
              >
                <Package size={18} /> المخزون والأصناف
              </button>
              <button
                className={`menu-item ${activeTab === 'suppliers' ? 'active' : ''}`}
                onClick={() => setActiveTab('suppliers')}
              >
                <Truck size={18} /> الموردين
              </button>
              <button
                className={`menu-item ${activeTab === 'purchases' ? 'active' : ''}`}
                onClick={() => setActiveTab('purchases')}
              >
                <ShoppingBag size={18} /> المشتريات
              </button>
              <button
                className={`menu-item ${activeTab === 'purchase-returns' ? 'active' : ''}`}
                onClick={() => setActiveTab('purchase-returns')}
              >
                <RotateCcw size={18} /> مرتجع شراء
              </button>
            </>
          )}

          {canManageFinance && (
            <>
              <div className="df-nav-divider">الحسابات والنقدية</div>
              <button
                className={`menu-item ${activeTab === 'customers' ? 'active' : ''}`}
                onClick={() => setActiveTab('customers')}
              >
                <Users size={18} /> حسابات العملاء
              </button>
              <button
                className={`menu-item ${activeTab === 'treasury' ? 'active' : ''}`}
                onClick={() => setActiveTab('treasury')}
              >
                <Wallet size={18} /> النقدية والخزائن
              </button>
            </>
          )}

          {canManageInventory && (
            <div className="df-nav-group">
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
                    onClick={() => setActiveTab('replenishment')}
                  >
                    <TrendingUp size={15} /> معدلات البيع للأصناف
                  </button>
                  <button
                    className={`menu-item df-nav-sub-item ${activeTab === 'inventory-report' ? 'active' : ''}`}
                    onClick={() => setActiveTab('inventory-report')}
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
                onClick={() => setActiveTab('users')}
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
            <div className="df-dash-root">
              <div className="df-dash-hero">
                <div>
                  <h2 className="df-dash-hero-title">لوحة التحكم الرئيسية</h2>
                  <p className="df-dash-hero-sub">
                    جميع مفاتيح العمليات والفواتير والحسابات والتقارير — المفاتيح الموسومة بـ «قريباً» جاهزة للبرمجة تباعاً.
                  </p>
                </div>
                <div className="df-dash-legend">
                  <span className="df-pill df-pill-ready">جاهز للعمل</span>
                  <span className="df-pill df-pill-pending">قيد البرمجة</span>
                </div>
              </div>

              {/* 1. العمليات السريعة */}
              {quickActionTiles.length > 0 && (
                <section className="df-dash-section">
                  <div className="df-dash-section-header">
                    <h3 className="df-dash-section-title">
                      <Banknote size={17} color="#38bdf8" />
                      إصدار فاتورة أو حركة جديدة
                    </h3>
                    <span className="df-dash-section-hint">البيع • الطلبيات • الشراء • المرتجعات • القبض والصرف</span>
                  </div>
                  <div className="df-dash-section-body">
                    <div className="df-dash-grid">
                      {quickActionTiles.map(({ id, title, desc, Icon, tone, ready }) => (
                        <button
                          key={id}
                          type="button"
                          className={`df-tile tone-${tone}`}
                          onClick={() => setActiveTab(id)}
                        >
                          <div className="df-tile-top">
                            <span className="df-tile-icon">
                              <Icon size={20} />
                            </span>
                            {renderTileBadge(ready)}
                          </div>
                          <div>
                            <div className="df-tile-title">{title}</div>
                            <div className="df-tile-desc">{desc}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </section>
              )}

              {/* 2. الفواتير والسجلات حسب التاريخ */}
              {registerTiles.length > 0 && (
                <section className="df-dash-section">
                  <div className="df-dash-section-header is-light">
                    <h3 className="df-dash-section-title">
                      <FileText size={17} color="#0b74de" />
                      الفواتير والسجلات (عرض حسب تاريخ معين)
                    </h3>
                    <span className="df-dash-section-hint" style={{ color: '#64748b' }}>
                      بحث ومراجعة الفواتير والمقبوضات والمصروفات والجرد
                    </span>
                  </div>
                  <div className="df-dash-section-body">
                    <div className="df-dash-grid is-compact">
                      {registerTiles.map(({ id, title, desc, Icon, tone, ready }) => (
                        <button
                          key={id}
                          type="button"
                          className={`df-tile tone-${tone}`}
                          onClick={() => setActiveTab(id)}
                        >
                          <div className="df-tile-top">
                            <span className="df-tile-icon">
                              <Icon size={19} />
                            </span>
                            {renderTileBadge(ready)}
                          </div>
                          <div>
                            <div className="df-tile-title">{title}</div>
                            <div className="df-tile-desc">{desc}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </section>
              )}

              {/* 3. الحسابات والمخزون والخزائن والتقارير */}
              {managementTiles.length > 0 && (
                <section className="df-dash-section">
                  <div className="df-dash-section-header is-light">
                    <h3 className="df-dash-section-title">
                      <LayoutDashboard size={17} color="#0b74de" />
                      الحسابات والمخزون والخزائن والتقارير
                    </h3>
                  </div>
                  <div className="df-dash-section-body">
                    <div className="df-dash-grid">
                      {managementTiles.map(({ id, title, desc, Icon, tone, ready }) => (
                        <button
                          key={id}
                          type="button"
                          className={`df-tile tone-${tone}`}
                          onClick={() => {
                            setActiveTab(id);
                            if (id === 'reports') setReportsExpanded(true);
                          }}
                        >
                          <div className="df-tile-top">
                            <span className="df-tile-icon">
                              <Icon size={20} />
                            </span>
                            {renderTileBadge(ready)}
                          </div>
                          <div>
                            <div className="df-tile-title">{title}</div>
                            <div className="df-tile-desc">{desc}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </section>
              )}
            </div>
          )}

          {/* مركز التقارير */}
          {activeTab === 'reports' && canManageInventory && (
            <div className="df-dash-root">
              <div className="df-dash-hero">
                <div>
                  <h2 className="df-dash-hero-title">مركز التقارير</h2>
                  <p className="df-dash-hero-sub">
                    اختر التقرير المطلوب — سنضيف هنا باقي التقارير التحليلية تباعاً حسب تحديدك.
                  </p>
                </div>
                <button
                  type="button"
                  className="df-dash-btn"
                  onClick={() => setActiveTab('dashboard')}
                >
                  <ArrowRight size={15} /> العودة للوحة التحكم
                </button>
              </div>

              <section className="df-dash-section">
                <div className="df-dash-section-header">
                  <h3 className="df-dash-section-title">
                    <BarChart3 size={17} color="#38bdf8" />
                    التقارير المتاحة والقادمة
                  </h3>
                </div>
                <div className="df-dash-section-body">
                  <div className="df-dash-grid">
                    <button
                      type="button"
                      className="df-tile tone-primary"
                      onClick={() => setActiveTab('replenishment')}
                    >
                      <div className="df-tile-top">
                        <span className="df-tile-icon">
                          <TrendingUp size={20} />
                        </span>
                        <span className="df-pill df-pill-ready">جاهز</span>
                      </div>
                      <div>
                        <div className="df-tile-title">معدلات البيع للأصناف</div>
                        <div className="df-tile-desc">معدلات البيع اليومية والموسمية وإعادة الطلب</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      className="df-tile tone-navy"
                      onClick={() => setActiveTab('inventory-report')}
                    >
                      <div className="df-tile-top">
                        <span className="df-tile-icon">
                          <ClipboardCheck size={20} />
                        </span>
                        <span className="df-pill df-pill-pending">قريباً</span>
                      </div>
                      <div>
                        <div className="df-tile-title">تقرير الجرد</div>
                        <div className="df-tile-desc">جرد وتقييم المخزون في تاريخ محدد</div>
                      </div>
                    </button>

                    <div className="df-tile-dashed">
                      <Clock size={20} />
                      <span>مساحة مخصصة لتقارير أخرى سنحددها ونبرمجها لاحقاً</span>
                    </div>
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* شاشة مبدئية نظيفة للمفاتيح التي لم تُبرمَج بعد */}
          {activePlaceholder && (
            <div className="df-dash-root">
              <div className="df-stub-card">
                <div className="df-stub-head">
                  <div className="df-stub-head-main">
                    <div className={`df-stub-icon tone-${activePlaceholder.tone}`}>
                      <activePlaceholder.Icon size={24} />
                    </div>
                    <div>
                      <h2 className="df-stub-title">{activePlaceholder.title}</h2>
                      <p className="df-stub-sub">{activePlaceholder.subtitle}</p>
                    </div>
                  </div>
                  <span className="df-pill df-pill-pending">
                    <Clock size={12} /> قيد البرمجة — {activePlaceholder.category}
                  </span>
                </div>

                <div className="df-stub-body">
                  <div className="df-stub-box">
                    <h4 className="df-stub-box-title">ما سيتم تنفيذه في هذه الشاشة:</h4>
                    <ul className="df-stub-list">
                      {activePlaceholder.points.map((pt, idx) => (
                        <li key={idx}>{pt}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="df-stub-actions">
                    <button
                      type="button"
                      className="df-dash-btn df-dash-btn-primary"
                      onClick={() => setActiveTab('dashboard')}
                    >
                      <ArrowRight size={15} /> العودة إلى لوحة التحكم
                    </button>

                    {activePlaceholder.shortcut && (
                      <button
                        type="button"
                        className="df-dash-btn df-dash-btn-soft"
                        onClick={() => setActiveTab(activePlaceholder.shortcut.tab)}
                      >
                        {activePlaceholder.shortcut.label}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* الصفحات العاملة حالياً */}
          {activeTab === 'pos' && canSellPos && <PosPage token={token} user={user} />}
          {activeTab === 'products' && canManageInventory && <ProductsPage token={token} />}
          {activeTab === 'replenishment' && canManageInventory && <ReplenishmentPage token={token} />}
          {activeTab === 'purchases' && canManageInventory && <PurchasesPage token={token} />}
          {activeTab === 'purchase-returns' && canManageInventory && <PurchaseReturnsPage token={token} />}
          {activeTab === 'company-settings' && canManageUsers && (
            <CompanySettingsPage token={token} />
          )}
          {activeTab === 'users' && canManageUsers && (
            <>
              {adminError && (
                <div className="card" style={{ borderColor: '#fecaca', background: '#fef2f2', color: '#dc2626' }}>
                  {adminError}
                </div>
              )}

              <div className="card">
                <div className="card-header">
                  <h3 style={{ margin: 0 }}>إضافة مستخدم جديد</h3>
                </div>
                <form onSubmit={handleCreateUser} className="form-grid">
                  <input
                    className="input"
                    placeholder="الاسم الكامل"
                    value={newUser.full_name}
                    onChange={(e) => setNewUser({ ...newUser, full_name: e.target.value })}
                    required
                  />
                  <input
                    className="input"
                    placeholder="اسم المستخدم"
                    value={newUser.username}
                    onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
                    required
                  />
                  <input
                    className="input"
                    type="password"
                    placeholder="كلمة المرور"
                    value={newUser.password}
                    onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                    required
                  />
                  <select
                    className="select"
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
                  <button type="submit" className="btn btn-success">
                    حفظ المستخدم
                  </button>
                </form>
              </div>

              <div className="card">
                <div className="card-header">
                  <h3 style={{ margin: 0 }}>المستخدمون ({usersList.length})</h3>
                </div>
                <table className="table">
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
                        <td colSpan="3" style={{ textAlign: 'center', color: '#64748b' }}>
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

              <div className="card">
                <div className="card-header">
                  <h3 style={{ margin: 0 }}>سجل الحركات (Audit Log)</h3>
                </div>
                <table className="table">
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
                        <td colSpan="4" style={{ textAlign: 'center', color: '#64748b' }}>
                          لا توجد حركات مسجلة حتى الآن.
                        </td>
                      </tr>
                    ) : (
                      logs.map((l) => (
                        <tr key={l.id}>
                          <td>{l.username}</td>
                          <td>{l.action}</td>
                          <td>{l.details}</td>
                          <td>{new Date(l.created_at).toLocaleString('ar-EG')}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
