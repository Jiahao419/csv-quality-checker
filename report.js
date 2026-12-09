/**
 * Data quality report builders.
 *
 * Pure functions: they turn an analysis result into JSON or CSV text. The page
 * downloads that text with a Blob, so the report is created on the user's
 * machine and nothing is uploaded.
 */

import { fileRowNumber } from './csv-utils.js';

export const DEFINITIONS = {
  dataRows: 'The header row is not counted as a data row.',
  missingCell: 'A cell is missing if it is empty or contains only whitespace.',
  missingPercent: 'Missing percentage is calculated against the number of data rows.',
  duplicateRow:
    'A duplicate is a repeated row after its first occurrence, compared on trimmed ' +
    'values, case-sensitively. First occurrences are not counted.',
  rowNumbers: 'Row numbers match a spreadsheet: the header is row 1.',
};

/**
 * The report as a plain object.
 *
 * @param {object} result output of analyze()
 * @param {{fileName: string, generatedAt: string}} meta
 *   generatedAt is passed in rather than read from the clock, so the same
 *   input always produces the same report.
 */
export function buildReport(result, { fileName, generatedAt }) {
  return {
    tool: 'CSV Quality Checker',
    generatedAt,
    file: fileName,
    summary: {
      dataRows: result.rowCount,
      columns: result.columnCount,
      missingCells: result.missingCells,
      duplicateRows: result.duplicateRows,
    },
    headerWarnings: result.headerWarnings.map(({ type, name, columns, message }) => ({
      type,
      ...(name === undefined ? {} : { name }),
      columns,
      message,
    })),
    columns: result.columns.map((column) => ({
      position: column.index + 1,
      name: column.name,
      missing: column.missing,
      missingPercent: column.missingPercent,
    })),
    duplicateRows: result.duplicates.map((d) => ({
      row: fileRowNumber(d.row),
      duplicateOf: fileRowNumber(d.firstRow),
    })),
    definitions: DEFINITIONS,
  };
}

export function reportToJson(report) {
  return `${JSON.stringify(report, null, 2)}\n`;
}

/**
 * Make a value safe for a CSV cell.
 *
 * Text starting with = + - @ (or a tab or carriage return) is prefixed with an
 * apostrophe. Otherwise a column name like =HYPERLINK(...) taken from the
 * user's file would run as a formula when the report is opened in a
 * spreadsheet. Numbers are left alone.
 */
export function csvCell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value);
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text) || text !== text.trim()) {
    text = `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * The report as one tidy CSV table, so it opens cleanly in a spreadsheet and
 * loads into pandas: every line has the same four fields.
 */
export function reportToCsv(report) {
  const lines = [['section', 'item', 'value', 'detail']];

  const { summary } = report;
  lines.push(['summary', 'data_rows', summary.dataRows, '']);
  lines.push(['summary', 'columns', summary.columns, '']);
  lines.push(['summary', 'missing_cells', summary.missingCells, '']);
  lines.push(['summary', 'duplicate_rows', summary.duplicateRows, '']);

  for (const column of report.columns) {
    lines.push([
      'column_missing',
      `${column.position}: ${column.name}`,
      column.missing,
      `${column.missingPercent}%`,
    ]);
  }

  for (const warning of report.headerWarnings) {
    lines.push(['header_warning', warning.type, '', warning.message]);
  }

  for (const duplicate of report.duplicateRows) {
    lines.push(['duplicate_row', duplicate.row, '', `duplicate of row ${duplicate.duplicateOf}`]);
  }

  return `${lines.map((line) => line.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

/** "sales data.csv" -> "sales-data-quality-report.json" */
export function reportFileName(fileName, extension) {
  // Browsers give File.name without a path, but strip one defensively, then
  // drop the extension (a leading dot, as in ".csv", is not an extension).
  const baseName = String(fileName ?? '').split(/[\\/]/).pop();
  const base =
    baseName
      .replace(/(.)\.[^.]*$/, '$1')
      .replace(/[^A-Za-z0-9._-]+/g, '-')
      .replace(/^[-.]+|[-.]+$/g, '') || 'csv';
  return `${base}-quality-report.${extension}`;
}
