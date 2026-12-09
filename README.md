# CSV Quality Checker

> Students and data analysts waste time checking CSV datasets manually. The smallest version is a one-page tool that reads a CSV file locally and reports missing values, duplicate rows, and basic dataset statistics.

A privacy-first, browser-based CSV data quality checker. Your file never leaves your
computer: all parsing and analysis happen locally in your browser.

![The tool showing results for the example file](screenshots/desktop-results.jpg)

## The problem it solves

Before you can trust an unfamiliar CSV dataset, you need the basics: how many rows are
there really, which columns have gaps, and are any rows duplicated? Answering that today
means either writing throwaway pandas code or pasting your data into an online tool you
may not want to trust. The first assumes Python fluency; the second means handing a
dataset to a remote server, which is a non-starter for unpublished research or anything
containing personal information.

## What it does

- Select a CSV with the file picker, drag and drop it onto the page, or click
  **Try sample data** to see the tool working immediately.
- Reports **total data rows**, **total columns**, **total missing cells**, **missing cells
  per column** (count, percentage and a bar), and **duplicate data rows**. The column
  table can be sorted **most missing first** to surface the worst columns.
- Shows a **row preview** that can be filtered to **All**, **With missing values**, or
  **Duplicates**, so a problem on row 500 is as easy to find as one on row 2. Missing cells
  are highlighted and each duplicate is labelled with the row it repeats. Up to 100
  matching rows are shown; the summary always covers the whole file.
- **Warns about header problems**: blank column names and repeated column names. The file
  is still analyzed, and ambiguous columns are labelled with their position
  (`name · column 2`).
- Explains malformed CSV with a specific error instead of showing misleading numbers.
- **Downloads a report** as JSON or CSV: summary, per-column missing counts and
  percentages, header warnings, duplicate row numbers, and the counting definitions. The
  report is built in your browser; nothing is uploaded. In the CSV report, text that a
  spreadsheet would run as a formula (starting with `=`, `+`, `-` or `@`) is prefixed
  with an apostrophe.

![Data preview with missing cells and duplicate rows highlighted](screenshots/data-preview.jpg)

### How the numbers are counted

- The header row is **not** counted as a data row.
- A cell is **missing** if it is empty or contains only whitespace.
- Percentages are calculated against the number of **data rows**.
- A **duplicate** is any repeated row after its first occurrence, compared on trimmed
  values, case-sensitively. Three identical rows count as two duplicates.
- **Row numbers** match a spreadsheet: the header is row 1.

### Limitations

- CSV only. No Excel or XLSX.
- 5 MB file size limit: the file is parsed synchronously in memory, and larger files
  would freeze the page.
- A row with more fields than the header is rejected as malformed rather than guessed at.
  A row with fewer fields is accepted, and its absent trailing cells count as missing.
- No charts, no data cleaning, no export. See `SPEC.md` for what is deliberately out of
  scope.

## Running it locally

No build step and no dependencies:

```bash
git clone git@github.com:Jiahao419/csv-quality-checker.git
cd csv-quality-checker
python3 -m http.server 8000
```

Then open <http://localhost:8000>.

A local server is required rather than opening `index.html` directly from disk, because
browsers block ES modules on the `file://` origin.

## Using it

1. Open the page.
2. Drag a CSV onto the drop zone, click **Choose a CSV file**, or click
   **Try sample data**.
3. Read the summary cards, the per-column missing-values table, and the data preview.
   Cards turn orange when they indicate a problem.

**Try sample data** loads `examples/sample-dirty.csv`, a small synthetic file with known
defects. It should report 8 data rows, 4 columns, 5 missing cells, 2 duplicate rows,
4 missing emails (50%), and 1 missing score (12.5%). Rows 5 and 9 are flagged as
duplicates of row 3.

Row numbers match a spreadsheet: the header is row 1, so the first data row is row 2.

## Testing

Node 20 or newer, using Node's built-in test runner. No test dependencies:

```bash
node --test tests/
```

## Privacy

This page has no backend. Your file is read with the browser's File API and analyzed in
memory on your own machine. There is no `fetch` or `XMLHttpRequest` of file contents, no
analytics, and no external script or stylesheet, so the page works offline once loaded.
Downloaded reports are generated in the page too. You can confirm this yourself in your browser's Network panel while analyzing a file.

## Project documents

- [`SPEC.md`](SPEC.md) — problem, architecture, parsing rules, acceptance criteria
- [`AGENTS.md`](AGENTS.md) — engineering constraints for contributors and AI agents

## Live site

**<https://jiahao419.github.io/csv-quality-checker/>**

Published from `main` at the repository root via GitHub Pages. No install needed: open the
link, load a CSV, and the analysis runs in your own browser.

## Course

Boston University DS219 — Software Engineering Career Prep Workshop, Fall 2026.
Final portfolio project.
