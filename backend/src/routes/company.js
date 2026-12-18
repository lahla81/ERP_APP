const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const pool = require('../config/db');
const { authenticate, authorize, logAudit } = require('../middleware/auth');

const router = express.Router();

const uploadDir = path.join(__dirname, '../../uploads/company');
fs.mkdirSync(uploadDir, { recursive: true });

const ALLOWED_MIME = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = ALLOWED_MIME[file.mimetype] || '.jpg';
    cb(null, `logo-${Date.now()}-${crypto.randomInt(1000, 9999)}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME[file.mimetype]) {
      const err = new Error('يُسمح برفع صور الشعار بصيغة JPG أو PNG أو WEBP أو GIF فقط');
      err.status = 400;
      return cb(err, false);
    }
    cb(null, true);
  },
});

const getUserId = (req) =>
  req.user?.id ?? req.user?.userId ?? req.user?.user_id ?? null;

const safeAudit = async (userId, action, details) => {
  if (typeof logAudit !== 'function' || !userId) return;
  try {
    await logAudit(userId, action, details);
  } catch (err) {
    console.error('COMPANY AUDIT ERROR:', err.message);
  }
};

const cleanText = (val, maxLen = 500) =>
  String(val ?? '').trim().slice(0, maxLen);

const cleanUrl = (val) => {
  const s = String(val ?? '').trim();
  if (!s) return '';
  if (/^(javascript|data|vbscript):/i.test(s)) return null;
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
};

const removeOldLogoFile = (logoUrl) => {
  if (!logoUrl || !String(logoUrl).startsWith('/uploads/company/')) return;
  const filename = path.basename(String(logoUrl));
  const fullPath = path.join(uploadDir, filename);
  if (fs.existsSync(fullPath)) {
    fs.unlink(fullPath, () => {});
  }
};

const DEFAULT_COMPANY = {
  id: 1,
  company_name: '',
  commercial_name: '',
  logo_url: '',
  phone: '',
  secondary_phone: '',
  whatsapp: '',
  email: '',
  website: '',
  address: '',
  city: '',
  google_maps_url: '',
  facebook_url: '',
  instagram_url: '',
  tiktok_url: '',
  youtube_url: '',
  twitter_url: '',
  other_social: '',
  tax_number: '',
  commercial_register: '',
  currency: 'ج.م',
  working_hours: '',
  payment_notes: '',
  receipt_header: '',
  receipt_footer: '',
};

// جلب بيانات الشركة (متاح لأي مستخدم مسجل دخول حتى تُستخدم في الفواتير والإيصالات)
router.get('/', authenticate, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM company_settings WHERE id = 1');
    if (result.rows.length === 0) {
      return res.json(DEFAULT_COMPANY);
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error('GET COMPANY SETTINGS ERROR:', err);
    res.status(500).json({ message: 'خطأ في جلب بيانات الشركة', error: err.message });
  }
});

// تحديث بيانات الشركة (مقصور على صلاحية إدارة المستخدمين/الأدمن)
router.put('/', authenticate, authorize('users.manage'), async (req, res) => {
  const b = req.body || {};
  const companyName = cleanText(b.company_name, 200);

  if (!companyName) {
    return res.status(400).json({ message: 'اسم الشركة / المحل مطلوب' });
  }

  const website = cleanUrl(b.website);
  const googleMapsUrl = cleanUrl(b.google_maps_url);
  const facebookUrl = cleanUrl(b.facebook_url);
  const instagramUrl = cleanUrl(b.instagram_url);
  const tiktokUrl = cleanUrl(b.tiktok_url);
  const youtubeUrl = cleanUrl(b.youtube_url);
  const twitterUrl = cleanUrl(b.twitter_url);

  const urlChecks = [
    ['الموقع الإلكتروني', website],
    ['رابط خرائط جوجل', googleMapsUrl],
    ['رابط فيسبوك', facebookUrl],
    ['رابط إنستجرام', instagramUrl],
    ['رابط تيك توك', tiktokUrl],
    ['رابط يوتيوب', youtubeUrl],
    ['رابط منصة X (تويتر)', twitterUrl],
  ];
  for (const [label, val] of urlChecks) {
    if (val === null) {
      return res.status(400).json({ message: `صيغة ${label} غير صالحة` });
    }
  }

  const otherSocial = cleanText(b.other_social, 500);
  if (/^(javascript|data|vbscript):/i.test(otherSocial)) {
    return res.status(400).json({ message: 'صيغة رابط التواصل الإضافي غير صالحة' });
  }

  const email = cleanText(b.email, 150);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ message: 'صيغة البريد الإلكتروني غير صحيحة' });
  }

  const logoUrl = cleanText(b.logo_url, 500);
  if (logoUrl && !logoUrl.startsWith('/uploads/company/') && cleanUrl(logoUrl) === null) {
    return res.status(400).json({ message: 'رابط الشعار غير صالح' });
  }

  const values = [
    companyName,
    cleanText(b.commercial_name, 200),
    logoUrl,
    cleanText(b.phone, 60),
    cleanText(b.secondary_phone, 60),
    cleanText(b.whatsapp, 200),
    email,
    website,
    cleanText(b.address, 1000),
    cleanText(b.city, 100),
    googleMapsUrl,
    facebookUrl,
    instagramUrl,
    tiktokUrl,
    youtubeUrl,
    twitterUrl,
    otherSocial,
    cleanText(b.tax_number, 100),
    cleanText(b.commercial_register, 100),
    cleanText(b.currency, 20) || 'ج.م',
    cleanText(b.working_hours, 200),
    cleanText(b.payment_notes, 500),
    cleanText(b.receipt_header, 1000),
    cleanText(b.receipt_footer, 1000),
  ];

  try {
    const result = await pool.query(
      `INSERT INTO company_settings (
         id, company_name, commercial_name, logo_url, phone, secondary_phone,
         whatsapp, email, website, address, city, google_maps_url,
         facebook_url, instagram_url, tiktok_url, youtube_url, twitter_url, other_social,
         tax_number, commercial_register, currency, working_hours,
         payment_notes, receipt_header, receipt_footer, updated_at
       )
       VALUES (
         1, $1, $2, $3, $4, $5,
         $6, $7, $8, $9, $10, $11,
         $12, $13, $14, $15, $16, $17,
         $18, $19, $20, $21,
         $22, $23, $24, NOW()
       )
       ON CONFLICT (id) DO UPDATE SET
         company_name = EXCLUDED.company_name,
         commercial_name = EXCLUDED.commercial_name,
         logo_url = EXCLUDED.logo_url,
         phone = EXCLUDED.phone,
         secondary_phone = EXCLUDED.secondary_phone,
         whatsapp = EXCLUDED.whatsapp,
         email = EXCLUDED.email,
         website = EXCLUDED.website,
         address = EXCLUDED.address,
         city = EXCLUDED.city,
         google_maps_url = EXCLUDED.google_maps_url,
         facebook_url = EXCLUDED.facebook_url,
         instagram_url = EXCLUDED.instagram_url,
         tiktok_url = EXCLUDED.tiktok_url,
         youtube_url = EXCLUDED.youtube_url,
         twitter_url = EXCLUDED.twitter_url,
         other_social = EXCLUDED.other_social,
         tax_number = EXCLUDED.tax_number,
         commercial_register = EXCLUDED.commercial_register,
         currency = EXCLUDED.currency,
         working_hours = EXCLUDED.working_hours,
         payment_notes = EXCLUDED.payment_notes,
         receipt_header = EXCLUDED.receipt_header,
         receipt_footer = EXCLUDED.receipt_footer,
         updated_at = NOW()
       RETURNING *`,
      values
    );

    await safeAudit(getUserId(req), 'UPDATE_COMPANY_SETTINGS', `تحديث بيانات الشركة: ${companyName}`);
    res.json({
      message: 'تم حفظ معلومات الشركة بنجاح',
      company: result.rows[0],
    });
  } catch (err) {
    console.error('UPDATE COMPANY SETTINGS ERROR:', err);
    res.status(500).json({ message: 'خطأ في حفظ معلومات الشركة', error: err.message });
  }
});

// رفع شعار الشركة وحفظ رابطه مباشرة
router.post('/logo', authenticate, authorize('users.manage'), upload.single('logo'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: 'لم يتم اختيار صورة للشعار' });
  }

  const newLogoUrl = `/uploads/company/${req.file.filename}`;
  try {
    const prevRes = await pool.query('SELECT logo_url FROM company_settings WHERE id = 1');
    const prevLogo = prevRes.rows[0]?.logo_url || '';

    const result = await pool.query(
      `INSERT INTO company_settings (id, company_name, logo_url, updated_at)
       VALUES (1, '', $1, NOW())
       ON CONFLICT (id) DO UPDATE SET logo_url = EXCLUDED.logo_url, updated_at = NOW()
       RETURNING *`,
      [newLogoUrl]
    );

    if (prevLogo && prevLogo !== newLogoUrl) {
      removeOldLogoFile(prevLogo);
    }

    await safeAudit(getUserId(req), 'UPLOAD_COMPANY_LOGO', 'تحديث شعار الشركة');
    res.json({
      message: 'تم رفع الشعار بنجاح',
      logo_url: newLogoUrl,
      company: result.rows[0],
    });
  } catch (err) {
    removeOldLogoFile(newLogoUrl);
    console.error('UPLOAD COMPANY LOGO ERROR:', err);
    res.status(500).json({ message: 'خطأ أثناء حفظ شعار الشركة', error: err.message });
  }
});

// حذف شعار الشركة
router.delete('/logo', authenticate, authorize('users.manage'), async (req, res) => {
  try {
    const prevRes = await pool.query('SELECT logo_url FROM company_settings WHERE id = 1');
    const prevLogo = prevRes.rows[0]?.logo_url || '';

    await pool.query(
      `UPDATE company_settings SET logo_url = '', updated_at = NOW() WHERE id = 1`
    );

    removeOldLogoFile(prevLogo);
    await safeAudit(getUserId(req), 'DELETE_COMPANY_LOGO', 'حذف شعار الشركة');
    res.json({ message: 'تم حذف الشعار بنجاح', logo_url: '' });
  } catch (err) {
    console.error('DELETE COMPANY LOGO ERROR:', err);
    res.status(500).json({ message: 'خطأ أثناء حذف الشعار', error: err.message });
  }
});

module.exports = router;