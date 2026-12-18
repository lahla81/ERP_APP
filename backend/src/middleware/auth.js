const jwt = require('jsonwebtoken');
const pool = require('../config/db');

// تسجيل أي عملية في سجل الحركات
async function logAudit(userId, action, details = '') {
  await pool.query(
    'INSERT INTO audit_logs (user_id, action, details) VALUES ($1, $2, $3)',
    [userId, action, details]
  );
}

// التحقق من صحة التوكن (تسجيل الدخول)
async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'يرجى تسجيل الدخول أولاً' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // جلب صلاحيات المستخدم الحالية من قاعدة البيانات
    const permRes = await pool.query(
      `SELECT p.code
       FROM users u
       JOIN role_permissions rp ON u.role_id = rp.role_id
       JOIN permissions p ON rp.permission_id = p.id
       WHERE u.id = $1 AND u.is_active = TRUE`,
      [decoded.id]
    );

    req.user = {
      id: decoded.id,
      username: decoded.username,
      role: decoded.role,
      permissions: permRes.rows.map((r) => r.code),
    };
    next();
  } catch (err) {
    return res.status(401).json({ message: 'جلسة غير صالحة أو منتهية' });
  }
}

// التحقق من امتلاك صلاحية معينة
function authorize(requiredPermission) {
  return (req, res, next) => {
    if (!req.user || !req.user.permissions.includes(requiredPermission)) {
      return res.status(403).json({ message: 'ليس لديك صلاحية لتنفيذ هذا الإجراء' });
    }
    next();
  };
}

module.exports = { authenticate, authorize, logAudit };