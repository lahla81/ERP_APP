const { logAudit } = require('../middleware/auth');

const getUserId = (req) =>
  req.user?.id ?? req.user?.userId ?? req.user?.user_id ?? null;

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

const hasPermission = (req, permission) => {
  const permissions = Array.isArray(req.user?.permissions) ? req.user.permissions : [];
  return isAdminUser(req) || permissions.includes(permission);
};

const canManageInventory = (req) => hasPermission(req, 'inventory.manage');

const parsePositiveInt = (value) => {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : null;
};

const parseNonNegativeNumber = (value, fallback = 0) => {
  if (value === '' || value === null || value === undefined) return fallback;
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : NaN;
};

const roundMoney = (value) => Number(Number(value || 0).toFixed(2));

const createSafeAudit = (auditFn = logAudit, fallbackPrefix = 'AUDIT') => async (
  userIdOrReq,
  action,
  details
) => {
  if (typeof auditFn !== 'function') return;
  const userId =
    userIdOrReq && typeof userIdOrReq === 'object' ? getUserId(userIdOrReq) : userIdOrReq;
  if (!userId) return;
  try {
    await auditFn(userId, action, details);
  } catch (err) {
    console.warn(`${fallbackPrefix}_LOG_SKIPPED:`, err.message);
  }
};

const safeAudit = createSafeAudit(logAudit, 'AUDIT');

module.exports = {
  getUserId,
  isAdminUser,
  hasPermission,
  canManageInventory,
  parsePositiveInt,
  parseNonNegativeNumber,
  roundMoney,
  createSafeAudit,
  safeAudit,
};
