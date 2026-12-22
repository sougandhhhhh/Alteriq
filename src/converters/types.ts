export type FormatId =
  | "pdf"
  | "docx"
  | "pptx"
  | "xlsx"
  | "txt"
  | "md"
  | "html"
  | "jpg"
  | "jpeg"
  | "png"
  | "webp"
  | "gif"
  | "heic"
  | "avif"
  | "csv"
  | "json"
  | "xml"
  | "zip";

export type SourceFormat =
  | "pdf"
  | "docx"
  | "pptx"
  | "xlsx"
  | "txt"
  | "md"
  | "html"
  | "jpg"
  | "jpeg"
  | "png"
  | "webp"
  | "gif"
  | "heic"
  | "avif";

export type TargetFormat =
  | "pdf"
  | "docx"
  | "txt"
  | "html"
  | "csv"
  | "json"
  | "xml"
  | "zip"
  | "jpg"
  | "jpeg"
  | "png"
  | "webp"
  | "gif"
  | "avif";

export type ConverterFamily =
  | "images"
  | "pdf"
  | "spreadsheets"
  | "documents"
  | "text"
  | "archive";

export type ErrorCode =
  | "EMPTY_FILE"
  | "UNSUPPORTED_CONVERSION"
  | "FILE_TOO_LARGE"
  | "IMAGE_TOO_LARGE"
  | "CORRUPTED_FILE"
  | "FORMAT_MISMATCH"
  | "NO_TEXT_LAYER"
  | "CANCELLED"
  | "BROWSER_UNSUPPORTED"
  | "CONVERSION_FAILED";

export class ConverterError extends Error {
  readonly code: ErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(code: ErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "ConverterError";
    this.code = code;
    this.details = details;
  }
}

export interface ConvertOptions {
  /** Compression quality hint for lossy image formats (0..1 or preset). */
  quality?: "fast" | "high";
  /** Progress callback (0..100). */
  onProgress?: (percent: number, stage?: string) => void;
  /** AbortSignal for user cancellation. */
  signal?: AbortSignal;
}

export interface ConvertResult {
  blob: Blob;
  fileName: string;
  mimeType: string;
  /** Optional non-fatal user-facing notice (e.g. animated GIF frame 0 used). */
  notice?: string;
  /** Optional timing metadata in milliseconds. */
  durationMs?: number;
  /** True if the browser print dialog was opened instead of returning a downloadable blob. */
  openedPrintDialog?: boolean;
}

export type ConverterFn = (
  file: Blob,
  fileName: string,
  from: SourceFormat,
  to: TargetFormat,
  options?: ConvertOptions
) => Promise<ConvertResult>;

export const FORMAT_MIME: Record<FormatId, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  txt: "text/plain;charset=utf-8",
  md: "text/markdown;charset=utf-8",
  html: "text/html;charset=utf-8",
  csv: "text/csv;charset=utf-8",
  json: "application/json;charset=utf-8",
  xml: "application/xml;charset=utf-8",
  zip: "application/zip",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  avif: "image/avif",
};

export const IMAGE_SOURCE_FORMATS: readonly SourceFormat[] = [
  "jpg",
  "jpeg",
  "png",
  "webp",
  "gif",
  "heic",
  "avif",
];

export const IMAGE_TARGET_FORMATS: readonly TargetFormat[] = [
  "jpg",
  "jpeg",
  "png",
  "webp",
  "gif",
  "avif",
];

export function normalizeFormat(input: string): string {
  return input.trim().toLowerCase().replace(/^\./, "");
}

export function getOutputFileName(originalName: string, to: FormatId): string {
  const base = originalName.replace(/\.[^/.]+$/, "").trim() || "converted";
  return `${base}.${to}`;
}
