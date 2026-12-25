const pool = require('../config/db');

const ROLES = [
  { name: 'admin', description: 'مدير النظام' },
  { name: 'manager', description: 'مشرف' },
  { name: 'cashier', description: 'كاشير نقطة البيع' },
  { name: 'accountant', description: 'محاسب' },
];

const PERMISSIONS = [
  { code: 'users.manage', description: 'إدارة المستخدمين والصلاحيات' },
  { code: 'users.edit_credentials', description: 'تعديل اسم المستخدم وكلمة المرور' },
  { code: 'pos.sell', description: 'إصدار فواتير بيع وإدارة الوردية' },
  { code: 'pos.view_all_shifts', description: 'عرض فواتير جميع الورديات' },
  { code: 'pos.view_today_invoices', description: 'عرض فواتير اليوم فقط' },
  { code: 'inventory.manage', description: 'إدارة المخزون والمشتريات والمرتجعات' },
  { code: 'inventory.adjust', description: 'تسوية المخزون' },
  { code: 'purchases.create', description: 'إنشاء فواتير الشراء والموردين' },
  { code: 'purchases.return', description: 'مرتجعات المشتريات' },
  { code: 'customers.manage', description: 'إدارة العملاء والتحصيل' },
  { code: 'customers.edit_address', description: 'تعديل عنوان العميل فقط' },
  { code: 'customers.special_discounts', description: 'منح وتعديل خصومات خاصة لعميل محدد على أصناف معينة' },
  { code: 'treasury.manage', description: 'إدارة الخزينة والسندات والتحويلات' },
  { code: 'treasury.edit_datetime', description: 'تعديل تاريخ ووقت سندات الخزينة' },
  { code: 'treasury.transfer', description: 'التحويل بين الخزائن' },
  { code: 'treasury.delete_voucher', description: 'حذف سندات الخزينة' },
  { code: 'reports.view', description: 'عرض التقارير المالية' },
];

const ROLE_PERMISSION_MAP = {
  admin: PERMISSIONS.map((p) => p.code),
  manager: [
    'pos.sell',
    'pos.view_all_shifts',
    'inventory.manage',
    'inventory.adjust',
    'purchases.create',
    'purchases.return',
    'customers.manage',
    'customers.special_discounts',
    'treasury.manage',
    'treasury.transfer',
    'reports.view',
  ],
  cashier: ['pos.sell', 'pos.view_today_invoices', 'customers.edit_address'],
  accountant: ['reports.view', 'treasury.manage'],
};

const DEFAULT_COMPANY = {
  id: 1,
  company_name: 'هيلثي دمنهور',
  phone: '01010433229',
  address: 'دمنهور - شارع المشير بجوار شركة الإيمان للأدوية',
  currency: 'ج.م',
};

async function upsertCatalog(client) {
  for (const role of ROLES) {
    await client.query(
      `INSERT INTO roles (name, description)
       VALUES ($1, $2)
       ON CONFLICT (name) DO UPDATE SET description = EXCLUDED.description`,
      [role.name, role.description]
    );
  }

  for (const perm of PERMISSIONS) {
    await client.query(
      `INSERT INTO permissions (code, description)
       VALUES ($1, $2)
       ON CONFLICT (code) DO UPDATE SET description = EXCLUDED.description`,
      [perm.code, perm.description]
    );
  }

  const [rolesRes, permsRes] = await Promise.all([
    client.query('SELECT id, name FROM roles'),
    client.query('SELECT id, code FROM permissions'),
  ]);
  const roleIds = new Map(rolesRes.rows.map((r) => [r.name, r.id]));
  const permIds = new Map(permsRes.rows.map((p) => [p.code, p.id]));

  for (const [roleName, codes] of Object.entries(ROLE_PERMISSION_MAP)) {
    const roleId = roleIds.get(roleName);
    const ids = codes.map((code) => permIds.get(code)).filter(Boolean);
    if (!roleId || !ids.length) continue;

    await client.query(
      `INSERT INTO role_permissions (role_id, permission_id)
       SELECT $1, UNNEST($2::int[])
       ON CONFLICT DO NOTHING`,
      [roleId, ids]
    );
  }
}

async function seedDefaultCompany(client) {
  await client.query(
    `INSERT INTO company_settings (id, company_name, phone, address, currency, updated_at)
     VALUES ($1, $2, $3, $4, $5, NOW())
     ON CONFLICT (id) DO NOTHING`,
    [
      DEFAULT_COMPANY.id,
      DEFAULT_COMPANY.company_name,
      DEFAULT_COMPANY.phone,
      DEFAULT_COMPANY.address,
      DEFAULT_COMPANY.currency,
    ]
  );
}

async function seedCore() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await upsertCatalog(client);
    await seedDefaultCompany(client);
    await client.query('COMMIT');
    console.log('Seed completed successfully.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Seed error:', err);
    throw err;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  seedCore()
    .then(async () => {
      await pool.end();
      process.exit(0);
    })
    .catch(async () => {
      await pool.end();
      process.exit(1);
    });
}

module.exports = seedCore;