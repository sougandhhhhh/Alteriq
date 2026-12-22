import type { ConversionEngine, ConversionOptions, ConversionResult } from "./types";
import { getMimeType, getOutputFileName, normalizeExt } from "./utils";

const ARCHIVABLE_SOURCES = [
  ".pdf",
  ".docx",
  ".doc",
  ".pptx",
  ".ppt",
  ".xlsx",
  ".xls",
  ".txt",
  ".md",
  ".html",
  ".csv",
  ".json",
  ".xml",
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".gif",
  ".heic",
  ".avif",
];

export class ArchiveEngine implements ConversionEngine {
  readonly id = "archive" as const;
  readonly name = "ArchiveEngine (JSZip)";

  supports(from: string, to: string): boolean {
    const f = normalizeExt(from);
    const t = normalizeExt(to);
    return t === ".zip" && ARCHIVABLE_SOURCES.includes(f);
  }

  async convert(
    input: Blob,
    fileName: string,
    _from: string,
    to: string,
    options?: ConversionOptions
  ): Promise<ConversionResult> {
    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();
    const bytes = new Uint8Array(await input.arrayBuffer());
    zip.file(fileName, bytes);

    options?.onProgress?.(40);
    const outBytes = await zip.generateAsync({
      type: "uint8array",
      compression: "DEFLATE",
      compressionOptions: { level: options?.quality === "high" ? 9 : 6 },
    });

    const mimeType = getMimeType(to);
    const arrayBuffer = outBytes.buffer.slice(outBytes.byteOffset, outBytes.byteOffset + outBytes.byteLength) as ArrayBuffer;
    return {
      blob: new Blob([arrayBuffer], { type: mimeType }),
      fileName: getOutputFileName(fileName, to),
      mimeType,
      engine: this.id,
      fidelity: "exact",
    };
  }

  async convertBatch(
    inputs: { blob: Blob; fileName: string }[],
    _from: string,
    to: string,
    options?: ConversionOptions
  ): Promise<ConversionResult> {
    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();
    for (const item of inputs) {
      zip.file(item.fileName, new Uint8Array(await item.blob.arrayBuffer()));
    }
    const outBytes = await zip.generateAsync({
      type: "uint8array",
      compression: "DEFLATE",
      compressionOptions: { level: options?.quality === "high" ? 9 : 6 },
    });
    const mimeType = getMimeType(to);
    const baseName = inputs.length === 1 ? inputs[0].fileName : "converted_files.zip";
    const arrayBuffer = outBytes.buffer.slice(outBytes.byteOffset, outBytes.byteOffset + outBytes.byteLength) as ArrayBuffer;
    return {
      blob: new Blob([arrayBuffer], { type: mimeType }),
      fileName: getOutputFileName(baseName, ".zip"),
      mimeType,
      engine: this.id,
      fidelity: "exact",
    };
  }
}
