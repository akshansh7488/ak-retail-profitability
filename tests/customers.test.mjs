import test from 'node:test';
import assert from 'node:assert/strict';
import {generateOrders} from '../dist/analytics.js';
import {readOrders} from '../dist/import.js';
import {customerProfiles, monthlyBuyers, productOpportunities} from '../dist/customers.js';

test('sample customer IDs have consistent cities and types and repeat histories', () => {
  const orders = generateOrders();
  const profiles = customerProfiles(orders);
  assert.equal(orders.length, 10000);
  assert.equal(profiles.length, 400);
  assert.ok(profiles.every(row => row.orders >= 2 && row.city !== 'Unknown' && row.type !== 'Unknown'));
  assert.ok(monthlyBuyers(orders).length === 24);
});

test('customer columns round trip while older order CSV remains valid', () => {
  const columns = 'id,date,region,category,product,discount,quantity,sales,profit';
  const legacy = readOrders(columns + '\n1,2025-01-01,West,Office,Paper,0,2,200,50');
  assert.equal(legacy.orders[0].customer_id, undefined);
  assert.equal(customerProfiles(legacy.orders).length, 0);
  const newer = readOrders(columns + ',customer_id,city,customer_type\n1,2025-01-01,West,Office,Paper,0,2,200,50,C1,Seattle,Consumer');
  assert.equal(newer.orders[0].city, 'Seattle');
  assert.equal(customerProfiles(newer.orders).length, 1);
});

test('product opportunities exclude prior buyers and rank category activity', () => {
  const rows = [
    {customer_id:'a', city:'Seattle', customer_type:'Consumer', product:'Paper', category:'Office', date:'2025-06-01', sales:100},
    {customer_id:'a', city:'Seattle', customer_type:'Consumer', product:'Binders', category:'Office', date:'2025-06-10', sales:100},
    {customer_id:'b', city:'Boston', customer_type:'Corporate', product:'Chairs', category:'Furniture', date:'2025-06-01', sales:100},
    {customer_id:'c', city:'Boston', customer_type:'Corporate', product:'Binders', category:'Office', date:'2025-06-01', sales:100},
  ];
  const opportunities = productOpportunities(customerProfiles(rows), 'Paper', 'Office', new Set(['a']));
  assert.deepEqual(opportunities.map(row => row.id), ['c', 'b']);
  assert.ok(opportunities[0].reason.includes('office order'));
  assert.ok(opportunities[0].score > opportunities[1].score);
});

test('monthly buyer counts deduplicate multiple orders from the same customer', () => {
  const rows = [
    {customer_id:'a', date:'2025-01-01'}, {customer_id:'a', date:'2025-01-20'},
    {customer_id:'b', date:'2025-01-21'}, {customer_id:'a', date:'2025-02-01'},
  ];
  assert.deepEqual(monthlyBuyers(rows), [{month:'2025-01', buyers:2}, {month:'2025-02', buyers:1}]);
});
