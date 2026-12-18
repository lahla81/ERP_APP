const bcrypt = require('bcryptjs');
const pool = require('../config/db');

async function seed() {
  try {
    // 1. إدخال الأدوار
    const roles = [
      ['admin', 'مدير النظام'],
      ['cashier', 'كاشير نقطة البيع'],
      ['accountant', 'محاسب'],
      ['hr', 'مسؤول موارد بشرية'],
    ];
    for (const [name, desc] of roles) {
      await pool.query(
        'INSERT INTO roles (name, description) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING',
        [name, desc]
      );
    }

    // 2. إدخال الصلاحيات
    const permissions = [
      ['users.manage', 'إدارة المستخدمين والصلاحيات'],
      ['pos.sell', 'البيع عبر الكاشير'],
      ['inventory.manage', 'إدارة المخزون والمشتريات'],
      ['reports.view', 'عرض التقارير المالية'],
      ['hr.manage', 'إدارة الموارد البشرية'],
    ];
    for (const [code, desc] of permissions) {
      await pool.query(
        'INSERT INTO permissions (code, description) VALUES ($1, $2) ON CONFLICT (code) DO NOTHING',
        [code, desc]
      );
    }

    // 3. ربط كل دور بصلاحياته
    const rolePermMap = {
      admin: ['users.manage', 'pos.sell', 'inventory.manage', 'reports.view', 'hr.manage'],
      cashier: ['pos.sell'],
      accountant: ['reports.view'],
      hr: ['hr.manage'],
    };

    for (const [roleName, permCodes] of Object.entries(rolePermMap)) {
      const roleRes = await pool.query('SELECT id FROM roles WHERE name = $1', [roleName]);
      const roleId = roleRes.rows[0].id;

      for (const code of permCodes) {
        const permRes = await pool.query('SELECT id FROM permissions WHERE code = $1', [code]);
        const permId = permRes.rows[0].id;
        await pool.query(
          'INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [roleId, permId]
        );
      }
    }

    // 4. إنشاء حساب المدير الافتراضي (admin / admin123)
    const adminRole = await pool.query("SELECT id FROM roles WHERE name = 'admin'");
    const passwordHash = await bcrypt.hash('admin123', 10);

    await pool.query(
      `INSERT INTO users (full_name, username, password_hash, role_id)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (username) DO NOTHING`,
      ['مدير النظام', 'admin', passwordHash, adminRole.rows[0].id]
    );

    console.log('✅ تم تجهيز الأدوار والصلاحيات وحساب المدير بنجاح (admin / admin123)');
    process.exit(0);
  } catch (err) {
    console.error('❌ خطأ أثناء التجهيز:', err.message);
    process.exit(1);
  }
}

seed();