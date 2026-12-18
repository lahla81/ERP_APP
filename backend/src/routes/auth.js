const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { authenticate, logAudit } = require('../middleware/auth');

const router = express.Router();

// تسجيل الدخول
router.post('/login', async (req, res) => {
  const { username, password } = req.body;
  try {
    const userRes = await pool.query(
      `SELECT u.*, r.name AS role_name, r.description AS role_desc
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.username = $1`,
      [username]
    );

    if (userRes.rows.length === 0) {
      return res.status(401).json({ message: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
    }

    const user = userRes.rows[0];
    if (!user.is_active) {
      return res.status(403).json({ message: 'هذا الحساب موقوف' });
    }

    const validPassword = await bcrypt.compare(password, user.password_hash);
    if (!validPassword) {
      return res.status(401).json({ message: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
    }

    const permRes = await pool.query(
      `SELECT p.code FROM role_permissions rp
       JOIN permissions p ON rp.permission_id = p.id
       WHERE rp.role_id = $1`,
      [user.role_id]
    );
    const permissions = permRes.rows.map((r) => r.code);

    const token = jwt.sign(
      { id: user.id, username: user.username, role: user.role_name },
      process.env.JWT_SECRET,
      { expiresIn: '12h' }
    );

    await logAudit(user.id, 'LOGIN', `تم تسجيل الدخول بواسطة ${user.username}`);

    res.json({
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
    res.status(500).json({ message: 'خطأ في الخادم', error: err.message });
  }
});

// جلب بيانات المستخدم الحالي
router.get('/me', authenticate, (req, res) => {
  res.json({ user: req.user });
});

module.exports = router;