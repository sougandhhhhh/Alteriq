import JSZip from "jszip";
import {
  ConverterError,
  FORMAT_MIME,
  getOutputFileName,
} from "../types";
import type { ConvertOptions, ConvertResult, SourceFormat, TargetFormat } from "../types";
import { assertNotAborted, renderTextToPdfResult } from "../shared/pdfText";
import { escapeHtml, htmlDocument, htmlToMarkdown, htmlToPlainText, sanitizeHtml } from "../shared/text";
import { buildEpubBytes } from "../shared/epub";
import { buildOdtBytes } from "../shared/odt";
import { renderHtmlToDocxBytes } from "../shared/docx";

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) =>
      String.fromCodePoint(parseInt(code, 16))
    )
    .replace(/&amp;/g, "&");
}

function extractParagraphText(xml: string): string {
  const paragraphs = Array.from(xml.matchAll(/<a:p(?:\s[^>]*)?>([\s\S]*?)<\/a:p>/gi));
  const lines: string[] = [];

  if (paragraphs.length > 0) {
    for (const paragraph of paragraphs) {
      const runs = Array.from(
        paragraph[1].matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/gi)
      ).map((match) => decodeXmlEntities(match[1]));
      const line = runs.join("").replace(/\s+/g, " ").trim();
      if (line) lines.push(line);
    }
  } else {
    const runs = Array.from(xml.matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/gi)).map(
      (match) => decodeXmlEntities(match[1])
    );
    const line = runs.join(" ").replace(/\s+/g, " ").trim();
    if (line) lines.push(line);
  }

  return lines.join("\n");
}

export async function extractPptxSlides(file: Blob, fileName: string): Promise<string[]> {
  const zip = new JSZip();
  try {
    await zip.loadAsync(new Uint8Array(await file.arrayBuffer()));
  } catch (cause) {
    throw new ConverterError("CORRUPTED_FILE", `Unable to open PPTX archive "${fileName}".`, {
      from: "pptx",
      cause,
    });
  }

  const slidePaths = Object.keys(zip.files)
    .filter((path) => /^ppt\/slides\/slide\d+\.xml$/i.test(path))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || "0");
      const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || "0");
      return na - nb;
    });

  if (slidePaths.length === 0) {
    throw new ConverterError(
      "CORRUPTED_FILE",
      `"${fileName}" does not contain readable presentation slides.`
    );
  }

  const slides: string[] = [];
  for (const path of slidePaths) {
    const entry = zip.files[path];
    if (!entry) continue;
    slides.push(extractParagraphText(await entry.async("text")));
  }
  return slides;
}

async function extractDocxHtml(
  arrayBuffer: ArrayBuffer,
  fileName: string,
  to: TargetFormat
): Promise<{ body: string; messageCount: number }> {
  const mammoth = await import("mammoth");
  let result;
  try {
    result = await mammoth.convertToHtml({ arrayBuffer });
  } catch (cause) {
    throw new ConverterError("CORRUPTED_FILE", `Unable to parse DOCX "${fileName}".`, {
      from: "docx",
      to,
      cause,
    });
  }
  const body = await sanitizeHtml(result.value);
  return { body, messageCount: result.messages.length };
}

async function convertDocx(
  file: Blob,
  fileName: string,
  to: TargetFormat,
  options?: ConvertOptions
): Promise<ConvertResult> {
  options?.onProgress?.(30, "Reading document");
  const arrayBuffer = await file.arrayBuffer();
  assertNotAborted(options?.signal);
  const title = fileName.replace(/\.[^/.]+$/, "") || "Document";
  const mimeType = FORMAT_MIME[to];
  const outName = getOutputFileName(fileName, to);

  if (to === "html") {
    const { body, messageCount } = await extractDocxHtml(arrayBuffer, fileName, to);
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
</head>
<body>
${body}
</body>
</html>`;
    options?.onProgress?.(100, "Done");
    return {
      blob: new Blob([html], { type: mimeType }),
      fileName: outName,
      mimeType,
      notice: messageCount
        ? "Some complex DOCX styling may have been simplified."
        : undefined,
    };
  }

  if (to === "txt") {
    const mammoth = await import("mammoth");
    let raw;
    try {
      raw = await mammoth.extractRawText({ arrayBuffer });
    } catch (cause) {
      throw new ConverterError("CORRUPTED_FILE", `Unable to parse DOCX "${fileName}".`, {
        from: "docx",
        to,
        cause,
      });
    }
    options?.onProgress?.(100, "Done");
    return {
      blob: new Blob([raw.value], { type: mimeType }),
      fileName: outName,
      mimeType,
    };
  }

  if (to === "md") {
    options?.onProgress?.(45, "Building Markdown");
    const { body } = await extractDocxHtml(arrayBuffer, fileName, to);
    assertNotAborted(options?.signal);
    const markdown = htmlToMarkdown(body);
    options?.onProgress?.(100, "Done");
    return {
      blob: new Blob([markdown], { type: mimeType }),
      fileName: outName,
      mimeType,
      notice:
        "Basic Markdown conversion; complex DOCX formatting, colors, and layout are simplified.",
    };
  }

  if (to === "epub") {
    options?.onProgress?.(45, "Building EPUB");
    const { body } = await extractDocxHtml(arrayBuffer, fileName, to);
    assertNotAborted(options?.signal);
    const bytes = await buildEpubBytes(title, body);
    options?.onProgress?.(100, "Done");
    return {
      blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
      fileName: outName,
      mimeType,
      notice:
        "Basic layout was used; complex DOCX styling, images, and page layout are simplified.",
    };
  }

  if (to === "odt") {
    options?.onProgress?.(45, "Building ODT");
    const { body } = await extractDocxHtml(arrayBuffer, fileName, to);
    assertNotAborted(options?.signal);
    const bytes = await buildOdtBytes(title, body);
    options?.onProgress?.(100, "Done");
    return {
      blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
      fileName: outName,
      mimeType,
      notice:
        "Basic layout was used; complex DOCX styling, colors, and images are simplified.",
    };
  }

  if (to === "pdf") {
    options?.onProgress?.(45, "Reflowing DOCX text");
    const { body } = await extractDocxHtml(arrayBuffer, fileName, to);
    assertNotAborted(options?.signal);
    const text = htmlToPlainText(body);
    if (!text) {
      throw new ConverterError(
        "CONVERSION_FAILED",
        "No readable text was found in this DOCX file."
      );
    }
    return renderTextToPdfResult(text, fileName, {
      ...options,
      notice:
        "Basic layout: DOCX text was reflowed into PDF; images, exact fonts, colors, and original page layout are simplified.",
    });
  }

  throw new ConverterError(
    "UNSUPPORTED_CONVERSION",
    `Unsupported DOCX conversion: DOCX → ${to.toUpperCase()}`
  );
}

async function convertPptx(
  file: Blob,
  fileName: string,
  to: TargetFormat,
  options?: ConvertOptions
): Promise<ConvertResult> {
  options?.onProgress?.(30, "Reading slides");
  const slides = await extractPptxSlides(file, fileName);
  assertNotAborted(options?.signal);

  const plainSlides = slides
    .map((slide, index) => `Slide ${index + 1}${slide ? `\n${slide}` : ""}`)
    .join("\n\n");
  const slideTitle = fileName.replace(/\.[^/.]+$/, "").trim() || "Presentation";

  if (to === "txt") {
    options?.onProgress?.(100, "Done");
    return {
      blob: new Blob([plainSlides], { type: FORMAT_MIME.txt }),
      fileName: getOutputFileName(fileName, "txt"),
      mimeType: FORMAT_MIME.txt,
      notice:
        "Only slide text was extracted; visuals, charts, notes, and formatting are not included.",
    };
  }

  if (to === "md") {
    const markdown = slides
      .map((slide, index) => `## Slide ${index + 1}\n\n${slide || "_(No text on this slide)_"}`)
      .join("\n\n");
    options?.onProgress?.(100, "Done");
    return {
      blob: new Blob([markdown], { type: FORMAT_MIME.md }),
      fileName: getOutputFileName(fileName, "md"),
      mimeType: FORMAT_MIME.md,
      notice:
        "Basic layout: only slide text was extracted into Markdown; visuals, charts, notes, and original slide layout are not included.",
    };
  }

  if (to === "html") {
    const sections = slides
      .map((slide, index) => {
        const paragraphs = slide
          .split(/\n+/)
          .map((line) => line.trim())
          .filter(Boolean)
          .map((line) => `<p>${escapeHtml(line)}</p>`)
          .join("\n");
        return `<section>\n<h2>Slide ${index + 1}</h2>\n${paragraphs || "<p><em>(No text on this slide)</em></p>"}\n</section>`;
      })
      .join("\n");
    const html = htmlDocument(
      slideTitle,
      sections,
      "body { font-family: system-ui, sans-serif; line-height: 1.6; max-width: 820px; margin: 2rem auto; padding: 0 1rem; } section { margin-bottom: 2rem; }"
    );
    options?.onProgress?.(100, "Done");
    return {
      blob: new Blob([html], { type: FORMAT_MIME.html }),
      fileName: getOutputFileName(fileName, "html"),
      mimeType: FORMAT_MIME.html,
      notice:
        "Basic layout: slide text was reflowed into HTML sections; visuals, charts, notes, and original slide layout are simplified.",
    };
  }

  if (to === "docx") {
    options?.onProgress?.(55, "Building DOCX");
    const sections = slides
      .map((slide, index) => {
        const paragraphs = slide
          .split(/\n+/)
          .map((line) => line.trim())
          .filter(Boolean)
          .map((line) => `<p>${escapeHtml(line)}</p>`)
          .join("");
        return `<h2>Slide ${index + 1}</h2>${paragraphs || "<p>(No text on this slide)</p>"}`;
      })
      .join("");
    const bytes = await renderHtmlToDocxBytes(sections);
    options?.onProgress?.(100, "Done");
    return {
      blob: new Blob([new Uint8Array(bytes)], { type: FORMAT_MIME.docx }),
      fileName: getOutputFileName(fileName, "docx"),
      mimeType: FORMAT_MIME.docx,
      notice:
        "Basic layout: slide text was rebuilt as DOCX paragraphs; visuals, charts, notes, and original slide layout are simplified.",
    };
  }

  if (to === "pdf") {
    return renderTextToPdfResult(plainSlides, fileName, {
      ...options,
      notice:
        "Basic layout: slide text was reflowed into PDF; visuals, charts, notes, and original slide layout are simplified.",
    });
  }

  throw new ConverterError(
    "UNSUPPORTED_CONVERSION",
    `Unsupported PPTX conversion: PPTX → ${to.toUpperCase()}`
  );
}

export async function convertDocument(
  file: Blob,
  fileName: string,
  from: SourceFormat,
  to: TargetFormat,
  options?: ConvertOptions
): Promise<ConvertResult> {
  if (from === "docx") return convertDocx(file, fileName, to, options);
  if (from === "pptx") return convertPptx(file, fileName, to, options);
  throw new ConverterError(
    "UNSUPPORTED_CONVERSION",
    `Unsupported document source: ${from.toUpperCase()}`
  );
}
