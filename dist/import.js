export function csvRows(text) {
  const rows = [];
  let row = [], value = '', inQuote = false, afterQuote = false;
  const input = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  for (let index = 0; index < input.length; index++) {
    const char = input[index];
    if (inQuote) {
      if (char === '"' && input[index + 1] === '"') {
        value += '"';
        index++;
      } else if (char === '"') {
        inQuote = false;
        afterQuote = true;
      } else value += char;
    } else if (char === '"' && !value && !afterQuote) {
      inQuote = true;
    } else if (char === ',' || char === '\n') {
      row.push(value);
      value = '';
      afterQuote = false;
      if (char === '\n') {
        if (row.some(cell => cell.trim())) rows.push(row);
        row = [];
      }
    } else {
      if (afterQuote || char === '"') throw Error('Found an unexpected character in a quoted CSV field.');
      value += char;
    }
  }
  if (inQuote) throw Error('The CSV has an unclosed quote.');
  row.push(value);
  if (row.some(cell => cell.trim())) rows.push(row);
  return rows;
}

function numeric(value) {
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) return NaN;
  return Number(value);
}

export function readOrders(text) {
  const [head, ...data] = csvRows(text);
  const fields = (head ?? []).map(cell => cell.trim().toLowerCase());
  const fixed = ['id', 'date', 'region', 'category', 'product', 'discount', 'quantity'];
  const dollars = fields.includes('sales_usd') && fields.includes('profit_usd');
  const names = [...fixed, ...(dollars ? ['sales_usd', 'profit_usd'] : ['sales', 'profit'])];
  if (new Set(fields).size !== fields.length || names.some(field => !fields.includes(field))) {
    throw Error('Use unique column names and the required fields shown below.');
  }
  if (!data.length || data.length > 50000) throw Error('The CSV must contain 1 to 50,000 rows.');
  const unique = new Map();
  const positions = names.map(field => fields.indexOf(field));
  const optional = ['customer_id', 'city', 'customer_type'];
  for (const [i, row] of data.entries()) {
    const bad = () => Error('Invalid data on row ' + (i + 2) + '.');
    if (row.length !== fields.length) throw bad();
    const [id, date, region, category, product, rawDiscount, rawQuantity, rawSales, rawProfit] = positions.map(at => row[at].trim());
    const timestamp = new Date(date + 'T00:00:00Z');
    const discount = numeric(rawDiscount), quantity = numeric(rawQuantity);
    const factor = dollars ? 100 : 1;
    const sales = Math.round(numeric(rawSales) * factor);
    const profit = Math.round(numeric(rawProfit) * factor);
    if (!id || !region || !category || !product || !(id.length <= 75 && region.length <= 80 && category.length <= 80 && product.length <= 100) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(timestamp.valueOf()) ||
        timestamp.toISOString().slice(0, 10) !== date || !Number.isSafeInteger(quantity) || quantity <= 0 ||
        !Number.isSafeInteger(sales) || sales < 0 || !Number.isSafeInteger(profit) ||
        !(discount >= 0 && discount <= 1)) throw bad();
    const order = {id, date, region, category, product, discount, quantity, sales, profit};
    for (const field of optional) {
      const at = fields.indexOf(field);
      if (at < 0) continue;
      const value = row[at].trim();
      if (value.length > 100) throw bad();
      if (value) order[field] = value;
    }
    const previous = unique.get(id);
    if (previous && JSON.stringify(previous) !== JSON.stringify(order)) throw Error('Conflicting values for order ' + id + '.');
    unique.set(id, order);
  }
  return {orders: [...unique.values()], duplicates: data.length - unique.size};
}
