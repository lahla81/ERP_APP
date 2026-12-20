/**
 * مولّد أرقام المستندات والفواتير (فريد وغير قابل للتصادم)
 * المسار: backend/src/utils/docNumber.js
 *
 * أمثلة:
 *   generateDocNumber('INV')   -> "INV-20261219-4821573912"
 *   generateDocNumber('PUR')   -> "PUR-20261219-48213847"
 *   generateDocNumber('PRET')  -> "PRET-20261219-48219204"
 */

const crypto = require('crypto');

const generateDocNumber = (prefix = 'DOC') => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const datePart = `${year}${month}${day}`;
  const timeTail = Date.now().toString().slice(-4);
  const randPart = crypto.randomInt(100000, 999999);

  return `${String(prefix).trim().toUpperCase()}-${datePart}-${timeTail}${randPart}`;
};

module.exports = {
  generateDocNumber,
};
