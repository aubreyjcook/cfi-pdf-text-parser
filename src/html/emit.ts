/** Render the Markdown subset this tool emits into a semantic HTML document. */

type Block =
  | { kind: "heading"; level: number; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "table"; rows: string[][] };

export function markdownToHtml(markdown: string): string {
  const blocks = parseMarkdown(markdown);
  const title =
    blocks.find((block): block is Extract<Block, { kind: "heading" }> =>
      block.kind === "heading",
    )?.text || "Document";

  const body = blocks.map(renderBlock).filter(Boolean).join("\n");
  return renderDocument(title, body);
}

function parseMarkdown(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  const paragraph: string[] = [];

  const flushParagraph = (): void => {
    const text = paragraph.join(" ").replace(/[ \t]+/g, " ").trim();
    paragraph.length = 0;
    if (text) blocks.push({ kind: "paragraph", text });
  };

  let i = 0;
  while (i < lines.length) {
    const trimmed = lines[i]!.trim();

    if (!trimmed) {
      flushParagraph();
      i++;
      continue;
    }

    const heading = /^(#{1,6})\s+(\S.*)$/.exec(trimmed);
    if (heading) {
      flushParagraph();
      const level = heading[1]!.length;
      blocks.push({ kind: "heading", level, text: heading[2]!.trim() });
      i++;
      continue;
    }

    if (isTableRow(trimmed)) {
      flushParagraph();
      const rows: string[][] = [];
      while (i < lines.length && isTableRow(lines[i]!.trim())) {
        const rowLine = lines[i]!.trim();
        if (!isSeparatorRow(rowLine)) rows.push(splitRow(rowLine));
        i++;
      }
      if (rows.length > 0) blocks.push({ kind: "table", rows });
      continue;
    }

    paragraph.push(trimmed);
    i++;
  }

  flushParagraph();
  return blocks;
}

function isTableRow(line: string): boolean {
  return line.startsWith("|") && line.endsWith("|");
}

function isSeparatorRow(line: string): boolean {
  const cells = splitRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

/** Split a Markdown table row, unescaping `\|`. */
function splitRow(line: string): string[] {
  let inner = line.trim();
  if (inner.startsWith("|")) inner = inner.slice(1);
  if (inner.endsWith("|")) inner = inner.slice(0, -1);

  const cells: string[] = [];
  let current = "";
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i]!;
    if (ch === "\\" && inner[i + 1] === "|") {
      current += "|";
      i++;
      continue;
    }
    if (ch === "|") {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function renderBlock(block: Block): string {
  if (block.kind === "heading") {
    const level = Math.min(Math.max(block.level, 1), 6);
    return `<h${level}>${escapeHtml(block.text)}</h${level}>`;
  }
  if (block.kind === "paragraph") {
    return `<p>${escapeHtml(block.text)}</p>`;
  }
  return renderTable(block.rows);
}

function renderTable(rows: string[][]): string {
  const [header, ...body] = rows;
  if (!header) return "";

  const head = `<thead>\n<tr>${header
    .map((cell) => `<th scope="col">${escapeHtml(cell)}</th>`)
    .join("")}</tr>\n</thead>`;

  const bodyHtml =
    body.length === 0
      ? ""
      : `<tbody>\n${body
          .map((row) => {
            const [rowHeader, ...cells] = row;
            const rowHead =
              rowHeader === undefined
                ? ""
                : `<th scope="row">${escapeHtml(rowHeader)}</th>`;
            const data = cells
              .map((cell) => `<td>${escapeHtml(cell)}</td>`)
              .join("");
            return `<tr>${rowHead}${data}</tr>`;
          })
          .join("\n")}\n</tbody>`;

  return `<table>\n${head}${bodyHtml ? `\n${bodyHtml}` : ""}\n</table>`;
}

function renderDocument(title: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<style>
body { font-family: Georgia, "Times New Roman", serif; line-height: 1.5; max-width: 42rem; margin: 2rem auto; padding: 0 1rem; }
table { border-collapse: collapse; margin: 1rem 0; }
th, td { border: 1px solid #444; padding: 0.25rem 0.5rem; vertical-align: top; }
</style>
</head>
<body>
${body}
</body>
</html>
`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
