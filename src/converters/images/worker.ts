/// <reference lib="webworker" />

import { assertImageDimensionLimits } from "../limits";
import { ConverterError } from "../types";
import type { SourceFormat, TargetFormat } from "../types";
import { decodeBmp } from "./bmp";
import { decodeIco } from "./ico";
import { decodeTiff } from "./tiff";

export interface ImageWorkerRequest {
  id: string;
  buffer: ArrayBuffer;
  fileName: string;
  from: SourceFormat;
  to: TargetFormat;
  quality: "fast" | "high";
}

export interface ImageWorkerResponse {
  id: string;
  ok: boolean;
  bytes?: ArrayBuffer;
  width?: number;
  height?: number;
  embeddedFormat?: "png" | "jpg";
  notice?: string;
  error?: string;
  errorCode?: string;
}

const wasmReady = new Set<string>();
const wasmModuleCache = new Map<string, Promise<WebAssembly.Module>>();

async function loadWasmModule(path: string): Promise<WebAssembly.Module> {
  let cached = wasmModuleCache.get(path);
  if (!cached) {
    cached = (async () => {
      const res = await fetch(path);
      if (!res.ok) {
        throw new ConverterError("CONVERSION_FAILED", `Failed to load local WASM module: ${path}`);
      }
      const bytes = await res.arrayBuffer();
      return WebAssembly.compile(bytes);
    })();
    wasmModuleCache.set(path, cached);
  }
  return cached;
}

function compositeOnWhite(imageData: ImageData): ImageData {
  const src = imageData.data;
  const out = new Uint8ClampedArray(src.length);
  for (let i = 0; i < src.length; i += 4) {
    const a = src[i + 3] / 255;
    out[i] = Math.round(src[i] * a + 255 * (1 - a));
    out[i + 1] = Math.round(src[i + 1] * a + 255 * (1 - a));
    out[i + 2] = Math.round(src[i + 2] * a + 255 * (1 - a));
    out[i + 3] = 255;
  }
  return new ImageData(out, imageData.width, imageData.height);
}

async function decodeWithJpeg(buffer: ArrayBuffer): Promise<ImageData> {
  const mod = await import("@jsquash/jpeg/decode.js");
  if (!wasmReady.has("jpeg-dec")) {
    await mod.init(await loadWasmModule("/wasm/mozjpeg_dec.wasm"));
    wasmReady.add("jpeg-dec");
  }
  return mod.default(buffer);
}

async function encodeWithJpeg(imageData: ImageData, quality: "fast" | "high"): Promise<ArrayBuffer> {
  const mod = await import("@jsquash/jpeg/encode.js");
  if (!wasmReady.has("jpeg-enc")) {
    await mod.init(await loadWasmModule("/wasm/mozjpeg_enc.wasm"));
    wasmReady.add("jpeg-enc");
  }
  return mod.default(compositeOnWhite(imageData), {
    quality: quality === "high" ? 92 : 82,
  });
}

async function decodeWithPng(buffer: ArrayBuffer): Promise<ImageData> {
  const mod = await import("@jsquash/png/decode.js");
  if (!wasmReady.has("png-dec")) {
    await mod.init(await loadWasmModule("/wasm/squoosh_png_bg.wasm"));
    wasmReady.add("png-dec");
  }
  return mod.default(buffer);
}

async function encodeWithPng(imageData: ImageData): Promise<ArrayBuffer> {
  const mod = await import("@jsquash/png/encode.js");
  if (!wasmReady.has("png-enc")) {
    await mod.init(await loadWasmModule("/wasm/squoosh_png_bg.wasm"));
    wasmReady.add("png-enc");
  }
  return mod.default(imageData);
}

async function decodeWithWebp(buffer: ArrayBuffer): Promise<ImageData> {
  const mod = await import("@jsquash/webp/decode.js");
  if (!wasmReady.has("webp-dec")) {
    await mod.init(await loadWasmModule("/wasm/webp_dec.wasm"));
    wasmReady.add("webp-dec");
  }
  return mod.default(buffer);
}

async function encodeWithWebp(imageData: ImageData, quality: "fast" | "high"): Promise<ArrayBuffer> {
  const mod = await import("@jsquash/webp/encode.js");
  if (!wasmReady.has("webp-enc")) {
    await mod.init(await loadWasmModule("/wasm/webp_enc.wasm"));
    wasmReady.add("webp-enc");
  }
  return mod.default(imageData, {
    quality: quality === "high" ? 90 : 80,
  });
}

async function decodeWithAvif(buffer: ArrayBuffer): Promise<ImageData> {
  const mod = await import("@jsquash/avif/decode.js");
  if (!wasmReady.has("avif-dec")) {
    await mod.init(await loadWasmModule("/wasm/avif_dec.wasm"));
    wasmReady.add("avif-dec");
  }
  const result = await mod.default(buffer);
  if (!result) {
    throw new ConverterError("CORRUPTED_FILE", "Unable to decode AVIF image.");
  }
  return result;
}

async function encodeWithAvif(imageData: ImageData, quality: "fast" | "high"): Promise<ArrayBuffer> {
  const mod = await import("@jsquash/avif/encode.js");
  if (!wasmReady.has("avif-enc")) {
    await mod.init(await loadWasmModule("/wasm/avif_enc.wasm"));
    wasmReady.add("avif-enc");
  }
  return mod.default(imageData, {
    quality: quality === "high" ? 75 : 55,
    speed: quality === "high" ? 6 : 8,
  });
}

async function decodeGif(buffer: ArrayBuffer): Promise<{ imageData: ImageData; notice?: string }> {
  const { parseGIF, decompressFrames } = await import("gifuct-js");
  const gif = parseGIF(buffer);
  const frames = decompressFrames(gif, true);
  if (!frames || frames.length === 0) {
    throw new ConverterError("CORRUPTED_FILE", "No readable frames found inside GIF.");
  }

  const width = gif.lsd.width;
  const height = gif.lsd.height;
  const frame0 = frames[0];
  const full = new Uint8ClampedArray(width * height * 4);
  const { dims, patch } = frame0;

  for (let y = 0; y < dims.height; y++) {
    const destY = dims.top + y;
    if (destY < 0 || destY >= height) continue;
    for (let x = 0; x < dims.width; x++) {
      const destX = dims.left + x;
      if (destX < 0 || destX >= width) continue;
      const srcIdx = (y * dims.width + x) * 4;
      const dstIdx = (destY * width + destX) * 4;
      full[dstIdx] = patch[srcIdx];
      full[dstIdx + 1] = patch[srcIdx + 1];
      full[dstIdx + 2] = patch[srcIdx + 2];
      full[dstIdx + 3] = patch[srcIdx + 3];
    }
  }

  return {
    imageData: new ImageData(full, width, height),
    notice: frames.length > 1
      ? `Animated GIF (${frames.length} frames) — converted using the first frame.`
      : undefined,
  };
}

async function encodeGif(imageData: ImageData): Promise<ArrayBuffer> {
  const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
  const palette = quantize(imageData.data, 256, { format: "rgba4444" });
  const index = applyPalette(imageData.data, palette, "rgba4444");
  const gif = GIFEncoder();
  gif.writeFrame(index, imageData.width, imageData.height, { palette });
  gif.finish();
  const bytes = gif.bytes();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

async function decodeHeic(buffer: ArrayBuffer): Promise<ImageData> {
  // Lazy-loaded LGPL-3.0 decoder (license notice bundled in /licenses/heic-to-LGPL-3.0.txt)
  const { heicTo } = await import("heic-to");
  const blob = new Blob([buffer], { type: "image/heic" });
  // The default blob mode of heic-to uses DOM canvas/document APIs, which do
  // not exist inside this worker. Decode to a bitmap and rasterize with
  // OffscreenCanvas instead.
  const bitmap = (await heicTo({
    blob,
    type: "bitmap",
  })) as ImageBitmap;
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new ConverterError("CONVERSION_FAILED", "Unable to rasterize the HEIC image in this browser.");
    }
    ctx.drawImage(bitmap, 0, 0);
    return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
  } finally {
    bitmap.close?.();
  }
}

async function decodeSource(
  buffer: ArrayBuffer,
  from: SourceFormat,
  fileName: string
): Promise<{ imageData: ImageData; notice?: string }> {
  switch (from) {
    case "jpg":
    case "jpeg":
      return { imageData: await decodeWithJpeg(buffer) };
    case "png":
      return { imageData: await decodeWithPng(buffer) };
    case "webp":
      return { imageData: await decodeWithWebp(buffer) };
    case "avif":
      return { imageData: await decodeWithAvif(buffer) };
    case "gif":
      return decodeGif(buffer);
    case "heic":
      return { imageData: await decodeHeic(buffer) };
    case "bmp":
      return { imageData: decodeBmp(buffer, fileName) };
    case "ico":
      return decodeIco(buffer, fileName, decodeWithPng);
    case "tiff":
      return decodeTiff(buffer, fileName);
    case "svg":
      throw new ConverterError(
        "CONVERSION_FAILED",
        "SVG images must be rasterized on the main thread before conversion."
      );
    default:
      throw new ConverterError("UNSUPPORTED_CONVERSION", `Unsupported image source format: ${from}`);
  }
}

self.onmessage = async (event: MessageEvent<ImageWorkerRequest>) => {
  const { id, buffer, fileName, from, to, quality } = event.data;
  try {
    const { imageData, notice } = await decodeSource(buffer, from, fileName);
    assertImageDimensionLimits(imageData.width, imageData.height, fileName, from);

    let bytes: ArrayBuffer;
    let embeddedFormat: "png" | "jpg" | undefined;

    switch (to) {
      case "jpg":
      case "jpeg":
        bytes = await encodeWithJpeg(imageData, quality);
        break;
      case "png":
        bytes = await encodeWithPng(imageData);
        break;
      case "webp":
        bytes = await encodeWithWebp(imageData, quality);
        break;
      case "avif":
        bytes = await encodeWithAvif(imageData, quality);
        break;
      case "gif":
        bytes = await encodeGif(imageData);
        break;
      case "pdf":
      case "docx":
        // Always convert to PNG first so pdf-lib and docx receive a supported format
        bytes = await encodeWithPng(imageData);
        embeddedFormat = "png";
        break;
      default:
        throw new ConverterError("UNSUPPORTED_CONVERSION", `Unsupported image target format: ${to}`);
    }

    const msg: ImageWorkerResponse = {
      id,
      ok: true,
      bytes,
      width: imageData.width,
      height: imageData.height,
      embeddedFormat,
      notice,
    };
    self.postMessage(msg, [bytes]);
  } catch (err) {
    const msg: ImageWorkerResponse = {
      id,
      ok: false,
      error: err instanceof Error ? err.message : "Image conversion failed.",
      errorCode: err instanceof ConverterError ? err.code : "CONVERSION_FAILED",
    };
    self.postMessage(msg);
  }
};
