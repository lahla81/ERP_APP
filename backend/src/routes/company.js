const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const pool = require('../config/db');
const { authenticate, authorizeAny, logAudit } = require('../middleware/auth');
const { createSafeAudit, getUserId } = require('../utils/routeHelpers');

const router = express.Router();
const safeAudit = createSafeAudit(logAudit, 'COMPANY_AUDIT');
const manageCompanyGuard = [authenticate, authorizeAny(['users.manage', 'settings.manage'])];

const uploadDir = path.join(__dirname, '../../uploads/company');
fs.mkdirSync(uploadDir, { recursive: true });

const ALLOWED_MIME = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const upload = multer({
  storage: multer.diskStorage({
    destination: (_, __, cb) => cb(null, uploadDir),
    filename: (_, file, cb) => {
      const ext = ALLOWED_MIME[file.mimetype] || '.jpg';
      cb(null, `logo-${Date.now()}-${crypto.randomInt(1000, 9999)}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_, file, cb) => {
    if (!ALLOWED_MIME[file.mimetype]) {
      const err = new Error('يُسمح برفع صور الشعار بصيغة JPG أو PNG أو WEBP أو GIF فقط');
      err.status = 400;
      return cb(err, false);
    }
    return cb(null, true);
  },
});

const DEFAULT_COMPANY = {
  id: 1, company_name: '', commercial_name: '', logo_url: '', phone: '', secondary_phone: '',
  whatsapp: '', email: '', website: '', address: '', city: '', google_maps_url: '',
  facebook_url: '', instagram_url: '', tiktok_url: '', youtube_url: '', twitter_url: '',
  other_social: '', tax_number: '', commercial_register: '', currency: 'ج.م',
  working_hours: '', payment_notes: '', receipt_header: '', receipt_footer: '',
};

const cleanText = (val, maxLen = 500) => String(val ?? '').trim().slice(0, maxLen);

const cleanUrl = (val) => {
  const s = String(val ?? '').trim();
  if (!s) return '';
  if (/^(javascript|data|vbscript):/i.test(s)) return null;
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
};

const removeOldLogoFile = (logoUrl) => {
  if (!logoUrl || !String(logoUrl).startsWith('/uploads/company/')) return;
  const fullPath = path.join(uploadDir, path.basename(String(logoUrl)));
  if (fs.existsSync(fullPath)) fs.unlink(fullPath, () => {});
};

const validateCompanyPayload = (body = {}) => {
  const companyName = cleanText(body.company_name, 200);
  if (!companyName) return { error: 'اسم الشركة / المحل مطلوب' };

  const urlFields = [
    ['website', 'الموقع الإلكتروني'],
    ['google_maps_url', 'رابط خرائط جوجل'],
    ['facebook_url', 'رابط فيسبوك'],
    ['instagram_url', 'رابط إنستجرام'],
    ['tiktok_url', 'رابط تيك توك'],
    ['youtube_url', 'رابط يوتيوب'],
    ['twitter_url', 'رابط منصة X (تويتر)'],
  ];
  const cleanedUrls = {};
  for (const [key, label] of urlFields) {
    const val = cleanUrl(body[key]);
    if (val === null) return { error: `صيغة ${label} غير صالحة` };
    cleanedUrls[key] = val;
  }

  const otherSocial = cleanText(body.other_social, 500);
  if (/^(javascript|data|vbscript):/i.test(otherSocial)) {
    return { error: 'صيغة رابط التواصل الإضافي غير صالحة' };
  }

  const email = cleanText(body.email, 150);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: 'صيغة البريد الإلكتروني غير صحيحة' };
  }

  const logoUrl = cleanText(body.logo_url, 500);
  if (logoUrl && !logoUrl.startsWith('/uploads/company/') && cleanUrl(logoUrl) === null) {
    return { error: 'رابط الشعار غير صالح' };
  }

  return {
    companyName,
    values: [
      companyName, cleanText(body.commercial_name, 200), logoUrl,
      cleanText(body.phone, 60), cleanText(body.secondary_phone, 60), cleanText(body.whatsapp, 200),
      email, cleanedUrls.website, cleanText(body.address, 1000), cleanText(body.city, 100),
      cleanedUrls.google_maps_url, cleanedUrls.facebook_url, cleanedUrls.instagram_url,
      cleanedUrls.tiktok_url, cleanedUrls.youtube_url, cleanedUrls.twitter_url, otherSocial,
      cleanText(body.tax_number, 100), cleanText(body.commercial_register, 100),
      cleanText(body.currency, 20) || 'ج.م', cleanText(body.working_hours, 200),
      cleanText(body.payment_notes, 500), cleanText(body.receipt_header, 1000),
      cleanText(body.receipt_footer, 1000),
    ],
  };
};

router.get('/', authenticate, async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM company_settings WHERE id = 1');
    return res.json(result.rows[0] || DEFAULT_COMPANY);
  } catch (err) {
    console.error('GET COMPANY SETTINGS ERROR:', err);
    return res.status(500).json({ message: 'خطأ في جلب بيانات الشركة' });
  }
});

router.put('/', ...manageCompanyGuard, async (req, res) => {
  const checked = validateCompanyPayload(req.body);
  if (checked.error) return res.status(400).json({ message: checked.error });

  try {
    const result = await pool.query(
      `INSERT INTO company_settings (
         id, company_name, commercial_name, logo_url, phone, secondary_phone,
         whatsapp, email, website, address, city, google_maps_url,
         facebook_url, instagram_url, tiktok_url, youtube_url, twitter_url, other_social,
         tax_number, commercial_register, currency, working_hours,
         payment_notes, receipt_header, receipt_footer, updated_at
       )
       VALUES (1, $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24, NOW())
       ON CONFLICT (id) DO UPDATE SET
         company_name = EXCLUDED.company_name, commercial_name = EXCLUDED.commercial_name,
         logo_url = EXCLUDED.logo_url, phone = EXCLUDED.phone, secondary_phone = EXCLUDED.secondary_phone,
         whatsapp = EXCLUDED.whatsapp, email = EXCLUDED.email, website = EXCLUDED.website,
         address = EXCLUDED.address, city = EXCLUDED.city, google_maps_url = EXCLUDED.google_maps_url,
         facebook_url = EXCLUDED.facebook_url, instagram_url = EXCLUDED.instagram_url,
         tiktok_url = EXCLUDED.tiktok_url, youtube_url = EXCLUDED.youtube_url,
         twitter_url = EXCLUDED.twitter_url, other_social = EXCLUDED.other_social,
         tax_number = EXCLUDED.tax_number, commercial_register = EXCLUDED.commercial_register,
         currency = EXCLUDED.currency, working_hours = EXCLUDED.working_hours,
         payment_notes = EXCLUDED.payment_notes, receipt_header = EXCLUDED.receipt_header,
         receipt_footer = EXCLUDED.receipt_footer, updated_at = NOW()
       RETURNING *`,
      checked.values
    );
    await safeAudit(getUserId(req), 'UPDATE_COMPANY_SETTINGS', `تحديث بيانات الشركة: ${checked.companyName}`);
    return res.json({ message: 'تم حفظ معلومات الشركة بنجاح', company: result.rows[0] });
  } catch (err) {
    console.error('UPDATE COMPANY SETTINGS ERROR:', err);
    return res.status(500).json({ message: 'خطأ في حفظ معلومات الشركة' });
  }
});

router.post('/logo', ...manageCompanyGuard, upload.single('logo'), async (req, res) => {
  if (!req.file) return res.status(400).json({ message: 'لم يتم اختيار صورة للشعار' });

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
    if (prevLogo && prevLogo !== newLogoUrl) removeOldLogoFile(prevLogo);
    await safeAudit(getUserId(req), 'UPLOAD_COMPANY_LOGO', 'تحديث شعار الشركة');
    return res.json({ message: 'تم رفع الشعار بنجاح', logo_url: newLogoUrl, company: result.rows[0] });
  } catch (err) {
    removeOldLogoFile(newLogoUrl);
    console.error('UPLOAD COMPANY LOGO ERROR:', err);
    return res.status(500).json({ message: 'خطأ أثناء حفظ شعار الشركة' });
  }
});

router.delete('/logo', ...manageCompanyGuard, async (req, res) => {
  try {
    const prevRes = await pool.query('SELECT logo_url FROM company_settings WHERE id = 1');
    const prevLogo = prevRes.rows[0]?.logo_url || '';
    await pool.query("UPDATE company_settings SET logo_url = '', updated_at = NOW() WHERE id = 1");
    removeOldLogoFile(prevLogo);
    await safeAudit(getUserId(req), 'DELETE_COMPANY_LOGO', 'حذف شعار الشركة');
    return res.json({ message: 'تم حذف الشعار بنجاح', logo_url: '' });
  } catch (err) {
    console.error('DELETE COMPANY LOGO ERROR:', err);
    return res.status(500).json({ message: 'خطأ أثناء حذف الشعار' });
  }
});

module.exports = router;
