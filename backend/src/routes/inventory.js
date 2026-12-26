const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const pool = require('../config/db');
const { authenticate, authorizeAny, logAudit } = require('../middleware/auth');
const { createSafeAudit, getUserId, hasPermission } = require('../utils/routeHelpers');
const {
  formatDateOnly,
  parseExpiryDate,
  syncProductFromBatches,
  addPurchaseBatch,
  deductFromOldestBatches,
} = require('../utils/batches');
const { sendCsv, parseCsvRows } = require('../utils/csv');
const { calcWeightedAvgOnBuy } = require('../utils/costing');

const router = express.Router();
const uploadDir = path.join(__dirname, '../../uploads/products');
fs.mkdirSync(uploadDir, { recursive: true });

const MIME_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const upload = multer({
  storage: multer.diskStorage({
    destination: (_, __, cb) => cb(null, uploadDir),
    filename: (_, file, cb) =>
      cb(null, `prod-${Date.now()}-${crypto.randomInt(1e5, 9e6)}${MIME_EXT[file.mimetype] || '.jpg'}`),
  }),
  fileFilter: (_, file, cb) =>
    cb(
      MIME_EXT[file.mimetype] ? null : Object.assign(new Error('صور فقط'), { status: 400 }),
      Boolean(MIME_EXT[file.mimetype])
    ),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const uid = getUserId;
const audit = createSafeAudit(logAudit, 'INVENTORY_AUDIT');
const isMgr = (req) => hasPermission(req, 'inventory.manage');

const catIds = (raw) =>
  Array.isArray(raw) ? [...new Set(raw.map(Number).filter((n) => Number.isInteger(n) && n > 0))] : [];

const fmtRow = (r, showCost) => ({
  ...(showCost ? r : (({ cost_price, ...rest }) => rest)(r)),
  expiry_date: r.expiry_date ? formatDateOnly(r.expiry_date) : null,
});

const queryProducts = async ({
  search = '',
  filter_type = 'all',
  filter_value = '',
  hide_zero = 'false',
}) => {
  const params = [`%${String(search).trim()}%`];
  const where = ["(p.name ILIKE $1 OR COALESCE(p.barcode, '') ILIKE $1)"];

  if (filter_type === 'category' && filter_value) {
    params.push(+filter_value);
    where.push(`EXISTS (SELECT 1 FROM product_categories pc2 WHERE pc2.product_id=p.id AND pc2.category_id=$${params.length})`);
  }
  if (filter_type === 'supplier' && filter_value) {
    params.push(+filter_value);
    where.push(`p.supplier_id=$${params.length}`);
  }
  if (filter_type === 'brand' && filter_value) {
    params.push(+filter_value);
    where.push(`p.brand_id=$${params.length}`);
  }
  if (filter_type === 'inactive') {
    where.push("COALESCE(mv.last_at, p.created_at) < NOW() - INTERVAL '3 months'");
  }
  if (String(hide_zero) === 'true') where.push('COALESCE(p.stock_qty,0) > 0');

  const { rows } = await pool.query(
    `SELECT p.*, b.name AS brand_name, s.name AS supplier_name, mv.last_at AS last_activity_at,
      (COALESCE(mv.last_at, p.created_at) < NOW() - INTERVAL '3 months') AS is_inactive,
      COALESCE((SELECT COUNT(*)::int FROM product_batches pb WHERE pb.product_id=p.id AND pb.remaining_qty>0), 0) AS active_batches_count,
      COALESCE(JSON_AGG(DISTINCT jsonb_build_object('id',c.id,'name',c.name)) FILTER (WHERE c.id IS NOT NULL), '[]') AS categories
     FROM products p
     LEFT JOIN product_categories pc ON p.id=pc.product_id
     LEFT JOIN categories c ON pc.category_id=c.id
     LEFT JOIN brands b ON p.brand_id=b.id
     LEFT JOIN suppliers s ON p.supplier_id=s.id
     LEFT JOIN (SELECT product_id, MAX(created_at) AS last_at FROM stock_movements GROUP BY product_id) mv ON mv.product_id=p.id
     WHERE ${where.join(' AND ')}
     GROUP BY p.id, b.name, s.name, mv.last_at
     ORDER BY p.id DESC`,
    params
  );
  return rows;
};

router.post('/upload', authenticate, authorizeAny(['inventory.manage', 'purchases.create']), upload.single('image'), (req, res) =>
  req.file
    ? res.json({ image_url: `/uploads/products/${req.file.filename}` })
    : res.status(400).json({ message: 'لم يتم اختيار صورة' })
);

for (const [pathName, table, label] of [
  ['categories', 'categories', 'التصنيف'],
  ['brands', 'brands', 'الماركة'],
]) {
  router.get(`/${pathName}`, authenticate, async (_, res) => {
    try {
      res.json((await pool.query(`SELECT * FROM ${table} ORDER BY id ASC`)).rows);
    } catch (e) {
      res.status(500).json({ message: e.message });
    }
  });
  router.post(`/${pathName}`, authenticate, authorizeAny(['inventory.manage', 'purchases.create']), async (req, res) => {
    const name = req.body?.name?.trim();
    if (!name) return res.status(400).json({ message: `اسم ${label} مطلوب` });
    try {
      res.status(201).json((await pool.query(`INSERT INTO ${table} (name) VALUES ($1) RETURNING *`, [name])).rows[0]);
    } catch (e) {
      res.status(e.code === '23505' ? 409 : 500).json({ message: e.code === '23505' ? `${label} موجود بالفعل` : e.message });
    }
  });
}

router.get('/products/export', authenticate, authorizeAny(['inventory.manage', 'purchases.create']), async (req, res) => {
  try {
    const rows = await queryProducts(req.query);
    sendCsv(
      res,
      'products.csv',
      ['id','name','barcode','category','brand','supplier','unit','cost_price','sale_price','discount_price','stock_qty','min_stock_alert','expiry_date','is_active','is_inactive'],
      rows.map((r) => [
        r.id, r.name, r.barcode || '', (r.categories || []).map((c) => c.name).join(' / '),
        r.brand_name || '', r.supplier_name || '', r.unit || 'قطعة',
        +(r.cost_price || 0), +(r.sale_price || 0), r.discount_price ?? '',
        +(r.stock_qty || 0), +(r.min_stock_alert ?? 5),
        r.expiry_date ? formatDateOnly(r.expiry_date) : '', !!r.is_active, !!r.is_inactive,
      ])
    );
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.post('/products/import', authenticate, authorizeAny(['inventory.manage', 'purchases.create']), async (req, res) => {
  const userId = uid(req);
  const dryRun = req.body?.dry_run === true;
  let rawRows = Array.isArray(req.body?.rows) ? req.body.rows : [];

  if (!rawRows.length && typeof req.body?.csv_text === 'string') {
    const parsed = parseCsvRows(req.body.csv_text);
    if (parsed.length < 2) return res.status(400).json({ message: 'الملف فارغ' });
    const h = parsed[0].map((x) => x.toLowerCase());
    rawRows = parsed.slice(1).map((cells, i) =>
      Object.fromEntries([['_row', i + 2], ...h.map((k, j) => [k, cells[j] ?? ''])])
    );
  }
  if (!rawRows.length) return res.status(400).json({ message: 'لا توجد صفوف للاستيراد' });

  const [prods, cats, brands, sups] = await Promise.all([
    pool.query('SELECT id, name, barcode FROM products'),
    pool.query('SELECT id, name FROM categories'),
    pool.query('SELECT id, name FROM brands'),
    pool.query('SELECT id, name FROM suppliers'),
  ]);
  const byBc = new Map(prods.rows.filter((p) => p.barcode).map((p) => [p.barcode.trim().toLowerCase(), p]));
  const byNm = new Map(prods.rows.map((p) => [p.name.trim().toLowerCase(), p]));
  const catMap = new Map(cats.rows.map((c) => [c.name.trim().toLowerCase(), c.id]));
  const brandMap = new Map(brands.rows.map((b) => [b.name.trim().toLowerCase(), b.id]));
  const supMap = new Map(sups.rows.map((s) => [s.name.trim().toLowerCase(), s.id]));

  const preview = [], errors = [];
  rawRows.forEach((r, i) => {
    const row = r._row ?? i + 2;
    const name = String(r.name ?? r['الاسم'] ?? r['اسم الصنف'] ?? '').trim();
    const barcode = String(r.barcode ?? r['الباركود'] ?? '').trim();
    const sale = Number(r.sale_price ?? r['سعر البيع'] ?? 0);
    const rawCost = r.cost_price ?? r['سعر التكلفة'] ?? 0;
    const rawQty = r.stock_qty ?? r['الكمية'] ?? 0;
    const cost = Number(rawCost === '' ? 0 : rawCost);
    const qty = Number(rawQty === '' ? 0 : rawQty);

    if (!name) return errors.push({ row, reason: 'اسم الصنف مطلوب' });
    if (!Number.isFinite(sale) || sale <= 0) return errors.push({ row, name, reason: 'سعر البيع غير صالح' });
    if (!Number.isFinite(cost) || cost < 0 || !Number.isFinite(qty) || qty < 0) {
      return errors.push({ row, name, reason: 'تكلفة أو كمية غير صالحة' });
    }

    const match = (barcode && byBc.get(barcode.toLowerCase())) || byNm.get(name.toLowerCase()) || null;
    preview.push({
      row, id: match?.id || null, action: match ? 'update' : 'insert', name, barcode: barcode || null,
      category_name: String(r.category ?? r['التصنيف'] ?? '').trim(),
      brand_name: String(r.brand ?? r['الماركة'] ?? '').trim(),
      supplier_name: String(r.supplier ?? r['المورد'] ?? '').trim(),
      unit: String(r.unit ?? 'قطعة').trim() || 'قطعة',
      cost_price: +cost.toFixed(4), sale_price: +sale.toFixed(2), quantity: +qty.toFixed(3),
      min_stock_alert: Number.isFinite(+r.min_stock_alert) ? +r.min_stock_alert : 5,
      expiry_date: String(r.expiry_date ?? '').trim() || null,
    });
  });

  if (dryRun) {
    return res.json({
      dry_run: true,
      summary: {
        total: rawRows.length, valid: preview.length,
        inserts: preview.filter((p) => p.action === 'insert').length,
        updates: preview.filter((p) => p.action === 'update').length,
        invalid: errors.length,
      },
      preview, errors,
    });
  }

  const client = await pool.connect();
  let inserted = 0, updated = 0;
  try {
    await client.query('BEGIN');
    const ensureLookup = async (tbl, map, val) => {
      if (!val) return null;
      const k = val.toLowerCase();
      if (map.has(k)) return map.get(k);
      const { rows } = await client.query(
        `INSERT INTO ${tbl} (name) VALUES ($1) ON CONFLICT (name) DO UPDATE SET name=EXCLUDED.name RETURNING id`,
        [val]
      );
      map.set(k, rows[0].id);
      return rows[0].id;
    };

    for (const it of preview) {
      const catId = await ensureLookup('categories', catMap, it.category_name);
      const brandId = await ensureLookup('brands', brandMap, it.brand_name);
      const supId = it.supplier_name ? supMap.get(it.supplier_name.toLowerCase()) || null : null;
      let exp = null;
      try { exp = it.expiry_date ? parseExpiryDate(it.expiry_date) : null; } catch {}

      let pid = it.id, curStock = 0, curCost = it.cost_price;
      if (it.action === 'update' && it.id) {
        const curRow = (await client.query('SELECT stock_qty, cost_price FROM products WHERE id=$1 FOR UPDATE', [it.id])).rows[0];
        curStock = +(curRow?.stock_qty || 0);
        curCost = +(curRow?.cost_price || 0);
        await client.query(
          'UPDATE products SET name=$1,barcode=$2,category_id=$3,brand_id=$4,supplier_id=$5,sale_price=$6,min_stock_alert=$7,unit=$8 WHERE id=$9',
          [it.name, it.barcode, catId, brandId, supId, it.sale_price, it.min_stock_alert, it.unit, it.id]
        );
        updated++;
      } else {
        pid = (
          await client.query(
            'INSERT INTO products (name,barcode,category_id,brand_id,supplier_id,cost_price,sale_price,min_stock_alert,unit,expiry_date) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id',
            [it.name, it.barcode, catId, brandId, supId, it.cost_price, it.sale_price, it.min_stock_alert, it.unit, exp]
          )
        ).rows[0].id;
        inserted++;
      }

      if (catId) {
        await client.query(
          'INSERT INTO product_categories (product_id,category_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',
          [pid, catId]
        );
      }

      const delta = +(it.quantity - curStock).toFixed(3);
      if (delta > 0) {
        const b = await addPurchaseBatch(client, {
          productId: pid, expiryDate: exp, quantity: delta,
          unitCost: it.cost_price, batchCode: 'SAHAL-IMPORT', notes: 'نقل من برنامج سهل',
        });
        const nextAvg = it.action === 'update' ? calcWeightedAvgOnBuy(curStock, curCost, delta, it.cost_price) : it.cost_price;
        await client.query('UPDATE products SET cost_price=$1 WHERE id=$2', [nextAvg, pid]);
        await client.query(
          `INSERT INTO stock_movements (product_id,change_qty,movement_type,notes,user_id) VALUES ($1,$2,'ADJUSTMENT',$3,$4)`,
          [pid, delta, `نقل من سهل | تشغيلة #${b.id}`, userId]
        );
        await syncProductFromBatches(client, pid);
      } else if (delta < 0) {
        await deductFromOldestBatches(client, pid, Math.abs(delta), null);
        await client.query(
          `INSERT INTO stock_movements (product_id,change_qty,movement_type,notes,user_id) VALUES ($1,$2,'ADJUSTMENT','تسوية نقل من سهل',$3)`,
          [pid, delta, userId]
        );
        await syncProductFromBatches(client, pid);
      }
    }

    await client.query('COMMIT');
    await audit(userId, 'IMPORT_PRODUCTS', `إضافة ${inserted}، تحديث ${updated}`);
    res.json({ message: `تم الاستيراد (إضافة ${inserted}، تحديث ${updated})`, inserted, updated, errors });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(500).json({ message: e.message });
  } finally {
    client.release();
  }
});

router.get('/products', authenticate, async (req, res) => {
  try {
    res.json((await queryProducts(req.query)).map((r) => fmtRow(r, isMgr(req))));
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.post('/products', authenticate, authorizeAny(['inventory.manage', 'purchases.create']), async (req, res) => {
  const b = req.body || {}, sale = +b.sale_price;
  if (!b.name?.trim() || !Number.isFinite(sale) || sale <= 0) {
    return res.status(400).json({ message: 'الاسم وسعر البيع مطلوبان' });
  }
  let exp = null;
  try { exp = parseExpiryDate(b.expiry_date); } catch (e) {
    return res.status(400).json({ message: e.message });
  }
  const cIds = catIds(b.category_ids), client = await pool.connect();
  try {
    await client.query('BEGIN');
    const prod = (
      await client.query(
        `INSERT INTO products (name,barcode,category_id,brand_id,supplier_id,cost_price,sale_price,discount_price,min_stock_alert,unit,description,show_online,image_url,expiry_date)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
        [
          b.name.trim(), b.barcode?.trim() || null, cIds[0] || null,
          b.brand_id ? +b.brand_id : null, b.supplier_id ? +b.supplier_id : null,
          +(b.cost_price || 0), +sale.toFixed(2), b.discount_price ? +b.discount_price : null,
          +(b.min_stock_alert ?? 5), b.unit || 'قطعة', b.description || '',
          b.show_online !== false, b.image_url || null, exp,
        ]
      )
    ).rows[0];
    for (const id of cIds) {
      await client.query('INSERT INTO product_categories (product_id,category_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [prod.id, id]);
    }
    await client.query('COMMIT');
    await audit(uid(req), 'CREATE_PRODUCT', b.name.trim());
    res.status(201).json(fmtRow(prod, true));
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(e.code === '23505' ? 409 : 500).json({ message: e.message });
  } finally {
    client.release();
  }
});

router.put('/products/:id', authenticate, authorizeAny(['inventory.manage', 'purchases.create']), async (req, res) => {
  const pid = +req.params.id, b = req.body || {}, sale = +b.sale_price;
  if (!Number.isInteger(pid) || pid <= 0 || !b.name?.trim() || !Number.isFinite(sale) || sale <= 0) {
    return res.status(400).json({ message: 'بيانات غير صالحة' });
  }
  let exp = null;
  try { exp = parseExpiryDate(b.expiry_date); } catch (e) {
    return res.status(400).json({ message: e.message });
  }
  const cIds = catIds(b.category_ids), client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (!(await client.query('SELECT id FROM products WHERE id=$1 FOR UPDATE', [pid])).rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'غير موجود' });
    }
    const hasBatches = (await client.query('SELECT COUNT(*)::int AS c FROM product_batches WHERE product_id=$1 AND remaining_qty>0', [pid])).rows[0].c > 0;
    const baseParams = [
      b.name.trim(), b.barcode?.trim() || null, cIds[0] || null,
      b.brand_id ? +b.brand_id : null, b.supplier_id ? +b.supplier_id : null,
      +(b.cost_price || 0), +sale.toFixed(2), b.discount_price ? +b.discount_price : null,
      +(b.min_stock_alert ?? 5), b.unit || 'قطعة', b.description || '',
      b.show_online !== false, b.image_url || null, pid,
    ];
    await client.query(
      hasBatches
        ? 'UPDATE products SET name=$1,barcode=$2,category_id=$3,brand_id=$4,supplier_id=$5,cost_price=$6,sale_price=$7,discount_price=$8,min_stock_alert=$9,unit=$10,description=$11,show_online=$12,image_url=$13 WHERE id=$14'
        : 'UPDATE products SET name=$1,barcode=$2,category_id=$3,brand_id=$4,supplier_id=$5,cost_price=$6,sale_price=$7,discount_price=$8,min_stock_alert=$9,unit=$10,description=$11,show_online=$12,image_url=$13,expiry_date=$15 WHERE id=$14',
      hasBatches ? baseParams : [...baseParams, exp]
    );
    if (hasBatches) await syncProductFromBatches(client, pid);
    await client.query('DELETE FROM product_categories WHERE product_id=$1', [pid]);
    for (const id of cIds) {
      await client.query('INSERT INTO product_categories (product_id,category_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [pid, id]);
    }
    const updated = (await client.query('SELECT * FROM products WHERE id=$1', [pid])).rows[0];
    await client.query('COMMIT');
    await audit(uid(req), 'UPDATE_PRODUCT', `#${pid}`);
    res.json(fmtRow(updated, true));
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(e.code === '23505' ? 409 : 500).json({ message: e.message });
  } finally {
    client.release();
  }
});

router.patch('/products/:id/toggle-active', authenticate, authorizeAny(['inventory.manage', 'purchases.create']), async (req, res) => {
  try {
    const { rows } = await pool.query('UPDATE products SET is_active=NOT is_active WHERE id=$1 RETURNING id,name,is_active', [+req.params.id]);
    if (!rows.length) return res.status(404).json({ message: 'غير موجود' });
    await audit(uid(req), rows[0].is_active ? 'ACTIVATE_PRODUCT' : 'ARCHIVE_PRODUCT', rows[0].name);
    res.json(rows[0]);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.post('/products/:id/adjust-stock', authenticate, authorizeAny(['inventory.manage', 'inventory.adjust']), async (req, res) => {
  const pid = +req.params.id;
  const { mode, quantity, reason, expiry_date, batch_id, batch_code, unit_cost } = req.body || {};
  const qty = +quantity;
  if (!Number.isFinite(qty) || qty < 0 || !['add', 'subtract', 'set'].includes(mode)) {
    return res.status(400).json({ message: 'بيانات غير صالحة' });
  }
  let exp = null;
  try { if (mode !== 'subtract') exp = parseExpiryDate(expiry_date); } catch (e) {
    return res.status(400).json({ message: e.message });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const prod = (await client.query('SELECT id,name,cost_price FROM products WHERE id=$1 FOR UPDATE', [pid])).rows[0];
    if (!prod) { await client.query('ROLLBACK'); return res.status(404).json({ message: 'غير موجود' }); }

    const cur = +((await client.query('SELECT COALESCE(SUM(remaining_qty),0) AS s FROM product_batches WHERE product_id=$1 AND remaining_qty>0 FOR UPDATE', [pid])).rows[0].s || 0).toFixed(3);
    const delta = mode === 'add' ? +qty.toFixed(3) : mode === 'subtract' ? -qty.toFixed(3) : +(qty.toFixed(3) - cur);
    let note = String(reason || '').trim() || 'تسوية مخزنية';

    if (delta > 0) {
      const addCost = Number.isFinite(+unit_cost) && +unit_cost >= 0 ? +unit_cost : +(prod.cost_price || 0);
      const b = await addPurchaseBatch(client, { productId: pid, expiryDate: exp, quantity: delta, unitCost: addCost, batchCode: batch_code || '', notes: note });
      const nextAvg = calcWeightedAvgOnBuy(cur, prod.cost_price, delta, addCost);
      await client.query('UPDATE products SET cost_price=$1 WHERE id=$2', [nextAvg, pid]);
      note += ` | تشغيلة #${b.id}`;
    } else if (delta < 0) {
      const { allocations } = await deductFromOldestBatches(client, pid, Math.abs(delta), batch_id ? +batch_id : null);
      note += ` | ${allocations.map((a) => `#${a.batch_id}×${a.quantity}`).join('، ')}`;
    }

    if (delta !== 0) {
      await client.query(
        `INSERT INTO stock_movements (product_id,change_qty,movement_type,notes,user_id) VALUES ($1,$2,'ADJUSTMENT',$3,$4)`,
        [pid, delta, note, uid(req)]
      );
    }
    const synced = (await client.query('SELECT stock_qty,expiry_date FROM products WHERE id=$1', [pid])).rows[0];
    await client.query('COMMIT');
    res.json({
      message: 'تمت التسوية',
      stock_qty: +(synced.stock_qty || 0),
      expiry_date: synced.expiry_date ? formatDateOnly(synced.expiry_date) : null,
    });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(e.status || 500).json({ message: e.message });
  } finally {
    client.release();
  }
});

router.get('/products/check-barcode', authenticate, authorizeAny(['inventory.manage', 'purchases.create']), async (req, res) => {
  const barcode = String(req.query.barcode || '').trim();
  if (!barcode) return res.json({ exists: false, product: null });

  try {
    const { rows } = await pool.query(
      `SELECT p.id, p.name, p.barcode, p.supplier_id, p.cost_price, p.sale_price, s.name AS supplier_name
       FROM products p
       LEFT JOIN suppliers s ON s.id = p.supplier_id
       WHERE LOWER(TRIM(COALESCE(p.barcode, ''))) = LOWER($1)
       LIMIT 1`,
      [barcode]
    );
    if (!rows.length) return res.json({ exists: false, product: null });
    return res.json({ exists: true, product: rows[0] });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.get('/products/:id/batches', authenticate, authorizeAny(['inventory.manage', 'purchases.create']), async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT pb.*, s.name AS supplier_name, pi.invoice_number AS purchase_invoice_number FROM product_batches pb LEFT JOIN suppliers s ON pb.supplier_id=s.id LEFT JOIN purchase_invoices pi ON pb.purchase_invoice_id=pi.id WHERE pb.product_id=$1 ORDER BY (pb.remaining_qty>0) DESC, pb.expiry_date ASC NULLS LAST, pb.id ASC',
      [+req.params.id]
    );
    let nextMarked = false;
    res.json(
      rows.map((b) => {
        const rem = +(b.remaining_qty || 0), exp = b.expiry_date ? formatDateOnly(b.expiry_date) : null;
        const isNext = rem > 0 && !nextMarked;
        if (isNext) nextMarked = true;
        return { ...b, expiry_date: exp, received_qty: +(b.received_qty || 0), remaining_qty: rem, unit_cost: +(b.unit_cost || 0), is_next_to_sell: isNext };
      })
    );
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.patch('/products/:id/batches/:batchId', authenticate, authorizeAny(['inventory.manage', 'purchases.create']), async (req, res) => {
  const pid = +req.params.id, bid = +req.params.batchId, b = req.body || {}, client = await pool.connect();
  try {
    await client.query('BEGIN');
    const ex = (await client.query('SELECT * FROM product_batches WHERE id=$1 AND product_id=$2 FOR UPDATE', [bid, pid])).rows[0];
    if (!ex) { await client.query('ROLLBACK'); return res.status(404).json({ message: 'غير موجود' }); }
    const exp = 'expiry_date' in b ? parseExpiryDate(b.expiry_date) : ex.expiry_date;
    await client.query(
      'UPDATE product_batches SET expiry_date=$1,batch_code=$2,notes=$3 WHERE id=$4 AND product_id=$5',
      [exp, 'batch_code' in b ? String(b.batch_code || '').trim() : ex.batch_code, 'notes' in b ? String(b.notes || '').trim() : ex.notes, bid, pid]
    );
    await syncProductFromBatches(client, pid);
    const prod = (await client.query('SELECT stock_qty,expiry_date FROM products WHERE id=$1', [pid])).rows[0];
    await client.query('COMMIT');
    res.json({
      message: 'تم التحديث',
      product_stock_qty: +(prod.stock_qty || 0),
      product_expiry_date: prod.expiry_date ? formatDateOnly(prod.expiry_date) : null,
    });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(e.status || 500).json({ message: e.message });
  } finally {
    client.release();
  }
});

router.get('/products/:id/movements/export', authenticate, authorizeAny(['inventory.manage', 'purchases.create']), async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT sm.*, u.full_name AS user_name FROM stock_movements sm LEFT JOIN users u ON sm.user_id=u.id WHERE sm.product_id=$1 ORDER BY sm.created_at DESC, sm.id DESC',
      [+req.params.id]
    );
    sendCsv(
      res,
      `product-${+req.params.id}-movements.csv`,
      ['id', 'created_at', 'movement_type', 'change_qty', 'user_name', 'notes'],
      rows.map((m) => [m.id, m.created_at ? new Date(m.created_at).toISOString() : '', m.movement_type || '', +(m.change_qty || 0), m.user_name || '', m.notes || ''])
    );
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.get('/products/:id/movements', authenticate, authorizeAny(['inventory.manage', 'purchases.create']), async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT sm.*, u.full_name AS user_name FROM stock_movements sm LEFT JOIN users u ON sm.user_id=u.id WHERE sm.product_id=$1 ORDER BY sm.created_at DESC, sm.id DESC LIMIT 100',
      [+req.params.id]
    );
    res.json(rows);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

module.exports = router;