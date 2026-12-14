import test from 'node:test';
import assert from 'node:assert/strict';
import readExcelFile from 'read-excel-file/node';
import {readOrders} from '../dist/import.js';
import {normalizeWorkbookSheet} from '../dist/workbook.js';
import {auditOrders, answerAnalyst} from '../dist/analyst.js';

test('Excel sheets map common retail headers, dates, dollars, and repeated order lines', async () => {
  const sheets = await readExcelFile('tests/fixtures/retail.xlsx');
  assert.deepEqual(sheets.map(sheet => sheet.sheet), ['Read me', 'Orders']);
  const normalized = normalizeWorkbookSheet(sheets[1].data);
  const {orders} = readOrders(normalized.csv);
  assert.equal(normalized.lineItems, 1);
  assert.deepEqual(orders.map(row => row.id), ['O-1', 'O-1#row3', 'O-2']);
  assert.deepEqual(orders.map(row => row.sales), [2050, 3000, 10000]);
  assert.equal(orders[0].date, '2025-01-02');
  assert.equal(orders[2].customer_type, 'Corporate');
});

test('Excel money-unit choice and missing columns are explicit', async () => {
  const sheets = await readExcelFile('tests/fixtures/retail.xlsx');
  const cents = readOrders(normalizeWorkbookSheet(sheets[1].data, {moneyUnit:'cents'}).csv).orders;
  assert.equal(cents[0].sales, 21);
  assert.throws(() => normalizeWorkbookSheet(sheets[0].data), /Missing required columns/);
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
