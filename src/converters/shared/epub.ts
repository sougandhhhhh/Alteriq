import JSZip from "jszip";
import { ConverterError } from "../types";
import { escapeXml, htmlToPlainText, sanitizeHtml } from "./text";

export interface ParsedEbook {
  title: string;
  html: string;
  text: string;
}

function decodeXmlEntities(text: string): string {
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

function getXmlAttr(tag: string, name: string): string | null {
  const regex = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i");
  const match = tag.match(regex);
  if (!match) return null;
  return decodeXmlEntities(match[2] ?? match[3] ?? "");
}

function stripFragment(href: string): string {
  return href.split("#")[0].split("?")[0];
}

function normalizeZipPath(baseDir: string, href: string): string {
  const raw = href.replace(/\\/g, "/");
  const joined = raw.startsWith("/") ? raw.slice(1) : `${baseDir}${raw}`;
  const parts: string[] = [];
  for (const part of joined.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return parts.join("/");
}

function resolveZipCandidates(baseDir: string, href: string): string[] {
  const raw = stripFragment(href);
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    // Keep raw path if percent-decoding fails.
  }
  return Array.from(
    new Set([
      normalizeZipPath(baseDir, decoded),
      normalizeZipPath(baseDir, raw),
    ])
  );
}

function findZipEntry(zip: JSZip, paths: string[]): JSZip.JSZipObject | null {
  for (const path of paths) {
    const clean = path.replace(/^\//, "");
    const entry = zip.files[clean];
    if (entry && !entry.dir) return entry;
  }
  const lowerMap = new Map<string, string>();
  for (const key of Object.keys(zip.files)) {
    if (!zip.files[key].dir) lowerMap.set(key.toLowerCase(), key);
  }
  for (const path of paths) {
    const key = lowerMap.get(path.replace(/^\//, "").toLowerCase());
    if (key) return zip.files[key];
  }
  return null;
}

function extractHtmlBody(markup: string): string {
  if (typeof DOMParser !== "undefined") {
    const doc = new DOMParser().parseFromString(markup, "text/html");
    doc
      .querySelectorAll("script, style, noscript, template, iframe, object, embed")
      .forEach((el) => el.remove());
    if (doc.body) return doc.body.innerHTML;
  }
  const bodyMatch = markup.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  return bodyMatch ? bodyMatch[1] : markup;
}

export async function parseEpub(file: Blob, fileName: string): Promise<ParsedEbook> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(new Uint8Array(await file.arrayBuffer()));
  } catch (cause) {
    throw new ConverterError("CORRUPTED_FILE", `Unable to open EPUB archive "${fileName}".`, {
      from: "epub",
      cause,
    });
  }

  let opfPath = "";
  const containerEntry = findZipEntry(zip, ["META-INF/container.xml"]);
  if (containerEntry) {
    const containerXml = await containerEntry.async("text");
    const rootfileMatch = containerXml.match(/<rootfile\b[^>]*>/i);
    if (rootfileMatch) opfPath = getXmlAttr(rootfileMatch[0], "full-path") || "";
  }
  if (!opfPath) {
    const opfKey = Object.keys(zip.files).find(
      (key) => !zip.files[key].dir && /\.opf$/i.test(key)
    );
    if (opfKey) opfPath = opfKey;
  }
  if (!opfPath) {
    throw new ConverterError(
      "CORRUPTED_FILE",
      `"${fileName}" is missing its EPUB package document.`
    );
  }

  const opfEntry = findZipEntry(zip, [opfPath]);
  if (!opfEntry) {
    throw new ConverterError(
      "CORRUPTED_FILE",
      `"${fileName}" is missing its EPUB package document.`
    );
  }
  const opfXml = await opfEntry.async("text");
  const opfDir = opfPath.includes("/") ? opfPath.slice(0, opfPath.lastIndexOf("/") + 1) : "";

  const titleMatch = opfXml.match(/<dc:title\b[^>]*>([\s\S]*?)<\/dc:title>/i);
  const title =
    (titleMatch
      ? decodeXmlEntities(titleMatch[1].replace(/<[^>]+>/g, "")).trim()
      : "") ||
    fileName.replace(/\.[^/.]+$/, "").trim() ||
    "EPUB";

  const manifest = new Map<string, { href: string; mediaType: string; properties: string }>();
  for (const match of opfXml.matchAll(/<item\b[^>]*>/gi)) {
    const tag = match[0];
    const id = getXmlAttr(tag, "id");
    const href = getXmlAttr(tag, "href");
    if (!id || !href) continue;
    manifest.set(id, {
      href,
      mediaType: getXmlAttr(tag, "media-type") || "",
      properties: getXmlAttr(tag, "properties") || "",
    });
  }

  const spineHrefs: string[] = [];
  for (const match of opfXml.matchAll(/<itemref\b[^>]*>/gi)) {
    const tag = match[0];
    const idref = getXmlAttr(tag, "idref");
    if (!idref) continue;
    const linear = getXmlAttr(tag, "linear");
    if (linear && linear.toLowerCase() === "no") continue;
    const item = manifest.get(idref);
    if (item) spineHrefs.push(item.href);
  }

  if (spineHrefs.length === 0) {
    for (const item of manifest.values()) {
      if (/xhtml|html/i.test(item.mediaType) && !/\bnav\b/i.test(item.properties)) {
        spineHrefs.push(item.href);
      }
    }
  }

  const entriesToRead: JSZip.JSZipObject[] = [];
  for (const href of spineHrefs) {
    const entry = findZipEntry(zip, resolveZipCandidates(opfDir, href));
    if (entry && !entriesToRead.includes(entry)) entriesToRead.push(entry);
  }

  if (entriesToRead.length === 0) {
    const htmlKeys = Object.keys(zip.files)
      .filter((key) => !zip.files[key].dir && /\.(x?html?|htm)$/i.test(key))
      .filter((key) => !/(^|\/)(nav|toc)\.(x?html?|htm)$/i.test(key))
      .sort();
    for (const key of htmlKeys) entriesToRead.push(zip.files[key]);
  }

  if (entriesToRead.length === 0) {
    throw new ConverterError(
      "CORRUPTED_FILE",
      `"${fileName}" does not contain readable EPUB content.`
    );
  }

  const sections: string[] = [];
  for (const entry of entriesToRead) {
    const markup = await entry.async("text");
    const body = extractHtmlBody(markup);
    const clean = await sanitizeHtml(body);
    if (htmlToPlainText(clean)) sections.push(clean);
  }

  if (sections.length === 0) {
    throw new ConverterError(
      "CORRUPTED_FILE",
      `"${fileName}" does not contain readable text.`
    );
  }

  const html = sections.join("\n");
  const text = sections
    .map((section) => htmlToPlainText(section))
    .filter(Boolean)
    .join("\n\n");

  return { title, html, text };
}

function makeIdentifier(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return `urn:uuid:${crypto.randomUUID()}`;
    }
  } catch {
    // Fall through to a timestamp identifier.
  }
  return `urn:uuid:${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`;
}

/** Convert sanitized HTML into a well-formed XHTML body fragment. */
export async function htmlToXhtmlFragment(html: string): Promise<string> {
  const safe = await sanitizeHtml(html);
  if (typeof DOMParser !== "undefined" && typeof XMLSerializer !== "undefined") {
    const doc = new DOMParser().parseFromString(safe, "text/html");
    doc
      .querySelectorAll("script, style, noscript, template, iframe, object, embed")
      .forEach((el) => el.remove());
    if (doc.body.children.length === 0) {
      const text = (doc.body.textContent || "").trim();
      return text ? `<p>${escapeXml(text)}</p>` : "<p></p>";
    }
    const serializer = new XMLSerializer();
    const out = Array.from(doc.body.childNodes)
      .map((node) => serializer.serializeToString(node))
      .join("")
      .trim();
    if (out && htmlToPlainText(out)) return out;
  }
  const text = htmlToPlainText(html);
  const paragraphs = text
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => `<p>${escapeXml(part)}</p>`)
    .join("\n");
  return paragraphs || "<p></p>";
}

/** Build a minimal, valid EPUB 3 archive from HTML body content. */
export async function buildEpubBytes(title: string, bodyHtml: string): Promise<Uint8Array> {
  const safeTitle = title.trim() || "Document";
  const xhtmlBody = await htmlToXhtmlFragment(bodyHtml);
  const identifier = makeIdentifier();
  const modified = new Date().toISOString().replace(/\.\d+Z$/, "Z");

  const zip = new JSZip();
  zip.file("mimetype", "application/epub+zip", { compression: "STORE" });

  const metaInf = zip.folder("META-INF");
  metaInf?.file(
    "container.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>
`
  );

  const oebps = zip.folder("OEBPS");
  oebps?.file(
    "content.xhtml",
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en" lang="en">
<head>
<meta charset="utf-8"/>
<title>${escapeXml(safeTitle)}</title>
<link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
${xhtmlBody}
</body>
</html>
`
  );
  oebps?.file(
    "nav.xhtml",
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en" lang="en">
<head>
<meta charset="utf-8"/>
<title>Contents</title>
</head>
<body>
<nav epub:type="toc" id="toc">
<h1>Contents</h1>
<ol>
<li><a href="content.xhtml">${escapeXml(safeTitle)}</a></li>
</ol>
</nav>
</body>
</html>
`
  );
  oebps?.file(
    "content.opf",
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="pub-id">${escapeXml(identifier)}</dc:identifier>
    <dc:title>${escapeXml(safeTitle)}</dc:title>
    <dc:language>en</dc:language>
    <meta property="dcterms:modified">${modified}</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="content" href="content.xhtml" media-type="application/xhtml+xml"/>
    <item id="style" href="style.css" media-type="text/css"/>
  </manifest>
  <spine>
    <itemref idref="content"/>
  </spine>
</package>
`
  );
  oebps?.file(
    "style.css",
    `body { font-family: serif; line-height: 1.45; margin: 1em; }
table { border-collapse: collapse; }
td, th { border: 1px solid #999; padding: 0.25em 0.5em; }
pre { white-space: pre-wrap; }
`
  );

  return zip.generateAsync({
    type: "uint8array",
    mimeType: "application/epub+zip",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
}
