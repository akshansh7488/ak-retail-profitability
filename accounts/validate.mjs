import {readFileSync} from 'node:fs';
import XLSX from '@e965/xlsx';
import {readOrders} from '../dist/import.js';
import {normalizeWorkbookSheet} from '../dist/workbook.js';
try {
  let csv;
  let sheet;
  let lineItems = 0;
  if (process.argv[2] === 'excel') {
    const book = XLSX.read(readFileSync(0), {type: 'buffer', cellDates: false, dense: true});
    const sheets = book.SheetNames.map(sheet => ({sheet, data: XLSX.utils.sheet_to_json(book.Sheets[sheet],
      {header: 1, raw: true, defval: null})}));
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
