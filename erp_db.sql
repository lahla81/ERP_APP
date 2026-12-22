BEGIN;

INSERT INTO permissions (code, description)
VALUES
  ('treasury.manage', 'إدارة الخزينة وسندات الصرف والقبض'),
  ('treasury.edit_datetime', 'تعديل تاريخ ووقت سندات الصرف والقبض')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE LOWER(COALESCE(r.name, '')) IN ('admin', 'super_admin')
  AND p.code IN ('treasury.manage', 'treasury.edit_datetime')
ON CONFLICT DO NOTHING;

COMMIT;