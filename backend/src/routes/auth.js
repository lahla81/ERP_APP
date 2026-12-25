const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { authenticate, logAudit } = require('../middleware/auth');
const { createSafeAudit } = require('../utils/routeHelpers');

const router = express.Router();
const safeAudit = createSafeAudit(logAudit, 'AUTH_AUDIT');

const PERMISSIONS_QUERY = `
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

router.post('/login', async (req, res) => {
  const { username, password } = req.body || {};

  try {
    const userRes = await pool.query(
      `SELECT u.*, r.name AS role_name, r.description AS role_desc
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.username = $1`,
      [username]
    );
    if (!userRes.rows.length) {
      return res.status(401).json({ message: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
    }

    const user = userRes.rows[0];
    if (!user.is_active) {
      return res.status(403).json({ message: 'هذا الحساب موقوف' });
    }

    const validPassword = await bcrypt.compare(String(password || ''), user.password_hash);
    if (!validPassword) {
      return res.status(401).json({ message: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
    }

    const permRes = await pool.query(PERMISSIONS_QUERY, [user.role_id, user.id]);
    const permissions = permRes.rows
      .filter((row) => Boolean(row.effective_allowed))
      .map((row) => row.code);

    const token = jwt.sign(
      { id: user.id, username: user.username, role: user.role_name },
      process.env.JWT_SECRET,
      { expiresIn: '12h' }
    );

    await safeAudit(user.id, 'LOGIN', `تم تسجيل الدخول بواسطة ${user.username}`);

    return res.json({
      token,
      user: {
        id: user.id,
        full_name: user.full_name,
        username: user.username,
        role: user.role_name,
        role_desc: user.role_desc,
        permissions,
      },
    });
  } catch (err) {
    console.error('LOGIN ERROR:', err);
    return res.status(500).json({ message: 'خطأ في الخادم' });
  }
});

router.get('/me', authenticate, (req, res) => {
  return res.json({ user: req.user });
});

module.exports = router;
