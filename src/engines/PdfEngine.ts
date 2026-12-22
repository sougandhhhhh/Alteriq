import { ConversionError } from "./errors";
import type { ConversionEngine, ConversionOptions, ConversionResult } from "./types";
import { escapeHtml, getMimeType, getOutputFileName, normalizeExt, serializeCsv } from "./utils";
import { renderTextToDocxBytes } from "./TextEngine";

/**
 * Lightweight pure-JS text extractor for standard (uncompressed/literal string) PDFs.
 * Note: Scanned or heavily compressed PDFs should fall back to the server engine until
 * a full `pdfjs-dist` worker is bundled.
 */
function extractBasicPdfText(bytes: Uint8Array): string {
  const header = new TextDecoder("latin1").decode(bytes.subarray(0, 8));
  if (!header.startsWith("%PDF-")) {
    throw new ConversionError("CORRUPTED_FILE", "File is not a valid PDF document.");
  }

  const latin = new TextDecoder("latin1").decode(bytes);
  const parts: string[] = [];

  // Extract parenthesized literal strings inside BT ... ET text blocks
  const btBlocks = latin.match(/BT[\s\S]*?ET/g) || [];
  for (const block of btBlocks) {
    const literalMatches = block.match(/\((?:\\.|[^\\)])*\)/g) || [];
    for (const lit of literalMatches) {
      const inner = lit
        .slice(1, -1)
        .replace(/\\n/g, "\n")
        .replace(/\\r/g, "\r")
        .replace(/\\t/g, "\t")
        .replace(/\\\(/g, "(")
        .replace(/\\\)/g, ")")
        .replace(/\\\\/g, "\\");
      if (inner.trim()) parts.push(inner);
    }
  }

  return parts.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

const PDF_TARGETS = [".txt", ".html", ".csv", ".xlsx", ".docx", ".pptx"];

export class PdfEngine implements ConversionEngine {
  readonly id = "pdf" as const;
  readonly name = "PdfEngine (Pure JS / pdf-lib)";

  supports(from: string, to: string): boolean {
    const f = normalizeExt(from);
    const t = normalizeExt(to);
    return f === ".pdf" && PDF_TARGETS.includes(t);
  }

  async convert(
    input: Blob,
    fileName: string,
    from: string,
    to: string,
    options?: ConversionOptions
  ): Promise<ConversionResult> {
    const bytes = new Uint8Array(await input.arrayBuffer());
    const text = extractBasicPdfText(bytes);
    if (!text) {
      throw new ConversionError(
        "BROWSER_UNSUPPORTED",
        "This PDF uses compressed streams or scanned images that require the server engine.",
        { from, to }
      );
    }

    options?.onProgress?.(50);
    const mimeType = getMimeType(to);
    const outName = getOutputFileName(fileName, to);
    const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);

    switch (to) {
      case ".txt":
        return { blob: new Blob([text], { type: mimeType }), fileName: outName, mimeType, engine: this.id, fidelity: "text-only" };
      case ".html": {
        const body = lines.map((l) => `<p>${escapeHtml(l)}</p>`).join("\n");
        const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(outName)}</title></head><body>\n${body}\n</body></html>`;
        return { blob: new Blob([html], { type: mimeType }), fileName: outName, mimeType, engine: this.id, fidelity: "text-only" };
      }
      case ".csv": {
        const csv = serializeCsv(lines.map((line) => ({ line })));
        return { blob: new Blob([csv], { type: mimeType }), fileName: outName, mimeType, engine: this.id, fidelity: "text-only" };
      }
      case ".xlsx": {
        const XLSX = await import("xlsx");
        const ws = XLSX.utils.aoa_to_sheet(lines.map((l) => [l]));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Extracted");
        const out = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
        return { blob: new Blob([out], { type: mimeType }), fileName: outName, mimeType, engine: this.id, fidelity: "text-only" };
      }
      case ".docx": {
        const docxBytes = await renderTextToDocxBytes(text);
        return { blob: new Blob([new Uint8Array(docxBytes)], { type: mimeType }), fileName: outName, mimeType, engine: this.id, fidelity: "text-only" };
      }
      case ".pptx": {
        const PptxGenJS = (await import("pptxgenjs")).default;
        const pptx = new PptxGenJS();
        const slide = pptx.addSlide();
        slide.addText(text, { x: 0.6, y: 0.6, w: 8.8, h: 4.4, fontSize: 14, valign: "top" });
        const out = (await pptx.write({ outputType: "uint8array" })) as Uint8Array;
        return { blob: new Blob([new Uint8Array(out)], { type: mimeType }), fileName: outName, mimeType, engine: this.id, fidelity: "text-only" };
      }
      default:
        throw new ConversionError("UNSUPPORTED_CONVERSION", `Unsupported PDF conversion: ${from} -> ${to}`, { from, to });
    }
  }
}
