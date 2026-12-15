import test from 'node:test';
import assert from 'node:assert/strict';
import XLSX from '@e965/xlsx';
import {readFileSync} from 'node:fs';
import {readOrders} from '../dist/import.js';
import {inspectWorkbookSheet, normalizeWorkbookSheet} from '../dist/workbook.js';
import {auditOrders, answerAnalyst} from '../dist/analyst.js';
import {answerSales, answerDocument} from '../dist/query.js';

function sheets(path) {
  const book = XLSX.read(readFileSync(path), {type: 'buffer', cellDates: false, dense: true});
  return book.SheetNames.map(sheet => ({sheet, data: XLSX.utils.sheet_to_json(book.Sheets[sheet],
    {header: 1, raw: true, defval: null})}));
}

test('Excel sheets map common retail headers, dates, dollars, and repeated order lines', async () => {
  const workbook = sheets('tests/fixtures/retail.xlsx');
  assert.deepEqual(workbook.map(sheet => sheet.sheet), ['Read me', 'Orders']);
  const normalized = normalizeWorkbookSheet(workbook[1].data);
  const {orders} = readOrders(normalized.csv);
  assert.equal(normalized.lineItems, 1);
  assert.deepEqual(orders.map(row => row.id), ['O-1', 'O-1#row3', 'O-2']);
  assert.deepEqual(orders.map(row => row.sales), [2050, 3000, 10000]);
  assert.equal(orders[0].date, '2025-01-02');
  assert.equal(orders[2].customer_type, 'Corporate');
});

test('Excel money-unit choice and missing columns are explicit', async () => {
  const workbook = sheets('tests/fixtures/retail.xlsx');
  const cents = readOrders(normalizeWorkbookSheet(workbook[1].data, {moneyUnit:'cents'}).csv).orders;
  assert.equal(cents[0].sales, 21);
  assert.throws(() => normalizeWorkbookSheet(workbook[0].data), /Map these required columns/);
});

test('custom Excel column mapping analyzes a small profit file without optional fields', () => {
  const rows = [['Store sales report'], ['When', 'Item label', 'Revenue value', 'Net result'],
    ['2026-04-02', 'Mug', 14.5, 3.25], ['2026-04-03', 'Pen', 8, -1]];
  assert.equal(inspectWorkbookSheet(rows, {headerRow: 2}).headerRow, 2);
  const normalized = normalizeWorkbookSheet(rows, {headerRow: 2,
    mapping: {date: 0, product: 1, sales: 2, profit: 3}});
  const {orders} = readOrders(normalized.csv);
  assert.equal(orders.length, 2);
  assert.deepEqual(orders.map(row => row.id), ['row-3', 'row-4']);
  assert.equal(orders[0].region, 'Unspecified');
  assert.equal(orders[0].sales, 1450);
  assert.equal(orders[1].profit, -100);
});

test('downloadable practice Excel and CSV contain the same 500 orders', () => {
  const workbook = sheets('dist/downloads/retail-practice-500.xlsx');
  const excel = readOrders(normalizeWorkbookSheet(workbook[1].data).csv).orders;
  const csv = readOrders(readFileSync('dist/downloads/retail-practice-500.csv', 'utf8')).orders;
  assert.equal(excel.length, 500);
  assert.equal(csv.length, 500);
  assert.deepEqual(excel, csv);
});

test('legacy XLS workbook imports the same orders and dates', () => {
  const workbook = sheets('tests/fixtures/retail.xls');
  const {orders} = readOrders(normalizeWorkbookSheet(workbook[1].data).csv);
  assert.equal(orders.length, 3);
  assert.equal(orders[0].date, '2025-01-02');
  assert.equal(orders[0].sales, 2050);
});

test('sales questions calculate filtered answers and disclose unsupported claims', () => {
  const orders = readOrders('id,date,region,category,product,discount,quantity,sales,profit,customer_id,city,customer_type\n' +
    '1,2025-01-01,West,Office,Paper,0,1,10000,1000,C1,Seattle,Consumer\n' +
    '2,2025-02-01,West,Office,Paper,0,1,5000,-1000,C2,Seattle,Corporate\n' +
    '3,2025-02-01,East,Tech,Phones,0,1,9000,2000,C3,Boston,Consumer').orders;
  assert.match(answerSales('How much profit in Seattle?', orders).answer, /\$0/);
  assert.match(answerSales('Which city has the most sales?', orders).answer, /Seattle \$150/);
  assert.match(answerSales('How many buyers for Paper?', orders).answer, /2/);
  assert.match(answerSales('Which city has the most sales each month?', orders).answer, /2025-01 Seattle \$100/);
  assert.deepEqual(answerSales('Losses in Boston', orders).ids, []);
  assert.match(answerSales('Why did Paper lose money?', orders).answer, /cannot establish a cause/);
  assert.match(answerSales('What is in this file?', orders).answer, /3 rows/);
});

test('PDF questions return source pages and do not invent absent facts', () => {
  const pages = [{number: 1, text: 'Margin review for Paper in Seattle.'}, {number: 2, text: 'Returns drove a loss in Boston.'}];
  assert.deepEqual(answerDocument('What does the PDF say about returns?', pages).pages, [2]);
  assert.match(answerDocument('revenue forecast', pages).answer, /could not find/);
});

test('analyst findings give evidence and keep questions tied to selected rows', () => {
  const orders = readOrders('id,date,region,category,product,discount,quantity,sales,profit,customer_id,city\n' +
    '1,2025-01-01,West,Office,Paper,0,1,0,-100,C1,Seattle\n' +
    '2,2025-01-02,West,Office,Paper,0.4,1,100,-50,C2,Seattle\n' +
    '3,2025-01-03,East,Office,Binders,0,1,100,120,,').orders;
  const findings = auditOrders(orders, {duplicates:1, lineItems:2});
  assert.ok(findings.some(item => item.title === 'Duplicate rows removed'));
  assert.ok(findings.some(item => item.title === 'Repeated order IDs in Excel'));
  assert.deepEqual(findings.find(item => item.title === 'Orders with zero sales').ids, ['1']);
  assert.deepEqual(findings.find(item => item.title === 'Profit exceeds sales').ids, ['3']);
  assert.match(answerAnalyst('losses', orders, findings), /Paper/);
  assert.match(answerAnalyst('city', orders, findings), /Seattle/);
});
