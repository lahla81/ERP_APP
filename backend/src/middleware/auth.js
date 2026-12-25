const jwt = require('jsonwebtoken');
const pool = require('../config/db');

const EFFECTIVE_PERMISSIONS_QUERY = `
  SELECT
    p.code,
    CASE
      WHEN up.allowed IS NOT NULL THEN up.allowed
      ELSE (rp.permission_id IS NOT NULL)
    END AS effective_allowed
  FROM permissions p
  LEFT JOIN role_permissions rp
    ON rp.role_id = $1 AND rp.permission_id = p.id
  LEFT JOIN user_permissions up
    ON up.user_id = $2 AND up.permission_id = p.id
`;

const extractBearerToken = (req) => {
  const authHeader = req.headers?.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  return authHeader.slice(7).trim() || null;
};

async function logAudit(userId, action, details = '') {
  if (!userId) return;
  try {
    await pool.query(
      'INSERT INTO audit_logs (user_id, action, details) VALUES ($1, $2, $3)',
      [userId, action, details]
    );
  } catch (err) {
    console.warn('AUDIT_LOG_SKIPPED:', err.message);
  }
}

async function authenticate(req, res, next) {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ message: 'يرجى تسجيل الدخول أولاً' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const userRes = await pool.query(
      `SELECT u.id, u.username, u.full_name, u.role_id, u.is_active, r.name AS role_name
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE u.id = $1`,
      [decoded.id]
    );

    const dbUser = userRes.rows[0];
    if (!dbUser || !dbUser.is_active) {
      return res.status(401).json({ message: 'المستخدم غير موجود أو غير نشط' });
    }

    const permRes = await pool.query(EFFECTIVE_PERMISSIONS_QUERY, [dbUser.role_id, dbUser.id]);
    const permissions = permRes.rows
      .filter((row) => Boolean(row.effective_allowed))
      .map((row) => row.code);

    const roleName = dbUser.role_name || decoded.role;
    req.user = {
      id: dbUser.id,
      username: dbUser.username,
      full_name: dbUser.full_name,
      role: roleName,
      role_name: roleName,
      is_admin: ['admin', 'super_admin'].includes(String(roleName).toLowerCase()),
      permissions,
    };

    return next();
  } catch {
    return res.status(401).json({ message: 'جلسة غير صالحة أو منتهية' });
  }
}

function authorizeAny(requiredPermissions = []) {
  const list = Array.isArray(requiredPermissions) ? requiredPermissions : [requiredPermissions];

  return (req, res, next) => {
    const userPerms = Array.isArray(req.user?.permissions) ? req.user.permissions : [];
    const allowed = list.some((perm) => userPerms.includes(perm));
    if (!allowed) {
      return res.status(403).json({ message: 'ليس لديك صلاحية لتنفيذ هذا الإجراء' });
    }
    return next();
  };
}

function authorize(requiredPermission) {
  return authorizeAny([requiredPermission]);
}

module.exports = { authenticate, authorize, authorizeAny, logAudit };