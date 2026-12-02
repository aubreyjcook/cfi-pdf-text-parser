import type { PdfPage, PdfTextItem, TextLine } from "../types.js";

function joinLineItems(items: PdfTextItem[]): string {
  if (items.length === 0) return "";
  let out = items[0]!.str;
  for (let i = 1; i < items.length; i++) {
    const prev = items[i - 1]!;
    const cur = items[i]!;
    const gap = cur.x - (prev.x + prev.width);
    const spaceIfNeeded =
      gap > prev.fontSize * 0.15 &&
      !/\s$/.test(out) &&
      !/^\s/.test(cur.str);
    out += spaceIfNeeded ? ` ${cur.str}` : cur.str;
  }
  return out.replace(/\s+/g, " ").trim();
}

/** Group page items into reading-order lines (top→bottom, left→right). */
export function itemsToLines(page: PdfPage): TextLine[] {
  const items = [...page.items].sort((a, b) => b.y - a.y || a.x - b.x);
  if (items.length === 0) return [];

  const lines: PdfTextItem[][] = [];
  let current: PdfTextItem[] = [items[0]!];
  let currentY = items[0]!.y;
  let currentSize = items[0]!.fontSize;

  for (let i = 1; i < items.length; i++) {
    const item = items[i]!;
    const tol = Math.max(currentSize, item.fontSize) * 0.45;
    if (Math.abs(item.y - currentY) <= tol) {
      current.push(item);
      currentY =
        current.reduce((s, it) => s + it.y, 0) / Math.max(current.length, 1);
      currentSize =
        current.reduce((s, it) => s + it.fontSize, 0) /
        Math.max(current.length, 1);
    } else {
      lines.push(current.sort((a, b) => a.x - b.x));
      current = [item];
      currentY = item.y;
      currentSize = item.fontSize;
    }
  }
  lines.push(current.sort((a, b) => a.x - b.x));

  return lines
    .map((lineItems) => {
      const text = joinLineItems(lineItems);
      if (!text) return null;
      const y =
        lineItems.reduce((s, it) => s + it.y, 0) / Math.max(lineItems.length, 1);
      const x = lineItems[0]!.x;
      const fontSize =
        lineItems.reduce((s, it) => s + it.fontSize, 0) /
        Math.max(lineItems.length, 1);
      const fontKind = lineItems[0]!.fontKind;
      return {
        pageIndex: page.pageIndex,
        y,
        x,
        fontSize,
        fontKind,
        text,
        items: lineItems,
      } satisfies TextLine;
    })
    .filter((l): l is TextLine => l !== null);
}

export function reflowParagraphLines(lines: string[]): string {
  if (lines.length === 0) return "";
  let out = "";
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (!out) {
      out = line;
      continue;
    }
    if (out.endsWith("-") && !out.endsWith("--") && /^[a-z]/.test(line)) {
      out = out.slice(0, -1) + line;
    } else {
      out += ` ${line}`;
    }
  }
  return out.replace(/\s+/g, " ").trim();
}
