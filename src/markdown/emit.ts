import { tableToMarkdown } from "../text/normalize.js";
import type { StructureBlock } from "../types.js";

/** Emit markdown from PDF-derived structure blocks alone. */
export function emitMarkdownFromBlocks(blocks: StructureBlock[]): string {
  const parts: string[] = [];

  for (const block of blocks) {
    if (block.role === "title" || block.role === "heading") {
      const level = block.level ?? (block.role === "title" ? 1 : 2);
      const hashes = "#".repeat(Math.min(Math.max(level, 1), 6));
      parts.push(`${hashes} ${block.text?.trim() ?? ""}`);
      continue;
    }
    if (block.role === "table" && block.table) {
      parts.push(tableToMarkdown(block.table));
      continue;
    }
    if (block.role === "body" && block.text) {
      parts.push(block.text.trim());
    }
  }

  return parts.join("\n\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}
