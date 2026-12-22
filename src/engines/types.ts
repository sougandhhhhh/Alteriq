export type EngineId =
  | "image"
  | "pdf"
  | "office"
  | "spreadsheet"
  | "text"
  | "data"
  | "archive";

export type FidelityLevel = "exact" | "structured" | "text-only" | "raster";

export interface ConversionOptions {
  /** Compression/quality hint (0..1 for lossy images, or fast/high) */
  quality?: "fast" | "high";
  /** Optional progress callback (0..100) */
  onProgress?: (percent: number) => void;
  /** Optional AbortSignal for cancellation */
  signal?: AbortSignal;
}

export interface ConversionResult {
  blob: Blob;
  fileName: string;
  mimeType: string;
  engine: EngineId;
  fidelity: FidelityLevel;
}

export interface ConversionEngine {
  readonly id: EngineId;
  readonly name: string;
  /** Return true if this engine can convert `from` -> `to` in the browser */
  supports(from: string, to: string): boolean;
  /** Convert a single file/blob into the target format */
  convert(
    input: Blob,
    fileName: string,
    from: string,
    to: string,
    options?: ConversionOptions
  ): Promise<ConversionResult>;
  /** Optional batch conversion helper */
  convertBatch?(
    inputs: { blob: Blob; fileName: string }[],
    from: string,
    to: string,
    options?: ConversionOptions
  ): Promise<ConversionResult>;
}

export const FORMAT_MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".heic": "image/heic",
  ".avif": "image/avif",
  ".pdf": "application/pdf",
  ".txt": "text/plain;charset=utf-8",
  ".md": "text/markdown;charset=utf-8",
  ".html": "text/html;charset=utf-8",
  ".csv": "text/csv;charset=utf-8",
  ".json": "application/json;charset=utf-8",
  ".xml": "application/xml;charset=utf-8",
  ".zip": "application/zip",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export const IMAGE_FORMATS = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic", ".avif"] as const;
export const BROWSER_ENCODABLE_IMAGES = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"] as const;
export const DATA_FORMATS = [".csv", ".json", ".xml", ".html", ".txt"] as const;
