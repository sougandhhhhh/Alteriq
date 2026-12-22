import JSZip from "jszip";
import { ConverterError } from "../types";
import { escapeHtml, escapeXml, htmlToPlainText, sanitizeHtml } from "./text";

const OFFICE_NS = "urn:oasis:names:tc:opendocument:xmlns:office:1.0";
const TEXT_NS = "urn:oasis:names:tc:opendocument:xmlns:text:1.0";
const TABLE_NS = "urn:oasis:names:tc:opendocument:xmlns:table:1.0";
const STYLE_NS = "urn:oasis:names:tc:opendocument:xmlns:style:1.0";
const FO_NS = "urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0";
const META_NS = "urn:oasis:names:tc:opendocument:xmlns:meta:1.0";
const MANIFEST_NS = "urn:oasis:names:tc:opendocument:xmlns:manifest:1.0";
const XLINK_NS = "http://www.w3.org/1999/xlink";

export interface ParsedOdt {
  title: string;
  html: string;
  text: string;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&amp;/g, "&");
}

function getOdfAttr(
  el: Element,
  ns: string,
  local: string,
  fallbackQName?: string
): string | null {
  const value = el.getAttributeNS(ns, local);
  if (value !== null) return value;
  return fallbackQName ? el.getAttribute(fallbackQName) : null;
}

function findZipEntry(zip: JSZip, path: string): JSZip.JSZipObject | null {
  const direct = zip.files[path];
  if (direct && !direct.dir) return direct;
  const lower = path.toLowerCase();
  for (const [key, entry] of Object.entries(zip.files)) {
    if (!entry.dir && key.toLowerCase() === lower) return entry;
  }
  return null;
}

const SKIPPED_INLINE = new Set([
  "annotation",
  "annotation-end",
  "note",
  "bookmark",
  "bookmark-start",
  "bookmark-end",
  "reference-mark",
  "reference-mark-start",
  "reference-mark-end",
  "change-start",
  "change-end",
  "soft-page-break",
]);

const SKIPPED_BLOCKS = new Set([
  "tracked-changes",
  "sequence-decls",
  "variable-decls",
  "user-field-decls",
  "dde-connection-decls",
  "forms",
  "table-of-content",
  "illustration-index",
  "table-index",
  "object-index",
  "user-index",
  "alphabetical-index",
  "bibliography",
]);

function inlineOdtToHtml(node: Node): string {
  if (node.nodeType === 3) return escapeHtml(node.textContent || "");
  if (node.nodeType !== 1) return "";
  const el = node as Element;
  const name = el.localName;

  if (name === "s") {
    const raw = Number(getOdfAttr(el, TEXT_NS, "c", "text:c") ?? "1");
    const count = Number.isFinite(raw) && raw > 0 ? Math.min(raw, 200) : 1;
    return " ".repeat(count);
  }
  if (name === "tab") return "\t";
  if (name === "line-break") return "<br>";
  if (SKIPPED_INLINE.has(name)) return "";
  if (name === "a") {
    const href = getOdfAttr(el, XLINK_NS, "href", "xlink:href") || "";
    const inner = inlineChildrenOdtToHtml(el);
    if (!href) return inner;
    return `<a href="${escapeHtml(href)}">${inner}</a>`;
  }
  return inlineChildrenOdtToHtml(el);
}

function inlineChildrenOdtToHtml(el: Node): string {
  return Array.from(el.childNodes)
    .map((child) => inlineOdtToHtml(child))
    .join("");
}

function odtTableToHtml(tableEl: Element): string {
  const rowEls = Array.from(tableEl.getElementsByTagName("*")).filter(
    (el) => el.localName === "table-row"
  );
  if (rowEls.length === 0) return "";

  const rows: string[] = [];
  for (const rowEl of rowEls) {
    const rowRepeatRaw = Number(
      getOdfAttr(rowEl, TABLE_NS, "number-rows-repeated", "table:number-rows-repeated") ?? "1"
    );
    const rowRepeat = Math.min(
      200,
      Number.isFinite(rowRepeatRaw) && rowRepeatRaw > 0 ? rowRepeatRaw : 1
    );

    const cells: string[] = [];
    const cellEls = Array.from(rowEl.children).filter((child) =>
      ["table-cell", "covered-table-cell"].includes(child.localName)
    );
    for (const cellEl of cellEls) {
      const repeatRaw = Number(
        getOdfAttr(
          cellEl,
          TABLE_NS,
          "number-columns-repeated",
          "table:number-columns-repeated"
        ) ?? "1"
      );
      const repeat = Math.min(
        64,
        Number.isFinite(repeatRaw) && repeatRaw > 0 ? repeatRaw : 1
      );
      const content =
        cellEl.localName === "covered-table-cell" ? "" : odtBlocksToHtml(cellEl).join("");
      const cellHtml = `<td>${content || "&nbsp;"}</td>`;
      for (let i = 0; i < repeat; i++) cells.push(cellHtml);
    }
    if (cells.length === 0) continue;
    const isBlankRow = cells.every((cell) => cell === "<td>&nbsp;</td>");
    if (isBlankRow) continue;
    const rowHtml = `<tr>${cells.join("")}</tr>`;
    for (let i = 0; i < rowRepeat; i++) rows.push(rowHtml);
  }

  if (rows.length === 0) return "";
  return `<table><tbody>${rows.join("")}</tbody></table>`;
}

function odtBlocksToHtml(parent: Node): string[] {
  const blocks: string[] = [];

  Array.from(parent.childNodes).forEach((node) => {
    if (node.nodeType === 3) {
      const text = (node.textContent || "").trim();
      if (text) blocks.push(`<p>${escapeHtml(text)}</p>`);
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as Element;
    const name = el.localName;

    if (SKIPPED_BLOCKS.has(name)) return;

    if (name === "h") {
      const raw = Number(
        getOdfAttr(el, TEXT_NS, "outline-level", "text:outline-level") ?? "1"
      );
      const level = Math.min(6, Math.max(1, Number.isFinite(raw) ? raw : 1));
      const inner = inlineChildrenOdtToHtml(el).trim();
      if (inner) blocks.push(`<h${level}>${inner}</h${level}>`);
      return;
    }

    if (name === "p") {
      const inner = inlineChildrenOdtToHtml(el).trim();
      if (inner) blocks.push(`<p>${inner}</p>`);
      return;
    }

    if (name === "list") {
      const items = Array.from(el.children).filter(
        (child) => child.localName === "list-item"
      );
      if (items.length === 0) {
        blocks.push(...odtBlocksToHtml(el));
        return;
      }
      const renderedItems = items.map((item) => {
        const innerBlocks = odtBlocksToHtml(item).join("");
        return `<li>${innerBlocks || "&nbsp;"}</li>`;
      });
      blocks.push(`<ul>${renderedItems.join("")}</ul>`);
      return;
    }

    if (name === "table") {
      const tableHtml = odtTableToHtml(el);
      if (tableHtml) blocks.push(tableHtml);
      return;
    }

    if (
      ["section", "index-body", "list-item", "list-header", "table-row"].includes(name)
    ) {
      blocks.push(...odtBlocksToHtml(el));
      return;
    }

    const hasBlockChild = Array.from(el.children).some((child) =>
      ["h", "p", "list", "table", "section"].includes(child.localName)
    );
    if (hasBlockChild) {
      blocks.push(...odtBlocksToHtml(el));
    } else {
      const inner = inlineChildrenOdtToHtml(el).trim();
      if (inner) blocks.push(`<p>${inner}</p>`);
    }
  });

  return blocks;
}

export async function parseOdt(file: Blob, fileName: string): Promise<ParsedOdt> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(new Uint8Array(await file.arrayBuffer()));
  } catch (cause) {
    throw new ConverterError("CORRUPTED_FILE", `Unable to open ODT archive "${fileName}".`, {
      from: "odt",
      cause,
    });
  }

  const contentEntry = findZipEntry(zip, "content.xml");
  if (!contentEntry) {
    throw new ConverterError(
      "CORRUPTED_FILE",
      `"${fileName}" is missing its ODT document content.`
    );
  }

  const contentXml = await contentEntry.async("text");

  let metaTitle = "";
  const metaEntry = findZipEntry(zip, "meta.xml");
  if (metaEntry) {
    try {
      const metaXml = await metaEntry.async("text");
      const titleMatch = metaXml.match(/<dc:title\b[^>]*>([\s\S]*?)<\/dc:title>/i);
      if (titleMatch) {
        metaTitle = decodeEntities(titleMatch[1].replace(/<[^>]+>/g, "")).trim();
      }
    } catch {
      // Ignore metadata extraction failures.
    }
  }

  if (typeof DOMParser === "undefined") {
    throw new ConverterError(
      "BROWSER_UNSUPPORTED",
      "ODT parsing requires a browser environment."
    );
  }

  const xmlDoc = new DOMParser().parseFromString(contentXml, "application/xml");
  if (xmlDoc.getElementsByTagName("parsererror").length > 0) {
    throw new ConverterError(
      "CORRUPTED_FILE",
      `Unable to parse ODT content from "${fileName}".`
    );
  }

  const allElements = Array.from(xmlDoc.getElementsByTagName("*"));
  const bodyRoot =
    allElements.find((el) => el.namespaceURI === OFFICE_NS && el.localName === "text") ??
    allElements.find((el) => el.nodeName === "office:text") ??
    allElements.find((el) => el.localName === "text");

  if (!bodyRoot) {
    throw new ConverterError(
      "CORRUPTED_FILE",
      `"${fileName}" does not contain a readable ODT body.`
    );
  }

  const rawHtml = odtBlocksToHtml(bodyRoot).join("\n");
  const bodyHtml = await sanitizeHtml(rawHtml);
  const text = htmlToPlainText(bodyHtml);

  if (!text) {
    throw new ConverterError(
      "CORRUPTED_FILE",
      `"${fileName}" does not contain readable text.`
    );
  }

  const title =
    metaTitle || fileName.replace(/\.[^/.]+$/, "").trim() || "ODT";

  return { title, html: bodyHtml, text };
}

const ODT_IGNORED_TAGS = new Set([
  "script",
  "style",
  "noscript",
  "template",
  "iframe",
  "object",
  "embed",
]);

const ODT_BLOCK_TAGS = new Set([
  "p",
  "div",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ul",
  "ol",
  "table",
  "blockquote",
  "pre",
  "hr",
  "section",
  "article",
  "header",
  "footer",
  "main",
  "aside",
  "figure",
  "figcaption",
  "dl",
]);

function htmlInlineToOdf(node: Node): string {
  if (node.nodeType === 3) {
    const text = (node.textContent || "")
      .replace(/\u00a0/g, " ")
      .replace(/\s+/g, " ");
    return escapeXml(text);
  }
  if (node.nodeType !== 1) return "";
  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (ODT_IGNORED_TAGS.has(tag)) return "";
  if (tag === "br") return "<text:line-break/>";
  if (tag === "a") {
    const href = (el.getAttribute("href") || "").trim();
    const inner = Array.from(el.childNodes).map(htmlInlineToOdf).join("");
    if (!href || /^(javascript|data):/i.test(href)) return inner;
    return `<text:a xlink:type="simple" xlink:href="${escapeXml(href)}">${inner}</text:a>`;
  }
  return Array.from(el.childNodes).map(htmlInlineToOdf).join("");
}

function inlineChildrenToOdf(el: Element): string {
  return Array.from(el.childNodes).map(htmlInlineToOdf).join("");
}

function htmlToOdfBlocks(parent: Node): string {
  const parts: string[] = [];
  let inlineBuffer = "";

  const flushInline = () => {
    const trimmed = inlineBuffer.trim();
    if (trimmed) parts.push(`<text:p>${trimmed}</text:p>`);
    inlineBuffer = "";
  };

  Array.from(parent.childNodes).forEach((child) => {
    if (child.nodeType === 3) {
      inlineBuffer += htmlInlineToOdf(child);
      return;
    }
    if (child.nodeType !== 1) return;
    const el = child as Element;
    const tag = el.tagName.toLowerCase();
    if (ODT_IGNORED_TAGS.has(tag)) return;
    if (tag === "br") {
      inlineBuffer += "<text:line-break/>";
      return;
    }
    if (!ODT_BLOCK_TAGS.has(tag)) {
      inlineBuffer += htmlInlineToOdf(el);
      return;
    }
    flushInline();
    const block = htmlToOdfBlock(el);
    if (block) parts.push(block);
  });

  flushInline();
  return parts.join("");
}

function htmlToOdfBlock(el: Element): string {
  const tag = el.tagName.toLowerCase();

  if (/^h[1-6]$/.test(tag)) {
    const level = tag[1];
    const inner = inlineChildrenToOdf(el).trim();
    return `<text:h text:outline-level="${level}">${inner}</text:h>`;
  }

  if (tag === "p") {
    const inner = inlineChildrenToOdf(el).trim();
    return `<text:p>${inner}</text:p>`;
  }

  if (tag === "pre") {
    const text = (el.textContent || "").replace(/\r\n/g, "\n");
    const lines = text.split("\n");
    return lines.map((line) => `<text:p>${escapeXml(line)}</text:p>`).join("") || "<text:p/>";
  }

  if (tag === "hr") return "<text:p>—</text:p>";

  if (tag === "ul" || tag === "ol") {
    const items = Array.from(el.children).filter(
      (child) => child.tagName.toLowerCase() === "li"
    );
    const itemsXml = items
      .map((li) => {
        const content = htmlToOdfBlocks(li);
        return `<text:list-item>${content || "<text:p/>"}</text:list-item>`;
      })
      .join("");
    return itemsXml ? `<text:list>${itemsXml}</text:list>` : "";
  }

  if (tag === "table") {
    const rowEls = Array.from(el.querySelectorAll("tr"));
    const rowsXml = rowEls
      .map((rowEl) => {
        const cells = Array.from(rowEl.children).filter((cell) =>
          ["td", "th"].includes(cell.tagName.toLowerCase())
        );
        if (cells.length === 0) return "";
        const cellsXml = cells
          .map((cell) => {
            const content = htmlToOdfBlocks(cell) || "<text:p/>";
            return `<table:table-cell office:value-type="string">${content}</table:table-cell>`;
          })
          .join("");
        return `<table:table-row>${cellsXml}</table:table-row>`;
      })
      .filter(Boolean)
      .join("");
    return rowsXml ? `<table:table>${rowsXml}</table:table>` : "";
  }

  return htmlToOdfBlocks(el);
}

/** Build a minimal, valid ODT archive from HTML body content. */
export async function buildOdtBytes(title: string, bodyHtml: string): Promise<Uint8Array> {
  const safeTitle = title.trim() || "Document";
  const safeBody = await sanitizeHtml(bodyHtml);

  let blocks = "";
  if (typeof DOMParser !== "undefined") {
    const doc = new DOMParser().parseFromString(safeBody, "text/html");
    doc
      .querySelectorAll("script, style, noscript, template, iframe, object, embed")
      .forEach((el) => el.remove());
    blocks = htmlToOdfBlocks(doc.body);
  } else {
    const text = htmlToPlainText(safeBody);
    blocks = text
      .split(/\n{2,}/)
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => `<text:p>${escapeXml(part)}</text:p>`)
      .join("");
  }
  if (!blocks.trim()) blocks = "<text:p/>";

  const contentXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="${OFFICE_NS}" xmlns:text="${TEXT_NS}" xmlns:table="${TABLE_NS}" xmlns:style="${STYLE_NS}" xmlns:fo="${FO_NS}" xmlns:xlink="${XLINK_NS}" office:version="1.3">
  <office:automatic-styles/>
  <office:body>
    <office:text>
${blocks}
    </office:text>
  </office:body>
</office:document-content>
`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles xmlns:office="${OFFICE_NS}" xmlns:style="${STYLE_NS}" xmlns:fo="${FO_NS}" office:version="1.3">
  <office:styles>
    <style:default-style style:family="paragraph">
      <style:paragraph-properties fo:margin-top="0cm" fo:margin-bottom="0.2cm"/>
    </style:default-style>
  </office:styles>
</office:document-styles>
`;

  const metaXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta xmlns:office="${OFFICE_NS}" xmlns:meta="${META_NS}" xmlns:dc="http://purl.org/dc/elements/1.1/" office:version="1.3">
  <office:meta>
    <dc:title>${escapeXml(safeTitle)}</dc:title>
    <meta:generator>Alteriq</meta:generator>
  </office:meta>
</office:document-meta>
`;

  const manifestXml = `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="${MANIFEST_NS}" manifest:version="1.3">
  <manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="application/vnd.oasis.opendocument.text"/>
  <manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
  <manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>
  <manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>
</manifest:manifest>
`;

  const zip = new JSZip();
  zip.file("mimetype", "application/vnd.oasis.opendocument.text", { compression: "STORE" });
  zip.file("content.xml", contentXml);
  zip.file("styles.xml", stylesXml);
  zip.file("meta.xml", metaXml);
  zip.folder("META-INF")?.file("manifest.xml", manifestXml);

  return zip.generateAsync({
    type: "uint8array",
    mimeType: "application/vnd.oasis.opendocument.text",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
}
