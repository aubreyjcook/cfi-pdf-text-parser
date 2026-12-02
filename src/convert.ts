import { readFile, writeFile } from "node:fs/promises";
import { emitMarkdownFromBlocks } from "./markdown/emit.js";
import { buildStructureFromPdf } from "./pdf/classify.js";
import { extractPdfPages } from "./pdf/extract.js";
import {
  applyStructureToText,
  normalizeRawText,
} from "./text/normalize.js";
import type { ConvertOptions } from "./types.js";

export async function convertPdfTextToMarkdown(
  options: ConvertOptions,
): Promise<string> {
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

  if (options.outPath) {
    await writeFile(options.outPath, markdown, "utf8");
  }

  return markdown;
}
