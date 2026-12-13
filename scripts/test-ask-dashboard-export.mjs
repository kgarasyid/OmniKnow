import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const context = vm.createContext({ Blob, TextEncoder, URL, URLSearchParams, console });
vm.runInContext(await readFile(new URL('../dashboard-downloads.js', import.meta.url), 'utf8'), context);
vm.runInContext(`
  page = 0;
  localAskReport = {};
  category = 'All Categories';
  q = '';
  reportFrom = '2026-10-01';
  reportTo = '2026-10-31';
  dashboardWorkbookSheets = () => [{ name: 'Report scope', rows: [{}] }];
  localLearningQuery = () => new URLSearchParams({ from: reportFrom, to: reportTo });
  fetch = async () => ({ ok: true, json: async () => ({ total: 2, rows: [
    { id: 'FICTIONAL-1', name: 'Fictional One', job: 'Agent', kpiStatus: 'KPI', channel: 'Call Center', month: '2026-10' },
    { id: 'FICTIONAL-2', name: 'Fictional Two', job: 'Non Agent', kpiStatus: 'Non Agent', channel: 'Call Center', month: '2026-10' }
  ] }) });
  makeDashboardWorkbook = sheets => { exportedSheets = sheets; return new Blob([]); };
  savePdfBlob = () => {};
  notify = () => {};
`, context);
await vm.runInContext('downloadDashboardExcel()', context);
const rows = JSON.parse(vm.runInContext('JSON.stringify(exportedSheets[0].rows)', context));
assert.deepEqual(rows.map(row => [row.NIK_SIAD, row.Status_KPI, row._highlightRed]), [
  ['FICTIONAL-1', 1, false],
  ['FICTIONAL-2', 0, true]
]);
vm.runInContext(`
  reportTo = '2026-11-30';
  requestedMonths = [];
  fetch = async url => {
    const query = new URL(url, 'https://fictional.example.test').searchParams;
    requestedMonths.push(query.get('from').slice(0, 7));
    return { ok: true, json: async () => ({ total: 1, rows: [{
      id: 'FICTIONAL-' + query.get('from').slice(5, 7), name: 'Fictional', job: 'Agent',
      kpiStatus: 'KPI', channel: 'Call Center', month: query.get('from').slice(0, 7)
    }] }) };
  };
`, context);
await vm.runInContext('downloadDashboardExcel()', context);
assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(requestedMonths)', context)), ['2026-10', '2026-11']);
assert.equal(JSON.parse(vm.runInContext('JSON.stringify(exportedSheets[0].rows)', context)).length, 2);
console.log('PASS: dashboard ASK Excel includes KPI 1 and excluded KPI 0 rows.');
