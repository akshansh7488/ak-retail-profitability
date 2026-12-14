import {quantile} from './analytics.js';

const money = cents => new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD', maximumFractionDigits: 0}).format(cents / 100);
const count = value => new Intl.NumberFormat('en-US').format(value);
const finding = (kind, title, detail, next, rows = []) =>
  ({kind, title, detail, next, ids: rows.map(row => String(row.id))});

function median(values) {
  if (!values.length) return 0;
  return quantile([...values].sort((a, b) => a - b), .5);
}

export function auditOrders(orders, {duplicates = 0, lineItems = 0} = {}) {
  const findings = [];
  if (!orders.length) return findings;
  if (duplicates) findings.push(finding('quality', 'Duplicate rows removed',
    count(duplicates) + ' exact duplicate rows were removed during import.',
    'Check whether your export includes the same row more than once.'));
  if (lineItems) findings.push(finding('quality', 'Repeated order IDs in Excel',
    count(lineItems) + ' distinct line items shared an order ID. Unique row suffixes kept their product detail.',
    'Treat order counts here as line item counts for this workbook.'));

  const noCustomer = orders.filter(row => !row.customer_id);
  const noCity = orders.filter(row => row.customer_id && !row.city);
  if (noCustomer.length || noCity.length) findings.push(finding('quality', 'Customer data gaps',
    count(noCustomer.length) + ' rows lack a customer ID; ' + count(noCity.length) + ' identified rows lack a city.',
    'Add pseudonymous customer_id and city columns to improve buyer and city analysis.', [...noCustomer, ...noCity]));

  const zeroSales = orders.filter(row => row.sales === 0 && row.quantity > 0);
  if (zeroSales.length) findings.push(finding('quality', 'Orders with zero sales',
    count(zeroSales.length) + ' rows have positive quantity but zero net sales.',
    'Check whether these are giveaways, returns, or missing sales values.', zeroSales));

  const profitAboveSales = orders.filter(row => row.profit > row.sales);
  if (profitAboveSales.length) findings.push(finding('quality', 'Profit exceeds sales',
    count(profitAboveSales.length) + ' rows show more profit than net sales.',
    'Verify cost and profit units or any accounting adjustments.', profitAboveSales));

  const noDiscountLosses = orders.filter(row => row.discount === 0 && row.profit < 0);
  if (noDiscountLosses.length) findings.push(finding('margin', 'Losses without a discount',
    count(noDiscountLosses.length) + ' full-price rows lost ' + money(-noDiscountLosses.reduce((sum, row) => sum + row.profit, 0)) + '.',
    'Review costs, returns, and product pricing; discounting does not explain these losses.', noDiscountLosses));

  const highDiscountLosses = orders.filter(row => row.discount >= .3 && row.profit < 0);
  if (highDiscountLosses.length) findings.push(finding('margin', 'High-discount losses',
    count(highDiscountLosses.length) + ' rows with discounts of at least 30% lost ' +
      money(-highDiscountLosses.reduce((sum, row) => sum + row.profit, 0)) + '.',
    'Compare margin by product and discount band before changing prices.', highDiscountLosses));

  const categories = new Map();
  for (const row of orders) {
    if (!categories.has(row.category)) categories.set(row.category, []);
    categories.get(row.category).push(row);
  }
  const unusualPrices = [];
  for (const rows of categories.values()) {
    if (rows.length < 20) continue;
    const sorted = rows.map(row => row.sales / row.quantity).sort((a, b) => a - b);
    const q1 = quantile(sorted, .25), q3 = quantile(sorted, .75);
    const iqr = q3 - q1;
    if (!iqr) continue;
    const low = Math.max(0, q1 - 3 * iqr), high = q3 + 3 * iqr;
    unusualPrices.push(...rows.filter(row => row.sales / row.quantity < low || row.sales / row.quantity > high));
  }
  if (unusualPrices.length) findings.push(finding('outlier', 'Unusual unit prices',
    count(unusualPrices.length) + ' rows are beyond 3× the category interquartile range.',
    'Inspect quantities, currency units, and unusually priced products.', unusualPrices));

  const months = new Map();
  for (const row of orders) {
    const month = row.date.slice(0, 7);
    if (!months.has(month)) months.set(month, []);
    months.get(month).push(row);
  }
  if (months.size >= 6) {
    const sales = [...months.values()].map(rows => rows.reduce((sum, row) => sum + row.sales, 0));
    const midpoint = median(sales);
    const mad = median(sales.map(value => Math.abs(value - midpoint)));
    if (mad) {
      const unusual = [...months].filter(([, rows]) =>
        Math.abs(rows.reduce((sum, row) => sum + row.sales, 0) - midpoint) > 3.5 * 1.4826 * mad);
      for (const [month, rows] of unusual.slice(0, 3)) findings.push(finding('trend', 'Unusual sales month: ' + month,
        month + ' recorded ' + money(rows.reduce((sum, row) => sum + row.sales, 0)) +
          ' in sales, far from the monthly median of ' + money(midpoint) + '.',
        'Check seasonal events, promotions, missing exports, and product or city mix.', rows));
    }
  }
  return findings;
}

export function answerAnalyst(question, orders, findings) {
  if (!orders.length) return 'No orders match the current filters. Clear a filter or load another file.';
  if (question === 'unusual') return findings.length
    ? 'I found ' + findings.length + ' things to review. Start with “' + findings[0].title + '”: ' + findings[0].detail
    : 'None of the current quality, price, discount, or monthly sales checks found an unusual result. This does not guarantee the data is error-free.';
  if (question === 'losses') {
    const losses = orders.filter(row => row.profit < 0);
    if (!losses.length) return 'No order in this selection has negative profit.';
    const products = new Map();
    for (const row of losses) {
      if (!products.has(row.product)) products.set(row.product, {profit: 0, count: 0});
      const item = products.get(row.product);
      item.profit += row.profit;
      item.count++;
    }
    const [name, worst] = [...products].sort((a, b) => a[1].profit - b[1].profit)[0];
    return count(losses.length) + ' orders lost money. ' + name + ' contributed the largest total loss: ' +
      money(-worst.profit) + ' across ' + count(worst.count) + ' loss-making rows.';
  }
  if (question === 'city') {
    const cities = new Map();
    for (const row of orders) {
      if (!row.city) continue;
      if (!cities.has(row.city)) cities.set(row.city, {sales: 0, buyers: new Set()});
      cities.get(row.city).sales += row.sales;
      if (row.customer_id) cities.get(row.city).buyers.add(row.customer_id);
    }
    if (!cities.size) return 'No city values are available. Add a city column to compare demand by location.';
    const [name, best] = [...cities].sort((a, b) => b[1].sales - a[1].sales)[0];
    return name + ' has the most net sales in this selection: ' + money(best.sales) +
      ' from ' + count(best.buyers.size) + ' identified buyers. Sales alone do not show market size.';
  }
  return findings.length ? 'First, ' + findings[0].next :
    'Next, compare customer groups, city demand, and margins by product. Save checkpoints before changing filters.';
}
