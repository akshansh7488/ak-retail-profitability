import {discountBand, discountBands, discountRegression, generateOrders, group, summarize} from './analytics.js';
import {readOrders} from './import.js';
import {createExploration} from './eda.js';

const root = document.querySelector('#project');
const usd = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD', maximumFractionDigits: 0});
const number = new Intl.NumberFormat('en-US');
const percent = new Intl.NumberFormat('en-US', {style: 'percent', maximumFractionDigits: 1});
const money = cents => usd.format(cents / 100);
const share = value => value === null ? '—' : percent.format(value);
const decimal = new Intl.NumberFormat('en-US', {maximumFractionDigits: 1});
const metrics = {
  sales: {label: 'Net sales', format: money},
  profit: {label: 'Profit', format: money},
  margin: {label: 'Profit margin', format: share},
};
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
  header.id = 'overview';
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
  if (!rows.length) {
    target.replaceChildren(element('p', 'No orders match these filters.', 'empty'));
    return;
  }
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
    for (const value of values) {
      const cell = element('td');
      if (value instanceof Node) cell.append(value);
      else cell.textContent = value;
      row.append(cell);
    }
  }
  target.replaceChildren(view);
}

function bars(target, rows, metric, drill) {
  if (!rows.length) {
    target.replaceChildren(element('p', 'No orders match these filters.', 'empty'));
    return;
  }
  const {label: metricLabel, format} = metrics[metric];
  const min = Math.min(0, ...rows.map(row => row[metric] ?? 0));
  const max = Math.max(0, ...rows.map(row => row[metric] ?? 0));
  const span = max - min || 1;
  const zero = -min / span * 100;
  target.replaceChildren(...rows.map(row => {
    const value = row[metric];
    const bar = element(drill ? 'button' : 'div', undefined, 'bar-row');
    const track = element('span', undefined, 'track');
    track.setAttribute('aria-hidden', 'true');
    const fill = element('i', undefined, value < 0 ? 'negative' : undefined);
    const width = Math.abs(value ?? 0) / span * 100;
    fill.style.left = (value < 0 ? zero - width : zero) + '%';
    fill.style.width = width + '%';
    if (min < 0 && max > 0) {
      const axis = element('b', undefined, 'zero');
      axis.style.left = zero + '%';
      track.append(axis);
    }
    track.append(fill);
    bar.append(element('span', row.label), track, element('span', format(value), 'bar-value'));
    if (drill) {
      bar.type = 'button';
      bar.setAttribute('aria-label', row.label + ', ' + metricLabel + ' ' + format(value) + '. Show months');
      bar.addEventListener('click', () => drill(row.label));
    }
    return bar;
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
  headline('Retail sales & profitability', 'Track revenue, explore margins, and see how discounts relate to profitability.');
  root.insertAdjacentHTML('beforeend', `
    <section class="filter-area" id="filters" aria-label="Retail filters">
      <div class="section-top"><p id="file-status" class="source-status" role="status"></p><a href="#data">Manage data</a></div>
      <div class="filters">
        <label>Year<select id="year"></select></label>
        <label>Region<select id="region"></select></label>
        <label>Category<select id="category"></select></label>
        <label>Product<select id="product"></select></label>
        <label>Discount band<select id="discount"></select></label>
        <button id="clear" class="secondary" type="button">Clear filters</button>
      </div>
    </section>
    <section class="stats" id="stats" aria-label="Key performance indicators" aria-live="polite"></section>
    <section class="panel review" aria-labelledby="review-title">
      <div class="panel-heading"><div><h2 id="review-title">Where are we losing money?</h2>
      <p id="loss-summary"></p></div><button type="button" class="secondary" id="share-view">Share sample view</button></div>
      <p id="share-status" role="status" class="note"></p>
      <details id="records"><summary>Inspect underlying orders</summary>
        <div class="action-row"><label>Find an order or product<input id="order-query" type="search"></label>
        <label>Show<select id="outcome"><option value="loss">Loss-making orders</option><option value="all">All orders</option></select></label></div>
        <p id="record-count" role="status" class="note"></p><div class="scroller" id="record-table" tabindex="0" aria-label="Filtered orders" role="region"></div>
        <div class="action-row"><button type="button" id="previous" class="secondary">Previous</button><button type="button" id="next" class="secondary">Next</button></div>
      </details>
    </section>
    <div class="columns">
      <section class="panel performance">
        <div class="panel-heading"><div><h2>Performance over time</h2><p id="trend-caption" class="note"></p></div>
          <label class="metric-control">Metric<select id="metric"><option value="sales">Net sales</option><option value="profit">Profit</option><option value="margin">Profit margin</option></select></label>
        </div>
        <button type="button" id="quarters-back" class="secondary compact" hidden>All quarters</button>
        <div id="quarters"></div>
      </section>
      <section class="panel drivers" id="drivers">
        <h2>Discount and profitability</h2>
        <p class="note">Linear regression within each category and region.</p>
        <div id="regression" aria-live="polite"></div>
        <details><summary>How the model works</summary><p>The model fits order margin against discount after removing category-by-region averages. It includes positive-sales orders in groups with varying discounts. Within-group R² measures explained margin variation after those averages are removed. The estimate describes an association and cannot establish causation.</p></details>
      </section>
    </div>
    <div class="columns bottom">
      <section class="panel"><h2>Product performance</h2><p class="note">Select a product to filter the dashboard.</p><div class="scroller" id="products" tabindex="0" role="region" aria-label="Product performance table"></div></section>
      <section class="panel"><h2>Margin by discount band</h2><p class="note">Margin is total profit divided by net sales.</p><div class="scroller" id="discounts" tabindex="0" role="region" aria-label="Discount band table"></div></section>
    </div>
    <section class="eda" id="explore" aria-label="Exploratory analysis"></section>
    <section class="panel data" id="data" aria-label="Order data">
      <h2>Order data</h2>
      <p class="note">Import your own orders or export the current selection. CSV imports are processed in your browser.</p>
      <div class="action-row"><label>Order CSV<input id="order-file" type="file" accept=".csv,text/csv" aria-describedby="import-status"></label>
      <button id="restore" type="button" class="secondary">Load sample orders</button>
      <button id="export" type="button">Export filtered CSV</button></div>
      <p class="note" id="import-status" role="status"></p>
      <details><summary>CSV format</summary><p>Columns <code>id,date,region,category,product,discount,quantity,sales,profit</code>. Use YYYY-MM-DD dates, discount from 0 to 1, and sales and profit in USD cents. For dollar amounts, use <code>sales_usd,profit_usd</code> instead. Use a unique ID per order and up to 50,000 rows or 8 MB.</p></details>
    </section>
  `);
  const year = root.querySelector('#year');
  const region = root.querySelector('#region');
  const category = root.querySelector('#category');
  const product = root.querySelector('#product');
  const discount = root.querySelector('#discount');
  const source = root.querySelector('#order-file');
  const status = root.querySelector('#file-status');
  const exporter = root.querySelector('#export');
  const importStatus = root.querySelector('#import-status');
  const trend = root.querySelector('#quarters');
  const back = root.querySelector('#quarters-back');
  const metric = root.querySelector('#metric');
  const clear = root.querySelector('#clear');
  const monthName = new Intl.DateTimeFormat('en-US', {month: 'short', year: 'numeric', timeZone: 'UTC'});
  const quarterOf = date => date.slice(0, 4) + ' Q' + Math.ceil(Number(date.slice(5, 7)) / 3);
  let quarter = '';
  let revision = 0;
  let visible = orders;
  let duplicates = 0;
  const explore = createExploration(root.querySelector('#explore'), (regionName, categoryName) => {
    const priorProduct = product.value;
    region.value = regionName;
    category.value = categoryName;
    productOptions();
    if ([...product.options].some(option => option.value === priorProduct)) product.value = priorProduct;
    render();
    region.focus();
  });

  const field = id => document.getElementById(id);
  const shareButton = field('share-view');
  const controls = [year, region, category, product, discount, metric];
  let sortedOrders = [];
  let page = 0;
  function showRecords() {
    if (!field('records').open) return;
    const query = field('order-query').value.trim().toLowerCase();
    const matches = sortedOrders.filter(row =>
      (field('outcome').value === 'all' || row.profit < 0) &&
      (!query || String(row.id).toLowerCase().includes(query) || row.product.toLowerCase().includes(query)));
    const start = page * 15;
    field('record-count').textContent = matches.length
      ? (start + 1) + '–' + Math.min(start + 15, matches.length) + ' of ' + number.format(matches.length) + ' orders · lowest profit first'
      : 'No matching orders.';
    table(field('record-table'), ['Order', 'Date', 'Product', 'Region', 'Sales', 'Profit', 'Discount'],
      matches.slice(start, start + 15).map(row => [row.id, row.date, row.product, row.region, money(row.sales), money(row.profit), share(row.discount)]));
    field('previous').disabled = page === 0;
    field('next').disabled = start + 15 >= matches.length;
  }
  function resetRecords() {
    page = 0;
    showRecords();
  }
  field('order-query').addEventListener('input', resetRecords);
  field('outcome').addEventListener('change', resetRecords);
  field('records').addEventListener('toggle', showRecords);
  field('previous').onclick = () => { page--; showRecords(); };
  field('next').onclick = () => { page++; showRecords(); };
  shareButton.onclick = async () => {
    if (orders !== sample) return;
    const url = new URL(location.pathname, location.origin);
    for (const control of controls) if (control.value) url.searchParams.set(control.id, control.value);
    if (quarter) url.searchParams.set('quarter', quarter);
    try {
      await navigator.clipboard.writeText(url.href);
      field('share-status').textContent = 'Copied the sample filters, quarter, and performance metric.';
    } catch {
      const link = element('a', 'Open or copy this filtered sample link');
      link.href = url.href;
      field('share-status').replaceChildren(link);
    }
  };

  function render() {
    visible = orders.filter(order =>
      (!year.value || order.date.startsWith(year.value)) &&
      (!region.value || order.region === region.value) &&
      (!category.value || order.category === category.value) &&
      (!product.value || order.product === product.value) &&
      (!discount.value || discountBand(order.discount) === discount.value) &&
      (!quarter || quarterOf(order.date) === quarter));
    exporter.disabled = !visible.length;
    clear.disabled = ![year, region, category, product, discount].some(filter => filter.value) && !quarter;
    sortedOrders = [...visible].sort((a, b) => a.profit - b.profit);
    const losses = visible.filter(row => row.profit < 0);
    const biggest = group(losses, row => row.product).sort((a, b) => a.profit - b.profit)[0];
    field('loss-summary').textContent = biggest
      ? number.format(losses.length) + ' orders lost ' + money(-summarize(losses).profit) +
        ' before gains on other orders. ' + biggest.label + ' accounted for ' +
        money(-biggest.profit) + ' of those losses.'
      : visible.length ? 'Every order in this selection broke even or earned a profit.' : 'No orders match these filters.';
    shareButton.hidden = orders !== sample;
    field('share-status').textContent = '';
    resetRecords();
    const total = summarize(visible);
    stats(root.querySelector('#stats'), [
      ['Net sales', money(total.sales)], ['Profit', money(total.profit)],
      ['Profit margin', share(total.margin)], ['Orders', number.format(total.orders)],
    ]);

    back.hidden = !quarter;
    root.querySelector('#trend-caption').textContent = quarter
      ? quarter + ' by month'
      : 'Select a quarter to explore its months and orders.';
    const periods = group(visible, order => quarter ? order.date.slice(0, 7) : quarterOf(order.date))
      .sort((a, b) => a.label.localeCompare(b.label));
    if (quarter) {
      for (const period of periods) period.label = monthName.format(new Date(period.label + '-01T00:00:00Z'));
    }
    bars(trend, periods, metric.value, quarter ? null : label => {
      quarter = label;
      render();
      back.focus();
    });

    const model = discountRegression(visible);
    const regression = root.querySelector('#regression');
    if (model) {
      const effect = (model.effect > 0 ? '+' : '') + decimal.format(model.effect) + ' pp';
      regression.replaceChildren(
        element('strong', effect, 'effect'),
        element('p', 'Estimated margin change with a 10 percentage-point increase in discount.', 'effect-caption'),
        element('p', share(model.r2) + ' within-group R² · ' + number.format(model.observations) + ' orders', 'model-meta')
      );
    } else {
      regression.replaceChildren(element('p', 'This selection has too little variation in discounts or margins to estimate the model.', 'empty'));
    }

    const discounts = group(visible, order => discountBand(order.discount))
      .sort((a, b) => discountBands.indexOf(a.label) - discountBands.indexOf(b.label));
    table(root.querySelector('#discounts'), ['Discount', 'Orders', 'Margin'],
      discounts.map(row => [row.label, number.format(row.orders), share(row.margin)]));
    const products = group(visible, order => order.product).sort((a, b) => b.profit - a.profit);
    table(root.querySelector('#products'), ['Product', 'Net sales', 'Profit', 'Margin'],
      products.map(row => {
        const link = element('button', row.label, 'text-button');
        link.type = 'button';
        link.addEventListener('click', () => {
          product.value = row.label;
          render();
          product.focus();
        });
        return [link, money(row.sales), money(row.profit), share(row.margin)];
      }));
    explore(visible, duplicates);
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
    const activeBands = new Set(orders.map(order => discountBand(order.discount)));
    discount.replaceChildren(new Option('All discounts', ''), ...discountBands
      .filter(band => activeBands.has(band)).map(band => new Option(band, band)));
    quarter = '';
    status.textContent = message;
    render();
  }
  function reset() {
    revision++;
    source.value = '';
    orders = sample;
    duplicates = 0;
    importStatus.textContent = '';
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
      duplicates = loaded.duplicates;
      importStatus.textContent = 'Import complete.';
      refresh(file.name + ' · ' + number.format(orders.length) + ' unique orders' +
        (loaded.duplicates ? ' · ' + loaded.duplicates + ' duplicate rows removed' : ''));
    } catch (error) {
      if (request === revision) importStatus.textContent = error.message + ' The previous data is still displayed.';
    }
  });

  category.addEventListener('change', productOptions);
  for (const filter of [year, region, category, product, discount]) filter.addEventListener('change', () => {
    quarter = '';
    render();
  });
  clear.addEventListener('click', () => {
    for (const filter of [year, region, category, discount]) filter.value = '';
    productOptions();
    quarter = '';
    render();
    year.focus();
  });
  back.addEventListener('click', () => {
    const prior = quarter;
    quarter = '';
    render();
    [...trend.querySelectorAll('button')].find(button => button.firstChild.textContent === prior)?.focus();
  });
  metric.addEventListener('change', render);
  exporter.addEventListener('click', () => download(visible));
  root.querySelector('#restore').addEventListener('click', reset);
  reset();
  const params = new URLSearchParams(location.search);
  const savedId = params.get('dataset');
  if (savedId && /^[0-9a-f-]{36}$/i.test(savedId)) {
    const request = ++revision;
    status.textContent = 'Opening private dataset…';
    fetch('/datasets/' + savedId + '/', {cache: 'no-store'}).then(async response => {
      if (!response.ok || response.redirected) throw Error('Sign in to your workspace to open this dataset.');
      const loaded = readOrders(await response.text());
      if (request !== revision) return;
      orders = loaded.orders;
      duplicates = loaded.duplicates;
      refresh('Private workspace · ' + number.format(orders.length) + ' orders');
    }).catch(error => {
      if (request === revision) status.textContent = error.message + ' Showing sample orders.';
    });
    window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  } else if (params.size) {
    for (const control of controls) {
      const value = params.get(control.id);
      if ([...control.options].some(option => option.value === value)) control.value = value;
      if (control === category) productOptions();
    }
    const requested = params.get('quarter');
    if (sample.some(order => quarterOf(order.date) === requested && (!year.value || order.date.startsWith(year.value)))) quarter = requested;
    render();
  }
}


retail();
