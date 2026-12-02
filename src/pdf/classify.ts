import { itemsToLines, reflowParagraphLines } from "./lines.js";
import { detectTables } from "./tables.js";
import type {
  DetectedTable,
  PdfPage,
  StructureBlock,
  TextLine,
} from "../types.js";

function mode(values: number[], bucket = 0.25): number {
  if (values.length === 0) return 11;
  const counts = new Map<number, number>();
  for (const v of values) {
    const key = Math.round(v / bucket) * bucket;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best = values[0]!;
  let bestCount = 0;
  for (const [k, c] of counts) {
    if (c > bestCount) {
      best = k;
      bestCount = c;
    }
  }
  return best;
}

function isPageNumber(text: string): boolean {
  return /^\d{1,4}$/.test(text.trim());
}

function looksLikeRunningChrome(text: string): boolean {
  const t = text.trim();
  if (isPageNumber(t)) return true;
  if (/^(the\s+)?zetetic$/i.test(t)) return true;
  if (
    /^(spring|summer|fall|winter|autumn)/i.test(t) &&
    /\d{4}/.test(t) &&
    t.length < 40
  ) {
    return true;
  }
  if (/^\d{1,4}\s+(the\s+)?zetetic$/i.test(t)) return true;
  if (/^(spring|summer|fall|winter|autumn).+\d{4}\s+\d{1,4}$/i.test(t)) {
    return true;
  }
  return false;
}

function isFooterLine(line: TextLine, pageHeight: number): boolean {
  if (line.y > pageHeight * 0.12) return false;
  const t = line.text.trim();
  if (t.length > 48) return false;
  return looksLikeRunningChrome(t) || line.fontSize < 10;
}

interface FontStats {
  bodySize: number;
  headingSizes: number[];
}

function analyzeFonts(pages: PdfPage[]): FontStats {
  const sizes: number[] = [];
  for (const page of pages) {
    for (const item of page.items) {
      if (item.y < page.height * 0.1) continue;
      sizes.push(item.fontSize);
    }
  }
  const bodySize = mode(sizes);
  const headingSizes = [
    ...new Set(
      sizes
        .filter((s) => s >= bodySize * 1.15)
        .map((s) => Math.round(s * 10) / 10),
    ),
  ].sort((a, b) => b - a);
  return { bodySize, headingSizes };
}

function headingLevel(fontSize: number, stats: FontStats): number {
  if (stats.headingSizes.length === 0) {
    return fontSize >= stats.bodySize * 1.5 ? 1 : 2;
  }
  const idx = stats.headingSizes.findIndex(
    (s) => Math.abs(s - fontSize) <= 0.6,
  );
  if (idx === 0) return 1;
  if (idx > 0) return Math.min(idx + 1, 3);
  if (fontSize >= stats.bodySize * 1.45) return 1;
  return 2;
}

function isSignature(text: string): boolean {
  return /^[—–-]\s*[A-Z](\.[A-Z])*\.?$/i.test(text.trim());
}

function isHeadingCandidate(
  line: TextLine,
  stats: FontStats,
  pageHeight: number,
): boolean {
  if (isFooterLine(line, pageHeight)) return false;
  const t = line.text.trim();
  if (t.length < 3 || t.length > 80) return false;
  if (isSignature(t)) return false;
  if (/[.!?:;]$/.test(t) && t.length > 40) return false;

  const larger = line.fontSize >= stats.bodySize * 1.25;
  const sansShort =
    line.fontKind === "sans-serif" &&
    t.length <= 60 &&
    line.fontSize >= stats.bodySize * 0.85 &&
    line.fontSize <= stats.bodySize * 1.2;

  if (larger) return true;
  if (sansShort && !/^\(/.test(t)) return true;
  return false;
}

export function buildStructureFromPdf(pages: PdfPage[]): {
  blocks: StructureBlock[];
  footers: string[];
  stats: FontStats;
} {
  const stats = analyzeFonts(pages);
  const blocks: StructureBlock[] = [];
  const footerSet = new Set<string>();

  for (const page of pages) {
    const lines = itemsToLines(page);
    const tables = detectTables(page);
    const usedTable = new Set<number>();

    const inTableY = (y: number, table: DetectedTable): boolean =>
      y <= table.yMax + 8 && y >= table.yMin - 8;

    let paragraph: TextLine[] = [];

    const flushParagraph = () => {
      if (paragraph.length === 0) return;
      const text = reflowParagraphLines(paragraph.map((l) => l.text));
      if (text) {
        blocks.push({
          role: "body",
          text,
          pageIndex: paragraph[0]!.pageIndex,
          y: paragraph[0]!.y,
        });
      }
      paragraph = [];
    };

    for (const line of lines) {
      if (isFooterLine(line, page.height)) {
        flushParagraph();
        const footerText = line.text.trim();
        footerSet.add(footerText);
        // Keep named chrome (journal title, issue date) but do not export bare
        // page numbers — those collide with matrix cell labels like "3"/"4".
        for (const part of footerText.split(/\s+/)) {
          const p = part.trim();
          if (p && !/^\d{1,4}$/.test(p)) footerSet.add(p);
        }
        continue;
      }

      const tableIdx = tables.findIndex((t) => inTableY(line.y, t));
      if (tableIdx >= 0) {
        flushParagraph();
        if (!usedTable.has(tableIdx)) {
          usedTable.add(tableIdx);
          const table = tables[tableIdx]!;
          blocks.push({
            role: "table",
            table,
            pageIndex: page.pageIndex,
            y: table.yMax,
          });
        }
        continue;
      }

      if (isHeadingCandidate(line, stats, page.height)) {
        flushParagraph();
        const level = headingLevel(line.fontSize, stats);
        blocks.push({
          role: level === 1 ? "title" : "heading",
          level,
          text: line.text.trim(),
          pageIndex: page.pageIndex,
          y: line.y,
        });
        continue;
      }

      if (paragraph.length > 0) {
        const prev = paragraph[paragraph.length - 1]!;
        const gap = prev.y - line.y;
        if (gap > stats.bodySize * 1.8) flushParagraph();
      }
      paragraph.push(line);
    }
    flushParagraph();

    for (let ti = 0; ti < tables.length; ti++) {
      if (usedTable.has(ti)) continue;
      const table = tables[ti]!;
      blocks.push({
        role: "table",
        table,
        pageIndex: page.pageIndex,
        y: table.yMax,
      });
    }
  }

  for (const extra of ["THE ZETETIC", "Spring/Summer 1977"]) {
    footerSet.add(extra);
  }

  return { blocks, footers: [...footerSet], stats };
}
