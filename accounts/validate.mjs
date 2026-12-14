import {readFileSync} from 'node:fs';
import readExcelFile from 'read-excel-file/node';
import {readOrders} from '../dist/import.js';
import {normalizeWorkbookSheet} from '../dist/workbook.js';
try {
  let csv;
  let sheet;
  let lineItems = 0;
  if (process.argv[2] === 'xlsx') {
    const sheets = await readExcelFile(readFileSync(0));
    let lastError;
    for (const candidate of sheets) {
      try {
        const normalized = normalizeWorkbookSheet(candidate.data, {moneyUnit: process.argv[3] === 'cents' ? 'cents' : 'dollars'});
        readOrders(normalized.csv);
        csv = normalized.csv;
        sheet = candidate.sheet;
        lineItems = normalized.lineItems;
        break;
      } catch (error) { lastError = error; }
    }
    if (!csv) throw Error('No worksheet has valid order data. ' + (lastError?.message || 'Check the workbook.'));
  } else csv = readFileSync(0, 'utf8');
  const {orders} = readOrders(csv);
  console.log(JSON.stringify({order_count: orders.length, loss_count: orders.filter(row => row.profit < 0).length,
    ...(sheet ? {csv, sheet, line_items: lineItems} : {})}));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
