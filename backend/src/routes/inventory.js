const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const pool = require('../config/db');
const { authenticate, authorize, logAudit } = require('../middleware/auth');
const {
  formatDateOnly,
  parseExpiryDate,
  syncProductFromBatches,
  addPurchaseBatch,
  deductFromOldestBatches,
} = require('../utils/batches');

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
    cb(null, `prod-${Date.now()}-${crypto.randomInt(100000, 999999)}${ext}`);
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

const getUserId = (req) =>
  req.user?.id ?? req.user?.userId ?? req.user?.user_id ?? null;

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

const computeDaysToExpiry = (expiryStr) => {
  if (!expiryStr) return null;
  const parts = expiryStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [y, m, d] = parts;
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const expiryUtc = Date.UTC(y, m - 1, d);
  return Math.round((expiryUtc - todayUtc) / (1000 * 60 * 60 * 24));
};

const formatProductRow = (row, showCost = true) => {
  const base = showCost ? { ...row } : (({ cost_price, ...rest }) => rest)(row);
  return {
    ...base,
    expiry_date: row.expiry_date ? formatDateOnly(row.expiry_date) : null,
  };
};

const validateProductPricing = ({ sale_price, cost_price, discount_price, min_stock_alert }) => {
  const salePrice = Number(sale_price);
  if (
    sale_price === '' ||
    sale_price === null ||
    sale_price === undefined ||
    !Number.isFinite(salePrice) ||
    salePrice <= 0
  ) {
    return { error: 'سعر البيع يجب أن يكون رقماً أكبر من صفر' };
  }

  const costRaw =
    cost_price === '' || cost_price === null || cost_price === undefined ? 0 : Number(cost_price);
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

// --- جلب الأصناف (مع عدد التشغيلات النشطة وإخفاء سعر التكلفة عن غير مديري المخزون) ---
router.get('/products', authenticate, async (req, res) => {
  try {
    const { search = '', status = 'all' } = req.query;
    let statusFilter = '';
    if (status === 'active') statusFilter = 'AND p.is_active = TRUE';
    if (status === 'archived') statusFilter = 'AND p.is_active = FALSE';
    if (status === 'expiring') {
      statusFilter =
        "AND COALESCE(p.stock_qty, 0) > 0 AND p.expiry_date IS NOT NULL AND p.expiry_date <= CURRENT_DATE + INTERVAL '30 days'";
    }

    const result = await pool.query(
      `SELECT p.*,
              b.name AS brand_name,
              s.name AS supplier_name,
              COALESCE((
                SELECT COUNT(*)::int
                FROM product_batches pb
                WHERE pb.product_id = p.id AND pb.remaining_qty > 0
              ), 0) AS active_batches_count,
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
    res.json(result.rows.map((row) => formatProductRow(row, showCost)));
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

  const userId = getUserId(req);

  if (!name?.trim()) {
    return res.status(400).json({ message: 'اسم الصنف مطلوب' });
  }

  const pricing = validateProductPricing({ sale_price, cost_price, discount_price, min_stock_alert });
  if (pricing.error) {
    return res.status(400).json({ message: pricing.error });
  }

  let validExpiry = null;
  try {
    validExpiry = parseExpiryDate(expiry_date);
  } catch (err) {
    return res.status(err.status || 400).json({ message: err.message });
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
        validExpiry,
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
    await safeAudit(userId, 'CREATE_PRODUCT', `إضافة الصنف: ${name.trim()}`);
    res.status(201).json(formatProductRow(product, true));
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') return res.status(409).json({ message: 'الباركود مسجل لصنف آخر بالفعل' });
    console.error('CREATE PRODUCT ERROR:', err);
    res.status(err.status || 500).json({ message: err.message });
  } finally {
    client.release();
  }
});

// --- تعديل بيانات صنف (يحافظ على مزامنة expiry_date مع أقرب تشغيلة نشطة إن وجدت) ---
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

  const userId = getUserId(req);

  if (!name?.trim()) {
    return res.status(400).json({ message: 'اسم الصنف مطلوب' });
  }

  const pricing = validateProductPricing({ sale_price, cost_price, discount_price, min_stock_alert });
  if (pricing.error) {
    return res.status(400).json({ message: pricing.error });
  }

  let validExpiry = null;
  try {
    validExpiry = parseExpiryDate(expiry_date);
  } catch (err) {
    return res.status(err.status || 400).json({ message: err.message });
  }

  const cleanCategoryIds = parseCategoryIds(category_ids);
  const firstCategoryId = cleanCategoryIds.length > 0 ? cleanCategoryIds[0] : null;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const lockRes = await client.query('SELECT id FROM products WHERE id = $1 FOR UPDATE', [productId]);
    if (lockRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'الصنف غير موجود' });
    }

    // التحقق من وجود تشغيلات نشطة: إذا وجدت يظل expiry_date محسوباً تلقائياً من أقرب تشغيلة
    const activeBatchRes = await client.query(
      'SELECT COUNT(*)::int AS cnt FROM product_batches WHERE product_id = $1 AND remaining_qty > 0',
      [productId]
    );
    const hasActiveBatches = activeBatchRes.rows[0].cnt > 0;

    if (hasActiveBatches) {
      await client.query(
        `UPDATE products SET
           name = $1, barcode = $2, category_id = $3, brand_id = $4, supplier_id = $5,
           cost_price = $6, sale_price = $7, discount_price = $8, min_stock_alert = $9,
           unit = $10, description = $11, show_online = $12, image_url = $13
         WHERE id = $14`,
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
          productId,
        ]
      );
      await syncProductFromBatches(client, productId);
    } else {
      await client.query(
        `UPDATE products SET
           name = $1, barcode = $2, category_id = $3, brand_id = $4, supplier_id = $5,
           cost_price = $6, sale_price = $7, discount_price = $8, min_stock_alert = $9,
           unit = $10, description = $11, show_online = $12, image_url = $13, expiry_date = $14
         WHERE id = $15`,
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
          validExpiry,
          productId,
        ]
      );
    }

    await client.query('DELETE FROM product_categories WHERE product_id = $1', [productId]);
    for (const catId of cleanCategoryIds) {
      await client.query(
        'INSERT INTO product_categories (product_id, category_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [productId, catId]
      );
    }

    const updatedRes = await client.query('SELECT * FROM products WHERE id = $1', [productId]);

    await client.query('COMMIT');
    await safeAudit(userId, 'UPDATE_PRODUCT', `تعديل الصنف #${productId}: ${name.trim()}`);
    res.json(formatProductRow(updatedRes.rows[0], true));
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') return res.status(409).json({ message: 'الباركود مسجل لصنف آخر بالفعل' });
    console.error('UPDATE PRODUCT ERROR:', err);
    res.status(err.status || 500).json({ message: err.message });
  } finally {
    client.release();
  }
});

// --- تعطيل / تفعيل الصنف ---
router.patch('/products/:id/toggle-active', authenticate, authorize('inventory.manage'), async (req, res) => {
  const productId = Number(req.params.id);
  const userId = getUserId(req);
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
      userId,
      prod.is_active ? 'ACTIVATE_PRODUCT' : 'ARCHIVE_PRODUCT',
      `${prod.is_active ? 'تفعيل' : 'أرشفة'} الصنف: ${prod.name}`
    );
    res.json(prod);
  } catch (err) {
    console.error('TOGGLE PRODUCT ERROR:', err);
    res.status(500).json({ message: err.message });
  }
});

// --- التسوية المخزنية (مربوطة بالكامل بنظام التشغيلات product_batches) ---
router.post('/products/:id/adjust-stock', authenticate, authorize('inventory.manage'), async (req, res) => {
  const productId = Number(req.params.id);
  const userId = getUserId(req);
  if (!Number.isInteger(productId) || productId <= 0) {
    return res.status(400).json({ message: 'معرّف الصنف غير صالح' });
  }

  const { mode, quantity, reason, expiry_date, batch_id, batch_code } = req.body || {};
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

  if (!['add', 'subtract', 'set'].includes(mode)) {
    return res.status(400).json({ message: 'نوع التسوية غير صحيح' });
  }

  let targetBatchId = null;
  if (batch_id !== '' && batch_id !== null && batch_id !== undefined) {
    targetBatchId = Number(batch_id);
    if (!Number.isInteger(targetBatchId) || targetBatchId <= 0) {
      return res.status(400).json({ message: 'معرّف التشغيلة (batch_id) غير صالح' });
    }
  }

  let validExpiry = null;
  try {
    if (mode === 'add' || mode === 'set') {
      validExpiry = parseExpiryDate(expiry_date);
    }
  } catch (err) {
    return res.status(err.status || 400).json({ message: err.message });
  }

  const cleanReason = String(reason || '').trim();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const prodRes = await client.query(
      'SELECT id, name, stock_qty, cost_price FROM products WHERE id = $1 FOR UPDATE',
      [productId]
    );
    if (prodRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'الصنف غير موجود' });
    }
    const prod = prodRes.rows[0];

    // قفل التشغيلات النشطة وحساب الرصيد الفعلي المعتمد على التشغيلات
    const batchesRes = await client.query(
      `SELECT id, remaining_qty
       FROM product_batches
       WHERE product_id = $1 AND remaining_qty > 0
       FOR UPDATE`,
      [productId]
    );
    const currentBatchStock = Number(
      batchesRes.rows.reduce((sum, b) => sum + Number(b.remaining_qty || 0), 0).toFixed(3)
    );

    let changeQty = 0;
    let movementNotes = cleanReason || 'تسوية مخزنية يدوية';
    let createdBatch = null;
    let deductedAllocations = [];

    if (mode === 'add') {
      changeQty = Number(qty.toFixed(3));
      createdBatch = await addPurchaseBatch(client, {
        productId,
        expiryDate: validExpiry,
        quantity: changeQty,
        unitCost: Number(prod.cost_price || 0),
        batchCode: batch_code || '',
        notes: cleanReason || 'تسوية مخزنية يدوية (إضافة)',
      });
      const expNote = validExpiry ? ` / صلاحية: ${validExpiry}` : '';
      movementNotes = `${cleanReason || 'تسوية مخزنية يدوية (إضافة)'} | تشغيلة #${createdBatch.id}${expNote}`;
    } else if (mode === 'subtract') {
      changeQty = Number((-qty).toFixed(3));
      const { allocations } = await deductFromOldestBatches(client, productId, qty, targetBatchId);
      deductedAllocations = allocations;
      const batchNote = allocations
        .map((a) => {
          const expStr = formatDateOnly(a.expiry_date);
          return `تشغيلة #${a.batch_id} (×${a.quantity}${expStr ? ` / صلاحية: ${expStr}` : ''})`;
        })
        .join('، ');
      movementNotes = `${cleanReason || 'تسوية مخزنية يدوية (خصم)'} | ${batchNote}`;
    } else {
      // mode === 'set'
      const targetQty = Number(qty.toFixed(3));
      changeQty = Number((targetQty - currentBatchStock).toFixed(3));

      if (changeQty === 0) {
        await syncProductFromBatches(client, productId);
        const syncedRes = await client.query(
          'SELECT stock_qty, expiry_date FROM products WHERE id = $1',
          [productId]
        );
        await client.query('COMMIT');
        return res.json({
          message: 'الرصيد الحالي مطابق بالفعل للكمية المدخلة',
          stock_qty: Number(syncedRes.rows[0].stock_qty || 0),
          expiry_date: syncedRes.rows[0].expiry_date
            ? formatDateOnly(syncedRes.rows[0].expiry_date)
            : null,
        });
      }

      if (changeQty > 0) {
        createdBatch = await addPurchaseBatch(client, {
          productId,
          expiryDate: validExpiry,
          quantity: changeQty,
          unitCost: Number(prod.cost_price || 0),
          batchCode: batch_code || '',
          notes: cleanReason || 'تسوية مخزنية (جرد بالزيادة)',
        });
        const expNote = validExpiry ? ` / صلاحية: ${validExpiry}` : '';
        movementNotes = `${cleanReason || 'تسوية مخزنية (جرد بالزيادة)'} | تشغيلة #${createdBatch.id}${expNote}`;
      } else {
        const { allocations } = await deductFromOldestBatches(
          client,
          productId,
          Math.abs(changeQty),
          null
        );
        deductedAllocations = allocations;
        const batchNote = allocations
          .map((a) => {
            const expStr = formatDateOnly(a.expiry_date);
            return `تشغيلة #${a.batch_id} (×${a.quantity}${expStr ? ` / صلاحية: ${expStr}` : ''})`;
          })
          .join('، ');
        movementNotes = `${cleanReason || 'تسوية مخزنية (جرد بالعجز)'} | ${batchNote}`;
      }
    }

    await client.query(
      `INSERT INTO stock_movements (product_id, change_qty, movement_type, notes, user_id)
       VALUES ($1, $2, 'ADJUSTMENT', $3, $4)`,
      [productId, changeQty, movementNotes, userId]
    );

    const syncedRes = await client.query(
      'SELECT stock_qty, expiry_date FROM products WHERE id = $1',
      [productId]
    );
    const newStock = Number(syncedRes.rows[0].stock_qty || 0);
    const newExpiry = syncedRes.rows[0].expiry_date
      ? formatDateOnly(syncedRes.rows[0].expiry_date)
      : null;

    await client.query('COMMIT');
    await safeAudit(
      userId,
      'STOCK_ADJUSTMENT',
      `تسوية ${prod.name}: (${changeQty > 0 ? '+' : ''}${changeQty}) -> ${newStock}`
    );

    res.json({
      message: 'تم تنفيذ التسوية المخزنية وتحديث التشغيلات بنجاح',
      stock_qty: newStock,
      expiry_date: newExpiry,
      created_batch: createdBatch
        ? {
            id: createdBatch.id,
            expiry_date: createdBatch.expiry_date
              ? formatDateOnly(createdBatch.expiry_date)
              : null,
            remaining_qty: Number(createdBatch.remaining_qty),
          }
        : null,
      deducted_batches: deductedAllocations.map((a) => ({
        batch_id: a.batch_id,
        expiry_date: a.expiry_date ? formatDateOnly(a.expiry_date) : null,
        quantity: Number(a.quantity),
      })),
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('ADJUST STOCK ERROR:', err);
    res.status(err.status || 500).json({ message: err.message });
  } finally {
    client.release();
  }
});

// --- عرض تشغيلات الصنف وتواريخ الصلاحية بترتيب الصرف التلقائي (FEFO -> FIFO) ---
router.get('/products/:id/batches', authenticate, authorize('inventory.manage'), async (req, res) => {
  const productId = Number(req.params.id);
  if (!Number.isInteger(productId) || productId <= 0) {
    return res.status(400).json({ message: 'معرّف الصنف غير صالح' });
  }

  try {
    const result = await pool.query(
      `SELECT pb.*,
              s.name AS supplier_name,
              pi.invoice_number AS purchase_invoice_number
       FROM product_batches pb
       LEFT JOIN suppliers s ON pb.supplier_id = s.id
       LEFT JOIN purchase_invoices pi ON pb.purchase_invoice_id = pi.id
       WHERE pb.product_id = $1
       ORDER BY (pb.remaining_qty > 0) DESC, pb.expiry_date ASC NULLS LAST, pb.received_at ASC, pb.id ASC`,
      [productId]
    );

    let markedNext = false;
    const batches = result.rows.map((b) => {
      const remaining = Number(b.remaining_qty || 0);
      const expiryStr = b.expiry_date ? formatDateOnly(b.expiry_date) : null;
      const daysToExpiry = computeDaysToExpiry(expiryStr);
      const isNext = remaining > 0 && !markedNext;
      if (isNext) markedNext = true;

      return {
        ...b,
        expiry_date: expiryStr,
        received_qty: Number(b.received_qty || 0),
        remaining_qty: remaining,
        unit_cost: Number(b.unit_cost || 0),
        days_to_expiry: daysToExpiry,
        is_expired: daysToExpiry !== null && daysToExpiry < 0,
        is_next_to_sell: isNext,
      };
    });

    res.json(batches);
  } catch (err) {
    console.error('GET PRODUCT BATCHES ERROR:', err);
    res.status(500).json({ message: err.message });
  }
});

// --- تعديل تاريخ الصلاحية أو رقم التشغيلة أو ملاحظات دفعة محددة وإعادة المزامنة ---
router.patch('/products/:id/batches/:batchId', authenticate, authorize('inventory.manage'), async (req, res) => {
  const productId = Number(req.params.id);
  const batchId = Number(req.params.batchId);
  const userId = getUserId(req);

  if (!Number.isInteger(productId) || productId <= 0 || !Number.isInteger(batchId) || batchId <= 0) {
    return res.status(400).json({ message: 'معرّف الصنف أو التشغيلة غير صالح' });
  }

  const body = req.body || {};
  const hasExpiry = Object.prototype.hasOwnProperty.call(body, 'expiry_date');
  const hasCode = Object.prototype.hasOwnProperty.call(body, 'batch_code');
  const hasNotes = Object.prototype.hasOwnProperty.call(body, 'notes');

  if (!hasExpiry && !hasCode && !hasNotes) {
    return res.status(400).json({ message: 'لا توجد بيانات لتحديثها' });
  }

  let parsedExpiry = null;
  try {
    if (hasExpiry) parsedExpiry = parseExpiryDate(body.expiry_date);
  } catch (err) {
    return res.status(err.status || 400).json({ message: err.message });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const prodCheck = await client.query('SELECT id, name FROM products WHERE id = $1 FOR UPDATE', [productId]);
    if (prodCheck.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'الصنف غير موجود' });
    }

    const batchRes = await client.query(
      'SELECT * FROM product_batches WHERE id = $1 AND product_id = $2 FOR UPDATE',
      [batchId, productId]
    );
    if (batchRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'التشغيلة غير موجودة لهذا الصنف' });
    }
    const existing = batchRes.rows[0];

    const nextExpiry = hasExpiry ? parsedExpiry : existing.expiry_date;
    const nextCode = hasCode ? String(body.batch_code || '').trim() : existing.batch_code;
    const nextNotes = hasNotes ? String(body.notes || '').trim() : existing.notes;

    const updatedBatchRes = await client.query(
      `UPDATE product_batches
       SET expiry_date = $1, batch_code = $2, notes = $3
       WHERE id = $4 AND product_id = $5
       RETURNING *`,
      [nextExpiry, nextCode, nextNotes, batchId, productId]
    );

    await syncProductFromBatches(client, productId);
    const syncedProdRes = await client.query(
      'SELECT stock_qty, expiry_date FROM products WHERE id = $1',
      [productId]
    );

    await client.query('COMMIT');
    await safeAudit(
      userId,
      'UPDATE_BATCH',
      `تعديل تشغيلة #${batchId} للصنف ${prodCheck.rows[0].name}${hasExpiry ? ` -> صلاحية: ${parsedExpiry || 'بدون'}` : ''}`
    );

    const ub = updatedBatchRes.rows[0];
    res.json({
      message: 'تم تحديث بيانات التشغيلة ومزامنة الصنف بنجاح',
      batch: {
        ...ub,
        expiry_date: ub.expiry_date ? formatDateOnly(ub.expiry_date) : null,
        received_qty: Number(ub.received_qty || 0),
        remaining_qty: Number(ub.remaining_qty || 0),
        unit_cost: Number(ub.unit_cost || 0),
      },
      product_stock_qty: Number(syncedProdRes.rows[0].stock_qty || 0),
      product_expiry_date: syncedProdRes.rows[0].expiry_date
        ? formatDateOnly(syncedProdRes.rows[0].expiry_date)
        : null,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('UPDATE BATCH ERROR:', err);
    res.status(err.status || 500).json({ message: err.message });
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
    console.error('GET PRODUCT MOVEMENTS ERROR:', err);
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
