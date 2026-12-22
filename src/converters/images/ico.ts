import { ConverterError } from "../types";
import { decodeIcoDib } from "./bmp";

export type PngDecoder = (buffer: ArrayBuffer) => Promise<ImageData>;

interface IconEntry {
  width: number;
  height: number;
  bitCount: number;
  bytesInRes: number;
  imageOffset: number;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function hasPngSignature(bytes: Uint8Array): boolean {
  if (bytes.length < PNG_SIGNATURE.length) return false;
  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

function corrupt(fileName: string, detail: string): never {
  throw new ConverterError(
    "CORRUPTED_FILE",
    `Unable to decode ICO "${fileName}": ${detail}`
  );
}

export async function decodeIco(
  buffer: ArrayBuffer,
  fileName: string,
  decodePng: PngDecoder
): Promise<{ imageData: ImageData; notice?: string }> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  if (
    bytes.length < 6 ||
    bytes[0] !== 0 ||
    bytes[1] !== 0 ||
    bytes[2] !== 1 ||
    bytes[3] !== 0
  ) {
    corrupt(fileName, "invalid icon file header.");
  }

  const count = view.getUint16(4, true);
  if (count === 0 || bytes.length < 6 + count * 16) {
    corrupt(fileName, "truncated icon directory.");
  }

  const entries: IconEntry[] = [];
  for (let i = 0; i < count; i++) {
    const base = 6 + i * 16;
    const width = bytes[base] === 0 ? 256 : bytes[base];
    const height = bytes[base + 1] === 0 ? 256 : bytes[base + 1];
    const bitCount = view.getUint16(base + 6, true);
    const bytesInRes = view.getUint32(base + 8, true);
    const imageOffset = view.getUint32(base + 12, true);

    if (
      bytesInRes === 0 ||
      imageOffset + bytesInRes > bytes.length ||
      width === 0 ||
      height === 0
    ) {
      continue;
    }
    entries.push({ width, height, bitCount, bytesInRes, imageOffset });
  }

  if (entries.length === 0) {
    corrupt(fileName, "no readable images were found in the icon.");
  }

  entries.sort((a, b) => {
    return (
      b.width * b.height - a.width * a.height ||
      b.bitCount - a.bitCount ||
      b.bytesInRes - a.bytesInRes
    );
  });

  const best = entries[0];
  const entryBytes = bytes.subarray(
    best.imageOffset,
    best.imageOffset + best.bytesInRes
  );

  let imageData: ImageData;
  if (hasPngSignature(entryBytes)) {
    const pngBuffer = entryBytes.slice().buffer as ArrayBuffer;
    try {
      imageData = await decodePng(pngBuffer);
    } catch (cause) {
      if (cause instanceof ConverterError) throw cause;
      throw new ConverterError(
        "CORRUPTED_FILE",
        `Unable to decode the PNG image embedded in "${fileName}".`,
        { cause }
      );
    }
  } else {
    imageData = decodeIcoDib(entryBytes, best.width, best.height, fileName);
  }

  const notice =
    count > 1
      ? `This ICO contains ${count} images; converted using the largest (${best.width}×${best.height}${best.bitCount ? `, ${best.bitCount}-bit` : ""}).`
      : undefined;

  return { imageData, notice };
}
