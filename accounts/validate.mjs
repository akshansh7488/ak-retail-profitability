import {readFileSync} from 'node:fs';
import {readOrders} from '../dist/import.js';
try {
  const {orders} = readOrders(readFileSync(0, 'utf8'));
  console.log(JSON.stringify({order_count: orders.length, loss_count: orders.filter(row => row.profit < 0).length}));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
