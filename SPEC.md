# SPEC — CSV Quality Checker

## Problem statement

Before anyone can trust an unfamiliar CSV dataset, they need to answer three basic
questions: how many data rows does it actually contain, which columns have gaps, and are
any rows duplicated? Today that means writing throwaway pandas code or pasting the data
into an online service. The first option assumes Python fluency; the second means handing
a dataset to a remote server, which is unacceptable for coursework, unpublished research,
or anything containing personal information.

## Target users

Students, data science learners, researchers, and data analysts who need an initial
inspection of an unfamiliar CSV dataset.

## Scope sentence

> Students and data analysts waste time checking CSV datasets manually. The smallest
> version is a one-page tool that reads a CSV file locally and reports missing values,
> duplicate rows, and basic dataset statistics.

## MVP features

1. **File input** — select a CSV via a file picker, or drag and drop it onto a drop zone.
2. **Quality analysis** — report total data rows, total columns, missing cells per column
   (count and percentage), and duplicate data row count.
3. **Presentation** — display results and errors clearly in a responsive one-page
   interface.

## Implemented beyond the MVP

Added after the MVP was working, tested and deployed. Each went through its own issue
and pull request.

| Feature | Issue / PR |
| --- | --- |
| **Try sample data** button and a row preview with missing cells and duplicate rows highlighted | #9 / #10 |
| **Row filter**: All / With missing values / Duplicates, up to 100 matching rows shown | #11 / #16 |
| **Whole file vs preview labels**, and a note that first occurrences are not counted as duplicates | #15 / #16 |
| **Column sort**: file order, or most missing first | #12 / #17 |
| **Header warnings** for blank and duplicate column names | #14 / #18 |
| **Report download** as JSON or CSV | #13 / #19 |

## Out of scope

No login or accounts. No database or server-side storage. No backend or paid API. No LLM
dependency. No data-cleaning pipeline. No Excel/XLSX parsing. No charts or machine
learning. No frameworks.

Report export was deferred until the MVP worked and was tested. It is now implemented as
JSON and CSV downloads; other formats (PDF, Markdown) remain out of scope.

## Technical architecture

Vanilla HTML, CSS, and JavaScript with no build step and no runtime dependencies.

| File | Responsibility |
| --- | --- |
| `index.html` | Page structure and content |
| `style.css` | Layout, responsive rules, focus styles |
| `csv-utils.js` | Pure functions: parsing, metrics, row filters, column sorting, header warnings. No DOM access. |
| `report.js` | Pure functions: JSON and CSV report builders. No DOM access. |
| `script.js` | DOM wiring: file input, drag/drop, sample button, rendering, filters, downloads, error display |
| `tests/csv-utils.test.js` | Node test suite for `csv-utils.js` |
| `tests/report.test.js` | Node test suite for `report.js` |
| `examples/sample-dirty.csv` | Synthetic sample with hand-counted defects |

`csv-utils.js` and `report.js` are ES modules exporting pure functions. The browser loads it with
`<script type="module">`; the Node test suite imports the same file. One implementation,
two consumers, no bundler and no duplicated logic.

Keeping all parsing logic free of DOM access is what makes the metrics testable in Node
without a browser or a headless-browser dependency.

## CSV parsing rules

The parser is written by hand (RFC 4180 shaped) to avoid a CDN dependency. It handles:

- A header row, taken as the column names
- Comma-separated fields
- Quoted fields containing commas
- Escaped quotes inside quoted fields (`""`)
- Embedded line breaks inside quoted fields
- Windows (`\r\n`) and Unix (`\n`) line endings
- UTF-8 BOM, stripped before parsing
- Empty cells

### Error conditions

These produce an informative error instead of misleading statistics:

| Condition | Behavior |
| --- | --- |
| Empty file / header only | Error: no data rows to analyze |
| Unterminated quoted field | Error naming the line where the quote opened |
| Row with more fields than the header | Error: malformed row, reporting its spreadsheet row number |
| File larger than 5 MB | Error before parsing (see below) |

A row with **fewer** fields than the header is accepted, and its absent trailing cells are
counted as missing. This is a deliberate choice: short rows are a common and recoverable
export artifact, whereas extra fields usually signal a genuine delimiter or quoting bug
whose statistics cannot be trusted.

### File size limit

5 MB. The whole file is read into memory as a string and analyzed synchronously, which
would block the UI thread on larger inputs. The limit is stated in the interface, and the
error explains why rather than failing silently.

## Metric definitions

- **Data rows** — total rows excluding the header.
- **Columns** — number of fields in the header row.
- **Missing cell** — a cell that is empty or contains only whitespace.
- **Missing percentage** — missing cells in a column ÷ total data rows × 100, rounded to
  one decimal place. Calculated against data rows, never against column count.
- **Duplicate data rows** — repeated rows beyond the first occurrence. Comparison uses
  trimmed cell values and is case-sensitive. Three identical rows count as two duplicates.
- **Missing cells (total)** — the sum of missing cells over all columns.
- **Rows with missing values** (row filter) — data rows with at least one missing cell.
- **Row numbers** — spreadsheet numbering: the header is row 1, so data row *i*
  (zero-based) is row *i* + 2. Errors, the preview and reports all use this numbering.
- **Header warnings** — a column name that is empty or whitespace-only is *blank*; a name
  used more than once is a *duplicate*, compared trimmed and case-sensitively, like rows.
  Positions are 1-based. These are warnings, not errors: analysis still runs, because
  columns are tracked by position.
- **Most missing first** — columns ordered by missing count, descending; ties keep file
  order. Sorting on the exact count gives the same order as the percentage, since every
  column shares the denominator.

All metrics are deterministic so they can be verified against fixtures.

## Report format

Both reports contain the summary, every column's position, name, missing count and
percentage, header warnings, duplicate rows (spreadsheet row numbers, with the row each
one repeats), and the counting definitions.

- **JSON** — one object; see `buildReport()` in `report.js`.
- **CSV** — one table with four fields on every line: `section,item,value,detail`,
  where `section` is `summary`, `column_missing`, `header_warning` or `duplicate_row`.
  Commas, quotes and newlines are escaped. Text starting with `=`, `+`, `-` or `@` is
  prefixed with `'`, so a column name from the user's file cannot run as a spreadsheet
  formula. Numbers are written as-is.

Reports are built from the analysis result with a timestamp passed in, so the same input
always gives the same report.

## Acceptance criteria

1. Selecting or dropping a valid CSV displays row count, column count, a per-column
   missing table, and duplicate count.
2. `examples/sample-dirty.csv` produces the exact counts recorded in the test suite.
3. The header is excluded from the data row count.
4. Whitespace-only cells count as missing.
5. Quoted commas, escaped quotes, and multiline quoted fields parse correctly.
6. CRLF and LF files produce identical results.
7. A UTF-8 BOM does not corrupt the first column name.
8. Malformed CSV shows an explanatory error and no statistics.
9. A file over 5 MB is rejected with a clear message.
10. The layout is usable at 375 px and at desktop width.
11. All controls are keyboard reachable with a visible focus indicator.
12. No network request carries file contents (verifiable in the Network panel).
13. `node --test tests/` passes.
14. **Try sample data** loads the sample in one click.
15. The row filter lists problem rows from anywhere in the file, not only its first rows
    (the first 100 matches are shown, with the total stated), and row numbers match a
    spreadsheet.
16. **Most missing first** orders columns by missing count, with ties in file order.
17. Blank and duplicate column names produce a warning, and analysis still runs.
18. JSON and CSV reports download with the summary, columns, header warnings and
    duplicates; the CSV report is valid CSV and neutralises formula-like text.

## Local run instructions

No build step and no dependencies:

```bash
git clone git@github.com:Jiahao419/csv-quality-checker.git
cd csv-quality-checker
python3 -m http.server 8000
```

Open `http://localhost:8000`.

A local server is required rather than opening `index.html` directly, because ES modules
are blocked by the browser's `file://` origin policy.

## Testing strategy

Node's built-in test runner (`node --test`), no test dependencies. Coverage:

valid CSV · empty cells · whitespace-only cells · duplicate rows · quoted commas ·
escaped quotes · multiline quoted fields · empty file · header-only file · malformed CSV ·
CRLF vs LF · UTF-8 BOM · missingness percentages · short rows · quoted empty field at end
of file (regression) · duplicate positions · row filters · spreadsheet row numbers ·
column sorting · header warnings · JSON and CSV reports, including reading the CSV report
back with `parseCsv` · CSV escaping and formula neutralisation · report file names

`examples/sample-dirty.csv` is a small synthetic file with known, hand-counted defects,
asserted end to end so the shipped example stays correct.

Manual verification, recorded with actual results: responsive layout at mobile and
desktop widths, keyboard navigation, a clean browser console, and a Network panel showing
no upload.

## Privacy guarantees

- User-selected files are read with the browser's File API and parsed in memory. Their
  contents are never sent over the network.
- Reports are generated in the page and saved through a Blob and a download link; they are
  not uploaded.
- The only network request the app makes on its own is a same-origin GET of
  `examples/sample-dirty.csv` when the user clicks **Try sample data**. It sends no data.
- There is no backend, no analytics, and no external script, font or stylesheet.

Once loaded, the page analyzes user files offline; only the sample button needs a
connection, unless the sample is cached. This is verifiable by reading the source and by
watching the Network panel.

## Future enhancements

Not implemented, in rough priority order: per-column type inference; constant and
near-constant column detection; streaming parse to lift the 5 MB limit; a Markdown report.
Changes should follow real user feedback rather than this list.
