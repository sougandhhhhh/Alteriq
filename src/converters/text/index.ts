import { ConverterError, FORMAT_MIME, getOutputFileName } from "../types";
import type { ConvertOptions, ConvertResult, SourceFormat, TargetFormat } from "../types";
import {
  assertNotAborted,
  renderTextToDocxBytes,
  renderTextToPdfResult,
} from "../shared/pdfText";
import {
  escapeHtml,
  htmlDocument,
  htmlToMarkdown,
  htmlToPlainText,
  linesToHtmlDocument,
  sanitizeHtml,
  serializeCsv,
  serializeXml,
} from "../shared/text";
import { buildEpubBytes } from "../shared/epub";
import { buildOdtBytes } from "../shared/odt";
import { renderHtmlToDocxBytes } from "../shared/docx";

const READABLE_HTML_STYLE = `body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; line-height: 1.6; max-width: 800px; margin: 2rem auto; padding: 0 1rem; color: #1f2937; }
pre { background: #f3f4f6; padding: 1rem; border-radius: 8px; overflow-x: auto; }
code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
blockquote { border-left: 4px solid #d1d5db; margin-left: 0; padding-left: 1rem; color: #4b5563; }
table { border-collapse: collapse; }
th, td { border: 1px solid #d1d5db; padding: 6px 10px; }
img { max-width: 100%; height: auto; }`;

function getTitle(fileName: string): string {
  return fileName.replace(/\.[^/.]+$/, "").trim() || "Converted";
}

function textLines(text: string): string[] {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .filter((line) => line.trim().length > 0);
}

export async function convertText(
  file: Blob,
  fileName: string,
  from: SourceFormat,
  to: TargetFormat,
  options?: ConvertOptions
): Promise<ConvertResult> {
  options?.onProgress?.(15, "Reading text");
  const sourceText = await file.text();
  assertNotAborted(options?.signal);

  if (from === "md") {
    options?.onProgress?.(30, "Rendering Markdown");
    const { marked } = await import("marked");
    const rendered = await marked.parse(sourceText, { gfm: true, breaks: false });
    const rawHtml = typeof rendered === "string" ? rendered : String(rendered);
    assertNotAborted(options?.signal);

    if (to === "pdf") {
      options?.onProgress?.(45, "Laying out text");
      const plain = htmlToPlainText(rawHtml);
      return renderTextToPdfResult(plain, fileName, {
        ...options,
        notice:
          "Basic text layout was used; Markdown styling such as tables, colors, and images is simplified.",
      });
    }

    const mimeType = FORMAT_MIME[to];
    const outName = getOutputFileName(fileName, to);

    if (to === "txt") {
      const plain = htmlToPlainText(rawHtml);
      options?.onProgress?.(100, "Done");
      return {
        blob: new Blob([plain], { type: mimeType }),
        fileName: outName,
        mimeType,
      };
    }

    const safeHtml = await sanitizeHtml(rawHtml);
    assertNotAborted(options?.signal);

    switch (to) {
      case "html": {
        options?.onProgress?.(70, "Building HTML");
        const html = htmlDocument(getTitle(fileName), safeHtml, READABLE_HTML_STYLE);
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([html], { type: mimeType }),
          fileName: outName,
          mimeType,
        };
      }
      case "docx": {
        options?.onProgress?.(55, "Building DOCX");
        const bytes = await renderHtmlToDocxBytes(safeHtml);
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
          fileName: outName,
          mimeType,
          notice:
            "Basic text layout was used; complex Markdown styling, colors, and images are simplified.",
        };
      }
      case "epub": {
        options?.onProgress?.(55, "Building EPUB");
        const bytes = await buildEpubBytes(getTitle(fileName), safeHtml);
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
          fileName: outName,
          mimeType,
        };
      }
      case "odt": {
        options?.onProgress?.(55, "Building ODT");
        const bytes = await buildOdtBytes(getTitle(fileName), safeHtml);
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
          fileName: outName,
          mimeType,
          notice:
            "Basic layout: Markdown was reflowed into ODT; tables, code blocks, colors, and images are simplified.",
        };
      }
      default:
        throw new ConverterError(
          "UNSUPPORTED_CONVERSION",
          `Unsupported Markdown conversion: MD → ${to.toUpperCase()}`
        );
    }
  }

  if (from === "html") {
    if (to === "pdf") {
      options?.onProgress?.(35, "Reading HTML");
      const plain = htmlToPlainText(sourceText);
      if (!plain) {
        throw new ConverterError(
          "CONVERSION_FAILED",
          "No readable text was found in this HTML file."
        );
      }
      return renderTextToPdfResult(plain, fileName, {
        ...options,
        notice:
          "Basic text layout was used; original CSS styling, layout, links, and images are not included.",
      });
    }

    const mimeType = FORMAT_MIME[to];
    const outName = getOutputFileName(fileName, to);
    const safeHtml = await sanitizeHtml(sourceText);
    assertNotAborted(options?.signal);

    switch (to) {
      case "txt": {
        const plain = htmlToPlainText(safeHtml);
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([plain], { type: mimeType }),
          fileName: outName,
          mimeType,
        };
      }
      case "md": {
        options?.onProgress?.(60, "Building Markdown");
        const markdown = htmlToMarkdown(safeHtml);
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([markdown], { type: mimeType }),
          fileName: outName,
          mimeType,
          notice:
            "Complex HTML styling and layout may be simplified in Markdown.",
        };
      }
      case "docx": {
        options?.onProgress?.(55, "Building DOCX");
        const bytes = await renderHtmlToDocxBytes(safeHtml);
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
          fileName: outName,
          mimeType,
          notice:
            "Basic text layout was used; CSS styling, colors, and complex layout are simplified.",
        };
      }
      case "epub": {
        options?.onProgress?.(55, "Building EPUB");
        const bytes = await buildEpubBytes(getTitle(fileName), safeHtml);
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
          fileName: outName,
          mimeType,
        };
      }
      case "odt": {
        options?.onProgress?.(55, "Building ODT");
        const bytes = await buildOdtBytes(getTitle(fileName), safeHtml);
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
          fileName: outName,
          mimeType,
          notice:
            "Basic layout: HTML was reflowed into ODT; CSS styling, columns, colors, and images are simplified.",
        };
      }
      default:
        throw new ConverterError(
          "UNSUPPORTED_CONVERSION",
          `Unsupported HTML conversion: HTML → ${to.toUpperCase()}`
        );
    }
  }

  if (from !== "txt") {
    throw new ConverterError(
      "UNSUPPORTED_CONVERSION",
      `Unsupported text source: ${from.toUpperCase()}`
    );
  }

  const lines = textLines(sourceText);
  const mimeType = FORMAT_MIME[to];
  const outName = getOutputFileName(fileName, to);

  switch (to) {
    case "pdf":
      return renderTextToPdfResult(sourceText, fileName, options);
    case "docx": {
      options?.onProgress?.(45, "Building DOCX");
      const bytes = await renderTextToDocxBytes(sourceText);
      options?.onProgress?.(100, "Done");
      return {
        blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
        fileName: outName,
        mimeType,
      };
    }
    case "html": {
      options?.onProgress?.(60, "Building HTML");
      const html = linesToHtmlDocument(lines, getTitle(fileName));
      options?.onProgress?.(100, "Done");
      return {
        blob: new Blob([html], { type: mimeType }),
        fileName: outName,
        mimeType,
      };
    }
    case "csv": {
      options?.onProgress?.(60, "Building CSV");
      const rows = lines.map((line) => ({ line }));
      options?.onProgress?.(100, "Done");
      return {
        blob: new Blob([serializeCsv(rows)], { type: mimeType }),
        fileName: outName,
        mimeType,
      };
    }
    case "json": {
      options?.onProgress?.(60, "Building JSON");
      const rows = lines.map((line) => ({ line }));
      options?.onProgress?.(100, "Done");
      return {
        blob: new Blob([JSON.stringify(rows, null, 2)], { type: mimeType }),
        fileName: outName,
        mimeType,
      };
    }
    case "xml": {
      options?.onProgress?.(60, "Building XML");
      const rows = lines.map((line) => ({ line }));
      options?.onProgress?.(100, "Done");
      return {
        blob: new Blob([serializeXml(rows)], { type: mimeType }),
        fileName: outName,
        mimeType,
      };
    }
    case "md": {
      options?.onProgress?.(60, "Building Markdown");
      const markdown = sourceText
        .replace(/\r\n?/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
      options?.onProgress?.(100, "Done");
      return {
        blob: new Blob([markdown], { type: mimeType }),
        fileName: outName,
        mimeType,
        notice:
          "Basic layout: plain text was copied into Markdown paragraphs without added headings or styling.",
      };
    }
    case "epub": {
      options?.onProgress?.(45, "Building EPUB");
      const body = lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("\n");
      const bytes = await buildEpubBytes(getTitle(fileName), body);
      options?.onProgress?.(100, "Done");
      return {
        blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
        fileName: outName,
        mimeType,
        notice:
          "Basic layout: plain text was reflowed into EPUB paragraphs; headings and styling are not inferred.",
      };
    }
    case "odt": {
      options?.onProgress?.(45, "Building ODT");
      const body = lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("\n");
      const bytes = await buildOdtBytes(getTitle(fileName), body);
      options?.onProgress?.(100, "Done");
      return {
        blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
        fileName: outName,
        mimeType,
        notice:
          "Basic layout: plain text was reflowed into ODT paragraphs; headings and styling are not inferred.",
      };
    }
    default:
      throw new ConverterError(
        "UNSUPPORTED_CONVERSION",
        `Unsupported text conversion: TXT → ${to.toUpperCase()}`
      );
  }
}
