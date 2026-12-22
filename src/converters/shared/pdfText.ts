import type { PDFFont } from "@cantoo/pdf-lib";
import { ConverterError, FORMAT_MIME, getOutputFileName } from "../types";
import type { ConvertOptions, ConvertResult } from "../types";

interface PdfFonts {
  latin: PDFFont;
  malayalam: PDFFont | null;
}

const fontCache = new Map<string, Promise<Uint8Array | null>>();

function loadFontBytes(path: string): Promise<Uint8Array | null> {
  const cached = fontCache.get(path);
  if (cached) return cached;
  const promise = (async () => {
    try {
      const response = await fetch(path);
      if (!response.ok) return null;
      return new Uint8Array(await response.arrayBuffer());
    } catch {
      return null;
    }
  })();
  fontCache.set(path, promise);
  return promise;
}

let fontkitModule: typeof import("@cantoo/fontkit") | null = null;
const registeredDocs = new WeakSet<object>();

async function registerFontkit(pdfDoc: {
  registerFontkit: (fontkit: typeof import("@cantoo/fontkit")) => void;
}) {
  if (!fontkitModule) {
    fontkitModule = await import("@cantoo/fontkit");
  }
  if (!registeredDocs.has(pdfDoc)) {
    pdfDoc.registerFontkit(fontkitModule);
    registeredDocs.add(pdfDoc);
  }
}

function toWinAnsiSafe(text: string): string {
  return text.replace(/[^\x20-\x7E\xA0-\xFF\n\t]/g, " ");
}

function isMalayalamCodePoint(cp: number): boolean {
  return cp >= 0x0d00 && cp <= 0x0d7f;
}

function isJoiner(ch: string): boolean {
  // ZWNJ / ZWJ are required for Malayalam conjuncts and chillu forms.
  const cp = ch.codePointAt(0) ?? 0;
  return cp === 0x200c || cp === 0x200d;
}

function splitFontRuns(
  line: string,
  fonts: PdfFonts
): Array<{ text: string; font: PDFFont }> {
  if (!fonts.malayalam) {
    return [{ text: toWinAnsiSafe(line), font: fonts.latin }];
  }

  const runs: Array<{ text: string; font: PDFFont }> = [];
  let current = "";
  let currentIsMalayalam: boolean | null = null;

  const flush = () => {
    if (!current) return;
    runs.push({
      text: current,
      font: currentIsMalayalam ? fonts.malayalam! : fonts.latin,
    });
    current = "";
  };

  for (const ch of line) {
    const codePoint = ch.codePointAt(0) ?? 0;
    const malayalam: boolean = isJoiner(ch)
      ? currentIsMalayalam ?? false
      : isMalayalamCodePoint(codePoint);
    if (currentIsMalayalam !== null && malayalam !== currentIsMalayalam) {
      flush();
    }
    currentIsMalayalam = malayalam;
    current += ch;
  }
  flush();
  return runs;
}

function measureLine(line: string, fonts: PdfFonts, fontSize: number): number {
  return splitFontRuns(line, fonts).reduce(
    (width, run) => width + run.font.widthOfTextAtSize(run.text, fontSize),
    0
  );
}

function wrapTextByWidth(
  text: string,
  fonts: PdfFonts,
  fontSize: number,
  maxWidth: number
): string[] {
  const out: string[] = [];
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  for (const rawLine of normalized.split("\n")) {
    const expanded = rawLine.replace(/\t/g, "    ");
    if (!expanded.trim()) {
      out.push("");
      continue;
    }

    const words = expanded.trim().split(/\s+/);
    let line = "";

    const pushWord = (word: string) => {
      const candidate = line ? `${line} ${word}` : word;
      if (measureLine(candidate, fonts, fontSize) <= maxWidth) {
        line = candidate;
        return;
      }
      if (line) {
        out.push(line);
        line = "";
      }
      if (measureLine(word, fonts, fontSize) <= maxWidth) {
        line = word;
        return;
      }
      // Break very long single tokens by character.
      let chunk = "";
      for (const ch of word) {
        const next = chunk + ch;
        if (chunk && measureLine(next, fonts, fontSize) > maxWidth) {
          out.push(chunk);
          chunk = ch;
        } else {
          chunk = next;
        }
      }
      line = chunk;
    };

    for (const word of words) pushWord(word);
    if (line) out.push(line);
  }

  return out;
}

export async function renderTextToPdfBytes(
  text: string,
  options?: ConvertOptions
): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import("@cantoo/pdf-lib");
  const pdfDoc = await PDFDocument.create();

  const [latinBytes, malayalamBytes] = await Promise.all([
    loadFontBytes("/fonts/NotoSans-Regular.ttf"),
    loadFontBytes("/fonts/NotoSansMalayalam-Regular.ttf"),
  ]);

  let fonts: PdfFonts;
  if (latinBytes) {
    await registerFontkit(pdfDoc);
    const latin = await pdfDoc.embedFont(latinBytes, { subset: true });
    const malayalam = malayalamBytes
      ? await pdfDoc.embedFont(malayalamBytes, { subset: true })
      : null;
    fonts = { latin, malayalam };
  } else if (malayalamBytes) {
    await registerFontkit(pdfDoc);
    const latin = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const malayalam = await pdfDoc.embedFont(malayalamBytes, { subset: true });
    fonts = { latin, malayalam };
  } else {
    const latin = await pdfDoc.embedFont(StandardFonts.Helvetica);
    fonts = { latin, malayalam: null };
  }

  const pageWidth = 612;
  const pageHeight = 792;
  const margin = 50;
  const fontSize = 11;
  const lineHeight = fontSize + 5;
  const maxWidth = pageWidth - margin * 2;

  const lines = wrapTextByWidth(text, fonts, fontSize, maxWidth);
  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin - fontSize;

  options?.onProgress?.(35, "Laying out text");

  let index = 0;
  for (const line of lines) {
    if (y < margin) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin - fontSize;
    }

    if (line) {
      let x = margin;
      for (const run of splitFontRuns(line, fonts)) {
        page.drawText(run.text, {
          x,
          y,
          size: fontSize,
          font: run.font,
          color: rgb(0, 0, 0),
        });
        x += run.font.widthOfTextAtSize(run.text, fontSize);
      }
    }

    y -= lineHeight;
    index++;
    if (index % 60 === 0) {
      options?.onProgress?.(
        35 + Math.min(45, Math.round((index / Math.max(1, lines.length)) * 45)),
        "Rendering PDF"
      );
    }
  }

  options?.onProgress?.(88, "Writing PDF");
  return pdfDoc.save();
}

export async function renderTextToPdfResult(
  text: string,
  originalFileName: string,
  options?: ConvertOptions & { notice?: string }
): Promise<ConvertResult> {
  const bytes = await renderTextToPdfBytes(text, options);
  options?.onProgress?.(100, "Done");
  return {
    blob: new Blob([new Uint8Array(bytes)], { type: FORMAT_MIME.pdf }),
    fileName: getOutputFileName(originalFileName, "pdf"),
    mimeType: FORMAT_MIME.pdf,
    notice: options?.notice,
  };
}

export async function renderTextToDocxBytes(text: string): Promise<Uint8Array> {
  const { Document, Packer, Paragraph, TextRun } = await import("docx");
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const paragraphs = normalized.split("\n").map((line) => {
    if (!line) return new Paragraph("");
    return new Paragraph({ children: [new TextRun({ text: line })] });
  });
  const doc = new Document({
    sections: [{ children: paragraphs.length ? paragraphs : [new Paragraph("")] }],
  });
  const blob = await Packer.toBlob(doc);
  return new Uint8Array(await blob.arrayBuffer());
}

export function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new ConverterError("CANCELLED", "Conversion cancelled.");
  }
}
