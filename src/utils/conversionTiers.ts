import { isEngineSupported, normalizeExt } from "@/engines";

export type ConversionMode = "client" | "server";

export interface TierInfo {
  mode: ConversionMode;
  label: string;
  description: string;
  pros: string[];
  cons: string[];
}

/**
 * Single source of truth derived from `src/engines` registry.
 * Note: compressed/scanned PDF extractions (other than PDF -> ZIP) stay on server by default
 * until a full `pdfjs-dist` worker is bundled.
 */
export function getConversionMode(from: string, to: string): ConversionMode {
  const f = normalizeExt(from);
  const t = normalizeExt(to);

  if (f === ".pdf" && t !== ".zip") return "server";
  return isEngineSupported(f, t) ? "client" : "server";
}

export function getTierInfo(from: string, to: string): TierInfo {
  const mode = getConversionMode(from, to);
  if (mode === "client") {
    return {
      mode: "client",
      label: "Processing in your browser",
      description: "This conversion runs entirely in your browser. Your file never leaves your device.",
      pros: [
        "No file size limits — your device memory is the only constraint",
        "100% private — files never uploaded to any server",
        "No internet required after page load",
        "Instant start — no upload wait time",
        "Unlimited batch conversions",
      ],
      cons: [
        "Slower for very large files compared to server",
        "May use significant browser memory",
        "Some complex formatting may differ from server output",
      ],
    };
  }
  return {
    mode: "server",
    label: "Processing on server",
    description: "This conversion is processed on our secure backend servers.",
    pros: [
      "Professional-grade conversion engines (Camelot, LibreOffice, OCRmyPDF)",
      "Best quality for complex layouts and structured documents",
      "Handles large files without browser memory strain",
      "Consistent output across all devices",
    ],
    cons: [
      "Files are uploaded to server (encrypted in transit)",
      "File size limits apply (50 MB per file)",
      "Requires internet connection",
      "Rate limits may apply",
    ],
  };
}
