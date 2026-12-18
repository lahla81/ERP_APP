const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const pool = require('../config/db');
const { authenticate, authorize, logAudit } = require('../middleware/auth');

const router = express.Router();

const uploadDir = path.join(__dirname, '../../uploads/products');
fs.mkdirSync(uploadDir, { recursive: true });

// السماح برفع صور فقط مع امتدادات آمنة مرتبطة بنوع MIME
const ALLOWED_MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = ALLOWED_MIME_TO_EXT[file.mimetype] || '.jpg';
    cb(null, `prod-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`);
  },
});

const fileFilter = (req, file, cb) => {
  if (!ALLOWED_MIME_TO_EXT[file.mimetype]) {
    const err = new Error('نوع الملف غير مدعوم — يُسمح برفع الصور فقط (JPG, PNG, WEBP, GIF)');
    err.status = 400;
    return cb(err, false);
  }
  cb(null, true);
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 5 * 1024 * 1024 },
});

const safeAudit = async (userId, action, details) => {
  if (typeof logAudit !== 'function' || !userId) return;
  try {
    await logAudit(userId, action, details);
  } catch (err) {
    console.error('AUDIT LOG ERROR:', err.message);
  }
};

const canManageInventory = (req) => {
  const role = String(req.user?.role ?? req.user?.role_name ?? '').toLowerCase();
  const permissions = Array.isArray(req.user?.permissions) ? req.user.permissions : [];
  return (
    role === 'admin' ||
    role === 'super_admin' ||
    req.user?.is_admin === true ||
    permissions.includes('inventory.manage')
  );
};

const parseCategoryIds = (raw) => {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))];
};

const validateProductPricing = ({ sale_price, cost_price, discount_price, min_stock_alert }) => {
  const salePrice = Number(sale_price);
  if (sale_price === '' || sale_price === null || sale_price === undefined || !Number.isFinite(salePrice) || salePrice <= 0) {
    return { error: 'سعر البيع يجب أن يكون رقماً أكبر من صفر' };
  }

  const costRaw = cost_price === '' || cost_price === null || cost_price === undefined ? 0 : Number(cost_price);
  if (!Number.isFinite(costRaw) || costRaw < 0) {
    return { error: 'سعر التكلفة غير صالح (يجب أن يكون صفراً أو أكثر)' };
  }

  let discountVal = null;
  if (discount_price !== '' && discount_price !== null && discount_price !== undefined) {
    const parsedDisc = Number(discount_price);
    if (!Number.isFinite(parsedDisc) || parsedDisc <= 0 || parsedDisc >= salePrice) {
      return { error: 'سعر العرض/الخصم يجب أن يكون أكبر من صفر وأقل من سعر البيع الأساسي' };
    }
    discountVal = Number(parsedDisc.toFixed(2));
  }

  let minAlert = 5;
  if (min_stock_alert !== '' && min_stock_alert !== null && min_stock_alert !== undefined) {
    const parsedAlert = Number(min_stock_alert);
    if (!Number.isFinite(parsedAlert) || parsedAlert < 0) {
      return { error: 'حد التنبيه الأدنى غير صالح' };
    }
    minAlert = parsedAlert;
  }

  return {
    salePrice: Number(salePrice.toFixed(2)),
    costPrice: Number(costRaw.toFixed(2)),
    discountVal,
    minAlert,
  };
};

// --- رفع صورة صنف ---
router.post('/upload', authenticate, authorize('inventory.manage'), upload.single('image'), (req, res) => {
  if (!req.file) return res.status(400).json({ message: 'لم يتم اختيار صورة' });
  res.json({ image_url: `/uploads/products/${req.file.filename}` });
});

// --- التصنيفات ---
router.get('/categories', authenticate, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM categories ORDER BY id ASC');
    res.json(result.rows);
  } catch (err) {
    console.error('GET CATEGORIES ERROR:', err);
    res.status(500).json({ message: 'خطأ في جلب التصنيفات', error: err.message });
  }
});

router.post('/categories', authenticate, authorize('inventory.manage'), async (req, res) => {
  const { name } = req.body || {};
  if (!name?.trim()) return res.status(400).json({ message: 'اسم التصنيف مطلوب' });
  try {
    const result = await pool.query('INSERT INTO categories (name) VALUES ($1) RETURNING *', [name.trim()]);
    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ message: 'التصنيف موجود بالفعل' });
    res.status(500).json({ message: err.message });
  }
});

// --- الماركات ---
router.get('/brands', authenticate, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM brands ORDER BY id ASC');
    res.json(result.rows);
  } catch (err) {
    console.error('GET BRANDS ERROR:', err);
    res.status(500).json({ message: 'خطأ في جلب الماركات', error: err.message });
  }
});

router.post('/brands', authenticate, authorize('inventory.manage'), async (req, res) => {
  const { name } = req.body || {};
  if (!name?.trim()) return res.status(400).json({ message: 'اسم الماركة مطلوب' });
  try {
    const result = await pool.query('INSERT INTO brands (name) VALUES ($1) RETURNING *', [name.trim()]);
    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ message: 'الماركة موجودة بالفعل' });
    res.status(500).json({ message: err.message });
  }
});

// --- جلب الأصناف (مع إخفاء سعر التكلفة عن غير مديري المخزون) ---
router.get('/products', authenticate, async (req, res) => {
  try {
    const { search = '', status = 'all' } = req.query;
    let statusFilter = '';
    if (status === 'active') statusFilter = 'AND p.is_active = TRUE';
    if (status === 'archived') statusFilter = 'AND p.is_active = FALSE';
    if (status === 'expiring') {
      statusFilter = "AND p.expiry_date IS NOT NULL AND p.expiry_date <= CURRENT_DATE + INTERVAL '30 days'";
    }

    const result = await pool.query(
      `SELECT p.*,
              b.name AS brand_name,
              s.name AS supplier_name,
              COALESCE(
                JSON_AGG(DISTINCT jsonb_build_object('id', c.id, 'name', c.name))
                FILTER (WHERE c.id IS NOT NULL),
                '[]'
              ) AS categories
       FROM products p
       LEFT JOIN product_categories pc ON p.id = pc.product_id
       LEFT JOIN categories c ON pc.category_id = c.id
       LEFT JOIN brands b ON p.brand_id = b.id
       LEFT JOIN suppliers s ON p.supplier_id = s.id
       WHERE (p.name ILIKE $1 OR COALESCE(p.barcode, '') ILIKE $1)
       ${statusFilter}
       GROUP BY p.id, b.name, s.name
       ORDER BY p.id DESC`,
      [`%${String(search).trim()}%`]
    );

    const showCost = canManageInventory(req);
    const rows = showCost
      ? result.rows
      : result.rows.map(({ cost_price, ...rest }) => rest);

    res.json(rows);
  } catch (err) {
    console.error('GET PRODUCTS ERROR:', err);
    res.status(500).json({ message: 'خطأ في جلب الأصناف', error: err.message });
  }
});

// --- إضافة صنف جديد ---
router.post('/products', authenticate, authorize('inventory.manage'), async (req, res) => {
  const {
    name, barcode, category_ids = [], brand_id, supplier_id,
    cost_price, sale_price, discount_price, min_stock_alert,
    unit, description, show_online, image_url, expiry_date,
  } = req.body || {};

  if (!name?.trim()) {
    return res.status(400).json({ message: 'اسم الصنف مطلوب' });
  }

  const pricing = validateProductPricing({ sale_price, cost_price, discount_price, min_stock_alert });
  if (pricing.error) {
    return res.status(400).json({ message: pricing.error });
  }

  const cleanCategoryIds = parseCategoryIds(category_ids);
  const firstCategoryId = cleanCategoryIds.length > 0 ? cleanCategoryIds[0] : null;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const result = await client.query(
      `INSERT INTO products (
         name, barcode, category_id, brand_id, supplier_id,
         cost_price, sale_price, discount_price, min_stock_alert,
         unit, description, show_online, image_url, expiry_date
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       RETURNING *`,
      [
        name.trim(),
        barcode?.trim() || null,
        firstCategoryId,
        brand_id ? Number(brand_id) : null,
        supplier_id ? Number(supplier_id) : null,
        pricing.costPrice,
        pricing.salePrice,
        pricing.discountVal,
        pricing.minAlert,
        unit || 'قطعة',
        description || '',
        show_online !== false,
        image_url || null,
        expiry_date || null,
      ]
    );

    const product = result.rows[0];
    for (const catId of cleanCategoryIds) {
      await client.query(
        'INSERT INTO product_categories (product_id, category_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [product.id, catId]
      );
    }

    await client.query('COMMIT');
    await safeAudit(req.user.id, 'CREATE_PRODUCT', `إضافة الصنف: ${name.trim()}`);
    res.status(201).json(product);
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') return res.status(409).json({ message: 'الباركود مسجل لصنف آخر بالفعل' });
    res.status(500).json({ message: err.message });
  } finally {
    client.release();
  }
});

// --- تعديل بيانات صنف ---
router.put('/products/:id', authenticate, authorize('inventory.manage'), async (req, res) => {
  const productId = Number(req.params.id);
  if (!Number.isInteger(productId) || productId <= 0) {
    return res.status(400).json({ message: 'معرّف الصنف غير صالح' });
  }

  const {
    name, barcode, category_ids = [], brand_id, supplier_id,
    cost_price, sale_price, discount_price, min_stock_alert,
    unit, description, show_online, image_url, expiry_date,
  } = req.body || {};

  if (!name?.trim()) {
    return res.status(400).json({ message: 'اسم الصنف مطلوب' });
  }

  const pricing = validateProductPricing({ sale_price, cost_price, discount_price, min_stock_alert });
  if (pricing.error) {
    return res.status(400).json({ message: pricing.error });
  }

  const cleanCategoryIds = parseCategoryIds(category_ids);
  const firstCategoryId = cleanCategoryIds.length > 0 ? cleanCategoryIds[0] : null;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const result = await client.query(
      `UPDATE products SET
         name = $1, barcode = $2, category_id = $3, brand_id = $4, supplier_id = $5,
         cost_price = $6, sale_price = $7, discount_price = $8, min_stock_alert = $9,
         unit = $10, description = $11, show_online = $12, image_url = $13, expiry_date = $14
       WHERE id = $15
       RETURNING *`,
      [
        name.trim(),
        barcode?.trim() || null,
        firstCategoryId,
        brand_id ? Number(brand_id) : null,
        supplier_id ? Number(supplier_id) : null,
        pricing.costPrice,
        pricing.salePrice,
        pricing.discountVal,
        pricing.minAlert,
        unit || 'قطعة',
        description || '',
        show_online !== false,
        image_url || null,
        expiry_date || null,
        productId,
      ]
    );

    if (result.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'الصنف غير موجود' });
    }

    await client.query('DELETE FROM product_categories WHERE product_id = $1', [productId]);
    for (const catId of cleanCategoryIds) {
      await client.query(
        'INSERT INTO product_categories (product_id, category_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [productId, catId]
      );
    }

    await client.query('COMMIT');
    await safeAudit(req.user.id, 'UPDATE_PRODUCT', `تعديل الصنف #${productId}: ${name.trim()}`);
    res.json(result.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') return res.status(409).json({ message: 'الباركود مسجل لصنف آخر بالفعل' });
    res.status(500).json({ message: err.message });
  } finally {
    client.release();
  }
});

// --- تعطيل / تفعيل الصنف ---
router.patch('/products/:id/toggle-active', authenticate, authorize('inventory.manage'), async (req, res) => {
  const productId = Number(req.params.id);
  if (!Number.isInteger(productId) || productId <= 0) {
    return res.status(400).json({ message: 'معرّف الصنف غير صالح' });
  }

  try {
    const result = await pool.query(
      'UPDATE products SET is_active = NOT is_active WHERE id = $1 RETURNING id, name, is_active',
      [productId]
    );
    if (result.rows.length === 0) return res.status(404).json({ message: 'الصنف غير موجود' });

    const prod = result.rows[0];
    await safeAudit(
      req.user.id,
      prod.is_active ? 'ACTIVATE_PRODUCT' : 'ARCHIVE_PRODUCT',
      `${prod.is_active ? 'تفعيل' : 'أرشفة'} الصنف: ${prod.name}`
    );
    res.json(prod);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// --- التسوية المخزنية ---
router.post('/products/:id/adjust-stock', authenticate, authorize('inventory.manage'), async (req, res) => {
  const productId = Number(req.params.id);
  if (!Number.isInteger(productId) || productId <= 0) {
    return res.status(400).json({ message: 'معرّف الصنف غير صالح' });
  }

  const { mode, quantity, reason } = req.body || {};
  if (quantity === '' || quantity === null || quantity === undefined) {
    return res.status(400).json({ message: 'يرجى إدخال الكمية المطلوبة للتسوية' });
  }

  const qty = Number(quantity);
  if (!Number.isFinite(qty) || qty < 0) {
    return res.status(400).json({ message: 'يرجى إدخال كمية رقمية صحيحة (0 أو أكثر)' });
  }

  if ((mode === 'add' || mode === 'subtract') && qty === 0) {
    return res.status(400).json({ message: 'الكمية يجب أن تكون أكبر من صفر في الإضافة أو الخصم' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const prodRes = await client.query(
      'SELECT id, name, stock_qty FROM products WHERE id = $1 FOR UPDATE',
      [productId]
    );
    if (prodRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'الصنف غير موجود' });
    }

    const currentStock = Number(prodRes.rows[0].stock_qty || 0);
    let newStock = currentStock;
    let changeQty = 0;

    if (mode === 'add') {
      changeQty = qty;
      newStock = Number((currentStock + qty).toFixed(3));
    } else if (mode === 'subtract') {
      changeQty = -qty;
      newStock = Number((currentStock - qty).toFixed(3));
      if (newStock < 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          message: `لا يمكن خصم (${qty}) لأن الرصيد الحالي هو (${currentStock}) فقط`,
        });
      }
    } else if (mode === 'set') {
      newStock = Number(qty.toFixed(3));
      changeQty = Number((qty - currentStock).toFixed(3));
    } else {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'نوع التسوية غير صحيح' });
    }

    if (changeQty === 0) {
      await client.query('ROLLBACK');
      return res.json({ message: 'الرصيد الحالي مطابق بالفعل للكمية المدخلة', stock_qty: currentStock });
    }

    await client.query('UPDATE products SET stock_qty = $1 WHERE id = $2', [newStock, productId]);
    await client.query(
      `INSERT INTO stock_movements (product_id, change_qty, movement_type, notes, user_id)
       VALUES ($1, $2, 'ADJUSTMENT', $3, $4)`,
      [productId, changeQty, reason?.trim() || 'تسوية مخزنية يدوية', req.user.id]
    );

    await client.query('COMMIT');
    await safeAudit(
      req.user.id,
      'STOCK_ADJUSTMENT',
      `تسوية ${prodRes.rows[0].name}: (${changeQty > 0 ? '+' : ''}${changeQty}) -> ${newStock}`
    );
    res.json({ message: 'تم تنفيذ التسوية المخزنية بنجاح', stock_qty: newStock });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ message: err.message });
  } finally {
    client.release();
  }
});

// --- كارت الصنف (سجل حركات المخزون) ---
router.get('/products/:id/movements', authenticate, authorize('inventory.manage'), async (req, res) => {
  const productId = Number(req.params.id);
  if (!Number.isInteger(productId) || productId <= 0) {
    return res.status(400).json({ message: 'معرّف الصنف غير صالح' });
  }

  try {
    const result = await pool.query(
      `SELECT sm.*, u.full_name AS user_name
       FROM stock_movements sm
       LEFT JOIN users u ON sm.user_id = u.id
       WHERE sm.product_id = $1
       ORDER BY sm.created_at DESC, sm.id DESC
       LIMIT 100`,
      [productId]
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
