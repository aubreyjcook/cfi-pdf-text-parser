# cfi-pdf-text-parser

Rule-based TypeScript tool that turns a PDF plus optional raw/OCR text into Markdown.

The PDF supplies layout signals (font size/family, coordinates) used to detect titles, section headings, running headers/footers, and compact label grids (matrices/tables). When a companion `.txt` is provided, it is used as the body text stream: page chrome is stripped, soft wraps and cross-page hyphenation are repaired, detected headings are promoted, and flattened matrix dumps are replaced with Markdown tables.

## Setup

```bash
npm install
npm run build
```

## Usage

```bash
# PDF + raw text → Markdown file
npx tsx src/cli.ts --pdf pdf05/p05.pdf --text pdf05/p05.txt --out pdf05/p05.md

# After build
node dist/cli.js --pdf pdf05/p05.pdf --text pdf05/p05.txt --out pdf05/p05.md

# PDF only (structure from the text layer)
npx tsx src/cli.ts --pdf pdf05/p05.pdf --out out.md
```

### Options

| Flag | Description |
|------|-------------|
| `--pdf <path>` | Source PDF (required) |
| `--text <path>` | Optional raw/OCR text companion |
| `--out <path>` | Write Markdown here (default: stdout) |
| `-h, --help` | Show help |

## Library

```ts
import { convertPdfTextToMarkdown } from "cfi-pdf-text-parser";

const md = await convertPdfTextToMarkdown({
  pdfPath: "pdf05/p05.pdf",
  textPath: "pdf05/p05.txt",
  outPath: "pdf05/p05.md",
});
```

## Sample

`pdf05/` contains a 6-page *The Zetetic* editorial excerpt (`p05.pdf` + `p05.txt`) used to exercise headings, footers, OCR artifacts, and two 2×2 conceptual matrices.
