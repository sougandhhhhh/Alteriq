import type {
  ConverterFamily,
  ConverterFn,
  ConvertOptions,
  ConvertResult,
  SourceFormat,
  TargetFormat,
} from "./types";
import {
  AUDIO_SOURCE_FORMATS,
  ConverterError,
  IMAGE_SOURCE_FORMATS,
  VIDEO_SOURCE_FORMATS,
  normalizeFormat,
} from "./types";
import { assertFileSizeLimit } from "./limits";
import { detectFormat, isSameFormatFamily } from "./detect";

export interface ConversionPairEntry {
  from: SourceFormat;
  to: TargetFormat;
  slug: string;
  family: ConverterFamily;
  load: () => Promise<ConverterFn>;
}

/** Lazy module loaders — each converter family is split into its own chunk. */
const loadImages = () => import("./images").then((m) => m.convertImage);
const loadArchive = () => import("./archive").then((m) => m.wrapInZip);
const loadPdf = () => import("./pdf").then((m) => m.convertPdf);
const loadSpreadsheets = () => import("./spreadsheets").then((m) => m.convertSpreadsheet);
const loadDocuments = () => import("./documents").then((m) => m.convertDocument);
const loadText = () => import("./text").then((m) => m.convertText);
const loadData = () => import("./data").then((m) => m.convertData);
const loadEbooks = () => import("./ebooks").then((m) => m.convertEbook);
const loadOcr = () => import("./ocr").then((m) => m.convertOcr);
const loadAudio = () => import("./audio").then((m) => m.convertAudio);
const loadVideo = () => import("./video").then((m) => m.convertVideo);
const loadPlaceholder = (family: ConverterFamily) => async () => {
  const fn: ConverterFn = async (_file, _name, from, to) => {
    throw new ConverterError(
      "UNSUPPORTED_CONVERSION",
      `The "${family}" converter (${from.toUpperCase()} → ${to.toUpperCase()}) is scheduled in the next build phase.`
    );
  };
  return fn;
};

/**
 * Single source of truth for every supported browser conversion.
 * No HEIC output. The UI reads exclusively from this map.
 */
const MATRIX: ReadonlyArray<{
  from: SourceFormat;
  targets: readonly TargetFormat[];
  label: string;
  category: "Document" | "Spreadsheet" | "Text" | "Image" | "Audio" | "Video";
}> = [
  {
    from: "pdf",
    targets: ["txt", "docx", "html", "md", "epub", "odt", "jpg", "png", "webp", "zip"],
    label: "PDF",
    category: "Document",
  },
  {
    from: "docx",
    targets: ["txt", "html", "md", "epub", "odt", "pdf", "zip"],
    label: "DOCX",
    category: "Document",
  },
  {
    from: "pptx",
    targets: ["txt", "html", "md", "docx", "pdf", "zip"],
    label: "PPTX",
    category: "Document",
  },
  {
    from: "xlsx",
    targets: ["csv", "tsv", "txt", "html", "json", "xml", "docx", "md", "pdf", "zip"],
    label: "XLSX",
    category: "Spreadsheet",
  },
  {
    from: "txt",
    targets: ["pdf", "docx", "html", "md", "csv", "json", "xml", "epub", "odt"],
    label: "TXT",
    category: "Text",
  },
  {
    from: "md",
    targets: ["pdf", "html", "txt", "docx", "epub", "odt"],
    label: "MD",
    category: "Text",
  },
  {
    from: "html",
    targets: ["pdf", "txt", "md", "docx", "epub", "odt"],
    label: "HTML",
    category: "Text",
  },
  {
    from: "tsv",
    targets: ["csv", "xlsx", "json", "xml", "html", "txt", "pdf", "docx"],
    label: "TSV",
    category: "Spreadsheet",
  },
  {
    from: "yaml",
    targets: ["json", "xml", "csv", "txt", "html", "pdf"],
    label: "YAML",
    category: "Text",
  },
  {
    from: "csv",
    targets: ["tsv", "xlsx", "json", "yaml", "xml", "html", "txt", "pdf", "docx"],
    label: "CSV",
    category: "Spreadsheet",
  },
  {
    from: "json",
    targets: ["yaml", "csv", "xml", "html", "txt", "pdf", "docx", "xlsx"],
    label: "JSON",
    category: "Text",
  },
  {
    from: "epub",
    targets: ["txt", "html", "pdf", "docx", "md", "odt"],
    label: "EPUB",
    category: "Document",
  },
  {
    from: "odt",
    targets: ["txt", "html", "docx", "pdf", "md", "epub"],
    label: "ODT",
    category: "Document",
  },
  {
    from: "jpg",
    targets: ["jpeg", "png", "webp", "gif", "avif", "pdf", "docx", "txt"],
    label: "JPG",
    category: "Image",
  },
  {
    from: "jpeg",
    targets: ["jpg", "png", "webp", "gif", "avif", "pdf", "docx", "txt"],
    label: "JPEG",
    category: "Image",
  },
  {
    from: "png",
    targets: ["jpg", "jpeg", "webp", "gif", "avif", "pdf", "docx", "txt"],
    label: "PNG",
    category: "Image",
  },
  {
    from: "webp",
    targets: ["jpg", "jpeg", "png", "gif", "avif", "pdf", "docx", "txt"],
    label: "WEBP",
    category: "Image",
  },
  {
    from: "gif",
    targets: ["jpg", "jpeg", "png", "webp", "avif", "pdf", "docx", "txt"],
    label: "GIF",
    category: "Image",
  },
  {
    from: "heic",
    targets: ["jpg", "jpeg", "png", "webp", "gif", "avif", "pdf", "docx", "txt"],
    label: "HEIC",
    category: "Image",
  },
  {
    from: "avif",
    targets: ["jpg", "jpeg", "png", "webp", "gif", "pdf", "docx", "txt"],
    label: "AVIF",
    category: "Image",
  },
  {
    from: "svg",
    targets: ["jpg", "jpeg", "png", "webp", "gif", "avif", "pdf", "docx", "txt"],
    label: "SVG",
    category: "Image",
  },
  {
    from: "bmp",
    targets: ["jpg", "jpeg", "png", "webp", "gif", "avif", "pdf", "docx", "txt"],
    label: "BMP",
    category: "Image",
  },
  {
    from: "ico",
    targets: ["jpg", "jpeg", "png", "webp", "gif", "avif", "pdf", "docx", "txt"],
    label: "ICO",
    category: "Image",
  },
  {
    from: "tiff",
    targets: ["jpg", "jpeg", "png", "webp", "gif", "avif", "pdf", "docx", "txt"],
    label: "TIFF",
    category: "Image",
  },
  {
    from: "mp3",
    targets: ["wav"],
    label: "MP3",
    category: "Audio",
  },
  {
    from: "wav",
    targets: ["mp3"],
    label: "WAV",
    category: "Audio",
  },
  {
    from: "ogg",
    targets: ["mp3", "wav"],
    label: "OGG",
    category: "Audio",
  },
  {
    from: "flac",
    targets: ["mp3", "wav"],
    label: "FLAC",
    category: "Audio",
  },
  {
    from: "m4a",
    targets: ["mp3", "wav"],
    label: "M4A",
    category: "Audio",
  },
  {
    from: "mp4",
    targets: ["webm", "gif", "mp3", "wav"],
    label: "MP4",
    category: "Video",
  },
  {
    from: "webm",
    targets: ["mp4", "gif", "mp3", "wav"],
    label: "WEBM",
    category: "Video",
  },
  {
    from: "mov",
    targets: ["mp4", "webm", "gif", "mp3", "wav"],
    label: "MOV",
    category: "Video",
  },
  {
    from: "avi",
    targets: ["mp4", "webm", "gif", "mp3", "wav"],
    label: "AVI",
    category: "Video",
  },
  {
    from: "mkv",
    targets: ["mp4", "webm", "gif", "mp3", "wav"],
    label: "MKV",
    category: "Video",
  },
];

function resolveFamily(from: SourceFormat, to: TargetFormat): ConverterFamily {
  if (to === "zip") return "archive";
  if (VIDEO_SOURCE_FORMATS.includes(from)) return "video";
  if (AUDIO_SOURCE_FORMATS.includes(from)) return "audio";
  if (IMAGE_SOURCE_FORMATS.includes(from)) {
    if (to === "txt") return "ocr";
    return "images";
  }
  if (from === "pdf") return "pdf";
  if (from === "xlsx") return "spreadsheets";
  if (from === "tsv" || from === "yaml" || from === "csv" || from === "json") return "data";
  if (from === "docx" || from === "pptx") return "documents";
  if (from === "epub" || from === "odt") return "ebooks";
  return "text";
}

function resolveLoader(family: ConverterFamily): () => Promise<ConverterFn> {
  switch (family) {
    case "images":
      return loadImages;
    case "archive":
      return loadArchive;
    case "pdf":
      return loadPdf;
    case "spreadsheets":
      return loadSpreadsheets;
    case "documents":
      return loadDocuments;
    case "text":
      return loadText;
    case "data":
      return loadData;
    case "ebooks":
      return loadEbooks;
    case "ocr":
      return loadOcr;
    case "audio":
      return loadAudio;
    case "video":
      return loadVideo;
    default:
      return loadPlaceholder(family);
  }
}

const REGISTRY_MAP = new Map<string, ConversionPairEntry>();

for (const row of MATRIX) {
  for (const to of row.targets) {
    const slug = `${row.from}-to-${to}`;
    const family = resolveFamily(row.from, to);
    REGISTRY_MAP.set(slug, {
      from: row.from,
      to,
      slug,
      family,
      load: resolveLoader(family),
    });
  }
}

export const SOURCE_FORMATS = MATRIX.map((m) => ({
  id: m.from,
  label: m.label,
  category: m.category,
  targets: m.targets,
}));

export function getSupportedTargets(from: string): readonly TargetFormat[] {
  const f = normalizeFormat(from) as SourceFormat;
  return MATRIX.find((m) => m.from === f)?.targets ?? [];
}

export function getRegistryEntry(from: string, to: string): ConversionPairEntry | null {
  const f = normalizeFormat(from);
  const t = normalizeFormat(to);
  return REGISTRY_MAP.get(`${f}-to-${t}`) ?? null;
}

export function getRegistryEntryBySlug(slug: string): ConversionPairEntry | null {
  return REGISTRY_MAP.get(slug.trim().toLowerCase()) ?? null;
}

export function isSupportedPair(from: string, to: string): boolean {
  return getRegistryEntry(from, to) !== null;
}

export function listAllPairs(): readonly ConversionPairEntry[] {
  return Array.from(REGISTRY_MAP.values());
}

export async function runConversion(
  file: Blob,
  fileName: string,
  from: string,
  to: string,
  options?: ConvertOptions
): Promise<ConvertResult> {
  const entry = getRegistryEntry(from, to);
  if (!entry) {
    throw new ConverterError(
      "UNSUPPORTED_CONVERSION",
      `Conversion from ${from.toUpperCase()} to ${to.toUpperCase()} is not supported.`
    );
  }

  if (options?.signal?.aborted) {
    throw new ConverterError("CANCELLED", "Conversion cancelled.");
  }

  assertFileSizeLimit(file, fileName, entry.from);

  // Magic-byte verification alongside extension
  const detected = await detectFormat(file, fileName);
  if (detected !== "unknown" && !isSameFormatFamily(detected, entry.from)) {
    throw new ConverterError(
      "FORMAT_MISMATCH",
      `"${fileName}" appears to be a ${detected.toUpperCase()} file, not ${entry.from.toUpperCase()}.`,
      { detected, expected: entry.from }
    );
  }

  const startedAt = performance.now();
  const converter = await entry.load();
  const result = await converter(file, fileName, entry.from, entry.to, options);
  return {
    ...result,
    durationMs: Math.round(performance.now() - startedAt),
  };
}
