import { ConversionError } from "./errors";
import {
  BROWSER_ENCODABLE_IMAGES,
  IMAGE_FORMATS,
} from "./types";
import type {
  ConversionEngine,
  ConversionOptions,
  ConversionResult,
} from "./types";
import { getMimeType, getOutputFileName, normalizeExt } from "./utils";

async function decodeImageToCanvas(input: Blob, fileName: string): Promise<HTMLCanvasElement> {
  if (typeof document === "undefined") {
    throw new ConversionError(
      "BROWSER_UNSUPPORTED",
      "Image decoding requires a browser Canvas environment."
    );
  }

  const isHeic = fileName.toLowerCase().endsWith(".heic") || input.type === "image/heic";
  if (isHeic) {
    return decodeHeicToCanvas(await input.arrayBuffer());
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(input);
  } catch (cause) {
    throw new ConversionError("CORRUPTED_FILE", `Unable to decode image "${fileName}".`, { cause });
  }

  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new ConversionError("BROWSER_UNSUPPORTED", "Canvas 2D context is unavailable.");
  }
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return canvas;
}

async function decodeHeicToCanvas(buffer: ArrayBuffer): Promise<HTMLCanvasElement> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const libheifModule: any = await import("libheif-js/wasm-bundle");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const libheif: any = libheifModule.default || libheifModule;
  const decoder = new libheif.HeifDecoder();
  const images = decoder.decode(new Uint8Array(buffer));
  if (!images || images.length === 0) {
    throw new ConversionError("CORRUPTED_FILE", "No images found inside HEIC file.");
  }

  const image = images[0];
  const width = image.get_width();
  const height = image.get_height();
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const imageData = ctx.createImageData(width, height);

  await new Promise<void>((resolve, reject) => {
    image.display(
      { data: imageData.data as unknown as Uint8ClampedArray, width, height },
      (displayData: unknown) => {
        if (!displayData) {
          reject(new ConversionError("CORRUPTED_FILE", "HEIF decode failed."));
          return;
        }
        ctx.putImageData(imageData, 0, 0);
        resolve();
      }
    );
  });

  image.free();
  return canvas;
}

async function encodeGif(canvas: HTMLCanvasElement): Promise<Blob> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const gifModule: any = await import("gif.js");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const GIFEncoder: any = (gifModule.default || gifModule).GIFEncoder;
  const ctx = canvas.getContext("2d")!;
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const pixels = new Uint8Array(canvas.width * canvas.height * 3);
  for (let i = 0; i < canvas.width * canvas.height; i++) {
    pixels[i * 3] = imageData.data[i * 4];
    pixels[i * 3 + 1] = imageData.data[i * 4 + 1];
    pixels[i * 3 + 2] = imageData.data[i * 4 + 2];
  }

  const encoder = new GIFEncoder(canvas.width, canvas.height);
  encoder.setRepeat(-1);
  encoder.setDelay(100);
  encoder.setQuality(10);
  encoder.addFrame(pixels);
  encoder.finish();

  const { pages, cursor } = encoder.stream();
  const result = new Uint8Array(cursor);
  let offset = 0;
  for (const page of pages) {
    const len = Math.min(page.length, cursor - offset);
    if (len <= 0) break;
    result.set(page.subarray(0, len), offset);
    offset += len;
  }
  return new Blob([result], { type: "image/gif" });
}

async function encodeAvif(canvas: HTMLCanvasElement): Promise<Blob> {
  const pngBlob = await canvasToBlob(canvas, "image/png");
  const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());

  const avif = await import("avif-wasm");
  await avif.init();
  const opts = new avif.ConversionOptions(60, 80, avif.Subsampling.YUV444, false);
  const encoded = await avif.encode(pngBytes, opts, () => {});
  const out = new Uint8Array(encoded.byteLength);
  out.set(encoded);
  return new Blob([out], { type: "image/avif" });
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new ConversionError("BROWSER_UNSUPPORTED", `Failed to encode ${mime}.`))),
      mime,
      quality
    );
  });
}

async function canvasToImageBlob(canvas: HTMLCanvasElement, ext: string, quality: number): Promise<Blob> {
  switch (ext) {
    case ".jpg":
    case ".jpeg":
      return canvasToBlob(canvas, "image/jpeg", quality);
    case ".png":
      return canvasToBlob(canvas, "image/png");
    case ".webp":
      return canvasToBlob(canvas, "image/webp", quality);
    case ".gif":
      return encodeGif(canvas);
    case ".avif":
      return encodeAvif(canvas);
    default:
      throw new ConversionError(
        "BROWSER_UNSUPPORTED",
        `Browser-side encoding to ${ext.toUpperCase()} is not supported yet.`
      );
  }
}

export class ImageEngine implements ConversionEngine {
  readonly id = "image" as const;
  readonly name = "ImageEngine (Canvas/WASM)";

  supports(from: string, to: string): boolean {
    const f = normalizeExt(from);
    const t = normalizeExt(to);
    if (f === t) return false;
    const isSrcImg = (IMAGE_FORMATS as readonly string[]).includes(f);
    if (!isSrcImg) return false;
    if ((BROWSER_ENCODABLE_IMAGES as readonly string[]).includes(t)) return true;
    if (t === ".pdf" || t === ".docx") return true;
    return false;
  }

  async convert(
    input: Blob,
    fileName: string,
    from: string,
    to: string,
    options?: ConversionOptions
  ): Promise<ConversionResult> {
    const quality = options?.quality === "high" ? 0.96 : 0.9;
    const mimeType = getMimeType(to);
    const outName = getOutputFileName(fileName, to);

    const canvas = await decodeImageToCanvas(input, fileName);
    options?.onProgress?.(45);

    if ((BROWSER_ENCODABLE_IMAGES as readonly string[]).includes(to)) {
      const blob = await canvasToImageBlob(canvas, to, quality);
      return { blob, fileName: outName, mimeType, engine: this.id, fidelity: "raster" };
    }

    if (to === ".pdf") {
      const { PDFDocument } = await import("pdf-lib");
      const pngBlob = await canvasToBlob(canvas, "image/png");
      const pngBytes = await pngBlob.arrayBuffer();
      const pdfDoc = await PDFDocument.create();
      const embedded = await pdfDoc.embedPng(pngBytes);
      const page = pdfDoc.addPage([embedded.width, embedded.height]);
      page.drawImage(embedded, { x: 0, y: 0, width: embedded.width, height: embedded.height });
      const pdfBytes = await pdfDoc.save();
      return {
        blob: new Blob([new Uint8Array(pdfBytes)], { type: mimeType }),
        fileName: outName,
        mimeType,
        engine: this.id,
        fidelity: "exact",
      };
    }

    if (to === ".docx") {
      const { Document, ImageRun, Packer, Paragraph } = await import("docx");
      const pngBlob = await canvasToBlob(canvas, "image/png");
      const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
      const maxWidth = 580;
      const scale = canvas.width > maxWidth ? maxWidth / canvas.width : 1;
      const doc = new Document({
        sections: [
          {
            children: [
              new Paragraph({
                children: [
                  new ImageRun({
                    data: pngBytes,
                    type: "png",
                    transformation: {
                      width: Math.max(1, Math.round(canvas.width * scale)),
                      height: Math.max(1, Math.round(canvas.height * scale)),
                    },
                  }),
                ],
              }),
            ],
          },
        ],
      });
      const docxBlob = await Packer.toBlob(doc);
      return {
        blob: new Blob([await docxBlob.arrayBuffer()], { type: mimeType }),
        fileName: outName,
        mimeType,
        engine: this.id,
        fidelity: "structured",
      };
    }

    throw new ConversionError("UNSUPPORTED_CONVERSION", `Unsupported image conversion: ${from} -> ${to}`, { from, to });
  }
}
