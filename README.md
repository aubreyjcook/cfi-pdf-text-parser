# cfi-pdf-text-parser

Rule-based TypeScript tool that turns a PDF plus optional raw/OCR text into semantic HTML. The same structure pass can still be written as Markdown.

The PDF supplies layout signals (font size/family, coordinates) used to detect titles, section headings, running headers/footers, and compact label grids (matrices/tables). When a companion `.txt` is provided, it is used as the body text stream: page chrome is stripped, soft wraps and cross-page hyphenation are repaired, detected headings are promoted, and flattened matrix dumps are replaced with tables. HTML is a rendering of that Markdown: headings become `h1`–`h6`, paragraphs become `p`, and matrices become `table` elements with column and row headers.

## Setup

```bash
npm install
npm run build
```

## Usage

```bash
# PDF + raw text → HTML file (default)
npx tsx src/cli.ts --pdf pdf05/p05.pdf --text pdf05/p05.txt --out pdf05/p05.html

# Same structure as Markdown
npx tsx src/cli.ts --pdf pdf05/p05.pdf --text pdf05/p05.txt --format md --out pdf05/p05.md

# After build
node dist/cli.js --pdf pdf05/p05.pdf --text pdf05/p05.txt --out pdf05/p05.html

# PDF only (structure from the text layer)
npx tsx src/cli.ts --pdf pdf05/p05.pdf --out out.html
```

### Options

| Flag | Description |
|------|-------------|
| `--pdf <path>` | Source PDF (required) |
| `--text <path>` | Optional raw/OCR text companion |
| `--format html\|md` | Output format (default: `html`) |
| `--out <path>` | Write output here (default: stdout) |
| `-h, --help` | Show help |

## Library

```ts
import { convertPdfText, convertPdfTextToMarkdown } from "cfi-pdf-text-parser";

const html = await convertPdfText({
  pdfPath: "pdf05/p05.pdf",
  textPath: "pdf05/p05.txt",
  outPath: "pdf05/p05.html",
});

const md = await convertPdfTextToMarkdown({
  pdfPath: "pdf05/p05.pdf",
  textPath: "pdf05/p05.txt",
});
```

`convertPdfText` defaults to HTML. Pass `format: "md"` or call `convertPdfTextToMarkdown` for Markdown.

## Sample

`pdf05/` contains a 6-page *The Zetetic* editorial excerpt (`p05.pdf` + `p05.txt`) used to exercise headings, footers, OCR artifacts, and two 2×2 conceptual matrices.
