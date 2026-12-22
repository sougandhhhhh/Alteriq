import { ConverterError, FORMAT_MIME, getOutputFileName } from "../types";
import type { ConvertOptions, ConvertResult, SourceFormat, TargetFormat } from "../types";
import { embedImageInDocx, embedImageInPdf } from "./embed";
import type { ImageWorkerRequest, ImageWorkerResponse } from "./worker";

let requestCounter = 0;

function runInWorker(
  payload: Omit<ImageWorkerRequest, "id">,
  signal?: AbortSignal
): Promise<ImageWorkerResponse> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new ConverterError("CANCELLED", "Conversion cancelled."));
      return;
    }

    const worker = new Worker(new URL("./worker.ts", import.meta.url), {
      type: "module",
    });

    const id = `img-${++requestCounter}`;
    let settled = false;

    const cleanup = () => {
      signal?.removeEventListener("abort", onAbort);
      worker.terminate();
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new ConverterError("CANCELLED", "Conversion cancelled."));
    };

    signal?.addEventListener("abort", onAbort, { once: true });

    worker.onmessage = (event: MessageEvent<ImageWorkerResponse>) => {
      if (settled) return;
      settled = true;
      cleanup();
      const data = event.data;
      if (!data.ok) {
        const code = (data.errorCode as ConverterError["code"]) || "CONVERSION_FAILED";
        reject(new ConverterError(code, data.error || "Image conversion failed."));
        return;
      }
      resolve(data);
    };

    worker.onerror = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new ConverterError("CONVERSION_FAILED", err.message || "Image worker crashed."));
    };

    worker.postMessage({ ...payload, id }, [payload.buffer]);
  });
}

export async function convertImage(
  file: Blob,
  fileName: string,
  from: SourceFormat,
  to: TargetFormat,
  options?: ConvertOptions
): Promise<ConvertResult> {
  if (typeof Worker === "undefined") {
    throw new ConverterError(
      "BROWSER_UNSUPPORTED",
      "Your browser does not support Web Workers required for private image conversion."
    );
  }

  options?.onProgress?.(10, "Reading image");
  const buffer = await file.arrayBuffer();

  options?.onProgress?.(30, `Converting ${from.toUpperCase()} → ${to.toUpperCase()}`);
  const response = await runInWorker(
    {
      buffer,
      fileName,
      from,
      to,
      quality: options?.quality ?? "fast",
    },
    options?.signal
  );

  if (!response.bytes) {
    throw new ConverterError("CONVERSION_FAILED", "Image worker returned empty output.");
  }

  if (to === "pdf") {
    options?.onProgress?.(85, "Building PDF");
    const result = await embedImageInPdf(
      new Uint8Array(response.bytes),
      response.embeddedFormat ?? "png",
      fileName
    );
    options?.onProgress?.(100, "Done");
    return { ...result, notice: response.notice };
  }

  if (to === "docx") {
    options?.onProgress?.(85, "Building DOCX");
    const result = await embedImageInDocx(
      new Uint8Array(response.bytes),
      response.embeddedFormat ?? "png",
      response.width ?? 1,
      response.height ?? 1,
      fileName
    );
    options?.onProgress?.(100, "Done");
    return { ...result, notice: response.notice };
  }

  const mimeType = FORMAT_MIME[to];
  options?.onProgress?.(100, "Done");
  return {
    blob: new Blob([response.bytes], { type: mimeType }),
    fileName: getOutputFileName(fileName, to),
    mimeType,
    notice: response.notice,
  };
}
