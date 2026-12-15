const aliases = {
  id: ['id', 'order id', 'order_id', 'transaction id', 'transaction_id'],
  date: ['date', 'order date', 'order_date', 'purchase date', 'purchase_date'],
  region: ['region', 'sales region', 'sales_region'],
  category: ['category', 'product category', 'product_category'],
  product: ['product', 'product name', 'product_name', 'sub category', 'sub_category', 'subcategory'],
  discount: ['discount', 'discount rate', 'discount_rate'],
  quantity: ['quantity', 'qty', 'units'],
  sales: ['sales', 'revenue', 'net sales', 'net_sales', 'sales_usd', 'revenue_usd'],
  profit: ['profit', 'net profit', 'net_profit', 'profit_usd'],
  customer_id: ['customer id', 'customer_id', 'buyer id', 'buyer_id'],
  city: ['city', 'order city', 'order_city'],
  customer_type: ['customer type', 'customer_type', 'customer segment', 'customer_segment', 'segment'],
};

const required = ['id', 'date', 'region', 'category', 'product', 'discount', 'quantity', 'sales', 'profit'];
const essential = ['date', 'product', 'sales', 'profit'];
const optional = ['customer_id', 'city', 'customer_type'];
const normalize = value => String(value ?? '').trim().toLowerCase().replace(/[\s_-]+/g, ' ');

function columns(row) {
  const result = {};
  row.forEach((cell, index) => {
    const label = normalize(cell);
    for (const [field, names] of Object.entries(aliases)) {
      if (names.some(name => normalize(name) === label) && result[field] === undefined) result[field] = index;
    }
  });
  return result;
}

function valueText(value, field) {
  if (value instanceof Date) return field === 'date' ? value.toISOString().slice(0, 10) : value.toISOString();
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function excelDate(value) {
  if (typeof value !== 'number' || value < 1 || value > 2958465) return value;
  const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000);
  return Number.isFinite(date.valueOf()) ? date.toISOString().slice(0, 10) : value;
}

function amount(value, dollars) {
  const text = String(value ?? '').trim();
  const negative = /^\(.*\)$/.test(text);
  const stripped = text.replace(/^\((.*)\)$/, '$1').replace(/^\$/, '').replaceAll(',', '');
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(stripped)) return text;
  const number = Number(stripped) * (negative ? -1 : 1) * (dollars ? 100 : 1);
  return Number.isSafeInteger(Math.round(number)) ? String(Math.round(number)) : text;
}

function encode(value) {
  const text = String(value ?? '');
  return '"' + text.replaceAll('"', '""') + '"';
}

export function inspectWorkbookSheet(rows, {headerRow} = {}) {
  if (!Array.isArray(rows) || !rows.length) throw Error('This sheet is empty.');
  let best = {index: 0, mapped: {}, score: -1};
  const start = headerRow ? Number(headerRow) - 1 : 0;
  const end = headerRow ? start + 1 : Math.min(rows.length, 50);
  if (!Number.isInteger(start) || start < 0 || start >= rows.length) throw Error('Choose a header row that exists in the worksheet.');
  for (let index = start; index < end; index++) {
    const mapped = columns(rows[index] || []);
    const score = essential.filter(field => mapped[field] !== undefined).length * 2 +
      [...required, ...optional].filter(field => mapped[field] !== undefined).length;
    if (score > best.score) best = {index, mapped, score};
  }
  return {headerRow: best.index + 1, headers: rows[best.index] || [], mapped: best.mapped};
}

export function normalizeWorkbookSheet(rows, {moneyUnit = 'dollars', headerRow, mapping} = {}) {
  const inspection = inspectWorkbookSheet(rows, {headerRow});
  const mapped = {...inspection.mapped, ...mapping};
  const missing = essential.filter(field => mapped[field] === undefined || mapped[field] === null || mapped[field] === '');
  if (missing.length) throw Error('Map these required columns: ' + missing.join(', ') + '.');
  const selected = Object.values(mapped).filter(value => value !== undefined && value !== null && value !== '');
  if (new Set(selected).size !== selected.length) throw Error('Each mapped field needs a different column.');
  const fields = [...required, ...optional.filter(field => mapped[field] !== undefined && mapped[field] !== '')];
  const header = inspection.headers;
  const dollars = moneyUnit === 'dollars';
  const sourceDollars = field => mapped[field] !== undefined && normalize(header[mapped[field]]).endsWith(' usd');
  const seen = new Map();
  const usedIds = new Set();
  let lineItems = 0;
  const lines = [fields.join(',')];
  for (let index = inspection.headerRow; index < rows.length; index++) {
    const source = rows[index] || [];
    if (!source.some(cell => cell !== null && cell !== undefined && String(cell).trim())) continue;
    if (lines.length > 50000) throw Error('The worksheet must contain no more than 50,000 data rows.');
    const cells = fields.map(field => {
      let value = mapped[field] === undefined || mapped[field] === '' ?
        {id: 'row-' + (index + 1), region: 'Unspecified', category: 'Unspecified', discount: 0, quantity: 1}[field] : source[mapped[field]];
      if (field === 'date' && typeof value === 'number') value = excelDate(value);
      if (field === 'sales' || field === 'profit') return amount(value, dollars || sourceDollars(field));
      if (field === 'discount' && typeof value === 'string' && /^\s*\d+(?:\.\d+)?%\s*$/.test(value))
        return String(Number(value.replace('%', '').trim()) / 100);
      return valueText(value, field);
    });
    const id = cells[0];
    const signature = JSON.stringify(cells);
    if (!seen.has(id)) seen.set(id, new Map());
    const signatures = seen.get(id);
    if (signatures.has(signature)) {
      cells[0] = signatures.get(signature);
    } else {
      if (signatures.size) {
        const prefix = id.slice(0, 60);
        let unique = prefix + '#row' + (index + 1);
        let suffix = 2;
        while (usedIds.has(unique)) unique = prefix + '#row' + (index + 1) + '-' + suffix++;
        cells[0] = unique;
        lineItems++;
      }
      signatures.set(signature, cells[0]);
      usedIds.add(cells[0]);
    }
    lines.push(cells.map(encode).join(','));
  }
  return {csv: lines.join('\n'), headerRow: inspection.headerRow, lineItems, rowCount: lines.length - 1};
}
