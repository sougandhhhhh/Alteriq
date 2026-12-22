import type {
  ConverterFamily,
  ConverterFn,
  ConvertOptions,
  ConvertResult,
  SourceFormat,
  TargetFormat,
} from "./types";
import { ConverterError, normalizeFormat } from "./types";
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
 * Single source of truth for ALL 75 supported conversions.
 * No HEIC output. The UI reads exclusively from this map.
 */
const MATRIX: ReadonlyArray<{
  from: SourceFormat;
  targets: readonly TargetFormat[];
  label: string;
  category: "Document" | "Spreadsheet" | "Text" | "Image";
}> = [
  { from: "pdf", targets: ["txt", "jpg", "png", "webp", "zip"], label: "PDF", category: "Document" },
  { from: "docx", targets: ["txt", "html", "zip"], label: "DOCX", category: "Document" },
  { from: "pptx", targets: ["txt", "zip"], label: "PPTX", category: "Document" },
  { from: "xlsx", targets: ["csv", "txt", "html", "json", "xml", "docx", "zip"], label: "XLSX", category: "Spreadsheet" },
  { from: "txt", targets: ["pdf", "docx", "html", "csv", "json", "xml"], label: "TXT", category: "Text" },
  { from: "md", targets: ["pdf"], label: "MD", category: "Text" },
  { from: "html", targets: ["pdf"], label: "HTML", category: "Text" },
  { from: "jpg", targets: ["jpeg", "png", "webp", "gif", "avif", "pdf", "docx"], label: "JPG", category: "Image" },
  { from: "jpeg", targets: ["jpg", "png", "webp", "gif", "avif", "pdf", "docx"], label: "JPEG", category: "Image" },
  { from: "png", targets: ["jpg", "jpeg", "webp", "gif", "avif", "pdf", "docx"], label: "PNG", category: "Image" },
  { from: "webp", targets: ["jpg", "jpeg", "png", "gif", "avif", "pdf", "docx"], label: "WEBP", category: "Image" },
  { from: "gif", targets: ["jpg", "jpeg", "png", "webp", "avif", "pdf", "docx"], label: "GIF", category: "Image" },
  { from: "heic", targets: ["jpg", "jpeg", "png", "webp", "gif", "avif", "pdf", "docx"], label: "HEIC", category: "Image" },
  { from: "avif", targets: ["jpg", "jpeg", "png", "webp", "gif", "pdf", "docx"], label: "AVIF", category: "Image" },
];

function resolveFamily(from: SourceFormat, to: TargetFormat): ConverterFamily {
  if (to === "zip") return "archive";
  if (["jpg", "jpeg", "png", "webp", "gif", "heic", "avif"].includes(from)) return "images";
  if (from === "pdf") return "pdf";
  if (from === "xlsx") return "spreadsheets";
  if (from === "docx" || from === "pptx") return "documents";
  return "text";
}

function resolveLoader(family: ConverterFamily): () => Promise<ConverterFn> {
  switch (family) {
    case "images":
      return loadImages;
    case "archive":
      return loadArchive;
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
