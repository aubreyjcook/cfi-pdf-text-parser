export type FontFamilyKind = "serif" | "sans-serif" | "monospace" | "other";

export interface PdfTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  fontFamily: string;
  fontKind: FontFamilyKind;
  pageIndex: number;
}

export interface PdfPage {
  pageIndex: number;
  width: number;
  height: number;
  items: PdfTextItem[];
}

export type BlockRole = "title" | "heading" | "body" | "footer" | "table";

export interface TextLine {
  pageIndex: number;
  y: number;
  x: number;
  fontSize: number;
  fontKind: FontFamilyKind;
  text: string;
  items: PdfTextItem[];
}

export interface TableCell {
  row: number;
  col: number;
  text: string;
  x: number;
  y: number;
}

export interface DetectedTable {
  pageIndex: number;
  /** Rough reading-order key (higher = earlier on page). */
  yMax: number;
  yMin: number;
  columnHeaders: string[];
  rowHeaders: string[];
  cells: string[][];
  /** Raw short tokens used to locate the table in raw text. */
  cellTokens: string[];
}

export interface StructureBlock {
  role: BlockRole;
  level?: number;
  text?: string;
  table?: DetectedTable;
  pageIndex: number;
  y: number;
}

export type OutputFormat = "html" | "md";

export interface ConvertOptions {
  pdfPath: string;
  textPath?: string;
  outPath?: string;
  /** Defaults to HTML. `"md"` keeps the Markdown rendering. */
  format?: OutputFormat;
}
