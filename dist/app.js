import {generateOrders, group, summarize} from './analytics.js';
import {readOrders} from './import.js';

const root = document.querySelector('#project');
const usd = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD', maximumFractionDigits: 0});
const number = new Intl.NumberFormat('en-US');
const percent = new Intl.NumberFormat('en-US', {style: 'percent', maximumFractionDigits: 1});
const money = cents => usd.format(cents / 100);
const share = value => value === null ? '—' : percent.format(value);
const sample = generateOrders();
let orders = sample;
function element(tag, content, className) {
  const node = document.createElement(tag);
  if (content !== undefined) node.textContent = content;
  if (className) node.className = className;
  return node;
}

function headline(title, description) {
  const header = element('header', undefined, 'hero');
  header.append(element('h1', title), element('p', description));
  root.append(header);
}

function stats(target, entries) {
  target.replaceChildren(...entries.map(([label, value]) => {
    const card = element('div', undefined, 'stat');
    card.append(element('span', label), element('strong', value));
    return card;
  }));
}

function table(target, columns, rows) {
  const view = element('table');
  const header = view.createTHead().insertRow();
  for (const label of columns) {
    const cell = element('th', label);
    cell.scope = 'col';
    header.append(cell);
  }
  const body = view.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    for (const value of values) row.append(element('td', value));
  }
  target.replaceChildren(view);
}

function bars(target, rows) {
  const extent = Math.max(1, ...rows.map(row => Math.abs(row.profit)));
  const negative = rows.some(row => row.profit < 0);
  const start = negative ? 50 : 0;
  target.replaceChildren(...rows.map(({label, profit}) => {
    const row = element('div', undefined, 'bar-row');
    const track = element('span', undefined, 'track');
    track.setAttribute('aria-hidden', 'true');
    const fill = element('i', undefined, profit < 0 ? 'negative' : undefined);
    const width = Math.abs(profit) / extent * (negative ? 50 : 100);
    fill.style.left = (profit < 0 ? start - width : start) + '%';
    fill.style.width = width + '%';
    track.append(fill);
    row.append(element('span', label), track, element('output', money(profit)));
    return row;
  }));
}

function download(orders) {
  const fields = Object.keys(orders[0] ?? {id: 0, date: '', region: '', category: '', product: '', discount: 0, quantity: 0, sales: 0, profit: 0});
  function encode(value) {
    if (typeof value === 'number') return value;
    const text = /^[=+@-]/.test(value) ? "'" + value : value;
    return '"' + text.replaceAll('"', '""') + '"';
  }
  const csv = [fields.join(','), ...orders.map(order => fields.map(key => encode(order[key])).join(','))].join('\r\n');
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([csv], {type: 'text/csv'}));
  link.href = url;
  link.download = 'retail-orders.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function retail() {
  headline('Retail sales & profitability', 'Import your order data to track revenue, profitability and discounts. The included synthetic workbook lets you explore the dashboard before importing.');
  root.insertAdjacentHTML('beforeend', `
    <section class="panel stacked" aria-label="Order data">
      <div class="action-row"><label>Order CSV<input id="order-file" type="file" accept=".csv,text/csv"></label>
      <button id="restore" type="button" class="secondary">Load sample orders</button></div>
      <p id="file-status" class="note status" role="status"></p>
      <details><summary>CSV format</summary><p>Columns <code>id,date,region,category,product,discount,quantity,sales,profit</code>. Use YYYY-MM-DD dates, discount from 0 to 1, and sales and profit in USD cents. For dollar amounts, use <code>sales_usd,profit_usd</code> instead.</p></details>
    </section>
    <section class="panel filters" aria-label="Retail filters">
      <label>Year<select id="year"><option value="">All years</option></select></label>
      <label>Region<select id="region"><option value="">All regions</option></select></label>
      <label>Category<select id="category"><option value="">All categories</option></select></label>
      <label>Product<select id="product"><option value="">All products</option></select></label>
      <button id="export" class="secondary" type="button">Export filtered CSV</button>
    </section>
    <section class="stats" id="stats" aria-label="Key performance indicators" aria-live="polite"></section>
    <div class="columns">
      <section class="panel"><h2>Profit by quarter</h2><div id="quarters"></div></section>
      <section class="panel"><h2>Discount and margin</h2><div class="scroller" id="discounts"></div></section>
    </div>
    <section class="panel"><h2>Product performance</h2><div class="scroller" id="products"></div></section>
    <p class="note">Margin is total profit divided by net sales. The export stores sales and profit in USD cents.</p>
  `);
  const year = root.querySelector('#year');
  const region = root.querySelector('#region');
  const category = root.querySelector('#category');
  const product = root.querySelector('#product');
  const source = root.querySelector('#order-file');
  const status = root.querySelector('#file-status');
  const exporter = root.querySelector('#export');
  let revision = 0;
  let selected = orders;

  function render() {
    selected = orders.filter(order =>
      (!year.value || order.date.startsWith(year.value)) &&
      (!region.value || order.region === region.value) &&
      (!category.value || order.category === category.value) &&
      (!product.value || order.product === product.value));
    exporter.disabled = !selected.length;
    const total = summarize(selected);
    stats(root.querySelector('#stats'), [
      ['Net sales', money(total.sales)], ['Profit', money(total.profit)],
      ['Profit margin', share(total.margin)], ['Orders', number.format(total.orders)],
    ]);
    const quarters = group(selected, order => order.date.slice(0, 4) + ' Q' + Math.ceil(Number(order.date.slice(5, 7)) / 3))
      .sort((a, b) => a.label.localeCompare(b.label));
    bars(root.querySelector('#quarters'), quarters);
    const discounts = group(selected, order => order.discount).sort((a, b) => a.label - b.label);
    table(root.querySelector('#discounts'), ['Discount', 'Orders', 'Profit margin'],
      discounts.map(row => [share(row.label), number.format(row.orders), share(row.margin)]));
    const products = group(selected, order => order.product).sort((a, b) => b.profit - a.profit);
    table(root.querySelector('#products'), ['Product', 'Net sales', 'Profit', 'Margin', 'Orders'],
      products.map(row => [row.label, money(row.sales), money(row.profit), share(row.margin), number.format(row.orders)]));
  }

  function options(select, label, values) {
    const sorted = [...new Set(values)].sort((a, b) => a.localeCompare(b));
    select.replaceChildren(new Option(label, ''), ...sorted.map(value => new Option(value, value)));
  }
  function productOptions() {
    options(product, 'All products', orders.filter(order => !category.value || category.value === order.category).map(order => order.product));
  }
  function refresh(message) {
    options(year, 'All years', orders.map(order => order.date.slice(0, 4)));
    options(region, 'All regions', orders.map(order => order.region));
    options(category, 'All categories', orders.map(order => order.category));
    productOptions();
    status.textContent = message;
    render();
  }
  function reset() {
    revision++;
    source.value = '';
    orders = sample;
    refresh('Sample dataset · 10,000 synthetic orders');
  }
  source.addEventListener('change', async () => {
    const file = source.files[0];
    if (!file) return;
    const request = ++revision;
    try {
      if (file.size > 8000000) throw Error('Select a file up to 8 MB.');
      const loaded = readOrders(await file.text());
      if (request !== revision) return;
      orders = loaded.orders;
      refresh(file.name + ' · ' + number.format(orders.length) + ' unique orders' +
        (loaded.duplicates ? ' · ' + loaded.duplicates + ' duplicate rows removed' : ''));
    } catch (error) {
      if (request === revision) status.textContent = error.message + ' The previous data is still displayed.';
    }
  });

  category.addEventListener('change', productOptions);
  for (const filter of [year, region, category, product]) filter.addEventListener('change', render);
  exporter.addEventListener('click', () => download(selected));
  root.querySelector('#restore').addEventListener('click', reset);
  reset();
}


retail();
