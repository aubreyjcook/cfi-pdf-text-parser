import type { DetectedTable, StructureBlock } from "../types.js";

/** Join form-feed pages, drop running chrome, repair soft hyphens. */
export function normalizeRawText(
  raw: string,
  footers: string[] = [],
): string {
  const footerExact = new Set(
    footers.map((f) => f.trim().toLowerCase()).filter(Boolean),
  );

  const pages = raw.split(/\f/);
  const cleanedPages: string[] = [];

  for (const page of pages) {
    const lines = page.split(/\r?\n/);
    // Page numbers / running titles usually sit in the final lines of a page.
    const footerZoneStart = Math.max(0, lines.length - 6);
    const kept: string[] = [];
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li]!;
      const trimmed = line.trim();
      if (!trimmed) {
        kept.push("");
        continue;
      }
      if (footerExact.has(trimmed.toLowerCase())) continue;
      if (/^(the\s+)?zetetic$/i.test(trimmed)) continue;
      if (
        /^(spring|summer|fall|winter|autumn)(\/| )?(spring|summer|fall|winter|autumn)?\s+\d{4}$/i.test(
          trimmed,
        )
      ) {
        continue;
      }
      // Only strip bare page numbers near the page bottom so matrix cells
      // like "1"/"2"/"3"/"4" in the body are preserved.
      if (/^\d{1,4}$/.test(trimmed) && li >= footerZoneStart) continue;
      kept.push(line.replace(/\s+$/g, ""));
    }

    const joined: string[] = [];
    for (const line of kept) {
      const t = line.trimEnd();
      if (!t) {
        if (joined.length && joined[joined.length - 1] !== "") joined.push("");
        continue;
      }
      const prev = joined[joined.length - 1];
      const cur = t.trim();
      if (prev && prev !== "" && /[A-Za-z]-$/.test(prev) && /^[a-z]/.test(cur)) {
        joined[joined.length - 1] = prev.slice(0, -1) + cur;
      } else if (
        prev &&
        prev !== "" &&
        !/[.!?:]"?$/.test(prev.trim()) &&
        !/^#{1,6}\s/.test(prev.trim()) &&
        /^[a-z(]/.test(cur) &&
        !shortTableLabel(cur) &&
        !isTableContextLine(cur)
      ) {
        // Reflow hard-wrapped prose lines that are not new paragraphs/labels.
        joined[joined.length - 1] = `${prev.trimEnd()} ${cur}`;
      } else {
        joined.push(t);
      }
    }
    cleanedPages.push(joined.join("\n").trim());
  }

  let doc = "";
  for (const page of cleanedPages) {
    if (!page) continue;
    if (!doc) {
      doc = page;
      continue;
    }
    if (/[A-Za-z]-$/.test(doc) && /^[a-z]/.test(page)) {
      doc = doc.slice(0, -1) + page;
    } else if (!/[.!?:]"?$/.test(doc.trim()) && /^[a-z(]/.test(page)) {
      doc = `${doc.trimEnd()} ${page}`;
    } else {
      doc = `${doc.trimEnd()}\n\n${page}`;
    }
  }

  return lightOcrCleanup(separateParagraphs(reflowProse(doc)));
}

/** Insert blank lines between adjacent prose paragraphs. */
function separateParagraphs(text: string): string {
  const lines = text.split(/\n/);
  const out: string[] = [];
  for (const line of lines) {
    const prev = out[out.length - 1];
    if (
      prev &&
      prev.trim() &&
      line.trim() &&
      /[.!?]["']?$/.test(prev.trim()) &&
      /^[A-Z—–"']/.test(line.trim()) &&
      !/^#{1,6}\s/.test(line.trim()) &&
      !/^\|/.test(prev.trim()) &&
      !/^\|/.test(line.trim()) &&
      prev.trim().length > 40 &&
      line.trim().length > 40
    ) {
      out.push("");
    }
    out.push(line);
  }
  return out.join("\n");
}

/** Join hard-wrapped prose lines that continue with a lowercase word. */
function reflowProse(text: string): string {
  const lines = text.split(/\n/);
  const out: string[] = [];
  for (const line of lines) {
    const cur = line.trimEnd();
    const prev = out[out.length - 1];
    if (
      prev &&
      prev.trim() &&
      cur.trim() &&
      !/[.!?:]"?$/.test(prev.trim()) &&
      !/^#{1,6}\s/.test(prev.trim()) &&
      !/^\|/.test(prev.trim()) &&
      !/^\|/.test(cur.trim()) &&
      /^[a-z(]/.test(cur.trim()) &&
      !shortTableLabel(cur.trim()) &&
      !isTableContextLine(cur.trim())
    ) {
      out[out.length - 1] = `${prev.trimEnd()} ${cur.trim()}`;
    } else {
      out.push(cur);
    }
  }
  return out.join("\n");
}

export function lightOcrCleanup(text: string): string {
  return text
    .replace(/,\s*,\./g, ",")
    .replace(/,\s*\.,/g, ",")
    .replace(/\bvery\.\s+character\b/gi, "very character")
    .replace(/"\s+,/g, '",')
    .replace(/,\s+"/g, ', "')
    .replace(/\.\s+"/g, '. "')
    .replace(/Journal ofPopular/g, "Journal of Popular")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Apply PDF-derived structure (headings + tables) onto normalized raw text.
 */
export function applyStructureToText(
  normalizedText: string,
  blocks: StructureBlock[],
): string {
  const headings = blocks.filter(
    (b) => (b.role === "title" || b.role === "heading") && b.text,
  );
  const tables = blocks.filter((b) => b.role === "table" && b.table);

  let text = normalizedText;

  // Replace flattened matrix dumps first (before heading promotion reshapes lines).
  // Process from end to start so offsets stay valid.
  const regions: { start: number; end: number; md: string }[] = [];
  for (const block of tables) {
    const table = block.table!;
    const region = findTableDumpRegion(text, table);
    if (!region) continue;
    regions.push({ ...region, md: tableToMarkdown(table) });
  }
  regions.sort((a, b) => b.start - a.start);
  for (const region of regions) {
    text =
      text.slice(0, region.start) +
      "\n\n" +
      region.md +
      "\n\n" +
      text.slice(region.end);
  }

  for (const h of headings) {
    const heading = h.text!.trim();
    const level = h.level ?? (h.role === "title" ? 1 : 2);
    const hashes = "#".repeat(Math.min(Math.max(level, 1), 6));
    const escaped = escapeRegExp(heading);
    const already = new RegExp(`^#{1,6}\\s+${escaped}\\s*$`, "im");
    if (already.test(text)) continue;
    const re = new RegExp(`(^|\\n)(${escaped})(?=\\n|$)`, "m");
    text = text.replace(
      re,
      (_m, p1: string) => `${p1 === "\n" ? "\n\n" : p1}${hashes} ${heading}`,
    );
  }

  return lightOcrCleanup(text) + "\n";
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function tableToMarkdown(table: DetectedTable): string {
  const cols = Math.max(
    table.columnHeaders.length,
    ...table.cells.map((r) => r.length),
    1,
  );
  const headers = [
    "",
    ...Array.from({ length: cols }, (_, i) => table.columnHeaders[i] || ""),
  ];
  const sep = headers.map(() => "---");
  const rows = table.rowHeaders.map((rh, ri) => {
    const cells = Array.from(
      { length: cols },
      (_, ci) => table.cells[ri]?.[ci] ?? "",
    );
    return [rh, ...cells];
  });

  const fmt = (cells: string[]) =>
    `| ${cells.map((c) => c.replace(/\|/g, "\\|")).join(" | ")} |`;

  return [fmt(headers), fmt(sep), ...rows.map(fmt)].join("\n");
}

function findTableDumpRegion(
  text: string,
  table: DetectedTable,
): { start: number; end: number } | null {
  const markers = [
    ...new Set(
      table.cellTokens
        .map((t) => t.trim())
        .filter((t) => /^(\d+|[A-D])$/i.test(t)),
    ),
  ];
  if (markers.length < 2) return null;

  const lines = text.split(/\n/);
  const needed = new Set(markers.map((m) => m.toUpperCase()));

  // Find a compact window that contains all (or most) marker lines as solitary tokens.
  let best: { start: number; end: number; score: number } | null = null;

  for (let i = 0; i < lines.length; i++) {
    if (!needed.has(lines[i]!.trim().toUpperCase())) continue;
    const found = new Set<string>();
    let end = i;
    for (let j = i; j < Math.min(lines.length, i + 30); j++) {
      const t = lines[j]!.trim();
      if (needed.has(t.toUpperCase())) {
        found.add(t.toUpperCase());
        end = j;
      } else if (t && !isTableContextLine(t) && found.size > 0) {
        // Allow a few non-marker label lines inside the dump.
        if (!shortTableLabel(t)) break;
      }
    }
    const score = found.size;
    if (score >= Math.min(needed.size, 3) || score >= 2) {
      let start = i;
      while (start > 0) {
        const prev = lines[start - 1]!.trim();
        if (!prev) {
          start--;
          continue;
        }
        if (isTableContextLine(prev) || shortTableLabel(prev)) {
          start--;
          continue;
        }
        break;
      }
      // Don't swallow headings or long prose above the dump.
      while (start < i) {
        const t = lines[start]!.trim();
        if (!t || isTableContextLine(t) || shortTableLabel(t)) break;
        start++;
      }

      if (!best || score > best.score || (score === best.score && end - start < best.end - best.start)) {
        best = { start, end, score };
      }
    }
  }

  if (!best) return null;

  const before = lines.slice(0, best.start).join("\n");
  const after = lines.slice(best.end + 1).join("\n");
  const start = before.length === 0 ? 0 : before.length + 1;
  const end =
    after.length === 0 ? text.length : text.length - after.length - 1;
  return { start, end: Math.max(start, end) };
}

function shortTableLabel(t: string): boolean {
  return (
    t.length > 0 &&
    t.length <= 40 &&
    !/[.!?]$/.test(t) &&
    t.split(/\s+/).length <= 6
  );
}

function isTableContextLine(t: string): boolean {
  // Only short axis/header label lines — never long prose that merely
  // mentions words like "extraordinary".
  if (!shortTableLabel(t) && t.length > 48) return false;
  return /^(in terms of\b|relationship\s*\(processes\)|\(facts\)|ordinary\b|extraordinary\b|acceptable\b|unacceptable\b|\(anomalous\)|scientific method\b|institutionalized\b|attitudes\b)/i.test(
    t,
  );
}
