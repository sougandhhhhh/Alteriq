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
  | "svg"
  | "bmp"
  | "ico"
  | "tiff"
  | "csv"
  | "tsv"
  | "yaml"
  | "json"
  | "xml"
  | "epub"
  | "odt"
  | "zip"
  | "mp3"
  | "wav"
  | "ogg"
  | "flac"
  | "m4a"
  | "mp4"
  | "webm"
  | "mov"
  | "avi"
  | "mkv";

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
  | "avif"
  | "svg"
  | "bmp"
  | "ico"
  | "tiff"
  | "csv"
  | "json"
  | "tsv"
  | "yaml"
  | "epub"
  | "odt"
  | "mp3"
  | "wav"
  | "ogg"
  | "flac"
  | "m4a"
  | "mp4"
  | "webm"
  | "mov"
  | "avi"
  | "mkv";

export type TargetFormat =
  | "pdf"
  | "docx"
  | "txt"
  | "html"
  | "csv"
  | "tsv"
  | "yaml"
  | "md"
  | "xlsx"
  | "json"
  | "xml"
  | "epub"
  | "odt"
  | "zip"
  | "jpg"
  | "jpeg"
  | "png"
  | "webp"
  | "gif"
  | "avif"
  | "mp3"
  | "wav"
  | "mp4"
  | "webm";

export type ConverterFamily =
  | "images"
  | "pdf"
  | "spreadsheets"
  | "documents"
  | "text"
  | "data"
  | "ebooks"
  | "archive"
  | "ocr"
  | "audio"
  | "video";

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
  /** Compression quality hint for lossy image/audio/video formats. */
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
  tsv: "text/tab-separated-values;charset=utf-8",
  yaml: "application/yaml;charset=utf-8",
  json: "application/json;charset=utf-8",
  xml: "application/xml;charset=utf-8",
  epub: "application/epub+zip",
  odt: "application/vnd.oasis.opendocument.text",
  zip: "application/zip",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  avif: "image/avif",
  svg: "image/svg+xml",
  bmp: "image/bmp",
  ico: "image/x-icon",
  tiff: "image/tiff",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  flac: "audio/flac",
  m4a: "audio/mp4",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  avi: "video/x-msvideo",
  mkv: "video/x-matroska",
};

export const IMAGE_SOURCE_FORMATS: readonly SourceFormat[] = [
  "jpg",
  "jpeg",
  "png",
  "webp",
  "gif",
  "heic",
  "avif",
  "svg",
  "bmp",
  "ico",
  "tiff",
];

export const IMAGE_TARGET_FORMATS: readonly TargetFormat[] = [
  "jpg",
  "jpeg",
  "png",
  "webp",
  "gif",
  "avif",
];

export const AUDIO_SOURCE_FORMATS: readonly SourceFormat[] = [
  "mp3",
  "wav",
  "ogg",
  "flac",
  "m4a",
];

export const VIDEO_SOURCE_FORMATS: readonly SourceFormat[] = [
  "mp4",
  "webm",
  "mov",
  "avi",
  "mkv",
];

export function normalizeFormat(input: string): string {
  return input.trim().toLowerCase().replace(/^\./, "");
}

export function getOutputFileName(originalName: string, to: FormatId): string {
  const base = originalName.replace(/\.[^/.]+$/, "").trim() || "converted";
  return `${base}.${to}`;
}
