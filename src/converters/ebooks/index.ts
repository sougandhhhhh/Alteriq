import { ConverterError, FORMAT_MIME, getOutputFileName } from "../types";
import type { ConvertOptions, ConvertResult, SourceFormat, TargetFormat } from "../types";
import { assertNotAborted, renderTextToPdfResult } from "../shared/pdfText";
import { htmlDocument, htmlToMarkdown, sanitizeHtml } from "../shared/text";
import { buildEpubBytes, parseEpub } from "../shared/epub";
import { buildOdtBytes, parseOdt } from "../shared/odt";
import { renderHtmlToDocxBytes } from "../shared/docx";

const EBOOK_HTML_STYLE = `body { font-family: Georgia, "Times New Roman", serif; line-height: 1.6; max-width: 820px; margin: 2rem auto; padding: 0 1rem; color: #1f2937; }
h1, h2, h3 { line-height: 1.25; }
table { border-collapse: collapse; margin: 1rem 0; }
td, th { border: 1px solid #cbd5e1; padding: 6px 10px; vertical-align: top; }
pre { white-space: pre-wrap; }
img { max-width: 100%; height: auto; }`;

export async function convertEbook(
  file: Blob,
  fileName: string,
  from: SourceFormat,
  to: TargetFormat,
  options?: ConvertOptions
): Promise<ConvertResult> {
  const mimeType = FORMAT_MIME[to];
  const outName = getOutputFileName(fileName, to);

  if (from === "epub") {
    options?.onProgress?.(25, "Opening EPUB");
    const parsed = await parseEpub(file, fileName);
    assertNotAborted(options?.signal);
    options?.onProgress?.(55, "Building output");

    switch (to) {
      case "txt": {
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([parsed.text], { type: mimeType }),
          fileName: outName,
          mimeType,
          notice:
            "Text was extracted from the EPUB; images and formatting are not included.",
        };
      }
      case "html": {
        const safe = await sanitizeHtml(parsed.html);
        const html = htmlDocument(parsed.title, safe, EBOOK_HTML_STYLE);
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([html], { type: mimeType }),
          fileName: outName,
          mimeType,
        };
      }
      case "docx": {
        const safe = await sanitizeHtml(parsed.html);
        const bytes = await renderHtmlToDocxBytes(safe);
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
          fileName: outName,
          mimeType,
          notice:
            "Basic layout was used; EPUB images and advanced styling are simplified.",
        };
      }
      case "md": {
        const safe = await sanitizeHtml(parsed.html);
        const markdown = htmlToMarkdown(safe);
        if (!markdown.trim()) {
          throw new ConverterError(
            "CONVERSION_FAILED",
            "No readable text was found in this EPUB file."
          );
        }
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([markdown], { type: mimeType }),
          fileName: outName,
          mimeType,
          notice:
            "Basic layout: EPUB content was converted to Markdown; complex styling, tables, and images are simplified.",
        };
      }
      case "odt": {
        const safe = await sanitizeHtml(parsed.html);
        options?.onProgress?.(75, "Building ODT");
        const bytes = await buildOdtBytes(parsed.title, safe);
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
          fileName: outName,
          mimeType,
          notice:
            "Basic layout: EPUB content was reflowed into ODT; images, styles, and original page layout are simplified.",
        };
      }
      case "pdf": {
        return renderTextToPdfResult(parsed.text, fileName, {
          ...options,
          notice:
            "Basic layout: EPUB text was reflowed into PDF; images, styles, and original page layout are simplified.",
        });
      }
      default:
        throw new ConverterError(
          "UNSUPPORTED_CONVERSION",
          `Unsupported EPUB conversion: EPUB → ${to.toUpperCase()}`
        );
    }
  }

  if (from === "odt") {
    options?.onProgress?.(25, "Opening ODT");
    const parsed = await parseOdt(file, fileName);
    assertNotAborted(options?.signal);
    options?.onProgress?.(55, "Building output");

    switch (to) {
      case "txt": {
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([parsed.text], { type: mimeType }),
          fileName: outName,
          mimeType,
          notice:
            "Text was extracted from the ODT; images and formatting are not included.",
        };
      }
      case "html": {
        const safe = await sanitizeHtml(parsed.html);
        const html = htmlDocument(parsed.title, safe, EBOOK_HTML_STYLE);
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([html], { type: mimeType }),
          fileName: outName,
          mimeType,
        };
      }
      case "docx": {
        const safe = await sanitizeHtml(parsed.html);
        const bytes = await renderHtmlToDocxBytes(safe);
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
          fileName: outName,
          mimeType,
          notice:
            "Basic layout was used; ODT images, colors, and advanced styling are simplified.",
        };
      }
      case "md": {
        const safe = await sanitizeHtml(parsed.html);
        const markdown = htmlToMarkdown(safe);
        if (!markdown.trim()) {
          throw new ConverterError(
            "CONVERSION_FAILED",
            "No readable text was found in this ODT file."
          );
        }
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([markdown], { type: mimeType }),
          fileName: outName,
          mimeType,
          notice:
            "Basic layout: ODT content was converted to Markdown; complex styling, tables, and images are simplified.",
        };
      }
      case "epub": {
        const safe = await sanitizeHtml(parsed.html);
        options?.onProgress?.(75, "Building EPUB");
        const bytes = await buildEpubBytes(parsed.title, safe);
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
          fileName: outName,
          mimeType,
          notice:
            "Basic layout: ODT content was reflowed into EPUB; images, styles, and original page layout are simplified.",
        };
      }
      case "pdf": {
        return renderTextToPdfResult(parsed.text, fileName, {
          ...options,
          notice:
            "Basic layout: ODT text was reflowed into PDF; images, styles, and original page layout are simplified.",
        });
      }
      default:
        throw new ConverterError(
          "UNSUPPORTED_CONVERSION",
          `Unsupported ODT conversion: ODT → ${to.toUpperCase()}`
        );
    }
  }

  throw new ConverterError(
    "UNSUPPORTED_CONVERSION",
    `Unsupported e-book source: ${from.toUpperCase()}`
  );
}
