import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { analyzeCsv, parseCsv } from '../csv-utils.js';
import {
  buildReport,
  reportToJson,
  reportToCsv,
  csvCell,
  reportFileName,
  DEFINITIONS,
} from '../report.js';

const sample = readFileSync(
  fileURLToPath(new URL('../examples/sample-dirty.csv', import.meta.url)),
  'utf8'
);
const META = { fileName: 'sample-dirty.csv', generatedAt: '2026-12-09T00:00:00.000Z' };

test('report summarises the sample file', () => {
  const report = buildReport(analyzeCsv(sample), META);
  assert.deepEqual(report.summary, {
    dataRows: 8,
    columns: 4,
    missingCells: 5,
    duplicateRows: 2,
  });
  assert.equal(report.file, 'sample-dirty.csv');
  assert.equal(report.generatedAt, META.generatedAt);
});

test('report lists every column with position, count and percentage', () => {
  const report = buildReport(analyzeCsv(sample), META);
  assert.deepEqual(report.columns, [
    { position: 1, name: 'id', missing: 0, missingPercent: 0 },
    { position: 2, name: 'name', missing: 0, missingPercent: 0 },
    { position: 3, name: 'email', missing: 4, missingPercent: 50 },
    { position: 4, name: 'score', missing: 1, missingPercent: 12.5 },
  ]);
});

test('report duplicate rows use spreadsheet row numbers', () => {
  const report = buildReport(analyzeCsv(sample), META);
  assert.deepEqual(report.duplicateRows, [
    { row: 5, duplicateOf: 3 },
    { row: 9, duplicateOf: 3 },
  ]);
});

test('report includes header warnings and the counting definitions', () => {
  const report = buildReport(analyzeCsv('name,name,\n1,2,3\n'), META);
  assert.deepEqual(
    report.headerWarnings.map((w) => w.type),
    ['blank', 'duplicate']
  );
  assert.equal(report.headerWarnings[1].name, 'name');
  assert.equal('name' in report.headerWarnings[0], false, 'blank warnings have no name');
  assert.deepEqual(report.definitions, DEFINITIONS);
});

test('the same input always produces the same report', () => {
  const a = reportToJson(buildReport(analyzeCsv(sample), META));
  const b = reportToJson(buildReport(analyzeCsv(sample), META));
  assert.equal(a, b);
});

test('JSON report is valid JSON that round-trips', () => {
  const report = buildReport(analyzeCsv(sample), META);
  assert.deepEqual(JSON.parse(reportToJson(report)), report);
});

test('CSV report is valid CSV with four fields on every line', () => {
  // Read it back with this project's own parser.
  const csv = reportToCsv(buildReport(analyzeCsv(sample), META));
  const { headers, rows } = parseCsv(csv);
  assert.deepEqual(headers, ['section', 'item', 'value', 'detail']);
  for (const row of rows) assert.equal(row.length, 4);
  assert.deepEqual(rows.slice(0, 4), [
    ['summary', 'data_rows', '8', ''],
    ['summary', 'columns', '4', ''],
    ['summary', 'missing_cells', '5', ''],
    ['summary', 'duplicate_rows', '2', ''],
  ]);
  assert.deepEqual(rows[6], ['column_missing', '3: email', '4', '50%']);
  assert.deepEqual(rows.at(-1), ['duplicate_row', '9', '', 'duplicate of row 3']);
});

test('CSV report survives column names with commas, quotes and newlines', () => {
  const report = buildReport(analyzeCsv('"a, b","say ""hi""","line\nbreak"\n1,2,3\n'), META);
  const { rows } = parseCsv(reportToCsv(report));
  const items = rows.filter((r) => r[0] === 'column_missing').map((r) => r[1]);
  assert.deepEqual(items, ['1: a, b', '2: say "hi"', '3: line\nbreak']);
});

test('csvCell neutralises spreadsheet formulas', () => {
  assert.equal(csvCell('=HYPERLINK("http://x")'), `"'=HYPERLINK(""http://x"")"`);
  assert.equal(csvCell('+1'), "'+1");
  assert.equal(csvCell('-cmd'), "'-cmd");
  assert.equal(csvCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(csvCell('plain'), 'plain');
});

test('csvCell leaves numbers alone, including negatives', () => {
  assert.equal(csvCell(12.5), '12.5');
  assert.equal(csvCell(-3), '-3');
  assert.equal(csvCell(0), '0');
});

test('csvCell quotes values that need it', () => {
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('x\ny'), '"x\ny"');
  assert.equal(csvCell(' padded '), '" padded "');
  assert.equal(csvCell(''), '');
  assert.equal(csvCell(undefined), '');
});

test('reportFileName makes a safe, readable download name', () => {
  assert.equal(reportFileName('sample-dirty.csv', 'json'), 'sample-dirty-quality-report.json');
  assert.equal(reportFileName('sales data (2026).csv', 'csv'), 'sales-data-2026-quality-report.csv');
  assert.equal(reportFileName('../../etc/passwd', 'json'), 'passwd-quality-report.json');
  assert.equal(reportFileName('C:\\data\\q3.final.csv', 'csv'), 'q3.final-quality-report.csv');
  assert.equal(reportFileName('.csv', 'json'), 'csv-quality-report.json');
  assert.equal(reportFileName('', 'csv'), 'csv-quality-report.csv');
});
