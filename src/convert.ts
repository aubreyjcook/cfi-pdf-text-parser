import { readFile, writeFile } from "node:fs/promises";
import { markdownToHtml } from "./html/emit.js";
import { emitMarkdownFromBlocks } from "./markdown/emit.js";
import { buildStructureFromPdf } from "./pdf/classify.js";
import { extractPdfPages } from "./pdf/extract.js";
import {
  applyStructureToText,
  normalizeRawText,
} from "./text/normalize.js";
import type { ConvertOptions } from "./types.js";

/** Structure a PDF (and optional raw text) and render HTML or Markdown. */
export async function convertPdfText(
  options: ConvertOptions,
): Promise<string> {
  const markdown = await buildMarkdown(options);
  const output =
    options.format === "md" ? markdown : markdownToHtml(markdown);

  if (options.outPath) {
    await writeFile(options.outPath, output, "utf8");
  }

  return output;
}

/** Same pipeline as {@link convertPdfText}, always rendered as Markdown. */
export async function convertPdfTextToMarkdown(
  options: ConvertOptions,
): Promise<string> {
  return convertPdfText({ ...options, format: "md" });
}

async function buildMarkdown(options: ConvertOptions): Promise<string> {
  const pages = await extractPdfPages(options.pdfPath);
  const { blocks, footers } = buildStructureFromPdf(pages);

  let markdown: string;
  if (options.textPath) {
    const raw = await readFile(options.textPath, "utf8");
    const normalized = normalizeRawText(raw, footers);
    markdown = applyStructureToText(normalized, blocks);
    if (!markdown.trim()) {
      markdown = emitMarkdownFromBlocks(blocks);
    }
  } else {
    markdown = emitMarkdownFromBlocks(blocks);
  }

  if (!markdown.endsWith("\n")) markdown += "\n";
  return markdown;
}
