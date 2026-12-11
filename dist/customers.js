// All customer measures come from observed orders. There is no prediction model.
export function customerProfiles(orders, asOf = orders.reduce((latest, row) => row.date > latest ? row.date : latest, '')) {
  const profiles = new Map();
  const cutoff90 = asOf ? new Date(asOf + 'T00:00:00Z').getTime() - 90 * 86400000 : 0;
  const cutoff180 = asOf ? new Date(asOf + 'T00:00:00Z').getTime() - 180 * 86400000 : 0;
  const cutoffSixMonths = asOf ? new Date(asOf.slice(0, 7) + '-01T00:00:00Z') : null;
  if (cutoffSixMonths) cutoffSixMonths.setUTCMonth(cutoffSixMonths.getUTCMonth() - 5);
  for (const order of orders) {
    if (!order.customer_id) continue;
    let profile = profiles.get(order.customer_id);
    if (!profile) {
      profile = {id: order.customer_id, city: order.city || 'Unknown', type: order.customer_type || 'Unknown',
        orders: 0, sales: 0, profit: 0, lastDate: '', months: new Set(), recentMonths: new Set(),
        products: new Set(), categories: new Map(), discounts: 0};
      profiles.set(order.customer_id, profile);
    }
    profile.orders++;
    profile.sales += order.sales;
    profile.profit += order.profit;
    if (order.date > profile.lastDate) {
      profile.lastDate = order.date;
      profile.city = order.city || profile.city;
      profile.type = order.customer_type || profile.type;
    }
    profile.months.add(order.date.slice(0, 7));
    if (cutoffSixMonths && order.date >= cutoffSixMonths.toISOString().slice(0, 10))
      profile.recentMonths.add(order.date.slice(0, 7));
    profile.products.add(order.product);
    profile.categories.set(order.category, (profile.categories.get(order.category) || 0) + 1);
    if (order.discount > 0) profile.discounts++;
  }
  return [...profiles.values()].map(profile => {
    const last = new Date(profile.lastDate + 'T00:00:00Z').getTime();
    const segment = profile.orders === 1 ? 'First-time' :
      profile.orders >= 3 && last < cutoff180 ? 'At risk' :
      profile.orders >= 6 && last >= cutoff90 ? 'Loyal' : 'Repeat';
    return {...profile, segment, monthlyRegular: profile.recentMonths.size >= 3,
      averageOrder: Math.round(profile.sales / profile.orders)};
  });
}

export function monthlyBuyers(orders) {
  const months = new Map();
  for (const order of orders) {
    if (!order.customer_id) continue;
    const month = order.date.slice(0, 7);
    if (!months.has(month)) months.set(month, new Set());
    months.get(month).add(order.customer_id);
  }
  return [...months].sort(([a], [b]) => a.localeCompare(b)).map(([month, buyers]) => ({month, buyers: buyers.size}));
}

export function productOpportunities(profiles, product, category, purchasedIds) {
  if (!product) return [];
  return profiles.filter(profile => !purchasedIds.has(profile.id)).map(profile => {
    const categoryOrders = profile.categories.get(category) || 0;
    const score = Math.min(100, 20 + Math.min(40, categoryOrders * 10) +
      Math.min(20, profile.recentMonths.size * 5) + Math.min(20, profile.orders * 2));
    const reasons = [];
    if (categoryOrders) reasons.push(categoryOrders + ' ' + category.toLowerCase() + ' order' + (categoryOrders === 1 ? '' : 's'));
    if (profile.recentMonths.size) reasons.push('active in ' + profile.recentMonths.size + ' recent month' + (profile.recentMonths.size === 1 ? '' : 's'));
    if (!reasons.length) reasons.push(profile.orders + ' past order' + (profile.orders === 1 ? '' : 's'));
    return {...profile, score, reason: reasons.join(' · ')};
  }).sort((a, b) => b.score - a.score || b.sales - a.sales || a.id.localeCompare(b.id));
}
