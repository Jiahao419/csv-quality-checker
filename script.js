/**
 * DOM wiring for CSV Quality Checker.
 *
 * All parsing and metric logic lives in csv-utils.js; this file only moves data
 * between the file input and the page.
 */

import { parseCsv, analyze, isMissing, CsvError, MAX_FILE_BYTES } from './csv-utils.js';

const SAMPLE_URL = 'examples/sample-dirty.csv';
const PREVIEW_ROWS = 10;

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
  document.getElementById('m-rows').textContent = result.rowCount.toLocaleString();
  document.getElementById('m-cols').textContent = result.columnCount.toLocaleString();
  document.getElementById('m-missing').textContent = result.missingCells.toLocaleString();
  document.getElementById('m-dupes').textContent = result.duplicateRows.toLocaleString();

  // Colour signals a problem, but the number itself always says it too.
  document.getElementById('card-missing').classList.toggle('metric-warn', result.missingCells > 0);
  document.getElementById('card-dupes').classList.toggle('metric-warn', result.duplicateRows > 0);
}

function renderMissingTable(result) {
  missingBody.replaceChildren();
  for (const column of result.columns) {
    const tr = el('tr');
    if (column.missing > 0) tr.className = 'has-missing';

    const name = el('th', column.name === '' ? '(unnamed column)' : column.name);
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

function renderPreview(parsed, result) {
  const { headers, rows } = parsed;
  const shown = rows.slice(0, PREVIEW_ROWS);

  // Data row index -> the data row it repeats.
  const duplicateOf = new Map(result.duplicates.map((d) => [d.row, d.firstRow]));

  const headRow = el('tr');
  headRow.append(el('th', 'Row', 'row-num'));
  for (const name of headers) headRow.append(el('th', name === '' ? '(unnamed)' : name));
  previewHead.replaceChildren(headRow);

  previewBody.replaceChildren();
  shown.forEach((row, index) => {
    const tr = el('tr');
    const numCell = el('td', undefined, 'row-num');
    // Row numbers are 1-based data rows, matching the error messages' convention.
    numCell.append(el('span', String(index + 1)));

    if (duplicateOf.has(index)) {
      tr.className = 'dup-row';
      numCell.append(el('span', `duplicate of row ${duplicateOf.get(index) + 1}`, 'tag'));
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
  });

  previewCount.textContent =
    rows.length > PREVIEW_ROWS
      ? `Showing the first ${PREVIEW_ROWS} of ${rows.length.toLocaleString()} rows.`
      : `Showing all ${rows.length.toLocaleString()} rows.`;
}

/** Parse, analyze and render CSV text. */
function analyzeText(text) {
  try {
    const parsed = parseCsv(text);
    const result = analyze(parsed);
    renderMetrics(result);
    renderMissingTable(result);
    renderPreview(parsed, result);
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
  reader.onload = () => analyzeText(reader.result);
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
    analyzeText(await response.text());
  } catch (err) {
    showError('The sample file could not be loaded. Try choosing a file instead.');
    console.error(err);
  }
});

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
