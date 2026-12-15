import {discountBand, discountBands, discountRegression, generateOrders, group, summarize} from './analytics.js';
import {readOrders} from './import.js';
import {createExploration} from './eda.js';
import {customerProfiles, monthlyBuyers, productOpportunities} from './customers.js';
import {auditOrders, answerAnalyst} from './analyst.js';
import {inspectWorkbookSheet, normalizeWorkbookSheet} from './workbook.js?v=2';
import {answerSales, answerDocument} from './query.js';
import {readPdf} from './pdf-reader.js?v=2';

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
let excelParser;
function loadExcelParser() {
  if (!excelParser) excelParser = new Promise((resolve, reject) => {
    if (window.XLSX) { resolve(window.XLSX); return; }
    const script = document.createElement('script');
    script.src = './vendor/xlsx.full.min.js';
    script.onload = () => resolve(window.XLSX);
    script.onerror = () => reject(Error('Could not load the Excel reader. Try again or use CSV.'));
    document.head.append(script);
  });
  return excelParser;
}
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

function table(target, columns, rows, emptyMessage = 'No orders match these filters.') {
  if (!rows.length) {
    target.replaceChildren(element('p', emptyMessage, 'empty'));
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
    const raw = String(value ?? '');
    const text = /^[=+@-]/.test(raw) ? "'" + raw : raw;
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
    <nav class="workspace-tabs" id="tabs" aria-label="Dashboard tools" role="tablist">
      <button type="button" role="tab" id="nav-overview" aria-controls="tab-overview" aria-selected="true">Overview</button>
      <button type="button" role="tab" id="nav-customers" aria-controls="tab-customers" aria-selected="false">Customers</button>
      <button type="button" role="tab" id="nav-analyst" aria-controls="tab-analyst" aria-selected="false">Analyst</button>
      <button type="button" role="tab" id="nav-explore" aria-controls="tab-explore" aria-selected="false">Explore</button>
      <button type="button" role="tab" id="nav-data" aria-controls="tab-data" aria-selected="false">Data</button>
    </nav>
    <div class="source-banner"><p id="file-status" class="source-status" role="status"></p><div><a href="#data">Upload data</a><a href="#analyst">Ask your data</a></div></div>
    <details class="filter-drawer" id="filter-drawer"><summary>Filters <span id="active-filter-count">All orders</span></summary>
    <section class="filter-area" id="filters" aria-label="Retail filters">
      <div class="filters">
        <label>Year<select id="year"></select></label>
        <label>Region<select id="region"></select></label>
        <label>Category<select id="category"></select></label>
        <label>Product<select id="product"></select></label>
        <label>City<select id="city"></select></label>
        <label>Customer type<select id="customer-type"></select></label>
        <label>Unit price from ($)<input id="price-min" type="number" min="0" step="1" placeholder="Any"></label>
        <label>Unit price to ($)<input id="price-max" type="number" min="0" step="1" placeholder="Any"></label>
        <label>Discount band<select id="discount"></select></label>
        <button id="clear" class="secondary" type="button">Clear filters</button>
      </div>
      <div class="checkpoint-actions"><div><strong>Compare checkpoints</strong><p class="note">Set a city, product, customer type or price, then save up to three views to compare observed buyers, sales and margin.</p></div>
        <button id="save-checkpoint" class="secondary" type="button">Save this view</button>
        <button id="clear-checkpoints" class="secondary" type="button" hidden>Clear checkpoints</button></div>
      <div id="checkpoints" class="checkpoint-grid" aria-live="polite"></div>
    </section></details>
    <div id="tab-overview" role="tabpanel" aria-labelledby="nav-overview">
    <section class="stats" id="stats" aria-label="Key performance indicators" aria-live="polite"></section>
    <section class="panel review" aria-labelledby="review-title">
      <div class="panel-heading"><div><h2 id="review-title">Where are we losing money?</h2>
      <p id="loss-summary"></p></div><button type="button" class="secondary" id="share-view">Share sample view</button></div>
      <p id="share-status" role="status" class="note"></p>
      <details id="records"><summary>Inspect underlying orders</summary>
        <div class="action-row"><label>Find an order or product<input id="order-query" type="search"></label>
        <label>Show<select id="outcome"><option value="loss">Loss-making orders</option><option value="all">All orders</option></select></label></div>
        <p id="record-count" role="status" class="note"></p><button type="button" id="clear-inspection" class="secondary compact" hidden>Show all selected orders</button><div class="scroller" id="record-table" tabindex="0" aria-label="Filtered orders" role="region"></div>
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
    </div></div>
    <div id="tab-customers" role="tabpanel" aria-labelledby="nav-customers" hidden>
    <section class="customer-studio" id="customers" aria-labelledby="customer-title">
      <div class="eda-heading"><div><h2 id="customer-title">Customer behavior studio</h2>
        <p class="note">Explore observed buyers by city, customer type, product, price and month. Click a city or segment to narrow the view.</p></div>
        <a href="#filters">Change filters</a></div>
      <p id="customer-status" class="note" role="status"></p>
      <div id="customer-stats" class="stats"></div>
      <div class="columns bottom">
        <section class="panel"><h3>Who buys each month?</h3><p class="note">Distinct customer IDs with an order in each month.</p><div id="monthly-buyers"></div></section>
        <section class="panel"><h3>Which cities buy more?</h3><p class="note">Click a city to filter every dashboard view.</p><div class="scroller" id="customer-cities" tabindex="0" role="region" aria-label="City buyer ranking"></div></section>
      </div>
      <section class="panel"><div class="panel-heading"><div><h3>Customer groups</h3><p class="note">Groups use order count and recency in this selection. Monthly regulars bought in at least three of the last six months.</p></div>
        <button type="button" id="clear-segment" class="secondary compact" hidden>Show all groups</button></div><div id="customer-segments" class="segment-grid"></div></section>
      <section class="panel"><div class="panel-heading"><div><h3>Potential buyers for a product</h3><p class="note">Select a product above. This list ranks customers with other purchases who have not bought the selected product. The score is a transparent relevance score, not a purchase probability.</p></div></div>
        <div class="action-row"><label>Find customer ID<input id="customer-query" type="search" placeholder="Search customer ID"></label>
          <label>Show<select id="customer-view"><option value="opportunities">Product opportunities</option><option value="all">All observed customers</option><option value="regulars">Monthly regulars</option></select></label></div>
        <p id="customer-count" class="note" role="status"></p><div class="scroller customer-list" id="customer-table" tabindex="0" role="region" aria-label="Customer list"></div>
        <div class="action-row"><button type="button" id="customer-prev" class="secondary">Previous</button><button type="button" id="customer-next" class="secondary">Next</button></div>
        <details><summary>How customer groups and ranking work</summary><p>First-time means one order; repeat means two or more; loyal means at least six orders and a purchase in the last 90 days; at risk means at least three orders and no purchase in the last 180 days. Monthly regular means purchases in at least three of the last six calendar months. Product opportunities exclude existing buyers of that product. Relevance adds points for purchases in the product category, recent active months and total orders. Scores are descriptive and are not forecasts.</p></details>
      </section>
    </section></div>
    <div id="tab-analyst" role="tabpanel" aria-labelledby="nav-analyst" hidden>
      <section class="analyst-studio" id="analyst" aria-labelledby="analyst-title">
        <div class="eda-heading"><div><h2 id="analyst-title">Your data analyst</h2><p class="note">A local, rule-based guide that reviews the current selection. Every finding shows its evidence and a next step. No paid AI account is needed.</p></div><a href="#data">Load a file</a></div>
        <div class="panel analyst-guide"><h3>Quick checks</h3><div class="analyst-prompts">
          <button type="button" data-question="unusual" aria-pressed="true">What looks unusual?</button>
          <button type="button" data-question="losses" aria-pressed="false">Where are we losing money?</button>
          <button type="button" data-question="city" aria-pressed="false">Which city buys most?</button>
          <button type="button" data-question="next" aria-pressed="false">What should I check next?</button>
        </div><p id="analyst-answer" class="analyst-answer" role="status">Choose a question to get a data-backed answer.</p></div>
        <div class="panel analyst-chat"><h3>Ask your data</h3><p class="note">Ask in plain language about the filtered sales file, or search passages in an imported PDF. Answers are calculated locally; this free assistant does not make model calls or infer causes.</p>
          <form id="analyst-chat-form"><div class="action-row"><label>Ask about<select id="chat-source"><option value="sales">Sales data</option><option value="pdf" disabled>PDF document (load one in Data)</option></select></label>
          <label class="chat-question">Your question<input id="chat-question" type="search" maxlength="240" required placeholder="Which city has the most profit?"></label><button type="submit">Ask</button></div></form>
          <div class="analyst-prompts"><button type="button" class="secondary" data-ask="Which city has the most sales?">Top city</button><button type="button" class="secondary" data-ask="Profit by product">Product profit</button><button type="button" class="secondary" data-ask="Sales by month">Monthly trend</button><button type="button" class="secondary" data-ask="What anomalies are in this file?">Anomalies</button></div>
          <div id="chat-log" class="chat-log" role="log" aria-live="polite"></div></div>
        <div class="panel"><div class="panel-heading"><div><h3>Findings to review</h3><p id="analyst-count" class="note"></p></div></div>
          <div id="analyst-findings" class="finding-list"></div>
          <details><summary>How findings are checked</summary><p>The analyst checks duplicate imports, missing customer fields, zero sales, profit above sales, losses at full price or discounts of at least 30%, category unit prices beyond 3× the interquartile range, and monthly sales more than 3.5 scaled median absolute deviations from the monthly median. A flag means investigate; it does not prove an error or a cause.</p></details>
        </div>
      </section>
    </div>
    <div id="tab-explore" role="tabpanel" aria-labelledby="nav-explore" hidden><section class="eda" id="explore" aria-label="Exploratory analysis"></section></div>
    <div id="tab-data" role="tabpanel" aria-labelledby="nav-data" hidden>
    <section class="panel data" id="data" aria-label="Order data">
      <h2>Order data</h2>
      <p class="note">Upload your CSV or Excel to replace the demo orders in every tab. A text-based PDF can be searched, but it does not replace sales data. Browser imports clear on reload; save a sales file in your signed-in workspace to reopen it later.</p>
      <div class="action-row"><label>Order file or PDF<input id="order-file" type="file" accept=".csv,.xlsx,.xls,.pdf,text/csv,application/pdf,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" aria-describedby="import-status"></label>
      <label id="sheet-picker" hidden>Worksheet<select id="sheet"></select></label>
      <label id="excel-units" hidden>Excel sales and profit<select id="money-unit"><option value="dollars">USD dollars</option><option value="cents">USD cents</option></select></label>
      <button id="restore" type="button" class="secondary">Load sample orders</button>
      <button id="export" type="button">Export filtered CSV</button></div>
      <p class="note" id="import-status" role="status"></p>
      <details id="mapping-panel" hidden><summary>Check Excel columns</summary><p class="note">Match the columns in your worksheet. Date, product, sales, and profit are required for profit analysis. Missing order ID, region, category, discount, or quantity use row number, Unspecified, Unspecified, 0%, or 1 respectively.</p>
        <label>Header row number<input id="header-row" type="number" min="1" max="50" step="1" value="1"></label><div id="mapping-fields" class="mapping-grid"></div>
        <button type="button" id="apply-mapping">Analyze this worksheet</button></details>
      <div class="practice-downloads"><strong>Try an example file</strong><p class="note">These 500 synthetic orders are different from the built-in 10,000-order demo.</p><a href="./downloads/retail-practice-500.xlsx" download>Download Excel example</a><a href="./downloads/retail-practice-500.csv" download>Download CSV example</a></div>
      <details><summary>File format and privacy</summary><p>CSV columns: <code>id,date,region,category,product,discount,quantity,sales,profit</code>. Optional <code>customer_id,city,customer_type</code> enable customer analysis. CSV sales and profit are USD cents; use <code>sales_usd,profit_usd</code> for dollars. Excel can use names such as Order ID, Order Date, Product Name, Segment, Sales and Profit; select whether Excel amounts are dollars or cents. Excel dates should be actual date cells or YYYY-MM-DD. Repeated order IDs on different Excel lines receive unique row suffixes. Sales limits: 50,000 rows or 8 MB. Text-based PDFs can be searched by page, but PDF tables are not imported as sales data; scanned PDFs need OCR. PDF limit: 100 pages, 8 MB. Use pseudonymous customer IDs; avoid names or contact details.</p></details>
    </section></div>
  `);
  const year = root.querySelector('#year');
  const region = root.querySelector('#region');
  const category = root.querySelector('#category');
  const product = root.querySelector('#product');
  const city = root.querySelector('#city');
  const customerType = root.querySelector('#customer-type');
  const priceMin = root.querySelector('#price-min');
  const priceMax = root.querySelector('#price-max');
  const discount = root.querySelector('#discount');
  const source = root.querySelector('#order-file');
  const sheetPicker = root.querySelector('#sheet-picker');
  const sheetSelect = root.querySelector('#sheet');
  const excelUnits = root.querySelector('#excel-units');
  const moneyUnit = root.querySelector('#money-unit');
  const mappingPanel = root.querySelector('#mapping-panel');
  const headerRowInput = root.querySelector('#header-row');
  const mappingFields = root.querySelector('#mapping-fields');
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
  let checkpoints = [];
  let workbookSheets = null;
  let lineItems = 0;
  let activeTab = 'overview';
  let inspectionIds = null;
  let currentQuestion = 'unusual';
  let findings = [];
  let pdfPages = null;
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
  const tabNames = ['overview', 'customers', 'analyst', 'explore', 'data'];
  function activateTab(name, updateHash = false) {
    if (!tabNames.includes(name)) return;
    activeTab = name;
    for (const item of tabNames) {
      const selected = item === name;
      field('tab-' + item).hidden = !selected;
      field('nav-' + item).setAttribute('aria-selected', String(selected));
      field('nav-' + item).tabIndex = selected ? 0 : -1;
    }
    if (updateHash) history.replaceState(null, '', location.pathname + location.search + '#' + name);
    if (name === 'explore') explore(visible, duplicates);
  }
  for (const name of tabNames) field('nav-' + name).addEventListener('click', () => activateTab(name, true));
  field('tabs').addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const offset = event.key === 'ArrowRight' ? 1 : -1;
    const next = tabNames[(tabNames.indexOf(activeTab) + offset + tabNames.length) % tabNames.length];
    activateTab(next, true);
    field('nav-' + next).focus();
  });
  function fromHash() {
    const target = location.hash.slice(1);
    if (target === 'filters') { field('filter-drawer').open = true; return; }
    const selected = {drivers: 'overview', customers: 'customers', analyst: 'analyst', explore: 'explore', data: 'data'}[target] || target;
    if (tabNames.includes(selected)) activateTab(selected);
  }
  window.addEventListener('hashchange', fromHash);
  root.addEventListener('click', event => {
    if (event.target.closest('a[href="#filters"]')) field('filter-drawer').open = true;
  });
  const shareButton = field('share-view');
  const controls = [year, region, category, product, city, customerType, priceMin, priceMax, discount, metric];
  let sortedOrders = [];
  let page = 0;
  function renderAnalyst() {
    findings = auditOrders(visible, {duplicates, lineItems});
    field('analyst-answer').textContent = answerAnalyst(currentQuestion, visible, findings);
    field('analyst-count').textContent = findings.length
      ? findings.length + ' findings from ' + number.format(visible.length) + ' selected rows. These are checks, not confirmed errors.'
      : 'No rule-based findings in ' + number.format(visible.length) + ' selected rows.';
    field('analyst-findings').replaceChildren(...(findings.length ? findings.map(item => {
      const card = element('article', undefined, 'finding-card');
      card.append(element('span', item.kind, 'finding-kind'), element('h4', item.title),
        element('p', item.detail), element('p', 'Next step: ' + item.next, 'note'));
      if (item.ids.length) {
        const inspect = element('button', 'Inspect ' + number.format(item.ids.length) + ' rows', 'secondary compact');
        inspect.type = 'button';
        inspect.onclick = () => {
          inspectionIds = new Set(item.ids);
          field('order-query').value = '';
          field('outcome').value = 'all';
          field('records').open = true;
          page = 0;
          activateTab('overview', true);
          showRecords();
          field('records').scrollIntoView({behavior: 'smooth', block: 'start'});
        };
        card.append(inspect);
      }
      return card;
    }) : [element('p', 'No flagged rows in this selection. Try a different filter or upload another file.', 'empty')]));
  }
  field('analyst').querySelectorAll('[data-question]').forEach(button => button.addEventListener('click', () => {
    currentQuestion = button.dataset.question;
    field('analyst-answer').textContent = answerAnalyst(currentQuestion, visible, findings);
    field('analyst').querySelectorAll('[data-question]').forEach(item =>
      item.setAttribute('aria-pressed', String(item === button)));
  }));
  const chatSource = field('chat-source');
  const chatQuestion = field('chat-question');
  const chatLog = field('chat-log');
  chatSource.addEventListener('change', () => {
    chatQuestion.placeholder = chatSource.value === 'pdf' ? 'What does this document say about returns?' : 'Which city has the most profit?';
  });
  function ask(question) {
    const sourceName = chatSource.value;
    const result = sourceName === 'pdf' ? answerDocument(question, pdfPages) : answerSales(question, visible);
    const exchange = element('article', undefined, 'chat-exchange');
    exchange.append(element('p', question, 'chat-prompt'), element('p', result.answer, 'chat-answer'));
    if (result.basis) exchange.append(element('p', 'Based on ' + result.basis + '.', 'note'));
    if (sourceName === 'sales' && result.ids?.length) {
      const inspect = element('button', result.ids.length >= 1000 ? 'Inspect first 1,000 source rows' : 'Inspect source rows', 'secondary compact');
      inspect.type = 'button';
      inspect.onclick = () => {
        inspectionIds = new Set(result.ids);
        field('order-query').value = '';
        field('outcome').value = 'all';
        field('records').open = true;
        page = 0;
        activateTab('overview', true);
        showRecords();
        field('records').scrollIntoView({behavior: 'smooth', block: 'start'});
      };
      exchange.append(inspect);
    }
    chatLog.prepend(exchange);
    while (chatLog.children.length > 12) chatLog.lastElementChild.remove();
  }
  field('analyst-chat-form').addEventListener('submit', event => {
    event.preventDefault();
    const question = chatQuestion.value.trim();
    if (!question) return;
    ask(question);
    chatQuestion.value = '';
    chatQuestion.focus();
  });
  field('analyst').querySelectorAll('[data-ask]').forEach(button => button.addEventListener('click', () => {
    chatSource.value = 'sales';
    chatQuestion.value = button.dataset.ask;
    ask(chatQuestion.value);
    chatQuestion.value = '';
  }));
  let customerPage = 0;
  let selectedSegment = '';
  const priceMatches = order => {
    const price = order.sales / order.quantity / 100;
    return (!priceMin.value || price >= Number(priceMin.value)) &&
      (!priceMax.value || price <= Number(priceMax.value));
  };
  function contextMatches(order) {
    return (!year.value || order.date.startsWith(year.value)) &&
      (!region.value || order.region === region.value) &&
      (!category.value || order.category === category.value) &&
      (!city.value || order.city === city.value) &&
      (!customerType.value || order.customer_type === customerType.value) &&
      (!discount.value || discountBand(order.discount) === discount.value) &&
      (!quarter || quarterOf(order.date) === quarter) && priceMatches(order);
  }
  function renderCustomers(contextOrders) {
    const profileRows = customerProfiles(contextOrders);
    const eligible = selectedSegment ? profileRows.filter(row => row.segment === selectedSegment) : profileRows;
    const eligibleIds = new Set(eligible.map(profile => profile.id));
    const customerOrders = visible.filter(order => !selectedSegment || eligibleIds.has(order.customer_id));
    const buyers = new Set(customerOrders.map(row => row.customer_id).filter(Boolean));
    const regulars = eligible.filter(row => row.monthlyRegular);
    const status = field('customer-status');
    status.textContent = orders.some(row => row.customer_id)
      ? number.format(eligible.length) + ' identified customers in this selection · ' +
        number.format(orders.filter(row => !row.customer_id).length) + ' orders without customer IDs excluded from customer measures.'
      : 'Customer analysis needs customer_id in your CSV. Add optional city and customer_type columns for those filters.';
    stats(field('customer-stats'), [
      ['Observed buyers', number.format(buyers.size)],
      ['Monthly regulars', number.format(regulars.length)],
      ['Repeat buyers', number.format(eligible.filter(row => row.orders >= 2).length)],
      ['Average spend per buyer', buyers.size ? money(Math.round(customerOrders.reduce((sum, row) => sum + (row.customer_id ? row.sales : 0), 0) / buyers.size)) : '—'],
    ]);
    const monthly = monthlyBuyers(customerOrders);
    const max = Math.max(1, ...monthly.map(row => row.buyers));
    field('monthly-buyers').replaceChildren(...(monthly.length ? monthly.map(row => {
      const bar = element('div', undefined, 'bar-row');
      const track = element('span', undefined, 'track');
      const fill = element('i');
      fill.style.width = row.buyers / max * 100 + '%';
      track.append(fill);
      bar.append(element('span', row.month), track, element('span', number.format(row.buyers) + ' buyers', 'bar-value'));
      return bar;
    }) : [element('p', 'No identified buyers match these filters.', 'empty')]));
    const cityGroups = new Map();
    for (const order of customerOrders) {
      if (!order.customer_id) continue;
      const name = order.city || 'Unknown';
      if (!cityGroups.has(name)) cityGroups.set(name, {city: name, buyers: new Set(), orders: 0, sales: 0});
      const row = cityGroups.get(name);
      row.buyers.add(order.customer_id);
      row.orders++;
      row.sales += order.sales;
    }
    table(field('customer-cities'), ['City', 'Buyers', 'Orders', 'Net sales'],
      [...cityGroups.values()].sort((a, b) => b.sales - a.sales).map(row => {
        const button = element('button', row.city, 'text-button');
        button.type = 'button';
        button.disabled = row.city === 'Unknown';
        button.onclick = () => { city.value = row.city; selectedSegment = ''; render(); city.focus(); };
        return [button, number.format(row.buyers.size), number.format(row.orders), money(row.sales)];
      }));
    const segments = ['First-time', 'Repeat', 'Loyal', 'At risk'];
    field('customer-segments').replaceChildren(...segments.map(name => {
      const count = profileRows.filter(row => row.segment === name).length;
      const button = element('button', undefined, 'segment-card' + (selectedSegment === name ? ' active' : ''));
      button.type = 'button';
      button.setAttribute('aria-pressed', String(selectedSegment === name));
      button.append(element('span', name), element('strong', number.format(count) + ' customers'));
      button.onclick = () => { selectedSegment = selectedSegment === name ? '' : name; customerPage = 0; render(); };
      return button;
    }));
    field('clear-segment').hidden = !selectedSegment;
    const target = product.value;
    const targetCategory = orders.find(row => row.product === target)?.category;
    const purchasedIds = new Set(orders.filter(row => row.product === target).map(row => row.customer_id));
    const view = field('customer-view').value;
    let rows = view === 'opportunities' ? productOpportunities(eligible, target, targetCategory, purchasedIds) :
      view === 'regulars' ? regulars : eligible;
    const query = field('customer-query').value.trim().toLowerCase();
    if (query) rows = rows.filter(row => row.id.toLowerCase().includes(query));
    if (view !== 'opportunities') rows = [...rows].sort((a, b) => b.sales - a.sales || a.id.localeCompare(b.id));
    const start = customerPage * 15;
    if (start >= rows.length && customerPage) { customerPage = 0; }
    const offset = customerPage * 15;
    field('customer-count').textContent = view === 'opportunities' && !target
      ? 'Choose a product to see customers who have not bought it.'
      : rows.length ? (offset + 1) + '–' + Math.min(offset + 15, rows.length) + ' of ' + number.format(rows.length) + ' customers'
        : 'No customers match this view.';
    table(field('customer-table'), view === 'opportunities'
      ? ['Customer ID', 'City', 'Type', 'Relevance', 'Why shown', 'Past spend']
      : ['Customer ID', 'City', 'Type', 'Group', 'Orders', 'Active months', 'Last order', 'Spend'],
      rows.slice(offset, offset + 15).map(row => view === 'opportunities'
        ? [row.id, row.city, row.type, row.score + '/100', row.reason, money(row.sales)]
        : [row.id, row.city, row.type, row.segment, number.format(row.orders), number.format(row.months.size), row.lastDate, money(row.sales)]),
      view === 'opportunities' && !target ? 'Choose a product above to see potential buyers.' : 'No customers match these filters.');
    field('customer-prev').disabled = customerPage === 0;
    field('customer-next').disabled = offset + 15 >= rows.length;
  }
  function drawCheckpoints() {
    field('clear-checkpoints').hidden = !checkpoints.length;
    field('save-checkpoint').disabled = checkpoints.length >= 3 || !visible.length;
    field('checkpoints').replaceChildren(...checkpoints.map((entry, index) => {
      const card = element('div', undefined, 'checkpoint-card');
      const heading = element('div', undefined, 'checkpoint-heading');
      const remove = element('button', 'Remove', 'text-button');
      remove.type = 'button';
      remove.setAttribute('aria-label', 'Remove checkpoint ' + (index + 1));
      remove.onclick = () => { checkpoints.splice(index, 1); drawCheckpoints(); };
      heading.append(element('strong', 'View ' + (index + 1)), remove);
      card.append(heading, element('p', entry.label, 'note'),
        element('span', number.format(entry.buyers) + ' buyers · ' + number.format(entry.orders) + ' orders'),
        element('strong', money(entry.sales) + ' sales · ' + share(entry.margin) + ' margin'));
      return card;
    }));
  }
  field('save-checkpoint').onclick = () => {
    if (checkpoints.length >= 3 || !visible.length) return;
    const active = [year, region, category, product, city, customerType, priceMin, priceMax, discount]
      .filter(control => control.value).map(control => {
        const label = control.closest('label')?.firstChild?.textContent?.trim() || control.id;
        return label + ': ' + control.value;
      });
    if (selectedSegment) active.push('Group: ' + selectedSegment);
    if (quarter) active.push(quarter);
    const total = summarize(visible);
    checkpoints.push({label: active.join(' · ') || 'All orders', buyers: new Set(visible.map(row => row.customer_id).filter(Boolean)).size,
      orders: total.orders, sales: total.sales, margin: total.margin});
    drawCheckpoints();
  };
  field('clear-checkpoints').onclick = () => { checkpoints = []; drawCheckpoints(); };
  field('customer-query').addEventListener('input', () => { customerPage = 0; renderCustomers(orders.filter(contextMatches)); });
  field('customer-view').addEventListener('change', () => { customerPage = 0; renderCustomers(orders.filter(contextMatches)); });
  field('customer-prev').onclick = () => { customerPage--; renderCustomers(orders.filter(contextMatches)); };
  field('customer-next').onclick = () => { customerPage++; renderCustomers(orders.filter(contextMatches)); };
  field('clear-segment').onclick = () => { selectedSegment = ''; customerPage = 0; render(); };
  function showRecords() {
    if (!field('records').open) return;
    const query = field('order-query').value.trim().toLowerCase();
    const matches = sortedOrders.filter(row =>
      (!inspectionIds || inspectionIds.has(String(row.id))) &&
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
    field('clear-inspection').hidden = !inspectionIds;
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
  field('clear-inspection').onclick = () => { inspectionIds = null; page = 0; showRecords(); };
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
    inspectionIds = null;
    const contextOrders = orders.filter(contextMatches);
    const selectedIds = selectedSegment
      ? new Set(customerProfiles(contextOrders).filter(row => row.segment === selectedSegment).map(row => row.id)) : null;
    visible = orders.filter(order =>
      contextMatches(order) &&
      (!product.value || order.product === product.value) &&
      (!selectedIds || selectedIds.has(order.customer_id)));
    exporter.disabled = !visible.length;
    clear.disabled = ![year, region, category, product, city, customerType, priceMin, priceMax, discount].some(filter => filter.value) && !quarter && !selectedSegment;
    const activeFilters = [year, region, category, product, city, customerType, priceMin, priceMax, discount]
      .filter(control => control.value).length + Number(Boolean(quarter)) + Number(Boolean(selectedSegment));
    field('active-filter-count').textContent = activeFilters ? activeFilters + ' active' : 'All orders';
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
    drawCheckpoints();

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
    renderCustomers(contextOrders);
    renderAnalyst();
    if (activeTab === 'explore') explore(visible, duplicates);
  }

  function options(select, label, values) {
    const sorted = [...new Set(values)].sort((a, b) => a.localeCompare(b));
    select.replaceChildren(new Option(label, ''), ...sorted.map(value => new Option(value, value)));
  }
  function productOptions() {
    options(product, 'All products', orders.filter(order => !category.value || category.value === order.category).map(order => order.product));
  }
  function refresh(message) {
    checkpoints = [];
    chatLog.replaceChildren();
    currentQuestion = 'unusual';
    field('analyst').querySelectorAll('[data-question]').forEach(button =>
      button.setAttribute('aria-pressed', String(button.dataset.question === 'unusual')));
    options(year, 'All years', orders.map(order => order.date.slice(0, 4)));
    options(region, 'All regions', orders.map(order => order.region));
    options(category, 'All categories', orders.map(order => order.category));
    options(city, 'All cities', orders.map(order => order.city).filter(Boolean));
    options(customerType, 'All customer types', orders.map(order => order.customer_type).filter(Boolean));
    productOptions();
    const activeBands = new Set(orders.map(order => discountBand(order.discount)));
    discount.replaceChildren(new Option('All discounts', ''), ...discountBands
      .filter(band => activeBands.has(band)).map(band => new Option(band, band)));
    quarter = '';
    selectedSegment = '';
    customerPage = 0;
    for (const control of [year, region, category, product, city, customerType, priceMin, priceMax, discount]) control.value = '';
    status.textContent = message;
    status.closest('.source-banner').classList.remove('error');
    importStatus.classList.remove('error');
    inspectionIds = null;
    render();
  }
  function reset() {
    revision++;
    source.value = '';
    orders = sample;
    duplicates = 0;
    lineItems = 0;
    workbookSheets = null;
    sheetPicker.hidden = true;
    excelUnits.hidden = true;
    mappingPanel.hidden = true;
    chatSource.value = 'sales';
    chatSource.dispatchEvent(new Event('change'));
    importStatus.textContent = '';
    refresh('Demo dataset · 10,000 synthetic orders. Upload your file to analyze your own sales.');
  }
  const columnFields = [
    ['date', 'Order date *'], ['product', 'Product *'], ['sales', 'Sales *'], ['profit', 'Profit *'],
    ['id', 'Order ID'], ['region', 'Region'], ['category', 'Category'], ['discount', 'Discount'],
    ['quantity', 'Quantity'], ['customer_id', 'Customer ID'], ['city', 'City'], ['customer_type', 'Customer type'],
  ];
  function showMapping(headerRow) {
    if (!workbookSheets) return;
    const selected = workbookSheets[Number(sheetSelect.value)];
    const inspection = inspectWorkbookSheet(selected.data, {headerRow});
    headerRowInput.value = String(inspection.headerRow);
    mappingFields.replaceChildren(...columnFields.map(([key, label]) => {
      const wrapper = element('label', label);
      const select = element('select');
      select.dataset.mapField = key;
      select.append(new Option('Not in file', ''));
      inspection.headers.forEach((header, index) => select.append(new Option(
        'Column ' + (index + 1) + ': ' + String(header ?? '').slice(0, 70), String(index))));
      select.value = inspection.mapped[key] === undefined ? '' : String(inspection.mapped[key]);
      wrapper.append(select);
      return wrapper;
    }));
    mappingPanel.hidden = false;
  }
  function showImportError(message) {
    importStatus.textContent = message + ' Your previous sales data is still displayed. Check the worksheet and column mapping below.';
    importStatus.classList.add('error');
    status.textContent = 'Import failed · ' + status.textContent.replace(/^Import failed · /, '');
    status.closest('.source-banner').classList.add('error');
    if (workbookSheets) mappingPanel.open = true;
    activateTab('data', true);
  }
  function importWorkbookSheet() {
    if (!workbookSheets) return;
    try {
      const selected = workbookSheets[Number(sheetSelect.value)];
      const mapping = Object.fromEntries([...mappingFields.querySelectorAll('[data-map-field]')]
        .map(select => [select.dataset.mapField, select.value === '' ? undefined : Number(select.value)]));
      const normalized = normalizeWorkbookSheet(selected.data, {moneyUnit: moneyUnit.value,
        headerRow: Number(headerRowInput.value), mapping});
      const loaded = readOrders(normalized.csv);
      orders = loaded.orders;
      duplicates = loaded.duplicates;
      lineItems = normalized.lineItems;
      importStatus.textContent = 'Imported worksheet “' + selected.sheet + '”. ' +
        (lineItems ? number.format(lineItems) + ' repeated order IDs kept as line items. ' : '') +
        'Your file is now active in every dashboard tab.';
      mappingPanel.open = false;
      refresh('Analyzing your file: ' + source.files[0].name + ' · ' + selected.sheet + ' · ' +
        number.format(orders.length) + ' rows. Browser imports clear on reload.');
      activateTab('overview', true);
    } catch (error) {
      showImportError(error.message);
    }
  }
  source.addEventListener('change', async () => {
    const file = source.files[0];
    if (!file) return;
    const request = ++revision;
    workbookSheets = null;
    mappingPanel.hidden = true;
    sheetPicker.hidden = true;
    excelUnits.hidden = true;
    try {
      if (file.size > 8000000) throw Error('Select a file up to 8 MB.');
      if (/\.pdf$/i.test(file.name)) {
        importStatus.textContent = 'Reading PDF text…';
        const pages = await readPdf(file);
        if (request !== revision) return;
        pdfPages = pages;
        const pdfOption = chatSource.querySelector('[value="pdf"]');
        pdfOption.disabled = false;
        pdfOption.textContent = 'PDF · ' + file.name.slice(0, 50);
        chatSource.value = 'pdf';
        chatSource.dispatchEvent(new Event('change'));
        workbookSheets = null;
        sheetPicker.hidden = true;
        excelUnits.hidden = true;
        mappingPanel.hidden = true;
        importStatus.textContent = 'PDF ready: ' + pages.length + ' page' + (pages.length === 1 ? '' : 's') + ' with searchable text. Ask about it in the Analyst tab. Sales data is unchanged.';
        activateTab('analyst', true);
        return;
      }
      if (/\.xlsx?$/i.test(file.name)) {
        importStatus.textContent = 'Reading Excel workbook…';
        const xlsx = await loadExcelParser();
        const book = xlsx.read(await file.arrayBuffer(), {type: 'array', cellDates: false, dense: true});
        const sheets = book.SheetNames.map(sheet => ({sheet, data: xlsx.utils.sheet_to_json(book.Sheets[sheet],
          {header: 1, raw: true, defval: null})}));
        if (request !== revision) return;
        if (!sheets.length) throw Error('This workbook has no readable worksheets.');
        workbookSheets = sheets;
        sheetSelect.replaceChildren(...sheets.map((sheet, index) => new Option(sheet.sheet, String(index))));
        const firstValid = sheets.findIndex(sheet => {
          try { readOrders(normalizeWorkbookSheet(sheet.data).csv); return true; } catch { return false; }
        });
        if (firstValid >= 0) sheetSelect.value = String(firstValid);
        else sheetSelect.value = '0';
        moneyUnit.value = 'dollars';
        sheetPicker.hidden = sheets.length < 2;
        excelUnits.hidden = false;
        showMapping();
        importWorkbookSheet();
        return;
      }
      if (!/\.csv$/i.test(file.name)) throw Error('Choose a .csv, .xls, .xlsx, or .pdf file.');
      workbookSheets = null;
      sheetPicker.hidden = true;
      excelUnits.hidden = true;
      mappingPanel.hidden = true;
      const loaded = readOrders(await file.text());
      if (request !== revision) return;
      orders = loaded.orders;
      duplicates = loaded.duplicates;
      lineItems = 0;
      importStatus.textContent = 'Import complete. The analyst is ready to review this file.';
      refresh('Analyzing your file: ' + file.name + ' · ' + number.format(orders.length) + ' unique orders' +
        (loaded.duplicates ? ' · ' + loaded.duplicates + ' duplicate rows removed' : ''));
      activateTab('overview', true);
    } catch (error) {
      if (request === revision) showImportError(error.message);
    }
  });
  sheetSelect.addEventListener('change', () => { showMapping(); importWorkbookSheet(); });
  headerRowInput.addEventListener('change', () => {
    try { showMapping(Number(headerRowInput.value)); }
    catch (error) { showImportError(error.message); }
  });
  field('apply-mapping').addEventListener('click', importWorkbookSheet);
  moneyUnit.addEventListener('change', importWorkbookSheet);

  category.addEventListener('change', productOptions);
  for (const filter of [year, region, category, product, city, customerType, priceMin, priceMax, discount]) filter.addEventListener('change', () => {
    quarter = '';
    customerPage = 0;
    render();
  });
  clear.addEventListener('click', () => {
    for (const filter of [year, region, category, city, customerType, priceMin, priceMax, discount]) filter.value = '';
    productOptions();
    quarter = '';
    selectedSegment = '';
    customerPage = 0;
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
  root.querySelector('#restore').addEventListener('click', () => { reset(); activateTab('overview', true); });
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
      refresh('Analyzing saved workspace data · ' + number.format(orders.length) + ' orders');
    }).catch(error => {
      if (request === revision) status.textContent = error.message + ' Showing sample orders.';
    });
    window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  } else if (params.size) {
    for (const control of controls) {
      const value = params.get(control.id);
      if (control instanceof HTMLInputElement) {
        if (value && /^\d+(?:\.\d+)?$/.test(value)) control.value = value;
      } else if ([...control.options].some(option => option.value === value)) control.value = value;
      if (control === category) productOptions();
    }
    const requested = params.get('quarter');
    if (sample.some(order => quarterOf(order.date) === requested && (!year.value || order.date.startsWith(year.value)))) quarter = requested;
    render();
  }
  fromHash();
}


retail();
