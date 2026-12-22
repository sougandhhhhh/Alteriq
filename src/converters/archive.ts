import type { ConvertOptions, ConvertResult, SourceFormat, TargetFormat } from "./types";
import { FORMAT_MIME, getOutputFileName } from "./types";

/**
 * Wrap the original file inside a ZIP archive (PDF/DOCX/PPTX/XLSX -> ZIP).
 */
export async function wrapInZip(
  file: Blob,
  fileName: string,
  _from: SourceFormat,
  to: TargetFormat,
  options?: ConvertOptions
): Promise<ConvertResult> {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  options?.onProgress?.(20, "Reading file");
  const bytes = new Uint8Array(await file.arrayBuffer());
  zip.file(fileName, bytes);

  options?.onProgress?.(60, "Compressing archive");
  const outBytes = await zip.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
    compressionOptions: { level: options?.quality === "high" ? 9 : 6 },
  });

  const buf = outBytes.buffer.slice(outBytes.byteOffset, outBytes.byteOffset + outBytes.byteLength) as ArrayBuffer;
  options?.onProgress?.(100, "Done");
  return {
    blob: new Blob([buf], { type: FORMAT_MIME.zip }),
    fileName: getOutputFileName(fileName, to),
    mimeType: FORMAT_MIME.zip,
  };
}
