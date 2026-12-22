const csvEscape = (v) => `"${String(v ?? '').replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;

const sendCsv = (res, filename, headers, rows) => {
  const lines = [headers.map(csvEscape).join(','), ...rows.map((r) => r.map(csvEscape).join(','))];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send('\uFEFF' + lines.join('\r\n'));
};

const parseCsvRows = (text) => {
  const rows = [];
  let row = [], val = '', q = false;
  const s = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i], n = s[i + 1];
    if (q) { if (c === '"' && n === '"') { val += '"'; i++; } else if (c === '"') q = false; else val += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(val.trim()); val = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && n === '\n') i++;
      row.push(val.trim());
      if (row.some(Boolean)) rows.push(row);
      row = []; val = '';
    } else val += c;
  }
  row.push(val.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
};

module.exports = { csvEscape, sendCsv, parseCsvRows };