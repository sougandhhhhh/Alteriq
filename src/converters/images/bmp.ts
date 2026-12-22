import { assertImageDimensionLimits } from "../limits";
import { ConverterError } from "../types";
import type { SourceFormat } from "../types";

interface ChannelMask {
  mask: number;
  shift: number;
  max: number;
}

interface DecodeDibOptions {
  ico: boolean;
  fileName: string;
  filePixelOffset?: number;
  expectedWidth?: number;
  expectedHeight?: number;
}

interface Palette {
  r: Uint8Array;
  g: Uint8Array;
  b: Uint8Array;
}

function readU16(view: DataView, offset: number): number {
  return view.getUint16(offset, true);
}

function readU32(view: DataView, offset: number): number {
  return view.getUint32(offset, true);
}

function readI32(view: DataView, offset: number): number {
  return view.getInt32(offset, true);
}

function makeChannelMask(mask: number): ChannelMask {
  const u = mask >>> 0;
  if (u === 0) return { mask: 0, shift: 0, max: 0 };
  let shift = 0;
  let m = u;
  while ((m & 1) === 0 && shift < 32) {
    m = m >>> 1;
    shift++;
  }
  return { mask: u, shift, max: m };
}

function extractChannel(pixel: number, channel: ChannelMask): number {
  if (!channel.mask || !channel.max) return 0;
  const value = (pixel >>> channel.shift) & channel.max;
  return Math.round((value * 255) / channel.max);
}

function decodeDib(
  bytes: Uint8Array,
  view: DataView,
  dibOffset: number,
  dibSize: number,
  opts: DecodeDibOptions
): ImageData {
  const { ico, fileName } = opts;
  const formatName = ico ? "ICO" : "BMP";
  const limitFormat: SourceFormat = ico ? "ico" : "bmp";

  const corrupt = (detail: string): never => {
    throw new ConverterError(
      "CORRUPTED_FILE",
      `Unable to decode ${formatName} "${fileName}": ${detail}`
    );
  };

  if (dibSize < 12 || dibOffset + dibSize > bytes.length) {
    corrupt("invalid DIB header.");
  }

  let width = 0;
  let height = 0;
  let bpp = 0;
  let compression = 0;
  let colorsUsed = 0;
  let topDown = false;
  let paletteOffset = dibOffset + dibSize;
  let paletteEntrySize = 4;

  if (dibSize === 12) {
    width = readU16(view, dibOffset + 4);
    height = readU16(view, dibOffset + 6);
    bpp = readU16(view, dibOffset + 10);
    paletteEntrySize = 3;
  } else if (dibSize >= 40) {
    width = readI32(view, dibOffset + 4);
    const heightRaw = readI32(view, dibOffset + 8);
    bpp = readU16(view, dibOffset + 14);
    compression = readU32(view, dibOffset + 16);
    colorsUsed = readU32(view, dibOffset + 32);

    if (ico) {
      topDown = heightRaw < 0;
      const absHeight = Math.abs(heightRaw);
      const expectedHeight = opts.expectedHeight ?? Math.floor(absHeight / 2);
      if (absHeight < expectedHeight || expectedHeight <= 0) {
        corrupt("invalid icon dimensions.");
      }
      height = expectedHeight;
      if (opts.expectedWidth !== undefined && width !== opts.expectedWidth) {
        corrupt("icon directory dimensions do not match bitmap data.");
      }
    } else {
      if (heightRaw === 0) corrupt("invalid image height.");
      topDown = heightRaw < 0;
      height = Math.abs(heightRaw);
    }
  } else {
    corrupt(`unsupported DIB header size (${dibSize}).`);
  }

  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    corrupt("invalid image dimensions.");
  }
  if (![1, 4, 8, 16, 24, 32].includes(bpp)) {
    corrupt(`unsupported bit depth (${bpp}).`);
  }
  if (compression !== 0 && compression !== 3 && compression !== 6) {
    throw new ConverterError(
      "UNSUPPORTED_CONVERSION",
      `Compressed ${formatName} files (RLE, JPEG, or embedded PNG) are not supported in "${fileName}". Only uncompressed and bitfield bitmaps can be converted.`
    );
  }

  let rMask = 0;
  let gMask = 0;
  let bMask = 0;
  let aMask = 0;
  let hasExplicitMasks = false;

  if (bpp === 16) {
    rMask = 0x7c00;
    gMask = 0x03e0;
    bMask = 0x001f;
  } else if (bpp === 32) {
    rMask = 0x00ff0000;
    gMask = 0x0000ff00;
    bMask = 0x000000ff;
  }

  if (compression === 3 || compression === 6) {
    hasExplicitMasks = true;
    let maskCursor = dibOffset + dibSize;
    if (dibSize >= 52) {
      rMask = readU32(view, dibOffset + 40);
      gMask = readU32(view, dibOffset + 44);
      bMask = readU32(view, dibOffset + 48);
      if (dibSize >= 56) {
        aMask = readU32(view, dibOffset + 52);
      } else if (compression === 6) {
        if (maskCursor + 4 > bytes.length) corrupt("missing alpha bitmask.");
        aMask = readU32(view, maskCursor);
        maskCursor += 4;
        paletteOffset = maskCursor;
      }
    } else {
      if (maskCursor + 12 > bytes.length) corrupt("missing color bitmasks.");
      rMask = readU32(view, maskCursor);
      gMask = readU32(view, maskCursor + 4);
      bMask = readU32(view, maskCursor + 8);
      maskCursor += 12;
      if (compression === 6) {
        if (maskCursor + 4 > bytes.length) corrupt("missing alpha bitmask.");
        aMask = readU32(view, maskCursor);
        maskCursor += 4;
      }
      paletteOffset = maskCursor;
    }
  }

  let palette: Palette | null = null;
  let paletteCount = 0;
  let paletteBytes = 0;

  if (bpp <= 8) {
    const maxColors = 1 << bpp;
    paletteCount =
      colorsUsed > 0 ? Math.min(colorsUsed, maxColors) : maxColors;
    if (paletteCount <= 0) paletteCount = maxColors;
    paletteBytes = paletteCount * paletteEntrySize;
    if (paletteOffset + paletteBytes > bytes.length) {
      corrupt("truncated color palette.");
    }
    const r = new Uint8Array(paletteCount);
    const g = new Uint8Array(paletteCount);
    const b = new Uint8Array(paletteCount);
    for (let i = 0; i < paletteCount; i++) {
      const p = paletteOffset + i * paletteEntrySize;
      b[i] = bytes[p];
      g[i] = bytes[p + 1];
      r[i] = bytes[p + 2];
    }
    palette = { r, g, b };
  }

  let pixelOffset: number;
  if (ico) {
    pixelOffset = paletteOffset + paletteBytes;
  } else {
    pixelOffset = opts.filePixelOffset ?? 0;
    if (!Number.isFinite(pixelOffset) || pixelOffset >= bytes.length) {
      corrupt("invalid pixel data offset.");
    }
  }

  const rowStride = Math.floor((width * bpp + 31) / 32) * 4;
  const pixelBytes = rowStride * height;
  if (
    !Number.isFinite(pixelBytes) ||
    pixelBytes <= 0 ||
    pixelOffset + pixelBytes > bytes.length
  ) {
    corrupt("truncated pixel data.");
  }

  assertImageDimensionLimits(width, height, fileName, limitFormat);

  const masks = {
    r: makeChannelMask(rMask),
    g: makeChannelMask(gMask),
    b: makeChannelMask(bMask),
    a: makeChannelMask(aMask),
  };
  const useRaw32Alpha = bpp === 32 && !hasExplicitMasks;
  const useMaskAlpha = aMask !== 0;
  let anyRawAlpha = false;

  const rgba = new Uint8ClampedArray(width * height * 4);

  for (let y = 0; y < height; y++) {
    const sourceRow = topDown ? y : height - 1 - y;
    const rowStart = pixelOffset + sourceRow * rowStride;
    const outputRow = y * width * 4;

    for (let x = 0; x < width; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 255;

      if (bpp === 24) {
        const p = rowStart + x * 3;
        b = bytes[p];
        g = bytes[p + 1];
        r = bytes[p + 2];
      } else if (bpp === 32) {
        const p = rowStart + x * 4;
        if (hasExplicitMasks) {
          const px = view.getUint32(p, true);
          r = extractChannel(px, masks.r);
          g = extractChannel(px, masks.g);
          b = extractChannel(px, masks.b);
          a = useMaskAlpha ? extractChannel(px, masks.a) : 255;
        } else {
          b = bytes[p];
          g = bytes[p + 1];
          r = bytes[p + 2];
          const rawAlpha = bytes[p + 3];
          if (rawAlpha !== 0) anyRawAlpha = true;
          a = rawAlpha;
        }
      } else if (bpp === 16) {
        const p = rowStart + x * 2;
        const px = view.getUint16(p, true);
        r = extractChannel(px, masks.r);
        g = extractChannel(px, masks.g);
        b = extractChannel(px, masks.b);
        a = useMaskAlpha ? extractChannel(px, masks.a) : 255;
      } else {
        const bitPosition = x * bpp;
        const byteIndex = rowStart + (bitPosition >> 3);
        const bitOffset = bitPosition & 7;
        const shift = 8 - bpp - bitOffset;
        const index =
          (bytes[byteIndex] >> shift) & ((1 << bpp) - 1);
        const colorIndex = palette && index < paletteCount ? index : 0;
        r = palette ? palette.r[colorIndex] : 0;
        g = palette ? palette.g[colorIndex] : 0;
        b = palette ? palette.b[colorIndex] : 0;
      }

      const out = outputRow + x * 4;
      rgba[out] = r;
      rgba[out + 1] = g;
      rgba[out + 2] = b;
      rgba[out + 3] = a;
    }
  }

  if (useRaw32Alpha && !anyRawAlpha) {
    for (let i = 3; i < rgba.length; i += 4) {
      rgba[i] = 255;
    }
  }

  if (
    ico &&
    !useMaskAlpha &&
    !(useRaw32Alpha && anyRawAlpha)
  ) {
    const andOffset = pixelOffset + pixelBytes;
    const andStride = ((width + 31) >> 5) * 4;
    if (andOffset + andStride * height <= bytes.length) {
      for (let y = 0; y < height; y++) {
        const sourceRow = topDown ? y : height - 1 - y;
        const maskRowStart = andOffset + sourceRow * andStride;
        const outputRow = y * width * 4;
        for (let x = 0; x < width; x++) {
          const bit =
            (bytes[maskRowStart + (x >> 3)] >> (7 - (x & 7))) & 1;
          if (bit) {
            rgba[outputRow + x * 4 + 3] = 0;
          }
        }
      }
    }
  }

  return new ImageData(rgba, width, height);
}

export function decodeBmp(buffer: ArrayBuffer, fileName: string): ImageData {
  const bytes = new Uint8Array(buffer);
  if (
    bytes.length < 26 ||
    bytes[0] !== 0x42 ||
    bytes[1] !== 0x4d
  ) {
    throw new ConverterError(
      "CORRUPTED_FILE",
      `Unable to decode BMP "${fileName}": invalid file signature.`
    );
  }
  const view = new DataView(buffer);
  const pixelOffset = readU32(view, 10);
  const dibSize = readU32(view, 14);
  return decodeDib(bytes, view, 14, dibSize, {
    ico: false,
    fileName,
    filePixelOffset: pixelOffset,
  });
}

export function decodeIcoDib(
  entryBytes: Uint8Array,
  expectedWidth: number,
  expectedHeight: number,
  fileName: string
): ImageData {
  if (entryBytes.length < 40) {
    throw new ConverterError(
      "CORRUPTED_FILE",
      `Unable to decode ICO "${fileName}": truncated bitmap entry.`
    );
  }
  const view = new DataView(
    entryBytes.buffer,
    entryBytes.byteOffset,
    entryBytes.byteLength
  );
  const dibSize = readU32(view, 0);
  return decodeDib(entryBytes, view, 0, dibSize, {
    ico: true,
    fileName,
    expectedWidth,
    expectedHeight,
  });
}
