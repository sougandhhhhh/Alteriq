import type { SourceFormat } from "./types";
import { normalizeFormat } from "./types";

function startsWith(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  for (let i = 0; i < signature.length; i++) {
    if (bytes[offset + i] !== signature[i]) return false;
  }
  return true;
}

function ascii(bytes: Uint8Array, start: number, length: number): string {
  if (bytes.length < start + length) return "";
  let out = "";
  for (let i = start; i < start + length; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs", "mif1", "msf1"]);
const AVIF_BRANDS = new Set(["avif", "avis"]);

export type DetectedFormat = SourceFormat | "zip" | "unknown";

/**
 * Inspect magic bytes (file header) and optionally file extension.
 * Does NOT unpack full ZIPs synchronously; OOXML entries are checked via async helper if needed.
 */
export function detectFormatFromBytes(header: Uint8Array, fileName?: string): DetectedFormat {
  // PDF: %PDF-
  if (startsWith(header, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    return "pdf";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (startsWith(header, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return "png";
  }

  // JPEG: FF D8 FF
  if (startsWith(header, [0xff, 0xd8, 0xff])) {
    const ext = fileName ? normalizeFormat(fileName.split(".").pop() || "") : "";
    return ext === "jpeg" ? "jpeg" : "jpg";
  }

  // GIF: GIF87a or GIF89a
  const gifSig = ascii(header, 0, 6);
  if (gifSig === "GIF87a" || gifSig === "GIF89a") {
    return "gif";
  }

  // WEBP: RIFF....WEBP
  if (ascii(header, 0, 4) === "RIFF" && ascii(header, 8, 4) === "WEBP") {
    return "webp";
  }

  // ISO BMFF (HEIC / AVIF): ....ftyp<brand>
  if (ascii(header, 4, 4) === "ftyp" && header.length >= 12) {
    const majorBrand = ascii(header, 8, 4).toLowerCase();
    // Check compatible brands too (bytes 16..min(len, 48))
    const brands = [majorBrand];
    for (let pos = 16; pos + 4 <= Math.min(header.length, 64); pos += 4) {
      brands.push(ascii(header, pos, 4).toLowerCase());
    }
    if (brands.some((b) => AVIF_BRANDS.has(b))) return "avif";
    if (brands.some((b) => HEIC_BRANDS.has(b))) return "heic";
  }

  // ZIP / OOXML (DOCX / PPTX / XLSX): PK\x03\x04
  if (startsWith(header, [0x50, 0x4b, 0x03, 0x04])) {
    return "zip";
  }

  // Extension fallback for plain text formats (TXT / MD / HTML)
  if (fileName) {
    const ext = normalizeFormat(fileName.split(".").pop() || "");
    if (ext === "md" || ext === "markdown") return "md";
    if (ext === "html" || ext === "htm") return "html";
    if (ext === "txt") return "txt";
  }

  return "unknown";
}

export async function detectFormat(file: Blob, fileName: string): Promise<DetectedFormat> {
  const slice = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  const detected = detectFormatFromBytes(slice, fileName);

  // Distinguish OOXML formats by peeking inside the ZIP directory
  if (detected === "zip") {
    try {
      const JSZip = (await import("jszip")).default;
      const zip = await JSZip.loadAsync(new Uint8Array(await file.arrayBuffer()));
      if (zip.files["word/document.xml"]) return "docx";
      if (zip.files["ppt/presentation.xml"]) return "pptx";
      if (zip.files["xl/workbook.xml"]) return "xlsx";
    } catch {
      return "unknown";
    }
  }

  return detected;
}

export function isSameFormatFamily(a: DetectedFormat, b: SourceFormat): boolean {
  if (a === b) return true;
  if ((a === "jpg" || a === "jpeg") && (b === "jpg" || b === "jpeg")) return true;
  return false;
}
