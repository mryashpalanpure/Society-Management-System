const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/** Escapes one cell. Prefixes risky leading characters to prevent CSV/Excel formula injection. */
function escapeCell(value) {
  if (value === null || value === undefined) return '';
  let text = value instanceof Date ? value.toISOString() : String(value);
  if (typeof value === 'string' && FORMULA_PREFIX.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** columns: [{ header: 'Flat', value: (row) => row.flat }] */
function toCsv(rows, columns) {
  const head = columns.map((c) => escapeCell(c.header)).join(',');
  const lines = rows.map((row) => columns.map((c) => escapeCell(c.value(row))).join(','));
  return [head, ...lines].join('\n');
}

module.exports = { toCsv, escapeCell };
