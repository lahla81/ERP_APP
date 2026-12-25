const crypto = require('crypto');

const generateDocNumber = (prefix = 'DOC') => {
  const now = new Date();
  const datePart = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('');
  const token = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `${String(prefix || 'DOC').trim().toUpperCase()}-${datePart}-${token}`;
};

module.exports = { generateDocNumber };
