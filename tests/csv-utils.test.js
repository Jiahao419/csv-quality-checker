import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  parseCsv,
  analyze,
  analyzeCsv,
  isMissing,
  fileRowNumber,
  matchingRows,
  sortColumns,
  headerWarnings,
  columnLabel,
  CsvError,
} from '../csv-utils.js';

const fixture = (name) =>
  readFileSync(fileURLToPath(new URL(`../examples/${name}`, import.meta.url)), 'utf8');

test('parses a valid CSV into header and data rows', () => {
  const { headers, rows } = parseCsv('a,b\n1,2\n3,4\n');
  assert.deepEqual(headers, ['a', 'b']);
  assert.deepEqual(rows, [['1', '2'], ['3', '4']]);
});

test('header is not counted as a data row', () => {
  const result = analyzeCsv('a,b\n1,2\n');
  assert.equal(result.rowCount, 1);
  assert.equal(result.columnCount, 2);
});

test('trailing newline does not create a phantom row', () => {
  assert.equal(analyzeCsv('a\n1\n2\n').rowCount, 2);
  assert.equal(analyzeCsv('a\n1\n2').rowCount, 2);
});

test('counts empty cells as missing', () => {
  const { columns } = analyzeCsv('a,b\n1,\n2,\n');
  assert.equal(columns[1].missing, 2);
  assert.equal(columns[0].missing, 0);
});

test('counts whitespace-only cells as missing', () => {
  const { columns } = analyzeCsv('a\n   \n\t\nx\n');
  assert.equal(columns[0].missing, 2);
});

test('counts absent trailing cells in short rows as missing', () => {
  const { columns, rowCount } = analyzeCsv('a,b,c\n1,2\n');
  assert.equal(rowCount, 1);
  assert.equal(columns[2].missing, 1);
});

test('missing percentage is measured against data rows', () => {
  const { columns } = analyzeCsv('a,b\n,1\n,2\n,3\nx,4\n');
  assert.equal(columns[0].missing, 3);
  assert.equal(columns[0].missingPercent, 75);
});

test('missing percentage rounds to one decimal place', () => {
  const { columns } = analyzeCsv('a\n\n1\n2\n'); // 1 of 3
  assert.equal(columns[0].missingPercent, 33.3);
});

test('counts repeated rows beyond the first occurrence', () => {
  const { duplicateRows } = analyzeCsv('a,b\n1,2\n1,2\n1,2\n3,4\n');
  assert.equal(duplicateRows, 2);
});

test('duplicate comparison trims cells and is case-sensitive', () => {
  assert.equal(analyzeCsv('a\nx\n x \n').duplicateRows, 1, 'trimmed match is a duplicate');
  assert.equal(analyzeCsv('a\nx\nX\n').duplicateRows, 0, 'different case is not a duplicate');
});

test('parses quoted fields containing commas', () => {
  const { rows } = parseCsv('a,b\n"Davis, Dana",1\n');
  assert.deepEqual(rows[0], ['Davis, Dana', '1']);
});

test('parses escaped quotes inside quoted fields', () => {
  const { rows } = parseCsv('a\n"She said ""hi"""\n');
  assert.deepEqual(rows[0], ['She said "hi"']);
});

test('parses newlines embedded in quoted fields', () => {
  const { headers, rows } = parseCsv('a,b\n"line one\nline two",2\n');
  assert.deepEqual(headers, ['a', 'b']);
  assert.equal(rows.length, 1, 'embedded newline must not split the row');
  assert.deepEqual(rows[0], ['line one\nline two', '2']);
});

test('keeps a quoted empty field at end of file with no trailing newline', () => {
  // Regression: the final-record flush tested only for leftover text, so a bare
  // "" at EOF left nothing behind and the whole row was dropped.
  const { headers, rows } = parseCsv('value\n""');
  assert.deepEqual(headers, ['value']);
  assert.equal(rows.length, 1, 'the quoted empty field is still a data row');
  assert.deepEqual(rows[0], ['']);

  const result = analyzeCsv('value\n""');
  assert.equal(result.rowCount, 1);
  assert.equal(result.columns[0].missing, 1);
  assert.equal(result.columns[0].missingPercent, 100);
});

test('a quoted empty field at EOF does not swallow earlier rows', () => {
  const { rows } = parseCsv('a\nx\n""');
  assert.equal(rows.length, 2, 'both the real row and the empty one survive');
  assert.deepEqual(rows, [['x'], ['']]);
});

test('a trailing newline after a quoted empty field changes nothing', () => {
  assert.deepEqual(parseCsv('value\n""').rows, parseCsv('value\n""\n').rows);
});

test('CRLF and LF produce identical results', () => {
  const lf = analyzeCsv('a,b\n1,\n2,3\n');
  const crlf = analyzeCsv('a,b\r\n1,\r\n2,3\r\n');
  assert.deepEqual(crlf, lf);
});

test('strips a UTF-8 BOM from the first column name', () => {
  const { headers } = parseCsv('﻿id,name\n1,Alice\n');
  assert.deepEqual(headers, ['id', 'name']);
});

test('rejects an empty file', () => {
  assert.throws(() => parseCsv(''), CsvError);
});

test('rejects a header-only file', () => {
  assert.throws(() => parseCsv('a,b,c\n'), /no data rows/);
});

test('rejects an unterminated quoted field, naming the line', () => {
  assert.throws(() => parseCsv('a,b\n"oops,1\n'), /opened on line 2/);
});

test('rejects a row with more fields than the header', () => {
  assert.throws(() => parseCsv('a,b\n1,2,3\n'), /row 2 has 3 values/);
});

test('malformed input throws rather than returning wrong statistics', () => {
  assert.throws(() => analyzeCsv('a,b\n1,2,3\n'), CsvError);
});

test('sample-dirty.csv produces its documented results', () => {
  const result = analyzeCsv(fixture('sample-dirty.csv'));

  assert.equal(result.rowCount, 8);
  assert.equal(result.columnCount, 4);
  assert.equal(result.duplicateRows, 2);

  const byName = Object.fromEntries(result.columns.map((c) => [c.name, c]));
  assert.equal(byName.id.missing, 0);
  assert.equal(byName.name.missing, 0);
  assert.equal(byName.email.missing, 4);
  assert.equal(byName.email.missingPercent, 50);
  assert.equal(byName.score.missing, 1);
  assert.equal(byName.score.missingPercent, 12.5);
});

test('analyze is deterministic across repeated runs', () => {
  const text = fixture('sample-dirty.csv');
  assert.deepEqual(analyzeCsv(text), analyzeCsv(text));
});

test('analyze accepts an already-parsed document', () => {
  assert.equal(analyze(parseCsv('a\n1\n')).rowCount, 1);
});

test('reports which rows are duplicates and which row they repeat', () => {
  const { duplicates } = analyzeCsv('a,b\n1,2\n3,4\n1,2\n3,4\n1,2\n');
  assert.deepEqual(duplicates, [
    { row: 2, firstRow: 0 },
    { row: 3, firstRow: 1 },
    { row: 4, firstRow: 0 },
  ]);
});

test('duplicate count always equals the number of reported duplicates', () => {
  const result = analyzeCsv('a\nx\nx\ny\nx\n');
  assert.equal(result.duplicateRows, result.duplicates.length);
});

test('totals missing cells across all columns', () => {
  assert.equal(analyzeCsv('a,b\n,\n1,\n').missingCells, 3);
});

test('isMissing treats absent, empty and whitespace-only values as missing', () => {
  assert.equal(isMissing(undefined), true);
  assert.equal(isMissing(''), true);
  assert.equal(isMissing('  \t'), true);
  assert.equal(isMissing('0'), false);
  assert.equal(isMissing(' x '), false);
});

test('sample-dirty.csv reports where its duplicates and missing cells are', () => {
  const result = analyzeCsv(fixture('sample-dirty.csv'));
  assert.equal(result.missingCells, 5);
  // Data rows 4 and 8 (zero-based 3 and 7) repeat data row 2 (zero-based 1).
  assert.deepEqual(result.duplicates, [
    { row: 3, firstRow: 1 },
    { row: 7, firstRow: 1 },
  ]);
});

const analyzeWithParsed = (text) => {
  const parsed = parseCsv(text);
  return { parsed, result: analyze(parsed) };
};

test('fileRowNumber matches spreadsheet numbering, with the header as row 1', () => {
  assert.equal(fileRowNumber(0), 2);
  assert.equal(fileRowNumber(98), 100);
});

test('malformed-row errors use the same row numbers as the preview', () => {
  // The bad row is data row index 1, which a spreadsheet shows as row 3.
  assert.throws(() => parseCsv('a,b\n1,2\n1,2,3\n'), /row 3 has 3 values/);
});

test('missing filter finds a problem row far beyond the first 10', () => {
  let csv = 'id,name\n';
  for (let i = 1; i <= 120; i++) csv += `${i},${i === 100 ? '' : `n${i}`}\n`;
  const { parsed, result } = analyzeWithParsed(csv);
  assert.deepEqual(matchingRows(parsed, result, 'missing'), [99]);
});

test('missing filter matches rows with any missing cell, including short rows', () => {
  const { parsed, result } = analyzeWithParsed('a,b\n1,2\n1\n,2\n 3 ,4\n');
  assert.deepEqual(matchingRows(parsed, result, 'missing'), [1, 2]);
});

test('duplicates filter matches exactly the counted duplicates', () => {
  const { parsed, result } = analyzeWithParsed('a\nx\ny\nx\nx\n');
  const rows = matchingRows(parsed, result, 'duplicates');
  assert.deepEqual(rows, [2, 3]);
  assert.equal(rows.length, result.duplicateRows);
});

test('all filter returns every data row in file order', () => {
  const { parsed, result } = analyzeWithParsed('a\n1\n2\n3\n');
  assert.deepEqual(matchingRows(parsed, result, 'all'), [0, 1, 2]);
});

test('an unknown filter is a programming error', () => {
  const { parsed, result } = analyzeWithParsed('a\n1\n');
  assert.throws(() => matchingRows(parsed, result, 'oops'), /Unknown row filter/);
});

test('sample-dirty.csv filters to its known problem rows', () => {
  const { parsed, result } = analyzeWithParsed(fixture('sample-dirty.csv'));
  assert.deepEqual(matchingRows(parsed, result, 'missing'), [1, 2, 3, 5, 7]);
  assert.deepEqual(matchingRows(parsed, result, 'duplicates'), [3, 7]);
  assert.equal(matchingRows(parsed, result, 'all').length, 8);
});

test('sortColumns puts the most-missing column first', () => {
  const { columns } = analyzeCsv('a,b,c\n1,,\n2,,3\n');
  assert.deepEqual(sortColumns(columns, 'missing').map((c) => c.name), ['b', 'c', 'a']);
});

test('sortColumns keeps the original order for ties', () => {
  const { columns } = analyzeCsv('a,b,c,d\n,1,,1\n');
  assert.deepEqual(sortColumns(columns, 'missing').map((c) => c.name), ['a', 'c', 'b', 'd']);
});

test('sortColumns original order matches the CSV header', () => {
  const { columns } = analyzeCsv('z,y,x\n,,1\n');
  assert.deepEqual(sortColumns(columns, 'original').map((c) => c.name), ['z', 'y', 'x']);
});

test('sortColumns does not modify the analysis result', () => {
  const result = analyzeCsv('a,b\n1,\n');
  const before = result.columns.map((c) => c.name);
  const sorted = sortColumns(result.columns, 'missing');
  assert.notEqual(sorted, result.columns, 'returns a new array');
  assert.deepEqual(result.columns.map((c) => c.name), before);
});

test('sortColumns rejects an unknown order', () => {
  assert.throws(() => sortColumns([], 'sideways'), /Unknown column order/);
});

test('sample-dirty.csv sorts email, then score, then the complete columns', () => {
  const { columns } = analyzeCsv(fixture('sample-dirty.csv'));
  assert.deepEqual(sortColumns(columns, 'missing').map((c) => c.name), [
    'email',
    'score',
    'id',
    'name',
  ]);
});

test('headerWarnings reports a duplicate column name with its positions', () => {
  assert.deepEqual(headerWarnings(['name', 'name', 'age']), [
    {
      type: 'duplicate',
      name: 'name',
      columns: [1, 2],
      message: 'The column name "name" is used 2 times (columns 1 and 2).',
    },
  ]);
});

test('headerWarnings reports blank and whitespace-only column names', () => {
  const [warning] = headerWarnings(['id', '', '  ', 'age']);
  assert.equal(warning.type, 'blank');
  assert.deepEqual(warning.columns, [2, 3]);
  assert.equal(warning.message, 'Columns 2 and 3 have no name.');
});

test('headerWarnings uses singular wording for one blank column', () => {
  assert.equal(headerWarnings(['a', '']).at(0).message, 'Column 2 has no name.');
});

test('duplicate column names are compared trimmed and case-sensitively', () => {
  assert.equal(headerWarnings(['id', ' id ']).length, 1, 'trimmed match is a duplicate');
  assert.deepEqual(headerWarnings(['id', 'ID']), [], 'different case is not a duplicate');
});

test('headerWarnings lists three or more positions naturally', () => {
  const [warning] = headerWarnings(['x', 'x', 'y', 'x']);
  assert.equal(warning.message, 'The column name "x" is used 3 times (columns 1, 2 and 4).');
});

test('a clean header has no warnings', () => {
  assert.deepEqual(headerWarnings(['id', 'name', 'email']), []);
});

test('header warnings do not stop the analysis', () => {
  const result = analyzeCsv('name,name,,age\na,b,c,1\n');
  assert.equal(result.rowCount, 1);
  assert.equal(result.headerWarnings.length, 2);
  assert.deepEqual(
    result.headerWarnings.map((w) => w.type),
    ['blank', 'duplicate']
  );
});

test('columnLabel adds the position only where the name is ambiguous', () => {
  const headers = ['name', 'name', '', 'age'];
  assert.equal(columnLabel(headers, 0), 'name · column 1');
  assert.equal(columnLabel(headers, 1), 'name · column 2');
  assert.equal(columnLabel(headers, 2), '(no name) · column 3');
  assert.equal(columnLabel(headers, 3), 'age');
});

test('columns keep their position and label after sorting', () => {
  const { columns } = analyzeCsv('a,a\n1,\n');
  const [first] = sortColumns(columns, 'missing');
  assert.equal(first.index, 1);
  assert.equal(first.label, 'a · column 2');
});

test('sample-dirty.csv has a clean header', () => {
  assert.deepEqual(analyzeCsv(fixture('sample-dirty.csv')).headerWarnings, []);
});
