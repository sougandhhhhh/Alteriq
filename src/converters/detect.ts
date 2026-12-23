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

  // WAV: RIFF....WAVE
  if (ascii(header, 0, 4) === "RIFF" && ascii(header, 8, 4) === "WAVE") {
    return "wav";
  }

  // AVI: RIFF....AVI 
  if (ascii(header, 0, 4) === "RIFF" && ascii(header, 8, 4).trim() === "AVI") {
    return "avi";
  }

  // OGG container: OggS
  if (ascii(header, 0, 4) === "OggS") {
    return "ogg";
  }

  // FLAC: fLaC
  if (ascii(header, 0, 4) === "fLaC") {
    return "flac";
  }

  // MP3: ID3 tag or MPEG audio frame sync (excluding ADTS AAC)
  if (ascii(header, 0, 3) === "ID3") {
    return "mp3";
  }
  if (
    header.length >= 4 &&
    header[0] === 0xff &&
    (header[1] & 0xe0) === 0xe0 &&
    (header[1] & 0x06) !== 0x00 &&
    (header[2] & 0xf0) !== 0xf0 &&
    (header[2] & 0x0c) !== 0x0c
  ) {
    return "mp3";
  }

  // EBML container: WebM or Matroska (MKV)
  if (startsWith(header, [0x1a, 0x45, 0xdf, 0xa3])) {
    const headText = ascii(header, 0, Math.min(header.length, 64)).toLowerCase();
    if (headText.includes("webm")) return "webm";
    if (headText.includes("matroska")) return "mkv";
    const ext = fileName ? normalizeFormat(fileName.split(".").pop() || "") : "";
    return ext === "webm" ? "webm" : "mkv";
  }

  // TIFF: II*\0 (little-endian) or MM\0* (big-endian)
  if (
    startsWith(header, [0x49, 0x49, 0x2a, 0x00]) ||
    startsWith(header, [0x4d, 0x4d, 0x00, 0x2a])
  ) {
    return "tiff";
  }

  // BMP: "BM" with zero reserved fields and a plausible DIB header size
  if (ascii(header, 0, 2) === "BM" && header.length >= 18) {
    const dibSize =
      header[14] | (header[15] << 8) | (header[16] << 16) | (header[17] << 24);
    const knownDibSizes = new Set([12, 40, 52, 56, 64, 108, 124]);
    if (header[6] === 0 && header[7] === 0 && knownDibSizes.has(dibSize)) {
      return "bmp";
    }
  }

  // ICO: reserved 0, type 1, at least one image entry
  if (
    startsWith(header, [0x00, 0x00, 0x01, 0x00]) &&
    header.length >= 6 &&
    (header[4] | (header[5] << 8)) > 0
  ) {
    return "ico";
  }

  // ISO BMFF (HEIC / AVIF / MP4 / M4A / MOV): ....ftyp<brand>
  if (ascii(header, 4, 4) === "ftyp" && header.length >= 12) {
    const majorBrand = ascii(header, 8, 4).toLowerCase();
    // Check compatible brands too (bytes 16..min(len, 48))
    const brands = [majorBrand];
    for (let pos = 16; pos + 4 <= Math.min(header.length, 64); pos += 4) {
      brands.push(ascii(header, pos, 4).toLowerCase());
    }
    if (brands.some((b) => AVIF_BRANDS.has(b))) return "avif";
    if (brands.some((b) => HEIC_BRANDS.has(b))) return "heic";

    const ext = fileName ? normalizeFormat(fileName.split(".").pop() || "") : "";
    if (ext === "m4a") return "m4a";
    if (ext === "mp4") return "mp4";
    if (ext === "mov" || ext === "qt") return "mov";
    if (brands.some((b) => b === "m4a " || b === "m4b ")) return "m4a";
    if (brands.some((b) => b === "qt  ")) return "mov";
    if (brands.some((b) => ["mp41", "mp42", "isom", "iso2", "iso5", "iso6", "avc1", "dash"].includes(b))) {
      return "mp4";
    }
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
    if (ext === "tsv") return "tsv";
    if (ext === "csv") return "csv";
    if (ext === "json") return "json";
    if (ext === "yaml" || ext === "yml") return "yaml";
    if (ext === "svg") return "svg";
  }

  return "unknown";
}

export async function detectFormat(file: Blob, fileName: string): Promise<DetectedFormat> {
  const slice = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  const detected = detectFormatFromBytes(slice, fileName);

  // Distinguish OOXML / EPUB / ODT archives by peeking inside the ZIP directory
  if (detected === "zip") {
    try {
      const JSZip = (await import("jszip")).default;
      const zip = await JSZip.loadAsync(new Uint8Array(await file.arrayBuffer()));
      if (zip.files["word/document.xml"]) return "docx";
      if (zip.files["ppt/presentation.xml"]) return "pptx";
      if (zip.files["xl/workbook.xml"]) return "xlsx";
      if (zip.files["mimetype"]) {
        const mimetype = (await zip.files["mimetype"].async("text")).trim();
        if (mimetype === "application/epub+zip") return "epub";
        if (mimetype === "application/vnd.oasis.opendocument.text") return "odt";
      }
      if (zip.files["META-INF/container.xml"] && !zip.files["content.xml"]) return "epub";
      if (zip.files["content.xml"] && zip.files["META-INF/manifest.xml"]) return "odt";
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
