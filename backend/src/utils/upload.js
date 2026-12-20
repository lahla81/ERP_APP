/**
 * مصنع موحد لإعداد رفع الصور بأمان وحذف الصور القديمة
 * المسار: backend/src/utils/upload.js
 *
 * مثال استخدام:
 *   const uploadProductImage = createImageUpload({ folder: 'products', prefix: 'prod' });
 *   const uploadCompanyLogo  = createImageUpload({ folder: 'company', prefix: 'logo' });
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { HttpError } = require('./http');

const UPLOADS_ROOT = path.join(__dirname, '../../uploads');

const ALLOWED_IMAGE_MIME = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

/** إرجاع المسار الفعلي لمجلد الرفع وضمان إنشائه */
const getUploadFolderPath = (folder) => {
  const safeFolder = path.basename(String(folder || 'misc'));
  const dirPath = path.join(UPLOADS_ROOT, safeFolder);
  fs.mkdirSync(dirPath, { recursive: true });
  return { safeFolder, dirPath };
};

/**
 * إنشاء middleware جاهز لـ Multer لرفع الصور فقط مع حد أقصى للحجم
 */
const createImageUpload = ({ folder, prefix = 'img', maxSizeMb = 5 } = {}) => {
  const { dirPath } = getUploadFolderPath(folder);

  const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, dirPath),
    filename: (req, file, cb) => {
      const ext = ALLOWED_IMAGE_MIME[file.mimetype] || '.jpg';
      const rand = crypto.randomInt(100000, 999999);
      cb(null, `${prefix}-${Date.now()}-${rand}${ext}`);
    },
  });

  const fileFilter = (req, file, cb) => {
    if (!ALLOWED_IMAGE_MIME[file.mimetype]) {
      return cb(
        new HttpError(400, 'نوع الملف غير مدعوم — يُسمح برفع الصور فقط (JPG, PNG, WEBP, GIF)'),
        false
      );
    }
    cb(null, true);
  };

  return multer({
    storage,
    fileFilter,
    limits: { fileSize: maxSizeMb * 1024 * 1024 },
  });
};

/**
 * حذف صورة قديمة بأمان من مجلد الرفع المحدد فقط (مع حماية ضد Path Traversal)
 */
const removeUploadedFile = (fileUrl, folder) => {
  if (!fileUrl) return;
  const { safeFolder, dirPath } = getUploadFolderPath(folder);
  const expectedPrefix = `/uploads/${safeFolder}/`;

  if (!String(fileUrl).startsWith(expectedPrefix)) return;

  const fileName = path.basename(String(fileUrl));
  const fullPath = path.join(dirPath, fileName);
  if (fs.existsSync(fullPath)) {
    fs.unlink(fullPath, () => {});
  }
};

module.exports = {
  ALLOWED_IMAGE_MIME,
  createImageUpload,
  removeUploadedFile,
};
