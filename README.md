# CSV Quality Checker

> Students and data analysts waste time checking CSV datasets manually. The smallest version is a one-page tool that reads a CSV file locally and reports missing values, duplicate rows, and basic dataset statistics.

A privacy-first, browser-based CSV data quality checker. Files you choose never leave
your computer: all parsing and analysis happen locally in your browser.

![Results for the sample file: summary cards, report download, and the missing-values table](screenshots/desktop-results.jpg)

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
  **Duplicates**, so problem rows anywhere in the file are listed together instead of
  being hidden below the first few rows. Missing cells are highlighted and each duplicate
  is labelled with the row it repeats. The first 100 matching rows are shown; the summary
  always covers the whole file.
- **Warns about header problems**: blank column names and repeated column names. The file
  is still analyzed, and ambiguous columns are labelled with their position
  (`name · column 2`).
- Explains malformed CSV with a specific error instead of showing misleading numbers.
- **Downloads a report** as JSON or CSV: summary, per-column missing counts and
  percentages, header warnings, duplicate row numbers, and the counting definitions. The
  report is built in your browser; nothing is uploaded. In the CSV report, text that a
  spreadsheet would run as a formula (starting with `=`, `+`, `-` or `@`) is prefixed
  with an apostrophe.

![Row preview with missing cells and duplicate rows highlighted](screenshots/data-preview.jpg)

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
- The row preview shows at most 100 matching rows at a time. The summary, the column
  table and the downloaded report always cover the whole file.
- Reports are JSON or CSV only (no PDF or Markdown).
- No charts and no data cleaning: the tool reports problems, it does not fix them. See
  `SPEC.md` for what is deliberately out of scope.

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
3. Read the summary cards (orange means a problem), any header warnings, and the
   per-column missing-values table. Switch it to **Most missing first** to see the worst
   columns at the top.
4. In the row preview, choose **With missing values** or **Duplicates** to jump to the
   problem rows. Row numbers match a spreadsheet, so you can find the same record in
   Excel or Sheets.
5. Optionally, click **JSON** or **CSV** under *Download report* to save the results.

**Try sample data** loads `examples/sample-dirty.csv`, a small synthetic file with known
defects. It should report 8 data rows, 4 columns, 5 missing cells, 2 duplicate rows,
4 missing emails (50%), and 1 missing score (12.5%). The **With missing values** filter
shows 5 rows, and rows 5 and 9 are flagged as duplicates of row 3.

## Testing

Node 20 or newer, using Node's built-in test runner. No test dependencies:

```bash
node --test tests/
```

`tests/csv-utils.test.js` covers parsing, metrics, row filters, column sorting and header
warnings. `tests/report.test.js` covers the JSON and CSV reports, including reading the
CSV report back with the project's own parser. GitHub Actions runs the same command on
every push to `main` and every pull request.

## Privacy

This page has no backend, so there is nowhere for your data to go.

- **Files you choose** are read with the browser's File API and analyzed in memory on
  your own machine. Their contents are never sent over the network.
- **Downloaded reports** are generated in the page and saved with a download link. They
  are not uploaded either.
- **Try sample data** is the one network request the app makes on its own: it downloads
  `examples/sample-dirty.csv` from this site. It sends nothing.
- There are no analytics and no external scripts, fonts or stylesheets.

Once the page has loaded, analyzing your own files works offline. Only the sample button
needs a connection, unless the browser has cached the sample. You can confirm all of this
in your browser's Network panel.

## Project structure

| Path | Purpose |
| --- | --- |
| `index.html`, `style.css` | The page and its styles |
| `script.js` | Connects the page to the logic: file input, rendering, filters, downloads |
| `csv-utils.js` | Pure functions: parsing, metrics, row filters, sorting, header warnings |
| `report.js` | Pure functions: JSON and CSV report builders |
| `tests/` | Node test suites for the two pure modules |
| `examples/sample-dirty.csv` | Synthetic sample with known problems |
| `.github/workflows/test.yml` | Runs the tests in GitHub Actions |

Project documents:

- [`SPEC.md`](SPEC.md) — problem, architecture, parsing rules, metric definitions,
  acceptance criteria
- [`AGENTS.md`](AGENTS.md) — engineering constraints for contributors and AI agents

## Live site

**<https://jiahao419.github.io/csv-quality-checker/>**

Published from `main` at the repository root via GitHub Pages. No install needed: open the
link, load a CSV, and the analysis runs in your own browser.

## Course

Boston University DS219 — Software Engineering Career Prep Workshop, Fall 2026.
Final portfolio project.

## License

[MIT](LICENSE) © 2026 Jiahao Liu
