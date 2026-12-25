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

const getUploadFolderPath = (folder) => {
  const safeFolder = path.basename(String(folder || 'misc'));
  const dirPath = path.join(UPLOADS_ROOT, safeFolder);
  fs.mkdirSync(dirPath, { recursive: true });
  return { safeFolder, dirPath };
};

const createImageUpload = ({ folder, prefix = 'img', maxSizeMb = 5 } = {}) => {
  const { dirPath } = getUploadFolderPath(folder);

  const storage = multer.diskStorage({
    destination: (_, __, cb) => cb(null, dirPath),
    filename: (_, file, cb) => {
      const ext = ALLOWED_IMAGE_MIME[file.mimetype] || '.jpg';
      const rand = crypto.randomInt(100000, 999999);
      cb(null, `${prefix}-${Date.now()}-${rand}${ext}`);
    },
  });

  const fileFilter = (_, file, cb) => {
    if (!ALLOWED_IMAGE_MIME[file.mimetype]) {
      return cb(
        new HttpError(400, 'نوع الملف غير مدعوم — يُسمح برفع الصور فقط (JPG, PNG, WEBP, GIF)'),
        false
      );
    }
    return cb(null, true);
  };

  return multer({
    storage,
    fileFilter,
    limits: { fileSize: maxSizeMb * 1024 * 1024 },
  });
};

const removeUploadedFile = (fileUrl, folder) => {
  if (!fileUrl) return;
  const { safeFolder, dirPath } = getUploadFolderPath(folder);
  const expectedPrefix = `/uploads/${safeFolder}/`;
  if (!String(fileUrl).startsWith(expectedPrefix)) return;

  const fileName = path.basename(String(fileUrl));
  const fullPath = path.join(dirPath, fileName);
  fs.unlink(fullPath, (err) => {
    if (err && err.code !== 'ENOENT') {
      console.warn('REMOVE_UPLOAD_FAILED:', err.message);
    }
  });
};

module.exports = {
  ALLOWED_IMAGE_MIME,
  createImageUpload,
  removeUploadedFile,
};
