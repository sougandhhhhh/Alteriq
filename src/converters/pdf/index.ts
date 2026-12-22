import JSZip from "jszip";
import {
  ConverterError,
  FORMAT_MIME,
  getOutputFileName,
} from "../types";
import type { ConvertOptions, ConvertResult, SourceFormat, TargetFormat } from "../types";
import { assertNotAborted, renderTextToDocxBytes } from "../shared/pdfText";
import { escapeHtml, htmlDocument } from "../shared/text";
import { buildEpubBytes } from "../shared/epub";
import { buildOdtBytes } from "../shared/odt";
import { runOcr } from "../ocr";

const MAX_PDF_PAGES = 100;
const MAX_PDF_OCR_PAGES = 12;
const PDF_WORKER_SRC = "/workers/pdf.worker.min.mjs";

let pdfjsPromise: Promise<typeof import("pdfjs-dist")> | null = null;

async function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist").then((mod) => {
      mod.GlobalWorkerOptions.workerSrc = PDF_WORKER_SRC;
      return mod;
    });
  }
  return pdfjsPromise;
}

interface TextItemLike {
  str?: string;
  transform?: number[];
  hasEOL?: boolean;
}

function extractPageText(items: TextItemLike[]): string {
  let text = "";
  let lastY: number | null = null;

  for (const item of items) {
    const str = typeof item.str === "string" ? item.str : "";
    if (!str) continue;
    const y = Array.isArray(item.transform) ? item.transform[5] : null;

    if (lastY !== null && y !== null && Math.abs(y - lastY) > 2) {
      text = text.replace(/[ \t]+$/, "");
      if (text && !text.endsWith("\n")) text += "\n";
    } else if (text && !/\s$/.test(text) && !/^\s/.test(str) && !text.endsWith("\n")) {
      text += " ";
    }

    text += str;

    if (item.hasEOL) {
      text = text.replace(/[ \t]+$/, "");
      if (!text.endsWith("\n")) text += "\n";
      lastY = null;
    } else {
      lastY = y;
    }
  }

  return text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(
            new ConverterError(
              "CONVERSION_FAILED",
              `The browser could not encode the rendered page as ${mimeType}.`
            )
          );
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality
    );
  });
}

type PdfDocument = Awaited<ReturnType<Awaited<ReturnType<typeof loadPdfjs>>["getDocument"]>["promise"]>;

async function renderPageToCanvas(
  pdf: PdfDocument,
  pageNumber: number,
  dpi: number,
  maxDimension: number
): Promise<HTMLCanvasElement> {
  if (typeof document === "undefined") {
    throw new ConverterError(
      "BROWSER_UNSUPPORTED",
      "PDF page rendering requires a browser canvas."
    );
  }
  const page = await pdf.getPage(pageNumber);
  try {
    const baseViewport = page.getViewport({ scale: 1 });
    const scale = Math.min(
      dpi / 72,
      maxDimension / Math.max(baseViewport.width, baseViewport.height)
    );
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(viewport.width));
    canvas.height = Math.max(1, Math.ceil(viewport.height));
    try {
      await page.render({ canvas, viewport, background: "#ffffff" }).promise;
    } catch (cause) {
      canvas.width = 0;
      canvas.height = 0;
      throw new ConverterError("CONVERSION_FAILED", "Unable to render PDF page.", {
        cause,
      });
    }
    return canvas;
  } finally {
    page.cleanup();
  }
}

async function renderPageToPngBlob(
  pdf: PdfDocument,
  pageNumber: number,
  quality: "fast" | "high" = "fast"
): Promise<Blob> {
  const canvas = await renderPageToCanvas(
    pdf,
    pageNumber,
    quality === "high" ? 220 : 180,
    2600
  );
  try {
    return await canvasToBlob(canvas, "image/png");
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

interface ExtractedPdfText {
  pages: string[];
  ocrPages: number[];
  skippedOcrPages: number;
  notice?: string;
}

async function extractPdfPages(
  pdf: PdfDocument,
  options?: ConvertOptions
): Promise<ExtractedPdfText> {
  const pages: string[] = [];
  const ocrPages: number[] = [];
  let skippedOcrPages = 0;
  let ocrBudgetUsed = 0;

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    assertNotAborted(options?.signal);
    const pageStart = 15 + Math.round(((pageNumber - 1) / pdf.numPages) * 70);
    options?.onProgress?.(pageStart, `Extracting text (${pageNumber}/${pdf.numPages})`);

    const page = await pdf.getPage(pageNumber);
    let pageText = "";
    try {
      const content = await page.getTextContent();
      pageText = extractPageText(content.items as TextItemLike[]);
    } finally {
      page.cleanup();
    }

    if (!pageText.trim()) {
      if (ocrBudgetUsed >= MAX_PDF_OCR_PAGES) {
        skippedOcrPages++;
      } else {
        ocrBudgetUsed++;
        options?.onProgress?.(
          pageStart,
          `Running OCR on page ${pageNumber}/${pdf.numPages}`
        );
        const png = await renderPageToPngBlob(pdf, pageNumber, options?.quality ?? "fast");
        assertNotAborted(options?.signal);
        pageText = (
          await runOcr(png, options, { start: pageStart, end: pageStart + 4 })
        ).trim();
        if (pageText) ocrPages.push(pageNumber);
      }
    }

    if (pageText) pages.push(pageText);
    options?.onProgress?.(
      15 + Math.round((pageNumber / pdf.numPages) * 75),
      `Processed page ${pageNumber}/${pdf.numPages}`
    );
  }

  const questions: string[] = [];
  if (ocrPages.length > 0) {
    questions.push(
      `Experimental OCR: ${ocrPages.length} page${ocrPages.length === 1 ? "" : "s"} without a text layer (${ocrPages
        .slice(0, 6)
        .map((n) => `page ${n}`)
        .join(", ")}${ocrPages.length > 6 ? ", ..." : ""}) ${
        ocrPages.length === 1 ? "was" : "were"
      } processed with local Tesseract OCR.`
    );
  }
  if (skippedOcrPages > 0) {
    questions.push(
      `OCR was limited to the first ${MAX_PDF_OCR_PAGES} text-less pages; ${skippedOcrPages} remaining page${
        skippedOcrPages === 1 ? "" : "s"
      } could not be read.`
    );
  }

  return {
    pages,
    ocrPages,
    skippedOcrPages,
    notice: questions.length ? questions.join(" ") : undefined,
  };
}

function combineNote(base: string | undefined, extra: string | undefined): string | undefined {
  return [base, extra].filter(Boolean).join(" ") || undefined;
}

function buildPdfBodyHtml(pages: string[]): string {
  return pages
    .map((pageText, index) => {
      const paragraphs = pageText
        .split(/\n{2,}/)
        .map((block) => block.trim())
        .filter(Boolean)
        .map(
          (block) =>
            `<p>${escapeHtml(block).replace(/\n/g, "<br>")}</p>`
        )
        .join("\n");
      return `<section>\n<h2>Page ${index + 1}</h2>\n${paragraphs}\n</section>`;
    })
    .join("\n");
}

export async function convertPdf(
  file: Blob,
  fileName: string,
  _from: SourceFormat,
  to: TargetFormat,
  options?: ConvertOptions
): Promise<ConvertResult> {
  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  assertNotAborted(options?.signal);
  options?.onProgress?.(15, "Opening PDF");

  const loadingTask = pdfjs.getDocument({ data });
  let pdf: Awaited<typeof loadingTask.promise>;
  try {
    pdf = await loadingTask.promise;
  } catch (cause) {
    try {
      await loadingTask.destroy();
    } catch {
      // Ignore cleanup failures.
    }
    throw new ConverterError("CORRUPTED_FILE", `Unable to open PDF "${fileName}".`, {
      from: "pdf",
      to,
      cause,
    });
  }

  try {
    if (pdf.numPages > MAX_PDF_PAGES) {
      throw new ConverterError(
        "FILE_TOO_LARGE",
        `This PDF has ${pdf.numPages} pages. Browser-side conversion is limited to ${MAX_PDF_PAGES} pages.`
      );
    }

    if (to === "jpg" || to === "jpeg" || to === "png" || to === "webp") {
      if (typeof document === "undefined") {
        throw new ConverterError(
          "BROWSER_UNSUPPORTED",
          "PDF image rendering requires a browser canvas."
        );
      }

      const mime =
        to === "png" ? "image/png" : to === "webp" ? "image/webp" : "image/jpeg";
      const quality = options?.quality === "high" ? 0.92 : 0.82;
      const dpi = options?.quality === "high" ? 200 : 150;
      const ext = to === "jpeg" ? "jpg" : to;
      const pages: Array<{ name: string; blob: Blob }> = [];

      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
        assertNotAborted(options?.signal);
        const canvas = await renderPageToCanvas(pdf, pageNumber, dpi, 8192);
        try {
          const blob = await canvasToBlob(
            canvas,
            mime,
            to === "png" ? undefined : quality
          );
          if (to === "webp" && blob.type !== "image/webp") {
            throw new ConverterError(
              "BROWSER_UNSUPPORTED",
              "This browser does not support WebP encoding. Try JPG or PNG instead."
            );
          }
          pages.push({ name: `page-${pageNumber}.${ext}`, blob });
        } finally {
          canvas.width = 0;
          canvas.height = 0;
        }

        options?.onProgress?.(
          15 + Math.round((pageNumber / pdf.numPages) * 75),
          `Rendering page ${pageNumber}/${pdf.numPages}`
        );
      }

      if (pages.length === 1) {
        options?.onProgress?.(100, "Done");
        return {
          blob: pages[0].blob,
          fileName: getOutputFileName(fileName, to),
          mimeType: mime,
        };
      }

      options?.onProgress?.(92, "Packaging pages");
      const zip = new JSZip();
      for (const page of pages) zip.file(page.name, page.blob);
      const zipBlob = await zip.generateAsync({ type: "blob" });
      options?.onProgress?.(100, "Done");
      return {
        blob: zipBlob,
        fileName: getOutputFileName(fileName, "zip"),
        mimeType: FORMAT_MIME.zip,
        notice: `This PDF has ${pages.length} pages, so the ${ext.toUpperCase()} images were packaged in a ZIP archive (page-1.${ext}, page-2.${ext}, ...).`,
      };
    }

    if (
      to === "txt" ||
      to === "docx" ||
      to === "html" ||
      to === "md" ||
      to === "epub" ||
      to === "odt"
    ) {
      const extracted = await extractPdfPages(pdf, options);
      const text = extracted.pages.join("\n\n").trim();
      if (!text) {
        throw new ConverterError(
          "NO_TEXT_LAYER",
          "This PDF has no extractable text layer, and local OCR could not detect readable text."
        );
      }
      assertNotAborted(options?.signal);
      const title = fileName.replace(/\.[^/.]+$/, "").trim() || "Document";
      const mimeType = FORMAT_MIME[to];
      const outName = getOutputFileName(fileName, to);
      const baseNotice = extracted.notice;

      if (to === "txt") {
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([text], { type: mimeType }),
          fileName: outName,
          mimeType,
          notice: baseNotice,
        };
      }

      if (to === "docx") {
        options?.onProgress?.(88, "Building DOCX");
        const bytes = await renderTextToDocxBytes(text);
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
          fileName: outName,
          mimeType,
          notice: combineNote(
            "Basic layout: PDF text was extracted and rebuilt as DOCX paragraphs; images, fonts, columns, and page layout are simplified.",
            baseNotice
          ),
        };
      }

      if (to === "md") {
        const markdown = extracted.pages
          .map((pageText, index) => `## Page ${index + 1}\n\n${pageText}`)
          .join("\n\n");
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([markdown], { type: mimeType }),
          fileName: outName,
          mimeType,
          notice: combineNote(
            "Basic layout: PDF text was extracted and reflowed as Markdown pages; images, fonts, columns, and original layout are simplified.",
            baseNotice
          ),
        };
      }

      const body = buildPdfBodyHtml(extracted.pages);

      if (to === "html") {
        const html = htmlDocument(
          title,
          `${body}`,
          "body { font-family: system-ui, sans-serif; line-height: 1.6; max-width: 820px; margin: 2rem auto; padding: 0 1rem; } section { margin-bottom: 2rem; }"
        );
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([html], { type: mimeType }),
          fileName: outName,
          mimeType,
          notice: combineNote(
            "Basic layout: PDF text was extracted and reflowed into HTML; images, fonts, columns, and original layout are simplified.",
            baseNotice
          ),
        };
      }

      if (to === "epub") {
        options?.onProgress?.(86, "Building EPUB");
        const bytes = await buildEpubBytes(title, body);
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
          fileName: outName,
          mimeType,
          notice: combineNote(
            "Basic layout: PDF text was reflowed into EPUB pages; images, fonts, columns, and original page layout are simplified.",
            baseNotice
          ),
        };
      }

      if (to === "odt") {
        options?.onProgress?.(86, "Building ODT");
        const bytes = await buildOdtBytes(title, body);
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
          fileName: outName,
          mimeType,
          notice: combineNote(
            "Basic layout: PDF text was reflowed into ODT sections; images, fonts, columns, and original page layout are simplified.",
            baseNotice
          ),
        };
      }
    }

    throw new ConverterError(
      "UNSUPPORTED_CONVERSION",
      `Unsupported PDF conversion: PDF → ${to.toUpperCase()}`
    );
  } finally {
    try {
      await loadingTask.destroy();
    } catch {
      // Ignore cleanup failures.
    }
  }
}
