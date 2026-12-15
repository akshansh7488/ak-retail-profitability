import {mkdirSync, writeFileSync} from 'node:fs';
import XLSX from '@e965/xlsx';
import {generateOrders} from '../dist/analytics.js';

const output = new URL('../dist/downloads/', import.meta.url);
mkdirSync(output, {recursive: true});
const orders = generateOrders(500).map((row, index) => ({...row,
  id: 'P-' + String(index + 1).padStart(4, '0'), date: '2026' + row.date.slice(4)}));
const columns = ['id', 'date', 'region', 'category', 'product', 'discount', 'quantity', 'sales', 'profit',
  'customer_id', 'city', 'customer_type'];
const csvCell = value => '"' + String(value ?? '').replaceAll('"', '""') + '"';
const csv = [columns.join(','), ...orders.map(row => columns.map(column => csvCell(row[column])).join(','))].join('\n') + '\n';
writeFileSync(new URL('retail-practice-500.csv', output), csv);

const headers = ['Order ID', 'Order Date', 'Region', 'Category', 'Product Name', 'Discount', 'Quantity',
  'Sales', 'Profit', 'Customer ID', 'City', 'Segment'];
const excel = [headers, ...orders.map(row => [row.id, row.date, row.region, row.category, row.product,
  row.discount, row.quantity, row.sales / 100, row.profit / 100, row.customer_id, row.city, row.customer_type])];
const book = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
  ['Retail practice data'], ['500 synthetic orders for testing Retail Profitability Studio.'],
  ['Open the Orders worksheet. Sales and profit are USD dollars.'],
]), 'Read me');
XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(excel), 'Orders');
writeFileSync(new URL('retail-practice-500.xlsx', output), XLSX.write(book, {type: 'buffer', bookType: 'xlsx'}));
