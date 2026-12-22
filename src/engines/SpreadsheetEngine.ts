import { ConversionError } from "./errors";
import type { ConversionEngine, ConversionOptions, ConversionResult } from "./types";
import {
  getMimeType,
  getOutputFileName,
  normalizeExt,
  serializeXml,
} from "./utils";
import { renderTextToDocxBytes, renderTextToPdfBytes } from "./TextEngine";

const SPREADSHEET_SOURCES = [".xlsx", ".xls", ".ods"];
const SPREADSHEET_TARGETS = [".csv", ".json", ".xml", ".txt", ".html", ".docx", ".pdf"];

export class SpreadsheetEngine implements ConversionEngine {
  readonly id = "spreadsheet" as const;
  readonly name = "SpreadsheetEngine (SheetJS)";

  supports(from: string, to: string): boolean {
    const f = normalizeExt(from);
    const t = normalizeExt(to);
    return SPREADSHEET_SOURCES.includes(f) && SPREADSHEET_TARGETS.includes(t);
  }

  async convert(
    input: Blob,
    fileName: string,
    from: string,
    to: string,
    options?: ConversionOptions
  ): Promise<ConversionResult> {
    const XLSX = await import("xlsx");
    const data = new Uint8Array(await input.arrayBuffer());

    let workbook;
    try {
      workbook = XLSX.read(data, { type: "array" });
    } catch (cause) {
      throw new ConversionError("CORRUPTED_FILE", `Unable to parse spreadsheet "${fileName}".`, {
        from,
        to,
        cause,
      });
    }

    if (!workbook.SheetNames.length) {
      throw new ConversionError("INVALID_CONTENT", "Spreadsheet contains no sheets.", { from, to });
    }

    options?.onProgress?.(40);
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const mimeType = getMimeType(to);
    const outName = getOutputFileName(fileName, to);

    switch (to) {
      case ".csv": {
        const csv = XLSX.utils.sheet_to_csv(sheet);
        return { blob: new Blob([csv], { type: mimeType }), fileName: outName, mimeType, engine: this.id, fidelity: "structured" };
      }
      case ".json": {
        const rows = XLSX.utils.sheet_to_json(sheet);
        return {
          blob: new Blob([JSON.stringify(rows, null, 2)], { type: mimeType }),
          fileName: outName,
          mimeType,
          engine: this.id,
          fidelity: "structured",
        };
      }
      case ".html": {
        const html = XLSX.utils.sheet_to_html(sheet);
        return { blob: new Blob([html], { type: mimeType }), fileName: outName, mimeType, engine: this.id, fidelity: "structured" };
      }
      case ".txt": {
        const tsv = XLSX.utils.sheet_to_csv(sheet, { FS: "\t" });
        return { blob: new Blob([tsv], { type: mimeType }), fileName: outName, mimeType, engine: this.id, fidelity: "text-only" };
      }
      case ".xml": {
        const rows = XLSX.utils.sheet_to_json(sheet) as Record<string, unknown>[];
        return {
          blob: new Blob([serializeXml(rows)], { type: mimeType }),
          fileName: outName,
          mimeType,
          engine: this.id,
          fidelity: "structured",
        };
      }
      case ".docx": {
        const text = XLSX.utils.sheet_to_csv(sheet, { FS: " | " });
        const bytes = await renderTextToDocxBytes(text);
        return {
          blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
          fileName: outName,
          mimeType,
          engine: this.id,
          fidelity: "text-only",
        };
      }
      case ".pdf": {
        const text = XLSX.utils.sheet_to_csv(sheet, { FS: " | " });
        const bytes = await renderTextToPdfBytes(text);
        return {
          blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
          fileName: outName,
          mimeType,
          engine: this.id,
          fidelity: "text-only",
        };
      }
      default:
        throw new ConversionError("UNSUPPORTED_CONVERSION", `Unsupported spreadsheet target: ${to}`, { from, to });
    }
  }
}
