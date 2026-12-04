// Build two private October ASK review workbooks from the existing cleaning CSVs.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {SpreadsheetFile, Workbook} from '@oai/artifact-tool';

const root = new URL('../', import.meta.url);
const output = new URL('private-data/ask-clean-2026/2026-10/', root);
const raw = new URL('private-data/ask-raw-2026/Data Attitude Skill Knowledge - OKT 2026.xlsx', root);
const python = process.env.ASK_PYTHON || 'python3';
const {stdout} = await promisify(execFile)(python, ['-B', fileURLToPath(new URL('prepare-ask-review.py', import.meta.url)),
  fileURLToPath(raw), fileURLToPath(output)], {maxBuffer: 64 * 1024 * 1024, timeout: 180000});
const {data, notes} = JSON.parse(stdout);

function addSheet(book, name, headers, rows) {
  const sheet = book.worksheets.add(name);
  sheet.showGridLines = false;
  sheet.getRangeByIndexes(0, 0, 1, headers.length).values = [headers];
  const header = sheet.getRangeByIndexes(0, 0, 1, headers.length);
  header.format.fill = '#233B50';
  header.format.font = {name: 'Helvetica Neue', size: 10, bold: true, color: '#FFFFFF'};
  header.format.rowHeight = 30;
  header.format.wrapText = true;
  sheet.freezePanes.freezeRows(1);
  for (let start = 0; start < rows.length; start += 400) {
    const batch = rows.slice(start, start + 400);
    sheet.getRangeByIndexes(start + 1, 0, batch.length, headers.length).values = batch;
  }
  sheet.getRangeByIndexes(0, 0, rows.length + 1, headers.length).format.font.name = 'Helvetica Neue';
  for (let col = 0; col < headers.length; col++) {
    const title = headers[col];
    const width = /name|penjelasan|perubahan|source file|sumber/i.test(title) ? 30 :
      /recommendation|mitra pengelola|unit third party/i.test(title) ? 26 : 16;
    sheet.getRangeByIndexes(0, col, rows.length + 1, 1).format.columnWidth = width;
  }
  return sheet;
}

const cleanBook = Workbook.create();
addSheet(cleanBook, 'Data ASK', data.headers, data.rows);
const cleanFile = await SpreadsheetFile.exportXlsx(cleanBook);
await cleanFile.save(fileURLToPath(new URL('ASK_Data_Clean_2026-10.xlsx', output)));

const noteBook = Workbook.create();
for (const [name, matrix] of [['Ringkasan', notes.summary], ['Catatan Perubahan', notes.changes],
                               ['Temuan', notes.issues]]) {
  addSheet(noteBook, name, matrix[0], matrix.slice(1));
}
addSheet(noteBook, 'Kolom Terpilih', notes.selected.headers, notes.selected.rows);
const noteFile = await SpreadsheetFile.exportXlsx(noteBook);
await noteFile.save(fileURLToPath(new URL('ASK_Catatan_Cleaning_2026-10.xlsx', output)));
console.log(JSON.stringify({cleanRows: data.rows.length, cleanColumns: data.headers.length,
  noteRows: notes.selected.rows.length, changes: notes.changes.length - 1,
  issues: notes.issues.length - 1}));
