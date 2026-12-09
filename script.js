/**
 * DOM wiring for CSV Quality Checker.
 *
 * All parsing and metric logic lives in csv-utils.js; this file only moves data
 * between the file input and the page.
 */

import {
  parseCsv,
  analyze,
  isMissing,
  fileRowNumber,
  matchingRows,
  sortColumns,
  columnLabel,
  CsvError,
  MAX_FILE_BYTES,
} from './csv-utils.js';
import { buildReport, reportToJson, reportToCsv, reportFileName } from './report.js';

const SAMPLE_URL = 'examples/sample-dirty.csv';
// Enough to find problem rows in a real file, few enough that a 5 MB file
// cannot freeze the page building the table.
const PREVIEW_LIMIT = 100;

// [singular, plural] wording for each filter.
const FILTER_DESCRIPTIONS = {
  all: ['row', 'rows'],
  missing: ['row with missing values', 'rows with missing values'],
  duplicates: ['duplicate row', 'duplicate rows'],
};

// The file currently shown, so the filter can re-render without re-parsing.
let current = null;

const dropzone = document.getElementById('dropzone');
const fileInput = document.getElementById('file-input');
const sampleButton = document.getElementById('sample-button');
const filenameEl = document.getElementById('filename');
const errorEl = document.getElementById('error');
const resultsEl = document.getElementById('results');
const resultsHeading = document.getElementById('results-heading');
const missingBody = document.getElementById('missing-body');
const previewHead = document.getElementById('preview-head');
const previewBody = document.getElementById('preview-body');
const previewCount = document.getElementById('preview-count');
const filterInputs = document.querySelectorAll('input[name="row-filter"]');
const orderInputs = document.querySelectorAll('input[name="column-order"]');

const megabytes = (bytes) => (bytes / (1024 * 1024)).toFixed(1);

/** Create an element with text content. Never innerHTML: values come from an untrusted file. */
function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function showError(message) {
  resultsEl.hidden = true;
  errorEl.textContent = message;
  errorEl.hidden = false;
}

function clearError() {
  errorEl.hidden = true;
  errorEl.textContent = '';
}

function renderMetrics(result) {
  document.getElementById('scope-rows').textContent = result.rowCount.toLocaleString();
  document.getElementById('m-rows').textContent = result.rowCount.toLocaleString();
  document.getElementById('m-cols').textContent = result.columnCount.toLocaleString();
  document.getElementById('m-missing').textContent = result.missingCells.toLocaleString();
  document.getElementById('m-dupes').textContent = result.duplicateRows.toLocaleString();

  // Colour signals a problem, but the number itself always says it too.
  document.getElementById('card-missing').classList.toggle('metric-warn', result.missingCells > 0);
  document.getElementById('card-dupes').classList.toggle('metric-warn', result.duplicateRows > 0);
}

function renderHeaderWarnings(result) {
  const box = document.getElementById('header-warnings');
  const list = document.getElementById('header-warning-list');
  list.replaceChildren(...result.headerWarnings.map((w) => el('li', w.message)));
  box.hidden = result.headerWarnings.length === 0;
}

function renderMissingTable(result) {
  const order = document.querySelector('input[name="column-order"]:checked').value;
  missingBody.replaceChildren();
  for (const column of sortColumns(result.columns, order)) {
    const tr = el('tr');
    if (column.missing > 0) tr.className = 'has-missing';

    const name = el('th', column.label);
    name.scope = 'row';

    const bar = el('span', undefined, 'bar');
    bar.setAttribute('aria-hidden', 'true'); // the Percent column already says it
    const fill = el('span', undefined, 'bar-fill');
    fill.style.width = `${column.missingPercent}%`;
    bar.append(fill);
    const barCell = el('td', undefined, 'bar-col');
    barCell.append(bar);

    tr.append(
      name,
      el('td', column.missing.toLocaleString(), 'num'),
      el('td', `${column.missingPercent}%`, 'num'),
      barCell
    );
    missingBody.append(tr);
  }
}

function selectedFilter() {
  return document.querySelector('input[name="row-filter"]:checked').value;
}

function renderFilterCounts() {
  const { parsed, result } = current;
  for (const filter of ['all', 'missing', 'duplicates']) {
    document.getElementById(`count-${filter}`).textContent =
      matchingRows(parsed, result, filter).length.toLocaleString();
  }
}

function renderPreview() {
  const { parsed, result } = current;
  const { headers, rows } = parsed;
  const filter = selectedFilter();
  const matches = matchingRows(parsed, result, filter);
  const shown = matches.slice(0, PREVIEW_LIMIT);

  // Data row index -> the data row it repeats.
  const duplicateOf = new Map(result.duplicates.map((d) => [d.row, d.firstRow]));

  const headRow = el('tr');
  headRow.append(el('th', 'Row', 'row-num'));
  headers.forEach((_, index) => headRow.append(el('th', columnLabel(headers, index))));
  previewHead.replaceChildren(headRow);

  previewBody.replaceChildren();

  if (shown.length === 0) {
    const tr = el('tr');
    const td = el('td', `No ${FILTER_DESCRIPTIONS[filter][1]} in this file.`, 'empty-state');
    td.colSpan = headers.length + 1;
    tr.append(td);
    previewBody.append(tr);
  }

  for (const index of shown) {
    const row = rows[index];
    const tr = el('tr');
    const numCell = el('td', undefined, 'row-num');
    // The row's real position in the file, not its position in this filtered list.
    numCell.append(el('span', String(fileRowNumber(index))));

    if (duplicateOf.has(index)) {
      tr.className = 'dup-row';
      numCell.append(
        el('span', `duplicate of row ${fileRowNumber(duplicateOf.get(index))}`, 'tag')
      );
    }
    tr.append(numCell);

    headers.forEach((_, col) => {
      const value = row[col];
      if (isMissing(value)) {
        // Labelled in text as well as colour, so it reads without the colour.
        tr.append(el('td', 'missing', 'missing-cell'));
      } else {
        const td = el('td', value);
        td.title = value; // full value when the cell is truncated
        tr.append(td);
      }
    });

    previewBody.append(tr);
  }

  const total = matches.length.toLocaleString();
  const [one, many] = FILTER_DESCRIPTIONS[filter];
  if (matches.length === 0) {
    previewCount.textContent = `No ${many}.`;
  } else if (matches.length === 1) {
    previewCount.textContent = `Showing 1 ${one}.`;
  } else if (matches.length > PREVIEW_LIMIT) {
    previewCount.textContent = `Showing the first ${PREVIEW_LIMIT} of ${total} ${many}.`;
  } else {
    previewCount.textContent = `Showing all ${total} ${many}.`;
  }
}

/** Parse, analyze and render CSV text. */
function analyzeText(text, fileName) {
  try {
    const parsed = parseCsv(text);
    const result = analyze(parsed);
    current = { parsed, result, fileName };
    // A new file starts on the unfiltered view.
    document.querySelector('input[name="row-filter"][value="all"]').checked = true;
    renderMetrics(result);
    renderHeaderWarnings(result);
    renderMissingTable(result);
    renderFilterCounts();
    renderPreview();
    resultsEl.hidden = false;
    // Move focus to the results so keyboard and screen reader users land on them,
    // and so they scroll into view on small screens.
    resultsHeading.focus();
  } catch (err) {
    // CsvError messages are written for users; anything else is a real bug.
    if (err instanceof CsvError) {
      showError(err.message);
    } else {
      showError('Something went wrong while analyzing this file.');
      console.error(err);
    }
  }
}

function handleFile(file) {
  clearError();
  filenameEl.textContent = `Selected: ${file.name}`;
  filenameEl.hidden = false;

  if (file.size > MAX_FILE_BYTES) {
    showError(
      `This file is ${megabytes(file.size)} MB, which is over the 5 MB limit. ` +
        'The whole file is analyzed in memory in your browser, and larger files ' +
        'would freeze the page.'
    );
    return;
  }

  if (file.size === 0) {
    showError('This file is empty, so there is nothing to analyze.');
    return;
  }

  const reader = new FileReader();
  reader.onerror = () => {
    showError('That file could not be read. It may have been moved or renamed.');
  };
  reader.onload = () => analyzeText(reader.result, file.name);
  reader.readAsText(file);
}

// The sample is a static file shipped with this site. Fetching it downloads data
// to the browser; nothing is sent anywhere.
sampleButton.addEventListener('click', async () => {
  clearError();
  filenameEl.textContent = 'Sample: sample-dirty.csv (synthetic data with known problems)';
  filenameEl.hidden = false;
  try {
    const response = await fetch(SAMPLE_URL);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    analyzeText(await response.text(), 'sample-dirty.csv');
  } catch (err) {
    showError('The sample file could not be loaded. Try choosing a file instead.');
    console.error(err);
  }
});

for (const input of filterInputs) {
  input.addEventListener('change', () => {
    if (current) renderPreview();
  });
}

/** Save text as a file. The Blob lives in this page's memory; nothing is uploaded. */
function download(text, fileName, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = el('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // Revoke on the next tick, after the browser has started the download.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function currentReport() {
  return buildReport(current.result, {
    fileName: current.fileName,
    generatedAt: new Date().toISOString(),
  });
}

document.getElementById('download-json').addEventListener('click', () => {
  if (!current) return;
  download(
    reportToJson(currentReport()),
    reportFileName(current.fileName, 'json'),
    'application/json'
  );
});

document.getElementById('download-csv').addEventListener('click', () => {
  if (!current) return;
  download(
    reportToCsv(currentReport()),
    reportFileName(current.fileName, 'csv'),
    'text/csv;charset=utf-8'
  );
});

// The chosen column order is kept when a new file is loaded.
for (const input of orderInputs) {
  input.addEventListener('change', () => {
    if (current) renderMissingTable(current.result);
  });
}

fileInput.addEventListener('change', () => {
  const [file] = fileInput.files;
  if (file) handleFile(file);
});

// Drag and drop. The dragover default must be prevented or the browser opens
// the file instead of firing our drop handler.
for (const type of ['dragenter', 'dragover']) {
  dropzone.addEventListener(type, (event) => {
    event.preventDefault();
    dropzone.classList.add('dragover');
  });
}

for (const type of ['dragleave', 'drop']) {
  dropzone.addEventListener(type, () => dropzone.classList.remove('dragover'));
}

dropzone.addEventListener('drop', (event) => {
  event.preventDefault();
  const [file] = event.dataTransfer.files;
  if (file) handleFile(file);
});
