/**
 * CSV parsing and data quality metrics.
 *
 * Pure functions only - no DOM access - so this module can be imported by the
 * browser and by the Node test suite without a headless browser.
 *
 * Definitions (also stated in SPEC.md and in the interface):
 *   - The header row is not a data row.
 *   - A cell is missing if it is empty or whitespace-only.
 *   - Missing percentage is measured against the number of data rows.
 *   - A duplicate is a repeated data row beyond its first occurrence, compared
 *     on trimmed cell values, case-sensitively.
 */

/** Largest file we accept. The whole file is parsed synchronously in memory. */
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** Thrown for input we refuse to analyze, so callers can show the message as-is. */
export class CsvError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CsvError';
  }
}

/**
 * Split CSV text into records. Handles quoted fields, escaped quotes, embedded
 * newlines, CRLF/LF endings and a UTF-8 BOM.
 *
 * @param {string} text
 * @returns {string[][]} one array of fields per record, header first
 */
function splitRecords(text) {
  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

  const records = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  // True once the current field has any content or an opening quote, so that a
  // final field that parses to empty (a bare "" at end of file) is still a field.
  let pendingField = false;
  let quoteStartLine = 1;
  let line = 1;
  let i = 0;

  const endField = () => {
    row.push(field);
    field = '';
    pendingField = false;
  };
  const endRecord = () => {
    endField();
    records.push(row);
    row = [];
  };

  while (i < input.length) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"'; // escaped quote
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      if (ch === '\n') line += 1;
      pendingField = true;
      field += ch; // newlines and commas are literal inside quotes
      i += 1;
      continue;
    }

    if (ch === '"' && field === '') {
      inQuotes = true;
      pendingField = true;
      quoteStartLine = line;
      i += 1;
      continue;
    }

    if (ch === ',') {
      endField();
      i += 1;
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && input[i + 1] === '\n') i += 1; // CRLF counts once
      endRecord();
      line += 1;
      i += 1;
      continue;
    }

    // A quote inside an already-started unquoted field is kept literally.
    pendingField = true;
    field += ch;
    i += 1;
  }

  if (inQuotes) {
    throw new CsvError(
      `Malformed CSV: a quoted value opened on line ${quoteStartLine} is never closed.`
    );
  }

  // Flush a final record that is not newline-terminated. pendingField covers the
  // case where the last field was quoted but empty ("" at end of file), which has
  // no leftover text yet is still a real field.
  if (pendingField || field !== '' || row.length > 0) endRecord();

  return records;
}

/**
 * Parse CSV text into a header and data rows, rejecting input whose statistics
 * could not be trusted.
 *
 * @param {string} text
 * @returns {{headers: string[], rows: string[][]}}
 */
export function parseCsv(text) {
  if (typeof text !== 'string') {
    throw new CsvError('Expected CSV text.');
  }

  const records = splitRecords(text);

  if (records.length === 0) {
    throw new CsvError('This file is empty, so there is nothing to analyze.');
  }

  const [headers, ...rows] = records;

  if (rows.length === 0) {
    throw new CsvError(
      'This file has a header row but no data rows, so there is nothing to analyze.'
    );
  }

  // More fields than the header usually means a delimiter or quoting bug, and
  // the resulting counts would be misleading. Fewer fields is tolerated: the
  // absent trailing cells are counted as missing.
  rows.forEach((row, index) => {
    if (row.length > headers.length) {
      throw new CsvError(
        `Malformed CSV: row ${fileRowNumber(index)} has ${row.length} values but the header ` +
          `defines ${headers.length} columns. Check for an unquoted comma.`
      );
    }
  });

  return { headers, rows };
}

/**
 * The row number a user sees in a spreadsheet for a zero-based data row index.
 * The header is row 1, so the first data row is row 2. Every row number shown
 * to users, in errors and in the preview, goes through this function.
 */
export function fileRowNumber(dataRowIndex) {
  return dataRowIndex + 2;
}

/** "1", "1 and 2", "1, 2 and 3" */
function joinList(items) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** Header names keyed by trimmed value, with their 1-based column positions. */
function headerPositions(headers) {
  const positions = new Map();
  headers.forEach((name, index) => {
    const key = name.trim();
    if (!positions.has(key)) positions.set(key, []);
    positions.get(key).push(index + 1);
  });
  return positions;
}

/**
 * Problems with the header row itself. These are warnings, not errors: the
 * file is still analyzed, because columns are tracked by position.
 *
 * Duplicate names are compared trimmed and case-sensitively, the same rule as
 * duplicate rows. Column positions are 1-based, as in a spreadsheet.
 *
 * @param {string[]} headers
 * @returns {{type: 'blank' | 'duplicate', name?: string, columns: number[], message: string}[]}
 */
export function headerWarnings(headers) {
  const warnings = [];
  const positions = headerPositions(headers);

  const blank = positions.get('') ?? [];
  if (blank.length > 0) {
    warnings.push({
      type: 'blank',
      columns: blank,
      message:
        blank.length === 1
          ? `Column ${blank[0]} has no name.`
          : `Columns ${joinList(blank)} have no name.`,
    });
  }

  for (const [name, columns] of positions) {
    if (name === '' || columns.length < 2) continue;
    warnings.push({
      type: 'duplicate',
      name,
      columns,
      message: `The column name "${name}" is used ${columns.length} times (columns ${joinList(columns)}).`,
    });
  }

  return warnings;
}

/**
 * The name to show for a column. Blank and repeated names get their position
 * added, because otherwise two table rows would look identical.
 *
 * @param {string[]} headers
 * @param {number} index zero-based column position
 */
export function columnLabel(headers, index) {
  const name = headers[index].trim();
  const position = `column ${index + 1}`;
  if (name === '') return `(no name) \u00b7 ${position}`;
  const repeated = headers.filter((h) => h.trim() === name).length > 1;
  return repeated ? `${name} \u00b7 ${position}` : headers[index];
}

/** A cell is missing when it is absent, empty, or whitespace-only. */
export function isMissing(value) {
  return value === undefined || value.trim() === '';
}

/**
 * Compute quality metrics for parsed CSV data.
 *
 * @param {{headers: string[], rows: string[][]}} parsed
 */
export function analyze({ headers, rows }) {
  const rowCount = rows.length;

  const columns = headers.map((name, index) => {
    let missing = 0;
    for (const row of rows) {
      if (isMissing(row[index])) missing += 1;
    }
    return {
      name,
      // Zero-based position in the header, so a column stays identifiable after
      // sorting even when its name is blank or repeated.
      index,
      label: columnLabel(headers, index),
      missing,
      // Measured against data rows, not column count. One decimal place.
      missingPercent: rowCount === 0 ? 0 : Math.round((missing / rowCount) * 1000) / 10,
    };
  });

  const missingCells = columns.reduce((sum, column) => sum + column.missing, 0);

  // JSON encoding of the trimmed cells gives a collision-free key, so a value
  // containing the separator cannot fake a duplicate. The map remembers where
  // each row was first seen, so every duplicate can point back to its original.
  const firstSeenAt = new Map();
  const duplicates = [];
  rows.forEach((row, index) => {
    const key = JSON.stringify(headers.map((_, i) => (row[i] ?? '').trim()));
    if (firstSeenAt.has(key)) {
      duplicates.push({ row: index, firstRow: firstSeenAt.get(key) });
    } else {
      firstSeenAt.set(key, index);
    }
  });

  return {
    rowCount,
    columnCount: headers.length,
    headerWarnings: headerWarnings(headers),
    columns,
    missingCells,
    duplicateRows: duplicates.length,
    // Zero-based data row indexes (the header is not counted).
    duplicates,
  };
}

/**
 * Order the per-column results for display, without modifying them.
 *
 *   original - the CSV's own column order
 *   missing  - most missing first; ties keep the original order
 *
 * Sorting on the exact count rather than the rounded percentage is equivalent
 * (every column shares the same denominator) and avoids rounding ties.
 *
 * @param {ReturnType<typeof analyze>['columns']} columns
 * @param {'original' | 'missing'} order
 */
export function sortColumns(columns, order) {
  if (order === 'original') return [...columns];
  if (order === 'missing') {
    return columns
      .map((column, index) => ({ column, index }))
      .sort((a, b) => b.column.missing - a.column.missing || a.index - b.index)
      .map(({ column }) => column);
  }
  throw new Error(`Unknown column order: ${order}`);
}

/** Row filters offered in the preview. */
export const ROW_FILTERS = ['all', 'missing', 'duplicates'];

/**
 * Zero-based indexes of the data rows matching a preview filter, in file order.
 *
 *   all        - every data row
 *   missing    - rows with at least one missing cell
 *   duplicates - rows counted as duplicates (first occurrences excluded)
 *
 * @param {{headers: string[], rows: string[][]}} parsed
 * @param {ReturnType<typeof analyze>} result
 * @param {'all' | 'missing' | 'duplicates'} filter
 * @returns {number[]}
 */
export function matchingRows({ headers, rows }, result, filter) {
  switch (filter) {
    case 'all':
      return rows.map((_, index) => index);
    case 'missing': {
      const matches = [];
      rows.forEach((row, index) => {
        if (headers.some((_, col) => isMissing(row[col]))) matches.push(index);
      });
      return matches;
    }
    case 'duplicates':
      return result.duplicates.map((duplicate) => duplicate.row);
    default:
      throw new Error(`Unknown row filter: ${filter}`);
  }
}

/** Convenience wrapper: parse then analyze. */
export function analyzeCsv(text) {
  return analyze(parseCsv(text));
}
