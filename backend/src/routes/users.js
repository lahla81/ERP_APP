const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const { authenticate, authorize, logAudit } = require('../middleware/auth');
const { createSafeAudit, getUserId, parsePositiveInt } = require('../utils/routeHelpers');

const router = express.Router();
const safeAudit = createSafeAudit(logAudit, 'USERS_AUDIT');

const USER_CHECKS = [
  { label: 'فواتير بيع', table: 'sales_invoices', col: 'user_id' },
  { label: 'فواتير شراء', table: 'purchase_invoices', col: 'user_id' },
  { label: 'مرتجعات شراء', table: 'purchase_returns', col: 'user_id' },
  { label: 'ورديات كاشير', table: 'pos_shifts', col: 'user_id' },
  { label: 'سدادات عملاء', table: 'customer_payments', col: 'user_id' },
  { label: 'حركات مخزون', table: 'stock_movements', col: 'user_id' },
  { label: 'سندات خزينة', table: 'treasury_vouchers', col: 'user_id' },
];

const resolveEffectivePermissions = async (client, userId, roleId) => {
  const { rows } = await client.query(
    `SELECT
       p.code,
       rp.permission_id IS NOT NULL AS role_allowed,
       up.allowed AS user_override
     FROM permissions p
     LEFT JOIN role_permissions rp
       ON rp.permission_id = p.id AND rp.role_id = $1
     LEFT JOIN user_permissions up
       ON up.permission_id = p.id AND up.user_id = $2`,
    [roleId, userId]
  );

  return rows
    .filter((r) =>
      r.user_override !== null && r.user_override !== undefined
        ? Boolean(r.user_override)
        : Boolean(r.role_allowed)
    )
    .map((r) => r.code);
};

const syncRolePermissions = async (client, roleId, codes) => {
  const uniqueCodes = Array.from(new Set((Array.isArray(codes) ? codes : []).filter(Boolean)));
  await client.query('DELETE FROM role_permissions WHERE role_id = $1', [roleId]);
  if (!uniqueCodes.length) return [];

  await client.query(
    `INSERT INTO role_permissions (role_id, permission_id)
     SELECT $1, p.id FROM permissions p WHERE p.code = ANY($2::text[])
     ON CONFLICT DO NOTHING`,
    [roleId, uniqueCodes]
  );
  return uniqueCodes;
};

router.get('/', authenticate, authorize('users.manage'), async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
         u.id, u.full_name, u.username, u.role_id, u.is_active, u.created_at,
         r.name AS role, r.description AS role_desc,
         COALESCE(
           ARRAY_AGG(DISTINCT p.code) FILTER (
             WHERE p.id IS NOT NULL AND (
               CASE WHEN up.allowed IS NOT NULL THEN up.allowed ELSE (rp.permission_id IS NOT NULL) END
             ) = TRUE
           ),
           '{}'
         ) AS permissions
       FROM users u
       JOIN roles r ON u.role_id = r.id
       LEFT JOIN permissions p ON TRUE
       LEFT JOIN role_permissions rp ON rp.role_id = u.role_id AND rp.permission_id = p.id
       LEFT JOIN user_permissions up ON up.user_id = u.id AND up.permission_id = p.id
       GROUP BY u.id, r.name, r.description
       ORDER BY u.id ASC`
    );
    return res.json(result.rows);
  } catch (err) {
    console.error('LIST USERS ERROR:', err);
    return res.status(500).json({ message: 'خطأ أثناء جلب المستخدمين' });
  }
});

router.get('/permissions', authenticate, authorize('users.manage'), async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, code, COALESCE(description, code) AS name FROM permissions ORDER BY id ASC'
    );
    return res.json(result.rows);
  } catch (err) {
    console.error('LIST PERMISSIONS ERROR:', err);
    return res.status(500).json({ message: 'خطأ أثناء جلب الصلاحيات' });
  }
});

router.get('/roles', authenticate, authorize('users.manage'), async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM roles ORDER BY id ASC');
    return res.json(result.rows);
  } catch (err) {
    console.error('LIST ROLES ERROR:', err);
    return res.status(500).json({ message: 'خطأ أثناء جلب الأدوار' });
  }
});

router.get('/audit-logs', authenticate, authorize('users.manage'), async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT a.id, u.username, a.action, a.details, a.created_at
       FROM audit_logs a
       LEFT JOIN users u ON a.user_id = u.id
       ORDER BY a.created_at DESC
       LIMIT 20`
    );
    return res.json(result.rows);
  } catch (err) {
    console.error('AUDIT LOGS ERROR:', err);
    return res.status(500).json({ message: 'خطأ أثناء جلب سجل الحركات' });
  }
});

router.get('/roles/:id/permissions', authenticate, authorize('users.manage'), async (req, res) => {
  const roleId = parsePositiveInt(req.params.id);
  if (!roleId) return res.status(400).json({ message: 'رقم الدور غير صالح' });

  try {
    const roleRes = await pool.query('SELECT * FROM roles WHERE id = $1', [roleId]);
    if (!roleRes.rows.length) return res.status(404).json({ message: 'الدور غير موجود' });

    const permsRes = await pool.query(
      `SELECT p.code FROM role_permissions rp
       JOIN permissions p ON p.id = rp.permission_id
       WHERE rp.role_id = $1`,
      [roleId]
    );
    return res.json({ role: roleRes.rows[0], permission_codes: permsRes.rows.map((r) => r.code) });
  } catch (err) {
    console.error('GET ROLE PERMISSIONS ERROR:', err);
    return res.status(500).json({ message: 'خطأ أثناء جلب صلاحيات الدور' });
  }
});

router.post('/roles', authenticate, authorize('users.manage'), async (req, res) => {
  const { name, description, permission_codes } = req.body || {};
  const roleDesc = String(description || name || '').trim();
  if (!roleDesc) return res.status(400).json({ message: 'يرجى إدخال اسم الدور أو مجموعة الصلاحيات' });

  const roleCode =
    String(name || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '') || `custom_${Date.now()}`;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const roleRes = await client.query(
      'INSERT INTO roles (name, description) VALUES ($1, $2) RETURNING id, name, description',
      [roleCode, roleDesc]
    );
    const newRole = roleRes.rows[0];
    await syncRolePermissions(client, newRole.id, permission_codes);
    await client.query('COMMIT');

    await safeAudit(getUserId(req), 'CREATE_ROLE', `تم إنشاء الدور المخصص: ${roleDesc}`);
    return res.status(201).json({ message: 'تم إنشاء مجموعة الصلاحيات بنجاح', role: newRole });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') return res.status(409).json({ message: 'يوجد دور بنفس الاسم البرمجي بالفعل' });
    console.error('CREATE ROLE ERROR:', err);
    return res.status(500).json({ message: 'خطأ أثناء إنشاء مجموعة الصلاحيات' });
  } finally {
    client.release();
  }
});

router.put('/roles/:id', authenticate, authorize('users.manage'), async (req, res) => {
  const roleId = parsePositiveInt(req.params.id);
  const { description, name, permission_codes } = req.body || {};
  const nextDesc = String(description ?? name ?? '').trim();
  if (!roleId) return res.status(400).json({ message: 'رقم الدور غير صالح' });
  if (!nextDesc) return res.status(400).json({ message: 'يرجى إدخال اسم الدور' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const roleRes = await client.query('SELECT id, name, description FROM roles WHERE id = $1 FOR UPDATE', [roleId]);
    if (!roleRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'الدور غير موجود' });
    }
    const existingRole = roleRes.rows[0];
    const codes = Array.isArray(permission_codes) ? [...permission_codes] : [];
    if (existingRole.name === 'admin' && !codes.includes('users.manage')) {
      codes.push('users.manage');
    }

    const updatedRoleRes = await client.query(
      'UPDATE roles SET description = $1 WHERE id = $2 RETURNING id, name, description',
      [nextDesc, roleId]
    );
    const savedCodes = await syncRolePermissions(client, roleId, codes);
    await client.query('COMMIT');

    await safeAudit(getUserId(req), 'UPDATE_ROLE', `تعديل الدور "${nextDesc}" (${existingRole.name}) وتحديث صلاحياته`);
    return res.json({ message: `تم تحديث الدور "${nextDesc}" بنجاح`, role: updatedRoleRes.rows[0], permission_codes: savedCodes });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('UPDATE ROLE ERROR:', err);
    return res.status(500).json({ message: 'خطأ أثناء تعديل الدور' });
  } finally {
    client.release();
  }
});

router.get('/:id/permissions', authenticate, authorize('users.manage'), async (req, res) => {
  const userId = parsePositiveInt(req.params.id);
  if (!userId) return res.status(400).json({ message: 'رقم المستخدم غير صالح' });

  try {
    const userRes = await pool.query(
      `SELECT u.id, u.full_name, u.username, u.role_id, r.name AS role, r.description AS role_desc
       FROM users u JOIN roles r ON u.role_id = r.id WHERE u.id = $1`,
      [userId]
    );
    if (!userRes.rows.length) return res.status(404).json({ message: 'المستخدم غير موجود' });

    const u = userRes.rows[0];
    const permsRes = await pool.query(
      `SELECT
         p.id, p.code, COALESCE(p.description, p.code) AS name,
         (rp.permission_id IS NOT NULL) AS role_default,
         up.allowed AS user_override,
         CASE WHEN up.allowed IS NOT NULL THEN up.allowed ELSE (rp.permission_id IS NOT NULL) END AS effective_allowed
       FROM permissions p
       LEFT JOIN role_permissions rp ON rp.permission_id = p.id AND rp.role_id = $1
       LEFT JOIN user_permissions up ON up.permission_id = p.id AND up.user_id = $2
       ORDER BY p.id ASC`,
      [u.role_id, userId]
    );
    return res.json({ user: u, permissions: permsRes.rows });
  } catch (err) {
    console.error('GET USER PERMISSIONS ERROR:', err);
    return res.status(500).json({ message: 'خطأ أثناء جلب صلاحيات المستخدم' });
  }
});

router.put('/:id/permissions', authenticate, authorize('users.manage'), async (req, res) => {
  const userId = parsePositiveInt(req.params.id);
  if (!userId) return res.status(400).json({ message: 'رقم المستخدم غير صالح' });
  const overrides = Array.isArray(req.body?.overrides) ? req.body.overrides : [];

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const userRes = await client.query('SELECT id, username, role_id FROM users WHERE id = $1', [userId]);
    if (!userRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'المستخدم غير موجود' });
    }
    const targetUser = userRes.rows[0];

    const permRes = await client.query('SELECT id, code FROM permissions');
    const byCode = new Map(permRes.rows.map((p) => [p.code, p.id]));
    const byId = new Map(permRes.rows.map((p) => [Number(p.id), p.id]));

    await client.query('DELETE FROM user_permissions WHERE user_id = $1', [userId]);
    for (const item of overrides) {
      const pid = item.permission_id ? byId.get(Number(item.permission_id)) : byCode.get(String(item.code || ''));
      if (!pid || item.allowed === null || item.allowed === undefined) continue;
      await client.query(
        'INSERT INTO user_permissions (user_id, permission_id, allowed, updated_at) VALUES ($1,$2,$3,NOW())',
        [userId, pid, Boolean(item.allowed)]
      );
    }

    const effective = await resolveEffectivePermissions(client, userId, targetUser.role_id);
    await client.query('COMMIT');
    await safeAudit(getUserId(req), 'UPDATE_USER_PERMISSIONS', `تحديث صلاحيات المستخدم ${targetUser.username}`);
    return res.json({ message: 'تم حفظ صلاحيات المستخدم بنجاح', user_id: userId, permissions: effective });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('UPDATE USER PERMISSIONS ERROR:', err);
    return res.status(500).json({ message: 'خطأ أثناء حفظ صلاحيات المستخدم' });
  } finally {
    client.release();
  }
});

router.post('/', authenticate, authorize('users.manage'), async (req, res) => {
  const { full_name, username, password, role_id } = req.body || {};
  if (!full_name || !username || !password || !role_id) {
    return res.status(400).json({ message: 'جميع الحقول مطلوبة' });
  }
  if (String(password).length < 4) {
    return res.status(400).json({ message: 'كلمة المرور يجب أن تكون 4 أحرف على الأقل' });
  }

  try {
    const passwordHash = await bcrypt.hash(String(password), 10);
    const result = await pool.query(
      'INSERT INTO users (full_name, username, password_hash, role_id) VALUES ($1,$2,$3,$4) RETURNING id, full_name, username, role_id',
      [String(full_name).trim(), String(username).trim(), passwordHash, role_id]
    );
    await safeAudit(getUserId(req), 'CREATE_USER', `تم إنشاء المستخدم ${username}`);
    return res.status(201).json({ message: 'تم إنشاء المستخدم بنجاح', user: result.rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ message: 'اسم المستخدم مستخدم بالفعل' });
    console.error('CREATE USER ERROR:', err);
    return res.status(500).json({ message: 'خطأ أثناء إنشاء المستخدم' });
  }
});

router.put('/:id/role', authenticate, authorize('users.manage'), async (req, res) => {
  const userId = parsePositiveInt(req.params.id);
  const roleId = parsePositiveInt(req.body?.role_id);
  if (!userId || !roleId) return res.status(400).json({ message: 'بيانات المستخدم أو الدور غير صالحة' });

  try {
    const roleCheck = await pool.query('SELECT id, description FROM roles WHERE id = $1', [roleId]);
    if (!roleCheck.rows.length) return res.status(404).json({ message: 'الدور المحدد غير موجود' });

    const upd = await pool.query(
      'UPDATE users SET role_id = $1 WHERE id = $2 RETURNING id, username, full_name, role_id',
      [roleId, userId]
    );
    if (!upd.rows.length) return res.status(404).json({ message: 'المستخدم غير موجود' });

    await safeAudit(getUserId(req), 'UPDATE_USER_ROLE', `تغيير دور المستخدم ${upd.rows[0].username} إلى ${roleCheck.rows[0].description}`);
    return res.json({ message: 'تم تحديث دور المستخدم بنجاح', user: upd.rows[0] });
  } catch (err) {
    console.error('UPDATE USER ROLE ERROR:', err);
    return res.status(500).json({ message: 'خطأ أثناء تحديث دور المستخدم' });
  }
});

router.put('/:id/credentials', authenticate, authorize('users.edit_credentials'), async (req, res) => {
  const userId = parsePositiveInt(req.params.id);
  if (!userId) return res.status(400).json({ message: 'رقم المستخدم غير صالح' });

  const nextUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const nextPassword = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!nextUsername && !nextPassword) {
    return res.status(400).json({ message: 'يرجى إدخال اسم مستخدم جديد أو كلمة مرور جديدة' });
  }
  if (nextPassword && nextPassword.length < 4) {
    return res.status(400).json({ message: 'كلمة المرور يجب أن تكون 4 أحرف على الأقل' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existingRes = await client.query('SELECT id, username, full_name FROM users WHERE id = $1 FOR UPDATE', [userId]);
    if (!existingRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'المستخدم غير موجود' });
    }
    const target = existingRes.rows[0];

    const sets = [];
    const params = [];
    let idx = 1;
    if (nextUsername) {
      sets.push(`username = $${idx++}`);
      params.push(nextUsername);
    }
    if (nextPassword) {
      sets.push(`password_hash = $${idx++}`);
      params.push(await bcrypt.hash(nextPassword, 10));
    }
    params.push(userId);

    const updatedRes = await client.query(
      `UPDATE users SET ${sets.join(', ')} WHERE id = $${idx} RETURNING id, username, full_name`,
      params
    );
    await client.query('COMMIT');

    const changes = [];
    if (nextUsername && nextUsername !== target.username) changes.push(`اسم المستخدم من ${target.username} إلى ${nextUsername}`);
    if (nextPassword) changes.push('كلمة المرور');
    await safeAudit(getUserId(req), 'UPDATE_USER_CREDENTIALS', `تحديث بيانات دخول المستخدم ${updatedRes.rows[0].username}${changes.length ? ` (${changes.join('، ')})` : ''}`);

    return res.json({ message: 'تم تحديث بيانات الدخول بنجاح', user: updatedRes.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') return res.status(409).json({ message: 'اسم المستخدم مستخدم بالفعل' });
    console.error('UPDATE CREDENTIALS ERROR:', err);
    return res.status(500).json({ message: 'خطأ أثناء تحديث بيانات الدخول' });
  } finally {
    client.release();
  }
});

router.delete('/:id', authenticate, authorize('users.manage'), async (req, res) => {
  const userId = parsePositiveInt(req.params.id);
  if (!userId) return res.status(400).json({ message: 'رقم المستخدم غير صالح' });
  if (Number(getUserId(req)) === userId) {
    return res.status(400).json({ message: 'لا يمكنك حذف حسابك الحالي أثناء تسجيل الدخول' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const userRes = await client.query('SELECT id, username, full_name FROM users WHERE id = $1 FOR UPDATE', [userId]);
    if (!userRes.rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'المستخدم غير موجود' });
    }
    const targetUser = userRes.rows[0];

    const reasons = [];
    for (const c of USER_CHECKS) {
      await client.query('SAVEPOINT chk_sp');
      try {
        const cntRes = await client.query(`SELECT COUNT(*)::int AS cnt FROM ${c.table} WHERE ${c.col} = $1`, [userId]);
        await client.query('RELEASE SAVEPOINT chk_sp');
        if (cntRes.rows[0].cnt > 0) reasons.push(`${c.label} (${cntRes.rows[0].cnt})`);
      } catch (chkErr) {
        await client.query('ROLLBACK TO SAVEPOINT chk_sp');
        console.warn(`SKIP_USER_CHECK ${c.table}:`, chkErr.message);
      }
    }

    const auditRes = await client.query(
      "SELECT COUNT(*)::int AS cnt FROM audit_logs WHERE user_id = $1 AND action NOT IN ('LOGIN', 'LOGOUT')",
      [userId]
    );
    if (auditRes.rows[0].cnt > 0) reasons.push(`عمليات في سجل التدقيق (${auditRes.rows[0].cnt})`);

    if (reasons.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        message: `لا يمكن حذف المستخدم "${targetUser.full_name}" لوجود عمليات مسجلة باسمه: ${reasons.join('، ')}. يمكنك إيقاف الحساب بدلاً من حذفه.`,
      });
    }

    await client.query('DELETE FROM user_permissions WHERE user_id = $1', [userId]);
    await client.query('DELETE FROM audit_logs WHERE user_id = $1', [userId]);
    await client.query('DELETE FROM users WHERE id = $1', [userId]);
    await client.query('COMMIT');

    await safeAudit(getUserId(req), 'DELETE_USER', `تم حذف المستخدم ${targetUser.username}`);
    return res.json({ message: `تم حذف المستخدم "${targetUser.full_name}" بنجاح` });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('DELETE USER ERROR:', err);
    return res.status(500).json({ message: 'خطأ أثناء حذف المستخدم' });
  } finally {
    client.release();
  }
});

module.exports = router;