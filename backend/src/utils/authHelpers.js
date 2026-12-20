/**
 * دوال مساعدة موحدة لبيانات المستخدم المسجل وصلاحياته وسجل التدقيق
 * المسار: backend/src/utils/authHelpers.js
 */

const { logAudit } = require('../middleware/auth');

/** استخراج معرّف المستخدم بأمان أياً كان اسم الحقل داخل التوكن */
const getUserId = (req) =>
  req.user?.id ?? req.user?.userId ?? req.user?.user_id ?? null;

/** هل المستخدم مدير نظام (أدمن)؟ */
const isAdminUser = (req) => {
  const role = String(req.user?.role ?? req.user?.role_name ?? '').toLowerCase();
  const permissions = Array.isArray(req.user?.permissions) ? req.user.permissions : [];

  return (
    role === 'admin' ||
    role === 'super_admin' ||
    req.user?.is_admin === true ||
    permissions.includes('users.manage')
  );
};

/** هل يملك المستخدم صلاحية إدارة المخزون (مثل رؤية سعر التكلفة)؟ */
const canManageInventory = (req) => {
  const permissions = Array.isArray(req.user?.permissions) ? req.user.permissions : [];
  return isAdminUser(req) || permissions.includes('inventory.manage');
};

/**
 * تسجيل عملية في سجل التدقيق (Audit Log) بعد نجاح العملية الأساسية
 * لا يُوقف الاستجابة للمستخدم إذا تعذّر تسجيل اللوج.
 */
const safeAudit = async (userId, action, details) => {
  if (typeof logAudit !== 'function' || !userId) return;
  try {
    await logAudit(userId, action, details);
  } catch (err) {
    console.error('AUDIT LOG ERROR:', err.message);
  }
};

module.exports = {
  getUserId,
  isAdminUser,
  canManageInventory,
  safeAudit,
};
