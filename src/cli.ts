#!/usr/bin/env node
import { resolve } from "node:path";
import { convertPdfText } from "./convert.js";
import type { OutputFormat } from "./types.js";

function printHelp(): void {
  console.log(`Usage: cfi-md --pdf <file.pdf> [--text <file.txt>] [--format html|md] [--out <file>]

Convert PDF layout context (and optional raw text) into semantic HTML.
Pass --format md to write Markdown instead.

Options:
  --pdf <path>       Source PDF (required)
  --text <path>      Optional raw/OCR text companion
  --format html|md   Output format (default: html)
  --out <path>       Write output to this path (default: stdout)
  -h, --help         Show help
`);
}

function parseFormat(value: string): OutputFormat {
  if (value === "html" || value === "md") return value;
  throw new Error(`Unknown format: ${value} (expected html or md)`);
}

function parseArgs(argv: string[]): {
  pdf?: string;
  text?: string;
  out?: string;
  format: OutputFormat;
  help: boolean;
} {
  const out: {
    pdf?: string;
    text?: string;
    out?: string;
    format: OutputFormat;
    help: boolean;
  } = {
    format: "html",
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      out.help = true;
      continue;
    }
    const next = argv[i + 1];
    if (arg === "--pdf" && next) {
      out.pdf = next;
      i++;
    } else if (arg === "--text" && next) {
      out.text = next;
      i++;
    } else if (arg === "--format" && next) {
      out.format = parseFormat(next);
      i++;
    } else if (arg === "--out" && next) {
      out.out = next;
      i++;
    } else if (arg?.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return out;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.pdf) {
    printHelp();
    process.exit(args.help ? 0 : 1);
  }

  const output = await convertPdfText({
    pdfPath: resolve(args.pdf),
    format: args.format,
    ...(args.text ? { textPath: resolve(args.text) } : {}),
    ...(args.out ? { outPath: resolve(args.out) } : {}),
  });

  if (!args.out) {
    process.stdout.write(output);
  } else {
    console.error(`Wrote ${resolve(args.out)}`);
  }
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(message);
  process.exit(1);
});
