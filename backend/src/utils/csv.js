const csvEscape = (v) =>
  `"${String(v ?? '').replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;

const sendCsv = (res, filename, headers, rows) => {
  const safeName = String(filename || 'export.csv').replace(/[^a-zA-Z0-9._-]/g, '_');
  const encodedName = encodeURIComponent(String(filename || 'export.csv'));
  const lines = [
    headers.map(csvEscape).join(','),
    ...rows.map((r) => r.map(csvEscape).join(',')),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${safeName}"; filename*=UTF-8''${encodedName}`
  );
  res.send(`\uFEFF${lines.join('\r\n')}`);
};

const parseCsvRows = (text, maxRows = 5000) => {
  const rows = [];
  let row = [];
  let val = '';
  let inQuotes = false;
  const s = String(text || '').replace(/^\uFEFF/, '');

  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    const n = s[i + 1];
    if (inQuotes) {
      if (c === '"' && n === '"') {
        val += '"';
        i += 1;
      } else if (c === '"') {
        inQuotes = false;
      } else {
        val += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(val.trim());
      val = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && n === '\n') i += 1;
      row.push(val.trim());
      if (row.some(Boolean)) {
        rows.push(row);
        if (rows.length >= maxRows) return rows;
      }
      row = [];
      val = '';
    } else {
      val += c;
    }
  }

  row.push(val.trim());
  if (row.some(Boolean) && rows.length < maxRows) rows.push(row);
  return rows;
};

module.exports = { csvEscape, sendCsv, parseCsvRows };
