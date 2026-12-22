import { FORMAT_MIME, getOutputFileName } from "../types";
import type { ConvertResult } from "../types";

/**
 * Embed a PNG or JPEG byte buffer into a single-page PDF using @cantoo/pdf-lib.
 * Callers must convert WEBP/AVIF/GIF/HEIC to PNG or JPEG first.
 */
export async function embedImageInPdf(
  imageBytes: Uint8Array,
  imageFormat: "png" | "jpg",
  originalFileName: string
): Promise<ConvertResult> {
  const { PDFDocument } = await import("@cantoo/pdf-lib");
  const pdfDoc = await PDFDocument.create();
  const embedded =
    imageFormat === "jpg"
      ? await pdfDoc.embedJpg(imageBytes)
      : await pdfDoc.embedPng(imageBytes);

  const page = pdfDoc.addPage([embedded.width, embedded.height]);
  page.drawImage(embedded, {
    x: 0,
    y: 0,
    width: embedded.width,
    height: embedded.height,
  });

  const pdfBytes = await pdfDoc.save();
  return {
    blob: new Blob([new Uint8Array(pdfBytes)], { type: FORMAT_MIME.pdf }),
    fileName: getOutputFileName(originalFileName, "pdf"),
    mimeType: FORMAT_MIME.pdf,
  };
}

/**
 * Embed a PNG or JPEG byte buffer into a DOCX document using `docx`.
 * Callers must convert WEBP/AVIF/GIF/HEIC to PNG or JPEG first.
 */
export async function embedImageInDocx(
  imageBytes: Uint8Array,
  imageFormat: "png" | "jpg",
  width: number,
  height: number,
  originalFileName: string
): Promise<ConvertResult> {
  const { Document, ImageRun, Packer, Paragraph } = await import("docx");
  // Fit comfortably inside US Letter printable width (~580px at 96dpi)
  const maxWidth = 580;
  const maxHeight = 760;
  const scale = Math.min(1, maxWidth / Math.max(1, width), maxHeight / Math.max(1, height));

  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            children: [
              new ImageRun({
                data: imageBytes,
                type: imageFormat,
                transformation: {
                  width: Math.max(1, Math.round(width * scale)),
                  height: Math.max(1, Math.round(height * scale)),
                },
              }),
            ],
          }),
        ],
      },
    ],
  });

  const docxBlob = await Packer.toBlob(doc);
  return {
    blob: new Blob([await docxBlob.arrayBuffer()], { type: FORMAT_MIME.docx }),
    fileName: getOutputFileName(originalFileName, "docx"),
    mimeType: FORMAT_MIME.docx,
  };
}
