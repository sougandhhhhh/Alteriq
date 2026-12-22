import { ConversionError } from "./errors";
import type { ConversionEngine, ConversionOptions, ConversionResult } from "./types";
import {
  escapeHtml,
  getMimeType,
  getOutputFileName,
  htmlToPlainText,
  normalizeExt,
  serializeCsv,
  serializeXml,
  wrapText,
} from "./utils";

/** Sanitize text so pdf-lib's StandardFonts.Helvetica (WinAnsi) won't throw on unsupported glyphs. */
function toWinAnsiSafe(text: string): string {
  return text.replace(/[^\x20-\x7E\xA0-\xFF\n\t]/g, " ");
}

export async function renderTextToPdfBytes(text: string): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const pageWidth = 612;
  const pageHeight = 792;
  const margin = 50;
  const fontSize = 11;
  const lineHeight = fontSize + 4;

  const lines = wrapText(toWinAnsiSafe(text), 86);
  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  for (const line of lines) {
    if (y < margin) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
    page.drawText(line || " ", {
      x: margin,
      y,
      size: fontSize,
      font,
      color: rgb(0, 0, 0),
    });
    y -= lineHeight;
  }

  return pdfDoc.save();
}

export async function renderTextToDocxBytes(text: string): Promise<Uint8Array> {
  const { Document, Packer, Paragraph, TextRun } = await import("docx");
  const paragraphs = text.replace(/\r\n/g, "\n").split("\n").map(
    (line) =>
      new Paragraph({
        children: [new TextRun({ text: line })],
      })
  );
  const doc = new Document({
    sections: [{ children: paragraphs }],
  });
  const blob = await Packer.toBlob(doc);
  return new Uint8Array(await blob.arrayBuffer());
}

const TEXT_PAIRS = new Map<string, string[]>([
  [".txt", [".pdf", ".docx", ".html", ".csv", ".json", ".xml"]],
  [".md", [".html", ".pdf", ".txt", ".docx"]],
  [".html", [".pdf", ".txt"]],
]);

export class TextEngine implements ConversionEngine {
  readonly id = "text" as const;
  readonly name = "TextEngine (TXT/MD/HTML)";

  supports(from: string, to: string): boolean {
    const f = normalizeExt(from);
    const t = normalizeExt(to);
    return TEXT_PAIRS.get(f)?.includes(t) ?? false;
  }

  async convert(
    input: Blob,
    fileName: string,
    from: string,
    to: string,
    options?: ConversionOptions
  ): Promise<ConversionResult> {
    const sourceText = await input.text();
    const mimeType = getMimeType(to);
    const outName = getOutputFileName(fileName, to);

    options?.onProgress?.(25);

    // Markdown source conversion
    if (from === ".md") {
      const { marked } = await import("marked");
      const html = await marked.parse(sourceText);
      const plain = htmlToPlainText(html);

      if (to === ".html") {
        const doc = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(outName)}</title></head><body>\n${html}\n</body></html>`;
        return {
          blob: new Blob([doc], { type: mimeType }),
          fileName: outName,
          mimeType,
          engine: this.id,
          fidelity: "structured",
        };
      }
      if (to === ".txt") {
        return {
          blob: new Blob([plain], { type: mimeType }),
          fileName: outName,
          mimeType,
          engine: this.id,
          fidelity: "text-only",
        };
      }
      if (to === ".pdf") {
        const bytes = await renderTextToPdfBytes(plain);
        return {
          blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
          fileName: outName,
          mimeType,
          engine: this.id,
          fidelity: "text-only",
        };
      }
      if (to === ".docx") {
        const bytes = await renderTextToDocxBytes(plain);
        return {
          blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
          fileName: outName,
          mimeType,
          engine: this.id,
          fidelity: "text-only",
        };
      }
    }

    // HTML source -> PDF / TXT
    if (from === ".html") {
      const plain = htmlToPlainText(sourceText);
      if (to === ".txt") {
        return {
          blob: new Blob([plain], { type: mimeType }),
          fileName: outName,
          mimeType,
          engine: this.id,
          fidelity: "text-only",
        };
      }
      if (to === ".pdf") {
        const bytes = await renderTextToPdfBytes(plain);
        return {
          blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
          fileName: outName,
          mimeType,
          engine: this.id,
          fidelity: "text-only",
        };
      }
    }

    // Plain TXT source
    if (from === ".txt") {
      const lines = sourceText.replace(/\r\n/g, "\n").split("\n").filter((l) => l.length > 0);
      if (to === ".pdf") {
        const bytes = await renderTextToPdfBytes(sourceText);
        return {
          blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
          fileName: outName,
          mimeType,
          engine: this.id,
          fidelity: "structured",
        };
      }
      if (to === ".docx") {
        const bytes = await renderTextToDocxBytes(sourceText);
        return {
          blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
          fileName: outName,
          mimeType,
          engine: this.id,
          fidelity: "structured",
        };
      }
      if (to === ".html") {
        const body = lines.map((l) => `<p>${escapeHtml(l)}</p>`).join("\n");
        const doc = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(outName)}</title></head><body>\n${body}\n</body></html>`;
        return {
          blob: new Blob([doc], { type: mimeType }),
          fileName: outName,
          mimeType,
          engine: this.id,
          fidelity: "structured",
        };
      }
      if (to === ".csv") {
        const rows = lines.map((line) => ({ line }));
        return {
          blob: new Blob([serializeCsv(rows)], { type: mimeType }),
          fileName: outName,
          mimeType,
          engine: this.id,
          fidelity: "structured",
        };
      }
      if (to === ".json") {
        const json = JSON.stringify(lines.map((line) => ({ line })), null, 2);
        return {
          blob: new Blob([json], { type: mimeType }),
          fileName: outName,
          mimeType,
          engine: this.id,
          fidelity: "structured",
        };
      }
      if (to === ".xml") {
        const rows = lines.map((line) => ({ line }));
        return {
          blob: new Blob([serializeXml(rows)], { type: mimeType }),
          fileName: outName,
          mimeType,
          engine: this.id,
          fidelity: "structured",
        };
      }
    }

    throw new ConversionError("UNSUPPORTED_CONVERSION", `Unsupported text conversion: ${from} -> ${to}`, { from, to });
  }
}
