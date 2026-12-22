export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function sanitizeXmlTag(key: string): string {
  const cleaned = key.trim().replace(/[^a-zA-Z0-9_-]/g, "_");
  if (!cleaned || /^[0-9-]/.test(cleaned)) return `col_${cleaned || "value"}`;
  return cleaned;
}

function escapeDelimited(value: unknown, delimiter: string): string {
  const text = value === null || value === undefined ? "" : String(value);
  if (text.includes('"') || text.includes(delimiter) || /[\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/** Serialize row objects to RFC 4180 CSV. */
export function serializeCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "";
  const keySet = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(row)) keySet.add(key);
  }
  const keys = Array.from(keySet);
  return [
    keys.map((key) => escapeDelimited(key, ",")).join(","),
    ...rows.map((row) => keys.map((key) => escapeDelimited(row[key], ",")).join(",")),
  ].join("\n");
}

/** Serialize raw cell rows to RFC 4180 CSV/TSV. */
export function serializeRowsCsv(rows: unknown[][], delimiter = ","): string {
  return rows
    .map((row) => row.map((cell) => escapeDelimited(cell, delimiter)).join(delimiter))
    .join("\n");
}

/** Sanitize untrusted/browser-generated HTML when DOMPurify can load. */
export async function sanitizeHtml(html: string): Promise<string> {
  if (typeof window === "undefined") return html;
  try {
    const DOMPurify = (await import("dompurify")).default;
    return DOMPurify.sanitize(html, {
      USE_PROFILES: { html: true },
      ADD_ATTR: ["target"],
    });
  } catch {
    return html;
  }
}

/** Wrap body markup in a complete standalone HTML document. */
export function htmlDocument(title: string, body: string, extraStyle = ""): string {
  const styleBlock = extraStyle.trim() ? `<style>\n${extraStyle.trim()}\n</style>\n` : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
${styleBlock}</head>
<body>
${body}
</body>
</html>`;
}

/** Serialize row objects to simple XML. */
export function serializeXml(rows: Record<string, unknown>[]): string {
  const body = rows
    .map((row) => {
      const fields = Object.entries(row)
        .map(([key, value]) => {
          const tag = sanitizeXmlTag(key);
          return `    <${tag}>${escapeXml(value === null || value === undefined ? "" : String(value))}</${tag}>`;
        })
        .join("\n");
      return `  <row>\n${fields}\n  </row>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rows>\n${body}\n</rows>`;
}

export function linesToHtmlDocument(lines: string[], title: string): string {
  const body = lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("\n");
  return htmlDocument(title, body);
}

/** Strip HTML tags and decode entities into readable plain text, preserving block boundaries. */
export function htmlToPlainText(html: string): string {
  if (typeof DOMParser !== "undefined") {
    const parsed = new DOMParser().parseFromString(html, "text/html");
    parsed
      .querySelectorAll("script, style, noscript, template, iframe, object, embed")
      .forEach((el) => el.remove());
    parsed.querySelectorAll("br").forEach((el) => el.replaceWith("\n"));
    parsed
      .querySelectorAll(
        "p, div, h1, h2, h3, h4, h5, h6, li, tr, section, article, header, footer, blockquote, pre"
      )
      .forEach((el) => el.append("\n"));
    const cells = parsed.querySelectorAll("td, th");
    cells.forEach((cell) => {
      cell.append("\t");
    });
    const text = parsed.body?.textContent ?? "";
    return text
      .replace(/\r\n/g, "\n")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, "\n")
    .replace(/<\/(td|th)>/gi, "\t")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function collapseInlineWhitespace(text: string): string {
  return text.replace(/\u00a0/g, " ").replace(/\s+/g, " ");
}

function isElementNode(node: Node): node is Element {
  return node.nodeType === 1;
}

function tagNameOf(el: Element): string {
  return el.tagName.toLowerCase();
}

function isBlockTag(tag: string): boolean {
  return [
    "address",
    "article",
    "aside",
    "blockquote",
    "div",
    "dl",
    "fieldset",
    "figcaption",
    "figure",
    "footer",
    "form",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "header",
    "hr",
    "li",
    "main",
    "nav",
    "ol",
    "p",
    "pre",
    "section",
    "table",
    "ul",
  ].includes(tag);
}

function inlineMarkdownChildren(node: Node): string {
  let out = "";
  node.childNodes.forEach((child) => {
    out += inlineMarkdownNode(child);
  });
  return out;
}

function inlineMarkdownNode(node: Node): string {
  if (node.nodeType === 3) {
    return collapseInlineWhitespace(node.textContent || "");
  }
  if (!isElementNode(node)) return "";
  const tag = tagNameOf(node);
  switch (tag) {
    case "br":
      return "\n";
    case "strong":
    case "b": {
      const inner = inlineMarkdownChildren(node).trim();
      return inner ? `**${inner}**` : "";
    }
    case "em":
    case "i": {
      const inner = inlineMarkdownChildren(node).trim();
      return inner ? `*${inner}*` : "";
    }
    case "del":
    case "s": {
      const inner = inlineMarkdownChildren(node).trim();
      return inner ? `~~${inner}~~` : "";
    }
    case "code": {
      const inner = (node.textContent || "").replace(/`/g, "\\`");
      return inner ? `\`${inner}\`` : "";
    }
    case "a": {
      const inner = inlineMarkdownChildren(node).trim();
      const href = (node.getAttribute("href") || "").trim();
      if (!inner) return "";
      if (!href || /^(javascript|data):/i.test(href)) return inner;
      return `[${inner}](${href})`;
    }
    case "img": {
      const alt = node.getAttribute("alt") || "";
      const src = (node.getAttribute("src") || "").trim();
      if (!src) return alt;
      return `![${alt}](${src})`;
    }
    case "sup":
      return `<sup>${inlineMarkdownChildren(node).trim()}</sup>`;
    case "sub":
      return `<sub>${inlineMarkdownChildren(node).trim()}</sub>`;
    default:
      return inlineMarkdownChildren(node);
  }
}

function renderMarkdownList(el: Element, ordered: boolean, depth: number): string {
  const items = Array.from(el.children).filter((child) => tagNameOf(child) === "li");
  const indent = "  ".repeat(depth);
  const lines: string[] = [];

  items.forEach((li, index) => {
    const marker = ordered ? `${index + 1}. ` : "- ";
    let content = "";
    const nested: string[] = [];

    li.childNodes.forEach((child) => {
      const tag = isElementNode(child) ? tagNameOf(child) : "";
      if (tag === "ul" || tag === "ol") {
        const rendered = renderMarkdownList(child as Element, tag === "ol", depth + 1);
        if (rendered) nested.push(rendered);
      } else if (tag === "p" || tag === "div") {
        const text = inlineMarkdownChildren(child).trim();
        if (text) content += (content ? " " : "") + text;
      } else {
        content += inlineMarkdownNode(child);
      }
    });

    content = content.replace(/\s+/g, " ").trim();
    lines.push(`${indent}${marker}${content}`.trimEnd());
    for (const child of nested) lines.push(child);
  });

  return lines.join("\n");
}

function renderMarkdownTable(table: Element): string {
  const rows = Array.from(table.querySelectorAll("tr"));
  if (rows.length === 0) return "";

  const grid = rows.map((row) =>
    Array.from(row.children)
      .filter((cell) => ["td", "th"].includes(tagNameOf(cell)))
      .map((cell) =>
        inlineMarkdownChildren(cell)
          .replace(/\s+/g, " ")
          .replace(/\|/g, "\\|")
          .trim()
      )
  );

  const columnCount = grid.reduce((max, row) => Math.max(max, row.length), 0);
  if (columnCount === 0) return "";

  const normalize = (row: string[]) => {
    const padded = row.slice(0, columnCount);
    while (padded.length < columnCount) padded.push("");
    return `| ${padded.join(" | ")} |`;
  };

  const lines = [
    normalize(grid[0]),
    `| ${Array.from({ length: columnCount }, () => "---").join(" | ")} |`,
  ];
  for (let i = 1; i < grid.length; i++) lines.push(normalize(grid[i]));
  return lines.join("\n");
}

function renderMarkdownBlock(el: Element): string {
  const tag = tagNameOf(el);

  if (/^h[1-6]$/.test(tag)) {
    const level = Number(tag[1]);
    const text = inlineMarkdownChildren(el).replace(/\s+/g, " ").trim();
    return text ? `${"#".repeat(level)} ${text}\n\n` : "";
  }

  switch (tag) {
    case "p": {
      const text = inlineMarkdownChildren(el).replace(/\s+/g, " ").trim();
      return text ? `${text}\n\n` : "";
    }
    case "hr":
      return "---\n\n";
    case "pre": {
      const code = (el.textContent || "").replace(/\r\n/g, "\n").replace(/\s+$/, "");
      return code ? `\`\`\`\n${code}\n\`\`\`\n\n` : "";
    }
    case "blockquote": {
      const inner = Array.from(el.childNodes)
        .map(renderMarkdownNode)
        .join("")
        .trim();
      if (!inner) return "";
      const quoted = inner
        .split("\n")
        .map((line) => (line ? `> ${line}` : ">"))
        .join("\n");
      return `${quoted}\n\n`;
    }
    case "ul":
      return `${renderMarkdownList(el, false, 0)}\n\n`;
    case "ol":
      return `${renderMarkdownList(el, true, 0)}\n\n`;
    case "table": {
      const md = renderMarkdownTable(el);
      return md ? `${md}\n\n` : "";
    }
    case "div":
    case "section":
    case "article":
    case "header":
    case "footer":
    case "main":
    case "aside":
    case "figure":
    case "figcaption": {
      const hasBlockChild = Array.from(el.children).some((child) =>
        isBlockTag(tagNameOf(child))
      );
      if (!hasBlockChild) {
        const text = inlineMarkdownChildren(el).replace(/\s+/g, " ").trim();
        return text ? `${text}\n\n` : "";
      }
      return Array.from(el.childNodes).map(renderMarkdownNode).join("");
    }
    default: {
      if (isBlockTag(tag)) {
        return Array.from(el.childNodes).map(renderMarkdownNode).join("");
      }
      const inline = inlineMarkdownNode(el);
      return inline.trim() ? `${inline.trim()}\n\n` : "";
    }
  }
}

function renderMarkdownNode(node: Node): string {
  if (node.nodeType === 3) {
    const text = collapseInlineWhitespace(node.textContent || "");
    if (text.trim()) return text;
    return text.includes(" ") ? " " : "";
  }
  if (!isElementNode(node)) return "";
  if (isBlockTag(tagNameOf(node))) return renderMarkdownBlock(node);
  return inlineMarkdownNode(node);
}

/** Convert HTML markup into readable Markdown. */
export function htmlToMarkdown(html: string): string {
  if (typeof DOMParser === "undefined") {
    return htmlToPlainText(html);
  }
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc
    .querySelectorAll("script, style, noscript, template, iframe, object, embed")
    .forEach((el) => el.remove());

  return Array.from(doc.body.childNodes)
    .map(renderMarkdownNode)
    .join("")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
