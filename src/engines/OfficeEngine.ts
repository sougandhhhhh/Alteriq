import { ConversionError } from "./errors";
import type { ConversionEngine, ConversionOptions, ConversionResult } from "./types";
import { escapeHtml, getMimeType, getOutputFileName, normalizeExt } from "./utils";
import { renderTextToDocxBytes, renderTextToPdfBytes } from "./TextEngine";

async function extractPptxSlides(input: Blob, fileName: string): Promise<string[]> {
  const JSZip = (await import("jszip")).default;
  let zip;
  try {
    zip = await JSZip.loadAsync(new Uint8Array(await input.arrayBuffer()));
  } catch (cause) {
    throw new ConversionError("CORRUPTED_FILE", `Unable to open PPTX archive "${fileName}".`, { cause });
  }

  const slidePaths = Object.keys(zip.files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || "0");
      const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || "0");
      return na - nb;
    });

  const slides: string[] = [];
  for (const path of slidePaths) {
    const xml = await zip.files[path].async("text");
    const runs = Array.from(xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)).map((m) =>
      m[1]
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, "&")
    );
    slides.push(runs.join(" ").replace(/\s+/g, " ").trim());
  }
  return slides;
}

const OFFICE_PAIRS = new Map<string, string[]>([
  [".docx", [".txt", ".html", ".pdf", ".pptx", ".xlsx"]],
  [".pptx", [".txt", ".html", ".docx", ".pdf"]],
]);

export class OfficeEngine implements ConversionEngine {
  readonly id = "office" as const;
  readonly name = "OfficeEngine (Mammoth/JSZip/PptxGenJS)";

  supports(from: string, to: string): boolean {
    const f = normalizeExt(from);
    const t = normalizeExt(to);
    return OFFICE_PAIRS.get(f)?.includes(t) ?? false;
  }

  async convert(
    input: Blob,
    fileName: string,
    from: string,
    to: string,
    options?: ConversionOptions
  ): Promise<ConversionResult> {
    const mimeType = getMimeType(to);
    const outName = getOutputFileName(fileName, to);
    const arrayBuffer = await input.arrayBuffer();

    options?.onProgress?.(30);

    if (from === ".docx") {
      const mammoth = await import("mammoth");
      const isBrowser = typeof window !== "undefined";
      const mammothInput = isBrowser
        ? { arrayBuffer }
        : { buffer: Buffer.from(arrayBuffer) };

      if (to === ".html") {
        let result;
        try {
          result = await mammoth.convertToHtml(mammothInput);
        } catch (cause) {
          throw new ConversionError("CORRUPTED_FILE", `Unable to parse DOCX "${fileName}".`, { from, to, cause });
        }
        const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(outName)}</title></head><body>\n${result.value}\n</body></html>`;
        return { blob: new Blob([html], { type: mimeType }), fileName: outName, mimeType, engine: this.id, fidelity: "structured" };
      }

      let raw;
      try {
        raw = await mammoth.extractRawText(mammothInput);
      } catch (cause) {
        throw new ConversionError("CORRUPTED_FILE", `Unable to parse DOCX "${fileName}".`, { from, to, cause });
      }
      const text = raw.value;

      if (to === ".txt") {
        return { blob: new Blob([text], { type: mimeType }), fileName: outName, mimeType, engine: this.id, fidelity: "text-only" };
      }
      if (to === ".pdf") {
        const bytes = await renderTextToPdfBytes(text);
        return { blob: new Blob([new Uint8Array(bytes)], { type: mimeType }), fileName: outName, mimeType, engine: this.id, fidelity: "text-only" };
      }
      if (to === ".xlsx") {
        const XLSX = await import("xlsx");
        const lines = text.split("\n").filter((l) => l.trim()).map((line) => [line]);
        const ws = XLSX.utils.aoa_to_sheet(lines.length ? lines : [[""]]);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Document");
        const out = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
        return { blob: new Blob([out], { type: mimeType }), fileName: outName, mimeType, engine: this.id, fidelity: "text-only" };
      }
      if (to === ".pptx") {
        const PptxGenJS = (await import("pptxgenjs")).default;
        const pptx = new PptxGenJS();
        const chunks = text.split(/\n{2,}/).filter((c) => c.trim());
        const slideTexts = chunks.length ? chunks : [text || " "];
        for (const chunk of slideTexts) {
          const slide = pptx.addSlide();
          slide.addText(chunk.trim(), { x: 0.6, y: 0.6, w: 8.8, h: 4.4, fontSize: 16, valign: "top" });
        }
        const out = (await pptx.write({ outputType: "uint8array" })) as Uint8Array;
        return { blob: new Blob([new Uint8Array(out)], { type: mimeType }), fileName: outName, mimeType, engine: this.id, fidelity: "text-only" };
      }
    }

    if (from === ".pptx") {
      const slides = await extractPptxSlides(input, fileName);
      if (slides.length === 0) {
        throw new ConversionError("INVALID_CONTENT", "PPTX file contains no readable slides.", { from, to });
      }
      const combinedText = slides.map((s, i) => `Slide ${i + 1}\n${s}`).join("\n\n");

      if (to === ".txt") {
        return { blob: new Blob([combinedText], { type: mimeType }), fileName: outName, mimeType, engine: this.id, fidelity: "text-only" };
      }
      if (to === ".html") {
        const body = slides
          .map((s, i) => `<section><h2>Slide ${i + 1}</h2><p>${escapeHtml(s)}</p></section>`)
          .join("\n");
        const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(outName)}</title></head><body>\n${body}\n</body></html>`;
        return { blob: new Blob([html], { type: mimeType }), fileName: outName, mimeType, engine: this.id, fidelity: "structured" };
      }
      if (to === ".docx") {
        const bytes = await renderTextToDocxBytes(combinedText);
        return { blob: new Blob([new Uint8Array(bytes)], { type: mimeType }), fileName: outName, mimeType, engine: this.id, fidelity: "text-only" };
      }
      if (to === ".pdf") {
        const bytes = await renderTextToPdfBytes(combinedText);
        return { blob: new Blob([new Uint8Array(bytes)], { type: mimeType }), fileName: outName, mimeType, engine: this.id, fidelity: "text-only" };
      }
    }

    throw new ConversionError("UNSUPPORTED_CONVERSION", `Unsupported office conversion: ${from} -> ${to}`, { from, to });
  }
}
