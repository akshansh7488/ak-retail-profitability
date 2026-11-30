export const categories = {
  Furniture: ['Chairs', 'Desks', 'Shelving', 'Tables'],
  Office: ['Binders', 'Paper', 'Storage', 'Supplies'],
  Technology: ['Accessories', 'Monitors', 'Phones', 'Printers'],
};

export function generateOrders(size = 10000) {
  let seed = 240826;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const pick = list => list[Math.floor(random() * list.length)];
  return Array.from({length: size}, (_, index) => {
    const category = pick(Object.keys(categories));
    const product = pick(categories[category]);
    const region = pick(['Central', 'East', 'South', 'West']);
    const month = Math.floor(random() * 24);
    const date = new Date(Date.UTC(2024, month, 1 + Math.floor(random() * 28))).toISOString().slice(0, 10);
    const discount = pick([0, 0, .05, .10, .15, .20, .30, .40]);
    const quantity = 1 + Math.floor(random() * 5);
    const base = {Furniture: 190, Office: 42, Technology: 160}[category];
    const listed = Math.round(base * quantity * (.55 + random()) * 100);
    const sales = Math.round(listed * (1 - discount));
    const costs = {Furniture: .75, Office: .56, Technology: .67}[category];
    const profit = sales - Math.round(listed * (costs + .18 * random()));
    return {id: index + 1, date, region, category, product, discount, quantity, sales, profit};
  });
}

export function summarize(orders) {
  const result = orders.reduce((total, order) => {
    total.sales += order.sales;
    total.profit += order.profit;
    return total;
  }, {sales: 0, profit: 0});
  return {...result, orders: orders.length, margin: result.sales ? result.profit / result.sales : null};
}

export function group(orders, key) {
  const groups = new Map();
  for (const order of orders) {
    const label = key(order);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(order);
  }
  return [...groups].map(([label, rows]) => ({label, ...summarize(rows)}));
}

