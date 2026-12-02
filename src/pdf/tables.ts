import type { DetectedTable, PdfPage, PdfTextItem } from "../types.js";

function shortLabel(text: string): boolean {
  const t = text.trim();
  return t.length > 0 && t.length <= 32 && !/[.!?]$/.test(t);
}

function isMarker(text: string): boolean {
  return /^(\d{1,2}|[A-D])$/i.test(text.trim());
}

function cluster(values: number[], tol: number): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const centers: number[] = [];
  const counts: number[] = [];
  for (const v of sorted) {
    const idx = centers.findIndex((c) => Math.abs(c - v) <= tol);
    if (idx < 0) {
      centers.push(v);
      counts.push(1);
    } else {
      const n = counts[idx]! + 1;
      centers[idx] = (centers[idx]! * counts[idx]! + v) / n;
      counts[idx] = n;
    }
  }
  return centers;
}

function nearestIndex(value: number, centers: number[]): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < centers.length; i++) {
    const d = Math.abs(value - centers[i]!);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

function joinLabels(items: PdfTextItem[]): string {
  return items
    .slice()
    .sort((a, b) => b.y - a.y || a.x - b.x)
    .map((i) => i.str.trim())
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Detect 2D label grids by anchoring on compact marker clusters
 * (e.g. 1–4 or A–D) and expanding to nearby axis labels.
 */
export function detectTables(page: PdfPage): DetectedTable[] {
  const markers = page.items.filter(
    (it) => it.y > page.height * 0.12 && isMarker(it.str),
  );
  if (markers.length < 2) return [];

  const used = new Set<PdfTextItem>();
  const tables: DetectedTable[] = [];

  const remaining = () => markers.filter((m) => !used.has(m));

  while (remaining().length >= 2) {
    const seed = remaining()[0]!;
    // Grow a spatial cluster of markers.
    const clusterMarkers: PdfTextItem[] = [];
    const queue = [seed];
    const seen = new Set<PdfTextItem>();
    while (queue.length) {
      const cur = queue.pop()!;
      if (seen.has(cur)) continue;
      seen.add(cur);
      clusterMarkers.push(cur);
      for (const other of remaining()) {
        if (seen.has(other)) continue;
        const dx = Math.abs(other.x - cur.x);
        const dy = Math.abs(other.y - cur.y);
        if (dx < 120 && dy < 80) queue.push(other);
      }
    }

    if (clusterMarkers.length < 2) {
      used.add(seed);
      continue;
    }

    for (const m of clusterMarkers) used.add(m);

    const xs = clusterMarkers.map((m) => m.x);
    const ys = clusterMarkers.map((m) => m.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);

    // Expand search box for headers/labels around the marker grid.
    const box = {
      left: minX - 160,
      right: maxX + 80,
      top: maxY + 50,
      bottom: minY - 30,
    };

    const regionItems = page.items.filter((it) => {
      if (it.y < page.height * 0.1) return false;
      const t = it.str.trim();
      if (!shortLabel(t)) return false;
      return (
        it.x >= box.left &&
        it.x <= box.right &&
        it.y <= box.top &&
        it.y >= box.bottom
      );
    });

    const colCenters = cluster(
      clusterMarkers.map((m) => m.x),
      25,
    ).sort((a, b) => a - b);
    const rowCenters = cluster(
      clusterMarkers.map((m) => m.y),
      16,
    ).sort((a, b) => b - a);

    if (colCenters.length < 1 || rowCenters.length < 1) continue;

    const cells: string[][] = rowCenters.map(() =>
      colCenters.map(() => ""),
    );
    for (const m of clusterMarkers) {
      const r = nearestIndex(m.y, rowCenters);
      const c = nearestIndex(m.x, colCenters);
      // PDF y decreases downward; rowCenters sorted top→bottom.
      cells[r]![c] = m.str.trim();
    }

    // Column headers: short labels above the top marker row, aligned to cols.
    // Keep axis captions (e.g. "In terms of scientific method") out by
    // requiring a clear nearest-column winner.
    const topY = Math.max(...rowCenters);
    const colHeaderItems = regionItems.filter(
      (it) =>
        !isMarker(it.str) &&
        it.y > topY + 8 &&
        it.y < topY + 45 &&
        it.x >= minX - 40 &&
        it.x <= maxX + 60,
    );
    const columnHeaders = colCenters.map((cx, ci) => {
      const near = colHeaderItems.filter((it) => {
        const dist = Math.abs(it.x - cx);
        if (dist >= 40) return false;
        const other = colCenters
          .map((ox, oi) => ({ oi, d: Math.abs(it.x - ox) }))
          .filter((o) => o.oi !== ci);
        const nextBest = Math.min(...other.map((o) => o.d), Infinity);
        return dist + 8 < nextBest;
      });
      // Prefer the label band closest above the markers (axis captions sit higher),
      // but keep stacked fragments of the same header (e.g. Extraordinary + (anomalous)).
      if (near.length <= 1) return joinLabels(near);
      const minAbove = Math.min(...near.map((it) => it.y - topY));
      const closestBand = near.filter((it) => it.y - topY <= minAbove + 14);
      return joinLabels(closestBand);
    });

    // Row headers: short labels left of the leftmost marker col.
    // Assign each label to its nearest row only (avoid dual matches).
    const leftX = Math.min(...colCenters);
    const rowHeaderItems = regionItems.filter(
      (it) => !isMarker(it.str) && it.x < leftX - 20,
    );
    const rowHeaderBuckets: PdfTextItem[][] = rowCenters.map(() => []);
    for (const it of rowHeaderItems) {
      const r = nearestIndex(it.y, rowCenters);
      const dist = Math.abs(it.y - rowCenters[r]!);
      if (dist <= 14) rowHeaderBuckets[r]!.push(it);
    }
    const rowHeaders = rowHeaderBuckets.map((items) => joinLabels(items));

    // Top-left axis caption (optional): labels above/left not assigned.
    const axisTop = joinLabels(
      regionItems.filter(
        (it) =>
          !isMarker(it.str) &&
          it.y > topY + 8 &&
          it.x < leftX - 10,
      ),
    );
    const axisLeft = joinLabels(
      regionItems.filter(
        (it) =>
          !isMarker(it.str) &&
          it.x < leftX - 20 &&
          !rowHeaders.some((h) => h.includes(it.str.trim())),
      ),
    );

    // Prefer non-empty header labels; fall back to axis captions.
    const finalColHeaders =
      columnHeaders.some(Boolean)
        ? columnHeaders
        : colCenters.map((_, i) => (i === 0 ? axisTop : ""));
    const finalRowHeaders =
      rowHeaders.some(Boolean)
        ? rowHeaders
        : rowCenters.map((_, i) => (i === 0 ? axisLeft : ""));

    tables.push({
      pageIndex: page.pageIndex,
      yMax: Math.max(...regionItems.map((i) => i.y), maxY),
      yMin: Math.min(...regionItems.map((i) => i.y), minY),
      columnHeaders: finalColHeaders,
      rowHeaders: finalRowHeaders,
      cells,
      cellTokens: regionItems.map((i) => i.str.trim()),
    });
  }

  return tables;
}
