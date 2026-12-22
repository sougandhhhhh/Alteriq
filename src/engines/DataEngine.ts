import { ConversionError } from "./errors";
import type { ConversionEngine, ConversionOptions, ConversionResult } from "./types";
import {
  extractHtmlRows,
  getMimeType,
  getOutputFileName,
  htmlToPlainText,
  normalizeExt,
  parseCsv,
  rowsToHtml,
  serializeCsv,
  serializeXml,
} from "./utils";

const DATA_SOURCES = [".csv", ".json", ".xml", ".html"];
const DATA_TARGETS = [".csv", ".json", ".xml", ".html", ".txt"];

function parseXmlRows(xml: string): Record<string, unknown>[] {
  const rowBlocks = xml.match(/<(row|item|record|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi) || [];
  if (rowBlocks.length > 0) {
    return rowBlocks.map((block) => {
      const inner = block.replace(/^<[^>]+>/, "").replace(/<\/[^>]+>$/, "");
      const obj: Record<string, unknown> = {};
      const fieldRegex = /<([a-zA-Z0-9_:-]+)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/g;
      let match: RegExpExecArray | null;
      while ((match = fieldRegex.exec(inner)) !== null) {
        obj[match[1]] = match[2]
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&quot;/g, '"')
          .replace(/&apos;/g, "'")
          .replace(/&amp;/g, "&")
          .trim();
      }
      return obj;
    });
  }

  // Generic flat element fallback
  const obj: Record<string, unknown> = {};
  const fieldRegex = /<([a-zA-Z0-9_:-]+)(?:\s[^>]*)?>([^<]+)<\/\1>/g;
  let match: RegExpExecArray | null;
  while ((match = fieldRegex.exec(xml)) !== null) {
    const key = match[1];
    const val = match[2].trim();
    if (val) obj[key] = val;
  }
  return Object.keys(obj).length > 0 ? [obj] : [];
}

function normalizeJsonToRows(parsed: unknown): Record<string, unknown>[] {
  if (Array.isArray(parsed)) {
    return parsed.map((item) =>
      item && typeof item === "object" && !Array.isArray(item)
        ? (item as Record<string, unknown>)
        : { value: item }
    );
  }
  if (parsed && typeof parsed === "object") {
    return [parsed as Record<string, unknown>];
  }
  return [{ value: parsed }];
}

export class DataEngine implements ConversionEngine {
  readonly id = "data" as const;
  readonly name = "DataEngine (Structured Data)";

  supports(from: string, to: string): boolean {
    const f = normalizeExt(from);
    const t = normalizeExt(to);
    return f !== t && DATA_SOURCES.includes(f) && DATA_TARGETS.includes(t);
  }

  async convert(
    input: Blob,
    fileName: string,
    from: string,
    to: string,
    options?: ConversionOptions
  ): Promise<ConversionResult> {
    const text = await input.text();
    let rows: Record<string, unknown>[] = [];
    let rawText = text;

    options?.onProgress?.(25);

    switch (from) {
      case ".csv": {
        const matrix = parseCsv(text);
        if (matrix.length === 0) {
          throw new ConversionError("INVALID_CONTENT", "CSV file contains no readable rows.", { from, to });
        }
        const headers = matrix[0].map((h, i) => h.trim() || `col_${i + 1}`);
        rows = matrix.slice(1).map((vals) => {
          const obj: Record<string, unknown> = {};
          headers.forEach((h, i) => {
            obj[h] = vals[i] ?? "";
          });
          return obj;
        });
        if (rows.length === 0) {
          rows = [Object.fromEntries(headers.map((h) => [h, ""]))];
        }
        break;
      }
      case ".json": {
        let parsed: unknown;
        try {
          parsed = JSON.parse(text);
        } catch (cause) {
          throw new ConversionError("CORRUPTED_FILE", "Invalid JSON syntax.", { from, to, cause });
        }
        rows = normalizeJsonToRows(parsed);
        break;
      }
      case ".xml": {
        if (!text.includes("<") || !text.includes(">")) {
          throw new ConversionError("CORRUPTED_FILE", "File does not appear to contain valid XML.", { from, to });
        }
        rows = parseXmlRows(text);
        break;
      }
      case ".html": {
        rawText = htmlToPlainText(text);
        rows = extractHtmlRows(text);
        break;
      }
      default:
        throw new ConversionError("UNSUPPORTED_CONVERSION", `Unsupported data input: ${from}`, { from, to });
    }

    options?.onProgress?.(65);

    let output: string;
    switch (to) {
      case ".json":
        output = JSON.stringify(rows, null, 2);
        break;
      case ".csv":
        output = serializeCsv(rows);
        break;
      case ".xml":
        output = serializeXml(rows);
        break;
      case ".html":
        output = rowsToHtml(rows, fileName);
        break;
      case ".txt":
        output = from === ".html" ? rawText : rows.map((r) => Object.values(r).join("\t")).join("\n");
        break;
      default:
        throw new ConversionError("UNSUPPORTED_CONVERSION", `Unsupported data output: ${to}`, { from, to });
    }

    const mimeType = getMimeType(to);
    return {
      blob: new Blob([output], { type: mimeType }),
      fileName: getOutputFileName(fileName, to),
      mimeType,
      engine: this.id,
      fidelity: "structured",
    };
  }
}
