const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const { authenticate, authorize, logAudit } = require('../middleware/auth');

const router = express.Router();

// عرض جميع المستخدمين (يتطلب صلاحية users.manage)
router.get('/', authenticate, authorize('users.manage'), async (req, res) => {
  const result = await pool.query(
    `SELECT u.id, u.full_name, u.username, u.is_active, u.created_at, r.name AS role, r.description AS role_desc
     FROM users u
     JOIN roles r ON u.role_id = r.id
     ORDER BY u.id ASC`
  );
  res.json(result.rows);
});

// عرض الأدوار المتاحة
router.get('/roles', authenticate, authorize('users.manage'), async (req, res) => {
  const result = await pool.query('SELECT * FROM roles ORDER BY id ASC');
  res.json(result.rows);
});

// إنشاء مستخدم جديد (يتطلب صلاحية users.manage)
router.post('/', authenticate, authorize('users.manage'), async (req, res) => {
  const { full_name, username, password, role_id } = req.body;
  if (!full_name || !username || !password || !role_id) {
    return res.status(400).json({ message: 'جميع الحقول مطلوبة' });
  }

  try {
    const passwordHash = await bcrypt.hash(password, 10);
    const result = await pool.query(
      `INSERT INTO users (full_name, username, password_hash, role_id)
       VALUES ($1, $2, $3, $4)
       RETURNING id, full_name, username, role_id`,
      [full_name, username, passwordHash, role_id]
    );

    await logAudit(req.user.id, 'CREATE_USER', `تم إنشاء المستخدم ${username}`);
    res.status(201).json({ message: 'تم إنشاء المستخدم بنجاح', user: result.rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ message: 'اسم المستخدم مستخدم بالفعل' });
    }
    res.status(500).json({ message: 'خطأ أثناء إنشاء المستخدم', error: err.message });
  }
});

// عرض سجل الحركات (Audit Log)
router.get('/audit-logs', authenticate, authorize('users.manage'), async (req, res) => {
  const result = await pool.query(
    `SELECT a.id, u.username, a.action, a.details, a.created_at
     FROM audit_logs a
     LEFT JOIN users u ON a.user_id = u.id
     ORDER BY a.created_at DESC
     LIMIT 20`
  );
  res.json(result.rows);
});

module.exports = router;