import { ConversionError } from "./errors";
import { FORMAT_MIME } from "./types";

export function normalizeExt(ext: string): string {
  const cleaned = ext.trim().toLowerCase();
  if (!cleaned) return "";
  return cleaned.startsWith(".") ? cleaned : `.${cleaned}`;
}

export function getOutputFileName(originalName: string, targetExt: string): string {
  const ext = normalizeExt(targetExt);
  const base = originalName.replace(/\.[^/.]+$/, "") || "converted";
  return `${base}${ext}`;
}

export function getMimeType(ext: string): string {
  return FORMAT_MIME[normalizeExt(ext)] || "application/octet-stream";
}

export function assertNonEmpty(input: Blob, fileName: string): void {
  if (!input || input.size === 0) {
    throw new ConversionError(
      "EMPTY_FILE",
      `"${fileName}" is empty and cannot be converted.`
    );
  }
}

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

/** RFC 4180 compliant CSV parser supporting quoted fields, escaped quotes, and CRLF/LF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  const src = text.replace(/^\uFEFF/, "");

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    const next = src[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\r" && next === "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
        i++;
      } else if (ch === "\n" || ch === "\r") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else {
        field += ch;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.length > 0));
}

export function serializeCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "";
  const keySet = new Set<string>();
  for (const r of rows) {
    for (const k of Object.keys(r)) keySet.add(k);
  }
  const keys = Array.from(keySet);
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  return [
    keys.map(esc).join(","),
    ...rows.map((r) => keys.map((k) => esc(r[k])).join(",")),
  ].join("\n");
}

export function serializeXml(rows: Record<string, unknown>[]): string {
  const body = rows
    .map((r) => {
      const fields = Object.entries(r)
        .map(([k, v]) => {
          const tag = sanitizeXmlTag(k);
          return `    <${tag}>${escapeXml(v === null || v === undefined ? "" : String(v))}</${tag}>`;
        })
        .join("\n");
      return `  <row>\n${fields}\n  </row>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rows>\n${body}\n</rows>`;
}

export function rowsToHtml(rows: Record<string, unknown>[], title = "Converted"): string {
  if (rows.length === 0) {
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body></body></html>`;
  }
  const keys = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const thead = `<tr>${keys.map((k) => `<th>${escapeHtml(k)}</th>`).join("")}</tr>`;
  const tbody = rows
    .map((r) => `<tr>${keys.map((k) => `<td>${escapeHtml(String(r[k] ?? ""))}</td>`).join("")}</tr>`)
    .join("\n");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body><table><thead>${thead}</thead><tbody>\n${tbody}\n</tbody></table></body></html>`;
}

/** Word-wrap plain text lines to fit within a character width for PDF rendering. */
export function wrapText(text: string, maxChars = 88): string[] {
  const out: string[] = [];
  for (const rawLine of text.replace(/\r\n/g, "\n").split("\n")) {
    if (rawLine.length <= maxChars) {
      out.push(rawLine);
      continue;
    }
    const words = rawLine.split(" ");
    let line = "";
    for (const word of words) {
      if ((line + (line ? " " : "") + word).length > maxChars) {
        if (line) out.push(line);
        if (word.length > maxChars) {
          for (let i = 0; i < word.length; i += maxChars) {
            out.push(word.slice(i, i + maxChars));
          }
          line = "";
        } else {
          line = word;
        }
      } else {
        line += (line ? " " : "") + word;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

/** Strip HTML tags & decode common entities into readable plain text. */
export function htmlToPlainText(html: string): string {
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

/** Extract rows from HTML tables, or fall back to list/paragraph lines. */
export function extractHtmlRows(html: string): Record<string, string>[] {
  const tableMatch = html.match(/<table[\s\S]*?<\/table>/i);
  if (tableMatch) {
    const trMatches = tableMatch[0].match(/<tr[\s\S]*?<\/tr>/gi) || [];
    const matrix = trMatches.map((tr) => {
      const cells = tr.match(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi) || [];
      return cells.map((cell) => htmlToPlainText(cell).replace(/\s+/g, " ").trim());
    }).filter((r) => r.length > 0);

    if (matrix.length > 1) {
      const headers = matrix[0].map((h, i) => h || `col_${i + 1}`);
      return matrix.slice(1).map((vals) => {
        const obj: Record<string, string> = {};
        headers.forEach((h, i) => {
          obj[h] = vals[i] ?? "";
        });
        return obj;
      });
    }
    if (matrix.length === 1) {
      return matrix[0].map((v, i) => ({ [`col_${i + 1}`]: v }));
    }
  }

  const lines = htmlToPlainText(html)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.map((line) => ({ line }));
}
