const bcrypt = require('bcryptjs');
const pool = require('../config/db');

const ROLES = [
  ['admin', 'مدير النظام'],
  ['cashier', 'كاشير نقطة البيع'],
  ['accountant', 'محاسب'],
  ['hr', 'مسؤول موارد بشرية'],
];

const PERMISSIONS = [
  ['users.manage', 'إدارة المستخدمين والصلاحيات'],
  ['users.edit_credentials', 'تعديل اسم المستخدم وكلمة المرور'],
  ['pos.sell', 'البيع عبر الكاشير'],
  ['pos.view_all_shifts', 'عرض فواتير جميع الورديات'],
  ['pos.view_today_invoices', 'عرض فواتير اليوم فقط'],
  ['inventory.manage', 'إدارة المخزون والمشتريات'],
  ['inventory.adjust', 'تسوية المخزون'],
  ['purchases.create', 'إنشاء فواتير الشراء والموردين'],
  ['purchases.return', 'مرتجعات المشتريات'],
  ['customers.manage', 'إدارة العملاء والتحصيل'],
  ['customers.edit_address', 'تعديل عنوان العميل فقط'],
  ['customers.special_discounts', 'منح وتعديل خصومات خاصة لعميل محدد على أصناف معينة'],
  ['treasury.manage', 'إدارة الخزينة والسندات'],
  ['treasury.edit_datetime', 'تعديل تاريخ ووقت السندات'],
  ['treasury.transfer', 'التحويل بين الخزائن'],
  ['treasury.delete_voucher', 'حذف سندات الخزينة'],
  ['reports.view', 'عرض التقارير المالية'],
  ['hr.manage', 'إدارة الموارد البشرية'],
];

const ROLE_PERMISSIONS = {
  admin: PERMISSIONS.map(([code]) => code),
  cashier: ['pos.sell', 'pos.view_today_invoices', 'customers.edit_address'],
  accountant: ['reports.view', 'treasury.manage'],
  hr: ['hr.manage'],
};

async function seedRolesAndPermissions(client) {
  for (const [name, description] of ROLES) {
    await client.query(
      `INSERT INTO roles (name, description)
       VALUES ($1, $2)
       ON CONFLICT (name) DO UPDATE SET description = EXCLUDED.description`,
      [name, description]
    );
  }

  for (const [code, description] of PERMISSIONS) {
    await client.query(
      `INSERT INTO permissions (code, description)
       VALUES ($1, $2)
       ON CONFLICT (code) DO UPDATE SET description = EXCLUDED.description`,
      [code, description]
    );
  }

  const [rolesRes, permsRes] = await Promise.all([
    client.query('SELECT id, name FROM roles'),
    client.query('SELECT id, code FROM permissions'),
  ]);
  const roleIdByName = new Map(rolesRes.rows.map((r) => [r.name, r.id]));
  const permIdByCode = new Map(permsRes.rows.map((p) => [p.code, p.id]));

  for (const [roleName, permCodes] of Object.entries(ROLE_PERMISSIONS)) {
    const roleId = roleIdByName.get(roleName);
    if (!roleId) continue;

    const permIds = permCodes.map((code) => permIdByCode.get(code)).filter(Boolean);
    if (!permIds.length) continue;

    await client.query(
      `INSERT INTO role_permissions (role_id, permission_id)
       SELECT $1, UNNEST($2::int[])
       ON CONFLICT DO NOTHING`,
      [roleId, permIds]
    );
  }

  return roleIdByName;
}

async function seedAdminUser(client, adminRoleId) {
  if (!adminRoleId) return;
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'admin123';
  const passwordHash = await bcrypt.hash(adminPassword, 10);

  await client.query(
    `INSERT INTO users (full_name, username, password_hash, role_id)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (username) DO NOTHING`,
    ['مدير النظام', 'admin', passwordHash, adminRoleId]
  );
}

async function seed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const roleIdByName = await seedRolesAndPermissions(client);
    await seedAdminUser(client, roleIdByName.get('admin'));
    await client.query('COMMIT');
    console.log('✅ تم تجهيز الأدوار والصلاحيات وحساب المدير بنجاح');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ خطأ أثناء التجهيز:', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

seed();