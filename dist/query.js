import {auditOrders} from './analyst.js';

const money = cents => new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD', maximumFractionDigits: 0}).format(cents / 100);
const count = value => new Intl.NumberFormat('en-US').format(value);
const pct = value => (value * 100).toFixed(1) + '%';
const canonical = value => String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const mention = (question, value) => {
  const q = ' ' + canonical(question) + ' ';
  const v = canonical(value);
  return v && q.includes(' ' + v + ' ');
};
const ids = rows => rows.slice(0, 1000).map(row => String(row.id));

export function answerSales(question, orders) {
  const q = canonical(question);
  if (!q) return {answer: 'Type a sales question to begin.', ids: []};
  if (!orders.length) return {answer: 'No orders match the current filters. Clear a filter or load another file.', ids: []};
  if (/\b(why|cause|predict|forecast|should|recommend|probability)\b/.test(q))
    return {answer: 'The data cannot establish a cause or forecast a purchase. Ask for observed sales, profit, buyers, losses, trends, or anomalies instead.', ids: []};

  const known = field => [...new Set(orders.map(row => row[field]).filter(Boolean))];
  const scopes = ['product', 'category', 'city', 'region', 'customer_type'];
  const named = scopes.flatMap(field => known(field).filter(value => mention(q, value)).map(value => ({field, value})));
  let rows = orders.filter(row => named.every(({field, value}) => row[field] === value));
  const years = [...q.matchAll(/\b20\d{2}\b/g)].map(match => match[0]);
  if (years.length) rows = rows.filter(row => years.some(year => row.date.startsWith(year)));
  const month = q.match(/\b(20\d{2})\s+(0?[1-9]|1[0-2])\b/);
  if (month) rows = rows.filter(row => row.date.startsWith(month[1] + '-' + month[2].padStart(2, '0')));
  const scope = [...named.map(item => item.value), ...(years.length ? [years.join(' or ')] : [])].join(', ');
  const basis = scope ? ' for ' + scope : '';
  if (!rows.length) return {answer: 'No orders match ' + (scope || 'that question') + ' within the current dashboard filters.', ids: []};

  const uniqueBuyers = selected => new Set(selected.map(row => row.customer_id).filter(Boolean)).size;
  const totals = selected => ({sales: selected.reduce((sum, row) => sum + row.sales, 0),
    profit: selected.reduce((sum, row) => sum + row.profit, 0), orders: selected.length,
    units: selected.reduce((sum, row) => sum + row.quantity, 0), buyers: uniqueBuyers(selected)});
  const total = totals(rows);
  const metric = /\b(margin|profitability)\b/.test(q) ? 'margin' :
    /\b(profit|loss|losses|losing|loss making)\b/.test(q) ? 'profit' :
    /\b(customer|customers|buyer|buyers)\b/.test(q) ? 'buyers' :
    /\b(order|orders|transaction|transactions)\b/.test(q) ? 'orders' :
    /\b(unit|units|quantity|quantities)\b/.test(q) ? 'units' : 'sales';
  const format = (value, selected = total) => metric === 'sales' || metric === 'profit' ? money(value) :
    metric === 'margin' ? (selected.sales ? pct(selected.profit / selected.sales) : 'undefined (zero sales)') : count(value);
  const valueOf = selected => metric === 'margin' ? (selected.sales ? selected.profit / selected.sales : -Infinity) : selected[metric];

  if (/\b(anomal|unusual|outlier|quality|error|issue)\w*\b/.test(q)) {
    const findings = auditOrders(rows);
    const flagged = new Set(findings.flatMap(item => item.ids));
    return {answer: findings.length
      ? findings.length + ' checks flagged' + basis + '. ' + findings.slice(0, 3).map(item => item.title + ': ' + item.detail).join(' ')
      : 'No configured quality, price, discount, or monthly sales check flagged these ' + count(rows.length) + ' rows. This does not prove the data is error-free.',
      ids: ids(rows.filter(row => flagged.has(String(row.id)))), basis: count(rows.length) + ' selected rows'};
  }
  if (/\b(loss|losses|losing|loss making|negative profit)\b/.test(q) && !/\b(by|which|where|top|worst|most)\b/.test(q)) {
    const losses = rows.filter(row => row.profit < 0);
    return {answer: count(losses.length) + ' of ' + count(rows.length) + ' rows lost money' + basis + ', with a combined loss of ' + money(-losses.reduce((sum, row) => sum + row.profit, 0)) + '.',
      ids: ids(losses), basis: count(rows.length) + ' selected rows'};
  }

  if (/\b(month|monthly|each month|every month)\b/.test(q)) {
    const second = /\b(city|cities)\b/.test(q) && !named.some(item => item.field === 'city') ? 'city' :
      /\b(segment|customer type|type of customer)\b/.test(q) && !named.some(item => item.field === 'customer_type') ? 'customer_type' :
      /\b(product|products)\b/.test(q) && !named.some(item => item.field === 'product') ? 'product' : null;
    if (second) {
      const monthly = new Map();
      for (const row of rows) {
        const month = row.date.slice(0, 7), label = row[second];
        if (!label) continue;
        if (!monthly.has(month)) monthly.set(month, new Map());
        const groups = monthly.get(month);
        if (!groups.has(label)) groups.set(label, []);
        groups.get(label).push(row);
      }
      if (!monthly.size) return {answer: 'This selection has no ' + second.replace('_', ' ') + ' values for a monthly comparison.', ids: []};
      const bottom = /\b(bottom|lowest|least|worst)\b/.test(q);
      const winners = [...monthly].sort(([a], [b]) => a.localeCompare(b)).slice(0, 24).map(([month, groups]) => {
        const ranked = [...groups].map(([label, matching]) => ({label, matching, value: totals(matching)}))
          .sort((a, b) => bottom ? valueOf(a.value) - valueOf(b.value) : valueOf(b.value) - valueOf(a.value));
        return {month, ...ranked[0]};
      });
      return {answer: (bottom ? 'Lowest' : 'Leading') + ' ' + second.replace('_', ' ') + ' by ' + metric + ' in each month' + basis + ': ' +
        winners.map(item => item.month + ' ' + item.label + ' ' + format(valueOf(item.value), item.value)).join('; ') + '.',
        ids: ids(winners.flatMap(item => item.matching)), basis: count(rows.length) + ' selected rows'};
    }
  }

  const dimension = /\b(month|monthly|trend|over time)\b/.test(q) ? 'month' :
    /\b(year|yearly)\b/.test(q) && !years.length ? 'year' :
    /\b(city|cities)\b/.test(q) && !named.some(item => item.field === 'city') ? 'city' :
    /\b(product|products|item|items)\b/.test(q) && !named.some(item => item.field === 'product') ? 'product' :
    /\b(categor|categories)\w*\b/.test(q) && !named.some(item => item.field === 'category') ? 'category' :
    /\b(region|regions)\b/.test(q) && !named.some(item => item.field === 'region') ? 'region' :
    /\b(segment|customer type|type of customer)\b/.test(q) && !named.some(item => item.field === 'customer_type') ? 'customer_type' : null;
  if (dimension) {
    const groups = new Map();
    for (const row of rows) {
      const label = dimension === 'month' ? row.date.slice(0, 7) : dimension === 'year' ? row.date.slice(0, 4) : row[dimension];
      if (!label) continue;
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(row);
    }
    if (!groups.size) return {answer: 'This file has no ' + dimension.replace('_', ' ') + ' values to compare.', ids: []};
    const ranked = [...groups].map(([label, matching]) => ({label, matching, value: totals(matching)}));
    const bottom = /\b(bottom|lowest|least|worst|losing)\b/.test(q);
    const chronological = dimension === 'month' || dimension === 'year';
    ranked.sort((a, b) => chronological
      ? a.label.localeCompare(b.label) : bottom ? valueOf(a.value) - valueOf(b.value) : valueOf(b.value) - valueOf(a.value));
    const limit = Math.min(Number(q.match(/\btop\s+(\d+)\b/)?.[1] || 3), 10);
    const shown = ranked.slice(0, chronological || /\b(all|each)\b/.test(q) ? 24 : limit);
    return {answer: (chronological ? 'Time series' : bottom ? 'Lowest ' + dimension.replace('_', ' ') + ' groups' : 'Leading ' + dimension.replace('_', ' ') + ' groups') + ' by ' + metric + basis + ': ' +
      shown.map(item => item.label + ' ' + format(valueOf(item.value), item.value)).join('; ') + '.',
      ids: ids(shown.flatMap(item => item.matching)), basis: count(rows.length) + ' selected rows; ' + ranked.length + ' groups'};
  }

  if (/\b(sales|revenue|profit|margin|order|customer|buyer|unit|quantity|total|summary|file|dataset|data|how many|how much)\b/.test(q)) {
    const summary = /\b(summary|file|dataset|data|overview)\b/.test(q);
    return {answer: summary
      ? 'This selection contains ' + count(total.orders) + ' rows' + basis + ', ' + money(total.sales) + ' net sales, ' + money(total.profit) +
        ' profit, ' + (total.sales ? pct(total.profit / total.sales) : 'undefined') + ' margin, and ' + count(total.buyers) + ' identified buyers.'
      : metric === 'margin' ? 'Profit margin' + basis + ' is ' + format(valueOf(total)) + ' (' + money(total.profit) + ' profit ÷ ' + money(total.sales) + ' sales).'
      : (metric === 'buyers' ? 'Distinct identified buyers' : metric === 'orders' ? 'Order rows' : metric === 'units' ? 'Units sold' : metric === 'profit' ? 'Profit' : 'Net sales') +
        basis + ': ' + format(valueOf(total)) + '.', ids: ids(rows), basis: count(rows.length) + ' selected rows'};
  }
  return {answer: 'I can calculate sales, profit, margin, buyers, orders, units, trends, rankings, losses, and anomaly checks. Try “Which city has the most sales?” or “Profit for Phones in 2025”.', ids: []};
}

export function answerDocument(question, pages) {
  if (!pages?.length) return {answer: 'Load a text-based PDF in the Data tab first.', pages: []};
  const stop = new Set(['what', 'which', 'where', 'when', 'does', 'this', 'that', 'from', 'about', 'tell', 'show', 'give', 'file', 'document', 'pdf', 'the', 'and', 'for', 'are', 'you', 'can', 'how', 'much', 'many']);
  const terms = canonical(question).split(' ').filter(word => word.length > 2 && !stop.has(word));
  if (!terms.length) return {answer: 'Ask about a specific term or topic in the PDF so I can find a matching passage.', pages: []};
  const ranked = pages.map(page => ({...page, score: terms.reduce((score, term) => score + (canonical(page.text).includes(term) ? 1 : 0), 0)}))
    .filter(page => page.score > 0).sort((a, b) => b.score - a.score || a.number - b.number);
  if (!ranked.length) return {answer: 'I could not find those terms in the extracted PDF text. Try a term used in the document.', pages: []};
  const found = ranked.slice(0, 3);
  return {answer: 'Matching passages: ' + found.map(page => {
    const lower = page.text.toLowerCase();
    const index = Math.min(...terms.map(term => lower.indexOf(term)).filter(index => index >= 0));
    const start = Math.max(0, index - 90);
    return 'Page ' + page.number + ': “' + page.text.slice(start, start + 270).trim() + (page.text.length > start + 270 ? '…' : '') + '”';
  }).join(' '), pages: found.map(page => page.number)};
}
