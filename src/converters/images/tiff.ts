import { assertImageDimensionLimits } from "../limits";
import { ConverterError } from "../types";

type UtifModule = typeof import("utif2");

function readTagNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (Array.isArray(value) || ArrayBuffer.isView(value)) {
    const first = (value as ArrayLike<unknown>)[0];
    if (typeof first === "number") return Number.isFinite(first) ? first : null;
    if (typeof first === "string") {
      const parsed = Number(first);
      return Number.isFinite(parsed) ? parsed : null;
    }
  }
  return null;
}

async function loadUtif(): Promise<UtifModule> {
  const mod = await import("utif2");
  const withDefault = mod as UtifModule & { default?: UtifModule };
  return withDefault.default ?? withDefault;
}

export async function decodeTiff(
  buffer: ArrayBuffer,
  fileName: string
): Promise<{ imageData: ImageData; notice?: string }> {
  const UTIF = await loadUtif();

  let ifds: ReturnType<UtifModule["decode"]>;
  try {
    ifds = UTIF.decode(buffer);
  } catch (cause) {
    throw new ConverterError(
      "CORRUPTED_FILE",
      `Unable to parse TIFF "${fileName}".`,
      { cause }
    );
  }

  const imageIfds = ifds.filter((ifd) => ifd.t256 && ifd.t257);
  if (imageIfds.length === 0) {
    throw new ConverterError(
      "CORRUPTED_FILE",
      `"${fileName}" does not contain a readable TIFF image.`
    );
  }

  const ifd = imageIfds[0];
  const width = readTagNumber(ifd.t256) ?? ifd.width ?? 0;
  const height = readTagNumber(ifd.t257) ?? ifd.height ?? 0;
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    throw new ConverterError(
      "CORRUPTED_FILE",
      `"${fileName}" has invalid TIFF dimensions.`
    );
  }

  assertImageDimensionLimits(width, height, fileName, "tiff");

  try {
    UTIF.decodeImage(buffer, ifd);
  } catch (cause) {
    throw new ConverterError(
      "CORRUPTED_FILE",
      `Unable to decode TIFF pixels from "${fileName}".`,
      { cause }
    );
  }

  const decodedWidth = Number(ifd.width ?? width);
  const decodedHeight = Number(ifd.height ?? height);
  if (
    !Number.isFinite(decodedWidth) ||
    !Number.isFinite(decodedHeight) ||
    decodedWidth <= 0 ||
    decodedHeight <= 0
  ) {
    throw new ConverterError(
      "CORRUPTED_FILE",
      `"${fileName}" produced invalid TIFF dimensions.`
    );
  }

  assertImageDimensionLimits(decodedWidth, decodedHeight, fileName, "tiff");

  let rgba: Uint8Array;
  try {
    rgba = UTIF.toRGBA8(ifd);
  } catch (cause) {
    throw new ConverterError(
      "CORRUPTED_FILE",
      `Unable to convert TIFF pixels from "${fileName}" to RGBA.`,
      { cause }
    );
  }

  const expectedLength = decodedWidth * decodedHeight * 4;
  if (!rgba || rgba.length < expectedLength) {
    throw new ConverterError(
      "CORRUPTED_FILE",
      `"${fileName}" did not contain complete TIFF pixel data.`
    );
  }

  const imageData = new ImageData(decodedWidth, decodedHeight);
  imageData.data.set(rgba.subarray(0, expectedLength));

  const notice =
    imageIfds.length > 1
      ? `Multi-page TIFF (${imageIfds.length} pages) — converted using the first page.`
      : undefined;

  return { imageData, notice };
}
