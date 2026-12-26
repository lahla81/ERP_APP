import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck,
  UserPlus,
  RefreshCw,
  Save,
  CheckCircle2,
  AlertCircle,
  X,
  Bell,
  Trash2,
  Layers,
} from 'lucide-react';
import { api } from '../api/client';
import { formatDateTime } from '../utils/format';
import '../styles/usersPermissions.css';

const GROUP_META = [
  {
    id: 'core',
    title: 'الصلاحيات الأساسية',
    match: (c) =>
      ['pos.sell', 'inventory.manage', 'treasury.manage', 'treasury.edit_datetime', 'users.manage'].includes(c),
  },
  { id: 'pos', title: 'المبيعات والكاشير', match: (c) => c.startsWith('pos.') && c !== 'pos.sell' },
  {
    id: 'inv',
    title: 'المخزون والمشتريات والموردين',
    match: (c) => c.startsWith('inventory.') || c.startsWith('purchases.') || c.startsWith('suppliers.'),
  },
  {
    id: 'fin',
    title: 'العملاء والخزينة والتقارير والإعدادات',
    match: (c) =>
      c.startsWith('customers.') ||
      (c.startsWith('treasury.') && !['treasury.manage', 'treasury.edit_datetime'].includes(c)) ||
      c.startsWith('reports.') ||
      c.startsWith('settings.'),
  },
  { id: 'alerts', title: 'تنبيهات المستخدمين المحددين', match: (c) => c.startsWith('alerts.') },
];

const PERMISSION_LABELS_AR = {
  'pos.sell': 'إصدار فواتير البيع وإدارة الوردية',
  'pos.discount': 'تطبيق خصم على فاتورة البيع',
  'pos.return': 'تنفيذ مرتجع بيع',
  'pos.shift_close': 'إغلاق الوردية وجرد الدرج',
  'pos.view_all_shifts': 'الاطلاع على فواتير وورديات باقي الكاشيرية',
  'inventory.manage': 'إدارة المخزون والأصناف والمشتريات',
  'inventory.view_cost': 'عرض سعر التكلفة للأصناف',
  'inventory.adjust': 'تسوية المخزون وجرد التشغيلات',
  'purchases.create': 'إنشاء فواتير شراء وتوريد',
  'purchases.return': 'إنشاء مرتجعات مشتريات للموردين',
  'suppliers.manage': 'إدارة الموردين وكشوف حساباتهم',
  'customers.manage': 'إدارة العملاء والتحصيل وكشوف الحساب',
  'treasury.manage': 'إدارة الخزينة والسندات والتحويلات',
  'treasury.edit_datetime': 'تعديل تاريخ ووقت سندات الخزينة',
  'treasury.transfer': 'التحويل بين الخزائن',
  'treasury.delete_voucher': 'حذف أو تعديل سندات القبض والصرف',
  'reports.view': 'عرض التقارير المالية والمبيعات والمشتريات',
  'settings.manage': 'تعديل إعدادات النظام',
  'users.manage': 'إدارة المستخدمين والصلاحيات وبيانات الشركة',
  'alerts.expiry': 'تنبيهات قرب انتهاء أو انتهاء صلاحية التشغيلات',
  'alerts.low_stock': 'تنبيهات انخفاض الرصيد عن الحد الأدنى',
  'alerts.shift_diff': 'تنبيهات فروقات الجرد عند إغلاق الوردية',
  'alerts.credit_due': 'تنبيهات المديونيات المتأخرة والمستحقات',
  'alerts.treasury_high': 'تنبيهات الحركات المالية الكبيرة أو حذف السندات',
  'users.edit_credentials': 'تعديل اسم المستخدم وكلمة المرور للمستخدمين الآخرين',
  'pos.view_today_invoices': 'الاطلاع على فواتير اليوم فقط دون باقي الفواتير',
  'customers.edit_address': 'تعديل عنوان العملاء فقط',
  'customers.special_discounts': 'منح وتعديل خصومات خاصة لعميل محدد على أصناف معينة',
};

const getPermLabel = (p) => PERMISSION_LABELS_AR[p.code] || p.name || p.description || p.code;

export default function UsersPermissionsPage() {
  const [usersList, setUsersList] = useState([]);
  const [roles, setRoles] = useState([]);
  const [allPerms, setAllPerms] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [alert, setAlert] = useState(null);

  const [newUser, setNewUser] = useState({
    full_name: '',
    username: '',
    password: '',
    role_id: '',
  });
  const [creatingUser, setCreatingUser] = useState(false);

  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleCodes, setNewRoleCodes] = useState([]);
  const [creatingRole, setCreatingRole] = useState(false);

  const [selectedUserId, setSelectedUserId] = useState(null);
  const [selectedUserInfo, setSelectedUserInfo] = useState(null);
  const [permsList, setPermsList] = useState([]);
  const [loadingPerms, setLoadingPerms] = useState(false);
  const [permsError, setPermsError] = useState('');
  const [savingPerms, setSavingPerms] = useState(false);
  const [editRoleId, setEditRoleId] = useState('');
  const [editRoleName, setEditRoleName] = useState('');
  const [editRoleCodes, setEditRoleCodes] = useState([]);
  const [loadingEditRole, setLoadingEditRole] = useState(false);
  const [savingEditRole, setSavingEditRole] = useState(false);
  const loadAdminData = useCallback(async () => {
    setLoading(true);
    try {
      const [usersData, rolesData, logsData, allPermsData] = await Promise.all([
        api.get('/users'),
        api.get('/users/roles'),
        api.get('/users/audit-logs'),
        api.get('/users/permissions'),
      ]);
      const safeUsers = Array.isArray(usersData) ? usersData : [];
      const safeRoles = Array.isArray(rolesData) ? rolesData : [];
      setUsersList(safeUsers);
      setRoles(safeRoles);
      setLogs(Array.isArray(logsData) ? logsData : []);
      setAllPerms(Array.isArray(allPermsData) ? allPermsData : []);

      setNewUser((prev) =>
        prev.role_id || safeRoles.length === 0
          ? prev
          : { ...prev, role_id: String(safeRoles[1]?.id ?? safeRoles[0]?.id ?? '') }
      );
      setSelectedUserId((prev) => prev ?? safeUsers[0]?.id ?? null);
    } catch (err) {
      if (err?.status !== 401) {
        setAlert({ type: 'error', text: err?.message || 'تعذر تحميل بيانات المستخدمين' });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const loadUserPermissions = useCallback(async (userId) => {
    if (!userId) return;
    setLoadingPerms(true);
    setPermsError('');
    try {
      const data = await api.get(`/users/${userId}/permissions`);
      setSelectedUserInfo(data?.user || null);
      setPermsList(Array.isArray(data?.permissions) ? data.permissions : []);
    } catch (err) {
      setPermsList([]);
      if (err?.status !== 401) {
        const msg = err?.message || 'تعذر تحميل صلاحيات المستخدم';
        setPermsError(msg);
        setAlert({ type: 'error', text: msg });
      }
    } finally {
      setLoadingPerms(false);
    }
  }, []);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  useEffect(() => {
    if (selectedUserId) {
      loadUserPermissions(selectedUserId);
    }
  }, [selectedUserId, loadUserPermissions]);

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setAlert(null);
    setCreatingUser(true);
    try {
      const res = await api.post('/users', {
        ...newUser,
        full_name: newUser.full_name.trim(),
        username: newUser.username.trim(),
        role_id: Number(newUser.role_id),
      });
      setAlert({ type: 'success', text: 'تم إنشاء المستخدم بنجاح' });
      setNewUser({
        full_name: '',
        username: '',
        password: '',
        role_id: String(roles.find((r) => r.name !== 'admin')?.id ?? roles[0]?.id ?? ''),
      });
      await loadAdminData();
      if (res?.user?.id) setSelectedUserId(res.user.id);
    } catch (err) {
      if (err?.status !== 401) {
        setAlert({ type: 'error', text: err?.message || 'تعذر إنشاء المستخدم' });
      }
    } finally {
      setCreatingUser(false);
    }
  };

  const handleToggleNewRoleCode = (code) => {
    setNewRoleCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleCreateRole = async (e) => {
    e.preventDefault();
    if (!newRoleName.trim()) return;
    setCreatingRole(true);
    setAlert(null);
    try {
      await api.post('/users/roles', {
        description: newRoleName.trim(),
        permission_codes: newRoleCodes,
      });
      setAlert({
        type: 'success',
        text: `تم إنشاء مجموعة الصلاحيات "${newRoleName.trim()}" بنجاح`,
      });
      setNewRoleName('');
      setNewRoleCodes([]);
      await loadAdminData();
    } catch (err) {
      if (err?.status !== 401) {
        setAlert({ type: 'error', text: err?.message || 'تعذر إنشاء مجموعة الصلاحيات' });
      }
    } finally {
      setCreatingRole(false);
    }
  };

 const handleChangeUserRole = async (nextRoleId) => {
  if (!selectedUserId || !nextRoleId) return;
  setAlert(null);
  try {
    const res = await api.put(`/users/${selectedUserId}/role`, {
      role_id: Number(nextRoleId),
    });

    let clearedOverrides = true;
    try {
      await api.put(`/users/${selectedUserId}/permissions`, { overrides: [] });
    } catch (overrideErr) {
      clearedOverrides = false;
      if (overrideErr?.status !== 401) {
        setAlert({
          type: 'warning',
          text: `${res?.message || 'تم تحديث دور المستخدم'}، لكن تعذر تفريغ الاستثناءات الفردية تلقائياً: ${overrideErr?.message || ''}`,
        });
      }
    }

    if (clearedOverrides) {
      setPermsList((prev) =>
        prev.map((p) => ({
          ...p,
          user_override: null,
          effective_allowed: Boolean(p.role_default),
        }))
      );
      setAlert({
        type: 'success',
        text: `${res?.message || 'تم تحديث دور المستخدم بنجاح'} وتمت إعادة جميع الصلاحيات إلى الافتراضي`,
      });
    }

    await loadAdminData();
    await loadUserPermissions(selectedUserId);
  } catch (err) {
    if (err?.status !== 401) {
      setAlert({ type: 'error', text: err?.message || 'تعذر تغيير دور المستخدم' });
    }
  }
};

  const handleDeleteUser = async (userObj, e) => {
    if (e) e.stopPropagation();
    const confirmed = window.confirm(
      `هل أنت متأكد من حذف المستخدم "${userObj.full_name}"؟\n(لن يتم الحذف إلا إذا لم يقم بأي عمليات في النظام)`
    );
    if (!confirmed) return;

    setAlert(null);
    try {
      const res = await api.delete(`/users/${userObj.id}`);
      setAlert({ type: 'success', text: res?.message || 'تم حذف المستخدم بنجاح' });
      if (Number(selectedUserId) === Number(userObj.id)) {
        setSelectedUserId(null);
        setSelectedUserInfo(null);
        setPermsList([]);
      }
      await loadAdminData();
    } catch (err) {
      if (err?.status !== 401) {
        setAlert({ type: 'error', text: err?.message || 'تعذر حذف المستخدم' });
      }
    }
  };

  const setPermissionOverride = (code, nextOverride) => {
    setPermsList((prev) =>
      prev.map((p) => {
        if (p.code !== code) return p;
        const effective =
          nextOverride === null ? Boolean(p.role_default) : Boolean(nextOverride);
        return { ...p, user_override: nextOverride, effective_allowed: effective };
      })
    );
  };

  const handleSavePermissions = async () => {
    if (!selectedUserId) return;
    setSavingPerms(true);
    setAlert(null);
    try {
      const overrides = permsList
        .filter((p) => p.user_override !== null && p.user_override !== undefined)
        .map((p) => ({ code: p.code, allowed: Boolean(p.user_override) }));
      const res = await api.put(`/users/${selectedUserId}/permissions`, { overrides });
      setAlert({ type: 'success', text: res?.message || 'تم حفظ صلاحيات المستخدم بنجاح' });
      await loadAdminData();
      await loadUserPermissions(selectedUserId);
    } catch (err) {
      if (err?.status !== 401) {
        setAlert({ type: 'error', text: err?.message || 'تعذر حفظ الصلاحيات' });
      }
    } finally {
      setSavingPerms(false);
    }
  };

  const handleSelectRoleToEdit = async (roleId) => {
  const idStr = String(roleId || '');
    setEditRoleId(idStr);
    if (!idStr) {
      setEditRoleName('');
      setEditRoleCodes([]);
      return;
    }

    setLoadingEditRole(true);
    try {
      const data = await api.get(`/users/roles/${idStr}/permissions`);
      setEditRoleName(data?.role?.description || data?.role?.name || '');
      setEditRoleCodes(Array.isArray(data?.permission_codes) ? data.permission_codes : []);
    } catch (err) {
      if (err?.status !== 401) {
        setAlert({ type: 'error', text: err?.message || 'تعذر تحميل صلاحيات الدور' });
      }
    } finally {
      setLoadingEditRole(false);
    }
  };

  const handleToggleEditRoleCode = (code) => {
    setEditRoleCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleUpdateRole = async (e) => {
    e.preventDefault();
    if (!editRoleId || !editRoleName.trim()) return;
    setSavingEditRole(true);
    setAlert(null);
    try {
      const res = await api.put(`/users/roles/${editRoleId}`, {
        description: editRoleName.trim(),
        permission_codes: editRoleCodes,
      });
      setAlert({ type: 'success', text: res?.message || 'تم تحديث الدور بنجاح' });
      await loadAdminData();
      if (selectedUserId) {
        await loadUserPermissions(selectedUserId);
      }
    } catch (err) {
      if (err?.status !== 401) {
        setAlert({ type: 'error', text: err?.message || 'تعذر تحديث الدور' });
      }
    } finally {
      setSavingEditRole(false);
    }
  };

  const [credForm, setCredForm] = useState({ username: '', password: '' });
  const [savingCreds, setSavingCreds] = useState(false);

  useEffect(() => {
    if (selectedUserInfo) {
      setCredForm({ username: selectedUserInfo.username || '', password: '' });
    }
  }, [selectedUserInfo]);

  const handleUpdateCredentials = async (e) => {
    e.preventDefault();
    if (!selectedUserId) return;
    setSavingCreds(true);
    setAlert(null);
    try {
      const payload = {};
      if (credForm.username.trim() && credForm.username.trim() !== selectedUserInfo?.username) {
        payload.username = credForm.username.trim();
      }
      if (credForm.password) {
        payload.password = credForm.password;
      }
      if (!payload.username && !payload.password) {
        setAlert({ type: 'error', text: 'غيّر اسم المستخدم أو أدخل كلمة مرور جديدة أولاً' });
        return;
      }
      const res = await api.put(`/users/${selectedUserId}/credentials`, payload);
      setAlert({ type: 'success', text: res?.message || 'تم تحديث بيانات الدخول بنجاح' });
      setCredForm((prev) => ({ ...prev, password: '' }));
      await loadAdminData();
      await loadUserPermissions(selectedUserId);
    } catch (err) {
      if (err?.status !== 401) {
        setAlert({ type: 'error', text: err?.message || 'تعذر تحديث بيانات الدخول' });
      }
    } finally {
      setSavingCreds(false);
    }
  };

  const groupPermissions = useCallback((list) => {
    const used = new Set();
    const groups = GROUP_META.map((g) => {
      const items = list.filter((p) => g.match(p.code));
      items.forEach((it) => used.add(it.code));
      return { ...g, items };
    });
    const rest = list.filter((p) => !used.has(p.code));
    if (rest.length) {
      groups.push({ id: 'other', title: 'صلاحيات أخرى', items: rest });
    }
    return groups.filter((g) => g.items.length > 0);
  }, []);

  const groupedPermissions = useMemo(() => groupPermissions(permsList), [groupPermissions, permsList]);
  const groupedAllPerms = useMemo(() => groupPermissions(allPerms), [groupPermissions, allPerms]);

  return (
    <div className="df-page">
      <header className="df-topbar">
        <div className="df-topbar-brand">
          <div className="df-topbar-icon">
            <ShieldCheck size={20} />
          </div>
          <div>
            <h1 className="df-topbar-title">المستخدمين والصلاحيات</h1>
            <div className="df-topbar-subtitle">
              إضافة المستخدمين، إنشاء مجموعات صلاحيات مخصصة، والتحكم بصلاحيات وتنبيهات كل مستخدم على حدة
            </div>
          </div>
        </div>
        <div className="df-topbar-actions">
          <button type="button" className="df-btn" onClick={loadAdminData} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'df-spin' : ''} /> تحديث
          </button>
        </div>
      </header>

      {alert && (
        <div className={`df-alert df-alert-${alert.type === 'success' ? 'success' : 'error'}`}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            {alert.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            {alert.text}
          </span>
          <button type="button" className="df-alert-close" onClick={() => setAlert(null)}>
            <X size={15} />
          </button>
        </div>
      )}

      {/* إنشاء مستخدم جديد */}
      <section className="df-panel">
        <div className="df-panel-header is-light">
          <h3 className="df-panel-title">
            <UserPlus size={16} color="#0b74de" /> إضافة مستخدم جديد
          </h3>
        </div>
        <div className="df-panel-body">
          <form onSubmit={handleCreateUser} className="df-form-grid">
            <input
              className="df-input"
              placeholder="الاسم الكامل"
              value={newUser.full_name}
              onChange={(e) => setNewUser((p) => ({ ...p, full_name: e.target.value }))}
              required
            />
            <input
              className="df-input"
              placeholder="اسم المستخدم"
              value={newUser.username}
              onChange={(e) => setNewUser((p) => ({ ...p, username: e.target.value }))}
              required
            />
            <input
              className="df-input"
              type="password"
              placeholder="كلمة المرور"
              value={newUser.password}
              onChange={(e) => setNewUser((p) => ({ ...p, password: e.target.value }))}
              required
            />
            <select
              className="df-select"
              value={newUser.role_id}
              onChange={(e) => setNewUser((p) => ({ ...p, role_id: e.target.value }))}
              required
            >
              {roles.length === 0 && <option value="">لا توجد أدوار</option>}
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.description || r.name}
                </option>
              ))}
            </select>
            <button type="submit" className="df-btn df-btn-success" disabled={creatingUser}>
              {creatingUser ? 'جاري الحفظ...' : 'حفظ المستخدم'}
            </button>
          </form>
        </div>
      </section>
      
      {/* تعديل مستخدم حالي */}
      <section className="df-panel">
        <div className="df-panel-header is-light">
          <h3 className="df-panel-title">
            <Layers size={16} color="#0b74de" /> تعديل دور أو مجموعة صلاحيات حالية
          </h3>
        </div>
        <div className="df-panel-body">
          <form onSubmit={handleUpdateRole} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <select
                className="df-select"
                style={{ minWidth: 210 }}
                value={editRoleId}
                onChange={(e) => handleSelectRoleToEdit(e.target.value)}
              >
                <option value="">-- اختر دوراً لتعديله --</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.description || r.name}
                  </option>
                ))}
              </select>

              <input
                className="df-input"
                style={{ flex: 1, minWidth: 220 }}
                placeholder="اسم الدور الجديد (مثال: كاشير نقطة بيع، محاسب)"
                value={editRoleName}
                onChange={(e) => setEditRoleName(e.target.value)}
                disabled={!editRoleId || loadingEditRole}
                required
              />

              <button
                type="submit"
                className="df-btn df-btn-primary"
                disabled={!editRoleId || loadingEditRole || savingEditRole}
              >
                <Save size={14} /> {savingEditRole ? 'جاري الحفظ...' : 'حفظ تعديل الدور'}
              </button>
            </div>

            {editRoleId && !loadingEditRole && groupedAllPerms.length > 0 && (
              <div className="df-perm-groups">
                {groupedAllPerms.map((grp) => (
                  <div key={grp.id} className="df-perm-group-card">
                    <h4 className="df-perm-group-title">{grp.title}</h4>
                    {grp.items.map((p) => (
                      <label
                        key={p.code}
                        className="df-perm-row"
                        style={{ cursor: 'pointer', justifyContent: 'flex-start' }}
                      >
                        <input
                          type="checkbox"
                          checked={editRoleCodes.includes(p.code)}
                          onChange={() => handleToggleEditRoleCode(p.code)}
                        />
                        <span style={{ fontWeight: 600, color: '#1b2a4a' }}>{getPermLabel(p)}</span>
                      </label>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </form>
        </div>
      </section>

      {/* إنشاء مجموعة صلاحيات / دور مخصص */}
      <section className="df-panel">
        <div className="df-panel-header is-light">
          <h3 className="df-panel-title">
            <Layers size={16} color="#0b74de" /> إنشاء مجموعة صلاحيات (دور) مخصصة
          </h3>
        </div>
        <div className="df-panel-body">
          <form onSubmit={handleCreateRole} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                className="df-input"
                style={{ flex: 1, minWidth: 240 }}
                placeholder="اسم المجموعة المخصصة (مثال: محاسب، أمين مخزن، كاشير متقدم)"
                value={newRoleName}
                onChange={(e) => setNewRoleName(e.target.value)}
                required
              />
              <button type="submit" className="df-btn df-btn-primary" disabled={creatingRole}>
                <Save size={14} /> {creatingRole ? 'جاري الحفظ...' : 'حفظ المجموعة المخصصة'}
              </button>
            </div>
            {groupedAllPerms.length > 0 && (
              <div className="df-perm-groups">
                {groupedAllPerms.map((grp) => (
                  <div key={grp.id} className="df-perm-group-card">
                    <h4 className="df-perm-group-title">{grp.title}</h4>
                    {grp.items.map((p) => {
                      const checked = newRoleCodes.includes(p.code);
                      return (
                        <label
                          key={p.code}
                          className="df-perm-row"
                          style={{ cursor: 'pointer', justifyContent: 'flex-start' }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleNewRoleCode(p.code)}
                          />
                          <span style={{ fontWeight: 600, color: '#1b2a4a' }}>{getPermLabel(p)}</span>
                        </label>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </form>
        </div>
      </section>

      <div className="df-perm-layout">
        <section className="df-panel">
          <div className="df-panel-header is-light">
            <h3 className="df-panel-title">المستخدمون ({usersList.length})</h3>
          </div>
          <div className="df-panel-body">
            {usersList.length === 0 ? (
              <div className="df-empty">لا يوجد مستخدمون مسجلون.</div>
            ) : (
              usersList.map((u) => {
                const isActive = Number(selectedUserId) === Number(u.id);
                return (
                  <div
                    key={u.id}
                    className={`df-perm-user-item ${isActive ? 'active' : ''}`}
                    style={{
                      display: 'flex',
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedUserId(u.id)}
                      style={{
                        flex: 1,
                        background: 'none',
                        border: 0,
                        padding: 0,
                        textAlign: 'right',
                        fontFamily: 'inherit',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 2,
                      }}
                    >
                      <strong>{u.full_name}</strong>
                      <span style={{ fontSize: 11.5, color: '#64748b' }}>
                        {u.username} • {u.role_desc || u.role}
                      </span>
                    </button>
                    <button
                      type="button"
                      title="حذف المستخدم (إذا لم يقم بأي عمليات)"
                      onClick={(e) => handleDeleteUser(u, e)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '6px 8px',
                        borderRadius: 6,
                        border: '1px solid #fecaca',
                        background: '#fef2f2',
                        color: '#dc2626',
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </section>

        <section className="df-panel">
          <div className="df-panel-header is-light" style={{ flexWrap: 'wrap', gap: 10 }}>
            <h3 className="df-panel-title">
              <Bell size={16} color="#0b74de" />
              صلاحيات المستخدم {selectedUserInfo ? `— ${selectedUserInfo.full_name}` : ''}
            </h3>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              {selectedUserInfo && (
                <select
                  className="df-select"
                  style={{ width: 'auto', minWidth: 160 }}
                  value={selectedUserInfo.role_id || ''}
                  onChange={(e) => handleChangeUserRole(e.target.value)}
                  title="تغيير الدور أو المجموعة المخصصة للمستخدم"
                >
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.description || r.name}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                className="df-btn df-btn-primary df-btn-sm"
                disabled={!selectedUserId || savingPerms || loadingPerms}
                onClick={handleSavePermissions}
              >
                <Save size={14} /> {savingPerms ? 'جاري الحفظ...' : 'حفظ الصلاحيات'}
              </button>
            </div>
          </div>
          <div className="df-panel-body">
            {loadingPerms ? (
              <div className="df-empty">
                <RefreshCw size={18} className="df-spin" />
                <span>جاري تحميل الصلاحيات...</span>
              </div>
            ) : permsError ? (
              <div className="df-empty">{permsError}</div>
            ) : permsList.length === 0 ? (
              <div className="df-empty">اختر مستخدماً لعرض وتعديل صلاحياته.</div>
            ) : (
              <div className="df-perm-groups">
                {groupedPermissions.map((grp) => (
                  <div key={grp.id} className="df-perm-group-card">
                    <h4 className="df-perm-group-title">{grp.title}</h4>
                    {grp.items.map((p) => {
                      const ov = p.user_override;
                      return (
                        <div key={p.code} className="df-perm-row">
                          <div>
                            <div style={{ fontWeight: 700, color: '#1b2a4a' }}>{getPermLabel(p)}</div>
                            <div style={{ fontSize: 10.5, color: '#64748b' }}>
                              الحالة الفعلية: {p.effective_allowed ? 'مفعّل' : 'موقوف'}
                            </div>
                          </div>
                          <div className="df-perm-controls">
                            <button
                              type="button"
                              className={`df-perm-btn is-allow ${ov === true ? 'active' : ''}`}
                              onClick={() => setPermissionOverride(p.code, true)}
                            >
                              تفعيل
                            </button>
                            <button
                              type="button"
                              className={`df-perm-btn is-deny ${ov === false ? 'active' : ''}`}
                              onClick={() => setPermissionOverride(p.code, false)}
                            >
                              منع
                            </button>
                            <button
                              type="button"
                              className={`df-perm-btn is-default ${ov === null || ov === undefined ? 'active' : ''}`}
                              onClick={() => setPermissionOverride(p.code, null)}
                            >
                              افتراضي
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>
          {selectedUserInfo && (
            <form
              onSubmit={handleUpdateCredentials}
              style={{
                marginTop: 16,
                paddingTop: 14,
                borderTop: '1px solid var(--df-border-light)',
                display: 'flex',
                flexWrap: 'wrap',
                gap: 10,
                alignItems: 'center',
              }}
            >
              <strong style={{ width: '100%', fontSize: 13, color: '#1b2a4a' }}>
                تعديل اسم المستخدم وكلمة المرور للمستخدم المحدد (يتطلب صلاحية تعديل بيانات الدخول)
              </strong>
              <input
                className="df-input"
                style={{ minWidth: 180, flex: 1 }}
                placeholder="اسم المستخدم الجديد"
                value={credForm.username}
                onChange={(e) => setCredForm((p) => ({ ...p, username: e.target.value }))}
              />
              <input
                className="df-input"
                type="password"
                style={{ minWidth: 180, flex: 1 }}
                placeholder="كلمة مرور جديدة (اختياري)"
                value={credForm.password}
                onChange={(e) => setCredForm((p) => ({ ...p, password: e.target.value }))}
              />
              <button type="submit" className="df-btn df-btn-warning df-btn-sm" disabled={savingCreds}>
                {savingCreds ? 'جاري التحديث...' : 'تحديث بيانات الدخول'}
              </button>
            </form>
          )}
        </section>
      </div>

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
  );
}