import {correlation, distribution, group} from './analytics.js';

const count = new Intl.NumberFormat('en-US');
const decimal = new Intl.NumberFormat('en-US', {maximumFractionDigits: 2});
const rate = new Intl.NumberFormat('en-US', {style: 'percent', maximumFractionDigits: 2});
const currency = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', maximumFractionDigits: 2,
});
const compactCurrency = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1,
});
const metrics = {
  sales: {label: 'Net sales', min: 0, read: order => order.sales / 100, format: currency.format, tick: compactCurrency.format},
  profit: {label: 'Profit', read: order => order.profit / 100, format: currency.format, tick: compactCurrency.format},
  margin: {label: 'Order margin', read: order => order.sales ? order.profit / order.sales : null, format: rate.format},
  discount: {label: 'Discount', min: 0, max: 1, read: order => order.discount, format: rate.format},
  quantity: {label: 'Quantity', min: 0, increment: 1, read: order => order.quantity, format: decimal.format},
};

function element(tag, content, className) {
  const node = document.createElement(tag);
  if (content !== undefined) node.textContent = content;
  if (className) node.className = className;
  return node;
}

function downloadBlob(blob, filename) {
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function drawScatter(canvas, points, xMetric, yMetric) {
  const width = Math.round(canvas.clientWidth);
  const height = Math.round(canvas.clientHeight);
  if (!width || !height || !points.length) return [];

  const scale = Math.min(devicePixelRatio || 1, 3);
  canvas.width = width * scale;
  canvas.height = height * scale;
  const context = canvas.getContext('2d');
  context.scale(scale, scale);
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  context.font = '12px system-ui';
  const ticks = width < 380 ? 3 : 5;
  const xAxis = axis(points.map(point => point.x), ticks, xMetric);
  const yAxis = axis(points.map(point => point.y), ticks, yMetric);
  const [minX, maxX] = [xAxis.min, xAxis.max];
  const [minY, maxY] = [yAxis.min, yAxis.max];
  const xFormat = xMetric.tick ?? xMetric.format;
  const yFormat = yMetric.tick ?? yMetric.format;
  const left = 14 + Math.max(...yAxis.values.map(value => context.measureText(yFormat(value)).width));
  const top = 31, right = width - 16, bottom = height - 52;
  const xAt = value => left + (value - minX) / (maxX - minX) * (right - left);
  const yAt = value => bottom - (value - minY) / (maxY - minY) * (bottom - top);
  context.strokeStyle = '#dce4db';
  context.fillStyle = '#4d6156';
  for (const value of yAxis.values) {
    const y = yAt(value);
    context.beginPath();
    context.moveTo(left, y);
    context.lineTo(right, y);
    context.stroke();
    context.textAlign = 'right';
    context.textBaseline = 'middle';
    context.fillText(yFormat(value), left - 7, y);
  }
  for (const value of xAxis.values) {
    const x = xAt(value);
    context.beginPath();
    context.moveTo(x, top);
    context.lineTo(x, bottom);
    context.stroke();
    context.textAlign = x > right - 22 ? 'right' : 'center';
    context.textBaseline = 'top';
    context.fillText(xFormat(value), x, bottom + 8);
  }

  context.font = '600 13px system-ui';
  context.textAlign = 'left';
  context.fillText(yMetric.label, 9, 7);
  context.textAlign = 'center';
  context.fillText(xMetric.label, (left + right) / 2, height - 18);

  const step = Math.max(1, Math.ceil(points.length / 2400));
  const plotted = [];
  for (let i = 0; i < points.length; i += step) {
    const point = points[i];
    const cx = xAt(point.x);
    const cy = yAt(point.y);
    plotted.push({...point, cx, cy});
    context.fillStyle = point.order.profit < 0 ? '#ad493b80' : '#28795980';
    context.beginPath();
    context.arc(cx, cy, 3, 0, 2 * Math.PI);
    context.fill();
  }
  return plotted;
}

function axis(values, target, metric) {
  const first = Math.min(...values);
  const last = Math.max(...values);
  const padding = first === last ? Math.abs(first) * .08 || .1 : 0;
  const suggested = (last - first + padding * 2) / target;
  const magnitude = 10 ** Math.floor(Math.log10(suggested));
  const step = Math.max(metric.increment ?? 0,
    magnitude * [1, 2, 2.5, 5, 10].find(value => value >= suggested / magnitude));
  const low = Math.floor((first - padding) / step + 1e-9);
  const high = Math.ceil((last + padding) / step - 1e-9);
  const min = Math.max(metric.min ?? -Infinity, Math.min(low * step, first));
  const max = Math.min(metric.max ?? Infinity, Math.max(high * step, last));
  const ticks = Array.from({length: high - low + 1}, (_, i) => (i + low) * step)
    .filter(value => value >= min - step * 1e-9 && value <= max + step * 1e-9);
  return {min, max, values: ticks};
}

export function createExploration(section, drill) {
  section.innerHTML = `
    <header class="eda-heading">
      <div><h2>Exploratory analysis</h2><p class="note">Inspect relationships, distributions, and data quality for the active selection.</p></div>
      <a href="#filters">Edit filters</a>
    </header>
    <div class="stats eda-profile" id="eda-profile" aria-label="Data quality summary"></div>
    <div class="columns eda-charts">
      <section class="panel">
        <div class="panel-heading"><div><h3>Order scatter plot</h3><p class="note">Compare two measures at order level.</p></div>
          <button type="button" class="secondary compact" id="scatter-export">Download PNG</button>
        </div>
        <div class="chart-fields">
          <label>Horizontal axis<select id="scatter-x"></select></label>
          <label>Vertical axis<select id="scatter-y"></select></label>
        </div>
        <div class="plot-area">
          <canvas id="scatter-chart" role="img" aria-label="Order scatter plot" aria-describedby="scatter-summary"></canvas>
          <output class="chart-tooltip" id="scatter-tooltip" hidden></output>
        </div>
        <p class="note" id="scatter-summary" aria-live="polite"></p>
        <div class="chart-legend"><span><i></i> Break-even or profit</span><span><i class="loss"></i> Loss</span></div>
      </section>
      <section class="panel">
        <div class="panel-heading"><div><h3>Distribution</h3><p class="note">See the typical range and potential outliers.</p></div>
          <label class="metric-control">Measure<select id="histogram-metric"></select></label>
        </div>
        <div id="histogram"></div>
      </section>
    </div>
    <section class="panel">
      <div class="panel-heading"><div><h3>Region × category heatmap</h3><p class="note" id="heatmap-note">Select a cell to filter the dashboard.</p></div>
        <label class="metric-control">Measure<select id="heatmap-metric">
          <option value="margin">Weighted margin</option><option value="profit">Profit</option>
          <option value="sales">Net sales</option><option value="orders">Orders</option>
        </select></label>
      </div>
      <div class="scroller heatmap" id="heatmap" tabindex="0" aria-label="Region and category heatmap" role="region"></div>
    </section>
  `;
  const find = id => section.querySelector('#' + id);
  const profile = find('eda-profile');
  const xInput = find('scatter-x');
  const yInput = find('scatter-y');
  const histogramInput = find('histogram-metric');
  const heatmapInput = find('heatmap-metric');
  const canvas = find('scatter-chart');
  const tooltip = find('scatter-tooltip');
  const chartSummary = find('scatter-summary');
  const png = find('scatter-export');
  const histogram = find('histogram');
  const heatmap = find('heatmap');
  let rows = [];
  let points = [];
  let plotted = [];

  for (const [select, initial] of [[xInput, 'discount'], [yInput, 'margin'], [histogramInput, 'profit']]) {
    for (const [key, metric] of Object.entries(metrics)) select.add(new Option(metric.label, key));
    select.value = initial;
  }

  function draw() {
    plotted = drawScatter(canvas, points, metrics[xInput.value], metrics[yInput.value]);
    tooltip.hidden = true;
  }

  function scatter() {
    const [x, y] = [metrics[xInput.value], metrics[yInput.value]];
    points = rows.map(order => ({x: x.read(order), y: y.read(order), order}))
      .filter(point => point.x !== null && point.y !== null);
    canvas.hidden = !points.length;
    png.disabled = !points.length;
    if (!points.length) {
      tooltip.hidden = true;
      chartSummary.textContent = 'No orders have values for both axes in this selection.';
      return;
    }
    draw();
    const r = correlation(points);
    const sampled = plotted.length < points.length && plotted.length > 0;
    const coefficient = r === null ? 'Pearson r unavailable' : 'Pearson r ' + decimal.format(r);
    chartSummary.textContent = coefficient + ' · ' + count.format(points.length) + ' paired orders' +
      (sampled ? ' · ' + count.format(plotted.length) + ' points displayed' : '');
    canvas.setAttribute('aria-label', y.label + ' versus ' + x.label);
  }

  function showHistogram() {
    const metric = metrics[histogramInput.value];
    const values = rows.map(metric.read).filter(value => value !== null);
    const report = distribution(values);
    if (!report) {
      histogram.replaceChildren(element('p', 'No numeric values in this selection.', 'empty'));
      return;
    }
    const peak = Math.max(...report.bins.map(bin => bin.count));
    const bars = element('div', undefined, 'histogram-bars');
    const active = element('p', 'Focus or hover on a bar to see its range and count.', 'note histogram-active');
    report.bins.forEach((bin, i) => {
      const label = report.min === report.max ? metric.format(bin.low) :
        metric.format(bin.low) + ' to ' + metric.format(bin.high) +
        (i < report.bins.length - 1 ? ' (upper bound excluded)' : '');
      const description = label + ' · ' + count.format(bin.count) + ' orders';
      const bar = element('button', undefined, 'histogram-bin');
      bar.type = 'button';
      bar.setAttribute('aria-label', description);
      const fill = element('span');
      fill.style.height = (bin.count / peak * 100) + '%';
      bar.append(fill);
      for (const event of ['mouseenter', 'focus', 'click']) {
        bar.addEventListener(event, () => { active.textContent = description; });
      }
      bars.append(bar);
    });
    const axis = element('div', undefined, 'histogram-axis');
    axis.append(element('span', metric.format(report.min)), element('span', metric.format(report.max)));
    const stats = element('dl', undefined, 'distribution-stats');
    for (const [label, value] of [
      ['Median', metric.format(report.median)], ['Middle 50%', metric.format(report.q1) + ' to ' + metric.format(report.q3)],
      ['Potential outliers', count.format(report.outliers)],
    ]) {
      const item = element('div');
      item.append(element('dt', label), element('dd', value));
      stats.append(item);
    }
    histogram.replaceChildren(bars, axis, active, stats,
      element('p', 'Potential outliers fall beyond 1.5× the interquartile range.', 'note'));
  }

  function showHeatmap() {
    const note = find('heatmap-note');
    note.textContent = 'Select a cell to filter the dashboard. Darker colors indicate larger values. Red marks negative values.';
    if (!rows.length) {
      heatmap.replaceChildren(element('p', 'No orders match these filters.', 'empty'));
      return;
    }
    const bySize = (a, b) => b.orders - a.orders || a.label.localeCompare(b.label);
    const allRegions = group(rows, order => order.region).sort(bySize);
    const allCategories = group(rows, order => order.category).sort(bySize);
    const regions = allRegions.slice(0, 12);
    const categories = allCategories.slice(0, 8);
    if (regions.length < allRegions.length || categories.length < allCategories.length) {
      note.textContent += ' Showing the top ' + regions.length + ' regions and ' + categories.length + ' categories by order count.';
    }
    const cells = new Map(group(rows, order => JSON.stringify([order.region, order.category]))
      .map(group => [group.label, group]));
    const measure = heatmapInput.value;
    const display = regions.flatMap(region => categories.map(category =>
      cells.get(JSON.stringify([region.label, category.label]))?.[measure] ?? null));
    const extent = Math.max(...display.map(value => Math.abs(value ?? 0)), Number.EPSILON);
    const format = {margin: rate.format, profit: value => currency.format(value / 100),
      sales: value => currency.format(value / 100), orders: count.format}[measure];

    const table = element('table');
    const header = table.createTHead().insertRow();
    for (const label of ['Region', ...categories.map(category => category.label)]) {
      const cell = element('th', label);
      cell.scope = 'col';
      header.append(cell);
    }
    const body = table.createTBody();
    regions.forEach((region, rowIndex) => {
      const row = body.insertRow();
      const label = element('th', region.label);
      label.scope = 'row';
      row.append(label);
      categories.forEach((category, columnIndex) => {
        const cell = row.insertCell();
        const value = display[rowIndex * categories.length + columnIndex];
        if (value === null) {
          cell.textContent = '—';
          return;
        }
        const button = element('button', format(value), 'heatmap-cell');
        button.type = 'button';
        button.setAttribute('aria-label', region.label + ', ' + category.label + ', ' + format(value) + '. Filter orders');
        button.style.backgroundColor = `rgba(${value < 0 ? '187, 79, 63' : '68, 143, 105'}, ${.08 + .37 * Math.abs(value) / extent})`;
        button.addEventListener('click', () => drill(region.label, category.label));
        cell.append(button);
      });
    });
    heatmap.replaceChildren(table);
  }

  canvas.addEventListener('pointermove', event => {
    const box = canvas.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    let nearest;
    let distance = 100;
    for (const point of plotted) {
      const next = (point.cx - x) ** 2 + (point.cy - y) ** 2;
      if (next < distance) {
        nearest = point;
        distance = next;
      }
    }
    tooltip.hidden = !nearest;
    if (nearest) {
      const [xMetric, yMetric] = [metrics[xInput.value], metrics[yInput.value]];
      tooltip.textContent = nearest.order.product + ' · ' + xMetric.format(nearest.x) + ' / ' + yMetric.format(nearest.y);
      tooltip.style.left = Math.min(x + 12, box.width - tooltip.offsetWidth) + 'px';
      tooltip.style.top = Math.max(0, y - 38) + 'px';
    }
  });
  canvas.addEventListener('pointerleave', () => { tooltip.hidden = true; });
  png.addEventListener('click', () => canvas.toBlob(blob => downloadBlob(blob, 'retail-scatter.png')));
  xInput.addEventListener('change', scatter);
  yInput.addEventListener('change', scatter);
  histogramInput.addEventListener('change', showHistogram);
  heatmapInput.addEventListener('change', showHeatmap);
  new ResizeObserver(draw).observe(canvas);

  return (orders, duplicates) => {
    rows = orders;
    const losses = rows.filter(order => order.profit < 0).length;
    const zeroSales = rows.filter(order => order.sales === 0).length;
    const groups = new Set(rows.map(order => order.category)).size;
    profile.replaceChildren(...[
      ['Loss-making orders', count.format(losses) + (rows.length ? ' · ' + rate.format(losses / rows.length) : '')],
      ['Zero-sales orders', count.format(zeroSales)],
      ['Categories in view', count.format(groups)],
      ['Duplicates removed at import', count.format(duplicates)],
    ].map(([label, value]) => {
      const card = element('div', undefined, 'stat');
      card.append(element('span', label), element('strong', value));
      return card;
    }));
    scatter();
    showHistogram();
    showHeatmap();
  };
}
