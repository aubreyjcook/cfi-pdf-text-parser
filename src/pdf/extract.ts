import { readFile } from "node:fs/promises";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { FontFamilyKind, PdfPage, PdfTextItem } from "../types.js";

function fontKind(fontFamily: string): FontFamilyKind {
  const f = fontFamily.toLowerCase();
  if (f.includes("mono") || f.includes("courier")) return "monospace";
  if (f.includes("sans")) return "sans-serif";
  if (f.includes("serif") || f.includes("times") || f.includes("roman")) {
    return "serif";
  }
  return "other";
}

export async function extractPdfPages(pdfPath: string): Promise<PdfPage[]> {
  const bytes = new Uint8Array(await readFile(pdfPath));
  const doc = await getDocument({ data: bytes, useSystemFonts: true }).promise;
  const pages: PdfPage[] = [];

  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
    const page = await doc.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const styles = content.styles;
    const pageIndex = pageNumber - 1;

    const items: PdfTextItem[] = [];
    for (const raw of content.items) {
      if (!("str" in raw)) continue;
      const str = raw.str;
      if (!str || !str.trim()) continue;

      const t = raw.transform;
      const fontSize = Math.hypot(t[0] ?? 0, t[1] ?? 0);
      const style = styles[raw.fontName];
      const fontFamily = style?.fontFamily ?? raw.fontName;

      items.push({
        str,
        x: t[4] ?? 0,
        y: t[5] ?? 0,
        width: raw.width ?? 0,
        height: raw.height ?? fontSize,
        fontSize,
        fontFamily,
        fontKind: fontKind(fontFamily),
        pageIndex,
      });
    }

    pages.push({
      pageIndex,
      width: viewport.width,
      height: viewport.height,
      items,
    });
  }

  return pages;
}
