import type { SourceFormat } from "./types";
import { ConverterError } from "./types";

/**
 * Provisional client-side safety limits to avoid browser tab out-of-memory crashes.
 * Phone testing is recommended before finalizing these numbers.
 */
export interface FormatLimit {
  maxBytes: number;
  maxLabel: string;
  reason: string;
  /** Optional pixel dimension limits for decoded images (prevents canvas/WASM OOM). */
  maxWidth?: number;
  maxHeight?: number;
  maxPixels?: number;
}

const MB = 1024 * 1024;

export const IMAGE_MAX_DIMENSION = 8192; // px on either side (provisional)
export const IMAGE_MAX_PIXELS = 32_000_000; // 32 MP (~128 MB RGBA buffer)
export const BATCH_CONCURRENCY = 2; // Process 1-2 files at a time to avoid OOM

export const DEFAULT_LIMIT: FormatLimit = {
  maxBytes: 50 * MB,
  maxLabel: "50 MB",
  reason: "All conversions run locally inside your browser tab memory.",
};

export const FORMAT_LIMITS: Partial<Record<SourceFormat, FormatLimit>> = {
  jpg: {
    maxBytes: 40 * MB,
    maxLabel: "40 MB",
    maxWidth: IMAGE_MAX_DIMENSION,
    maxHeight: IMAGE_MAX_DIMENSION,
    maxPixels: IMAGE_MAX_PIXELS,
    reason: "Decoded RGBA pixels take ~4 bytes per pixel in browser memory.",
  },
  jpeg: {
    maxBytes: 40 * MB,
    maxLabel: "40 MB",
    maxWidth: IMAGE_MAX_DIMENSION,
    maxHeight: IMAGE_MAX_DIMENSION,
    maxPixels: IMAGE_MAX_PIXELS,
    reason: "Decoded RGBA pixels take ~4 bytes per pixel in browser memory.",
  },
  png: {
    maxBytes: 40 * MB,
    maxLabel: "40 MB",
    maxWidth: IMAGE_MAX_DIMENSION,
    maxHeight: IMAGE_MAX_DIMENSION,
    maxPixels: IMAGE_MAX_PIXELS,
    reason: "Decoded RGBA pixels take ~4 bytes per pixel in browser memory.",
  },
  webp: {
    maxBytes: 40 * MB,
    maxLabel: "40 MB",
    maxWidth: IMAGE_MAX_DIMENSION,
    maxHeight: IMAGE_MAX_DIMENSION,
    maxPixels: IMAGE_MAX_PIXELS,
    reason: "WASM WebP codec allocates uncompressed pixel buffers in RAM.",
  },
  gif: {
    maxBytes: 30 * MB,
    maxLabel: "30 MB",
    maxWidth: IMAGE_MAX_DIMENSION,
    maxHeight: IMAGE_MAX_DIMENSION,
    maxPixels: IMAGE_MAX_PIXELS,
    reason: "Animated GIF decoding expands frames in browser memory.",
  },
  heic: {
    maxBytes: 30 * MB,
    maxLabel: "30 MB",
    maxWidth: IMAGE_MAX_DIMENSION,
    maxHeight: IMAGE_MAX_DIMENSION,
    maxPixels: IMAGE_MAX_PIXELS,
    reason: "HEIC WASM decoding is memory-intensive, especially on mobile.",
  },
  avif: {
    maxBytes: 30 * MB,
    maxLabel: "30 MB",
    maxWidth: IMAGE_MAX_DIMENSION,
    maxHeight: IMAGE_MAX_DIMENSION,
    maxPixels: IMAGE_MAX_PIXELS,
    reason: "AVIF WASM encoding/decoding uses significant RAM and CPU.",
  },
  svg: {
    maxBytes: 16 * MB,
    maxLabel: "16 MB",
    maxWidth: IMAGE_MAX_DIMENSION,
    maxHeight: IMAGE_MAX_DIMENSION,
    maxPixels: IMAGE_MAX_PIXELS,
    reason: "SVG is rasterized in browser canvas memory before conversion.",
  },
  bmp: {
    maxBytes: 40 * MB,
    maxLabel: "40 MB",
    maxWidth: IMAGE_MAX_DIMENSION,
    maxHeight: IMAGE_MAX_DIMENSION,
    maxPixels: IMAGE_MAX_PIXELS,
    reason: "BMP pixel data is decoded into RGBA buffers in browser memory.",
  },
  ico: {
    maxBytes: 20 * MB,
    maxLabel: "20 MB",
    maxWidth: IMAGE_MAX_DIMENSION,
    maxHeight: IMAGE_MAX_DIMENSION,
    maxPixels: IMAGE_MAX_PIXELS,
    reason: "ICO icon bitmaps are decoded into RGBA buffers in browser memory.",
  },
  tiff: {
    maxBytes: 50 * MB,
    maxLabel: "50 MB",
    maxWidth: IMAGE_MAX_DIMENSION,
    maxHeight: IMAGE_MAX_DIMENSION,
    maxPixels: IMAGE_MAX_PIXELS,
    reason: "TIFF compression is expanded into RGBA buffers in browser memory.",
  },
  pdf: {
    maxBytes: 50 * MB,
    maxLabel: "50 MB",
    reason: "PDF pages are rendered locally in memory without uploading.",
  },
  xlsx: {
    maxBytes: 30 * MB,
    maxLabel: "30 MB",
    reason: "Large workbooks expand into cell objects inside browser memory.",
  },
  docx: {
    maxBytes: 40 * MB,
    maxLabel: "40 MB",
    reason: "DOCX archives are unpacked and parsed in browser memory.",
  },
  pptx: {
    maxBytes: 50 * MB,
    maxLabel: "50 MB",
    reason: "PPTX archives are unpacked and parsed in browser memory.",
  },
  tsv: {
    maxBytes: 20 * MB,
    maxLabel: "20 MB",
    reason: "Tab-separated data is parsed into rows inside browser memory.",
  },
  csv: {
    maxBytes: 20 * MB,
    maxLabel: "20 MB",
    reason: "Comma-separated data is parsed into rows inside browser memory.",
  },
  json: {
    maxBytes: 20 * MB,
    maxLabel: "20 MB",
    reason: "JSON files are parsed into object trees inside browser memory.",
  },
  yaml: {
    maxBytes: 20 * MB,
    maxLabel: "20 MB",
    reason: "YAML files are parsed into object trees inside browser memory.",
  },
  epub: {
    maxBytes: 40 * MB,
    maxLabel: "40 MB",
    reason: "EPUB archives are unpacked and parsed in browser memory.",
  },
  odt: {
    maxBytes: 40 * MB,
    maxLabel: "40 MB",
    reason: "ODT archives are unpacked and parsed in browser memory.",
  },
  mp3: {
    maxBytes: 60 * MB,
    maxLabel: "60 MB",
    reason: "Audio is decoded into PCM samples inside browser memory before re-encoding.",
  },
  wav: {
    maxBytes: 80 * MB,
    maxLabel: "80 MB",
    reason: "Uncompressed WAV audio expands into PCM sample buffers in browser memory.",
  },
  ogg: {
    maxBytes: 60 * MB,
    maxLabel: "60 MB",
    reason: "Audio is decoded into PCM samples inside browser memory before re-encoding.",
  },
  flac: {
    maxBytes: 80 * MB,
    maxLabel: "80 MB",
    reason: "Lossless audio is decoded into PCM samples inside browser memory before re-encoding.",
  },
  m4a: {
    maxBytes: 60 * MB,
    maxLabel: "60 MB",
    reason: "Audio is decoded into PCM samples inside browser memory before re-encoding.",
  },
  mp4: {
    maxBytes: 80 * MB,
    maxLabel: "80 MB",
    reason: "Video is transcoded in WebAssembly inside a browser worker; large files can exhaust tab memory.",
  },
  webm: {
    maxBytes: 80 * MB,
    maxLabel: "80 MB",
    reason: "Video is transcoded in WebAssembly inside a browser worker; large files can exhaust tab memory.",
  },
  mov: {
    maxBytes: 80 * MB,
    maxLabel: "80 MB",
    reason: "Video is transcoded in WebAssembly inside a browser worker; large files can exhaust tab memory.",
  },
  avi: {
    maxBytes: 80 * MB,
    maxLabel: "80 MB",
    reason: "Video is transcoded in WebAssembly inside a browser worker; large files can exhaust tab memory.",
  },
  mkv: {
    maxBytes: 80 * MB,
    maxLabel: "80 MB",
    reason: "Video is transcoded in WebAssembly inside a browser worker; large files can exhaust tab memory.",
  },
};

export function getLimitForFormat(format: SourceFormat): FormatLimit {
  return FORMAT_LIMITS[format] ?? DEFAULT_LIMIT;
}

export function assertFileSizeLimit(file: Blob, fileName: string, format: SourceFormat): void {
  if (file.size === 0) {
    throw new ConverterError("EMPTY_FILE", `"${fileName}" is empty (0 bytes).`);
  }
  const limit = getLimitForFormat(format);
  if (file.size > limit.maxBytes) {
    const sizeMb = (file.size / MB).toFixed(1);
    throw new ConverterError(
      "FILE_TOO_LARGE",
      `"${fileName}" is ${sizeMb} MB, exceeding the ${limit.maxLabel} browser limit. ${limit.reason}`,
      { size: file.size, maxBytes: limit.maxBytes }
    );
  }
}

export function assertImageDimensionLimits(
  width: number,
  height: number,
  fileName: string,
  format: SourceFormat
): void {
  const limit = getLimitForFormat(format);
  const maxW = limit.maxWidth ?? IMAGE_MAX_DIMENSION;
  const maxH = limit.maxHeight ?? IMAGE_MAX_DIMENSION;
  const maxPx = limit.maxPixels ?? IMAGE_MAX_PIXELS;
  const pixels = width * height;

  if (width > maxW || height > maxH || pixels > maxPx) {
    const mp = (pixels / 1_000_000).toFixed(1);
    const maxMp = (maxPx / 1_000_000).toFixed(0);
    throw new ConverterError(
      "IMAGE_TOO_LARGE",
      `"${fileName}" is ${width}×${height} (${mp} MP), exceeding the browser safety limit of ${maxW}×${maxH} px / ${maxMp} MP. Please resize it first.`,
      { width, height, pixels, maxW, maxH, maxPx }
    );
  }
}
