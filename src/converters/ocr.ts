import { ConverterError, FORMAT_MIME, getOutputFileName } from "./types";
import type { ConvertOptions, ConvertResult, SourceFormat, TargetFormat } from "./types";
import { assertNotAborted } from "./shared/pdfText";

const OCR_NOTICE =
  "Experimental OCR: Text was extracted locally with Tesseract; handwriting, small print, and complex layouts may be inaccurate.";

interface OcrWorker {
  recognize(image: Blob): Promise<{ data?: { text?: string } }>;
  terminate(): Promise<unknown>;
}

function localAssetUrl(path: string): string {
  if (typeof window === "undefined") return path;
  return new URL(path, window.location.origin + "/").href;
}

/**
 * Run local Tesseract OCR on a PNG/JPEG Blob. Assets are served from /ocr.
 * Returns the recognized plain text (may be empty if nothing was detected).
 */
export async function runOcr(
  image: Blob,
  options?: ConvertOptions,
  progressRange: { start?: number; end?: number } = {}
): Promise<string> {
  if (typeof Worker === "undefined") {
    throw new ConverterError(
      "BROWSER_UNSUPPORTED",
      "Your browser does not support Web Workers required for local OCR."
    );
  }
  assertNotAborted(options?.signal);
  const start = Math.min(92, Math.max(5, progressRange.start ?? 35));
  const end = Math.max(start + 1, Math.min(100, progressRange.end ?? 92));
  const loadingStart = Math.max(2, start - 18);

  interface TesseractFactory {
    OEM?: { LSTM_ONLY?: number };
    createWorker?: (
      langs?: string,
      oem?: number,
      options?: Record<string, unknown>
    ) => Promise<OcrWorker>;
  }
  const imported = (await import("tesseract.js")) as unknown as TesseractFactory & {
    default?: TesseractFactory;
  };
  const Tesseract: TesseractFactory = imported.default ?? imported;
  const createWorker = Tesseract.createWorker;
  if (!createWorker) {
    throw new ConverterError(
      "CONVERSION_FAILED",
      "The local OCR module could not be loaded."
    );
  }

  let worker: OcrWorker | null = null;
  const onAbort = () => {
    if (worker) {
      void worker.terminate().catch(() => {
        // Ignore termination errors during cancellation.
      });
    }
  };
  options?.signal?.addEventListener("abort", onAbort, { once: true });

  try {
    options?.onProgress?.(loadingStart, "Loading OCR engine");
    worker = await createWorker("eng", Tesseract.OEM?.LSTM_ONLY ?? 1, {
      workerPath: localAssetUrl("/ocr/worker.min.js"),
      corePath: localAssetUrl("/ocr"),
      langPath: localAssetUrl("/ocr/lang"),
      workerBlobURL: false,
      cacheMethod: "none",
      logger: (message: { status?: string; progress?: number }) => {
        if (!message || typeof message.progress !== "number") return;
        const pct = Math.max(0, Math.min(1, message.progress));
        const recognizing = message.status === "recognizing text";
        const stage = recognizing
          ? "Running OCR"
          : message.status
            ? `OCR: ${message.status.replace(/_/g, " ")}`
            : "Loading OCR engine";
        const mapped = recognizing
          ? Math.round(start + pct * (end - start))
          : Math.round(loadingStart + pct * (start - loadingStart));
        options?.onProgress?.(Math.max(loadingStart, Math.min(end, mapped)), stage);
      },
    });
    assertNotAborted(options?.signal);
    const result = await worker.recognize(image);
    assertNotAborted(options?.signal);
    const text = (result?.data?.text ?? "").replace(/\r\n/g, "\n").trim();
    return text;
  } catch (cause) {
    if (options?.signal?.aborted) {
      throw new ConverterError("CANCELLED", "Conversion cancelled.");
    }
    if (cause instanceof ConverterError) throw cause;
    throw new ConverterError(
      "CONVERSION_FAILED",
      "Local OCR failed. The image may be unreadable or the OCR engine assets could not be loaded.",
      { cause }
    );
  } finally {
    options?.signal?.removeEventListener("abort", onAbort);
    if (worker) {
      try {
        await worker.terminate();
      } catch {
        // Ignore cleanup failures.
      }
    }
  }
}

/** OCR a PNG/JPEG Blob into plain text, throwing if no text was detected. */
export async function ocrImageToText(
  image: Blob,
  options?: ConvertOptions,
  progressRange?: { start?: number; end?: number }
): Promise<string> {
  const text = await runOcr(image, options, progressRange);
  if (!text) {
    throw new ConverterError(
      "NO_TEXT_LAYER",
      "No readable text was detected in this image by OCR."
    );
  }
  return text;
}

export async function convertOcr(
  file: Blob,
  fileName: string,
  from: SourceFormat,
  to: TargetFormat,
  options?: ConvertOptions
): Promise<ConvertResult> {
  if (to !== "txt") {
    throw new ConverterError(
      "UNSUPPORTED_CONVERSION",
      `Unsupported OCR conversion: ${from.toUpperCase()} → ${to.toUpperCase()}`
    );
  }

  options?.onProgress?.(10, "Preparing image for OCR");
  const { convertImage } = await import("./images");
  const prepared = await convertImage(
    file,
    fileName,
    from,
    "png",
    {
      ...options,
      quality: "high",
      onProgress: (percent, stage) =>
        options?.onProgress?.(Math.round(percent * 0.28), stage),
    }
  );
  assertNotAborted(options?.signal);

  const text = await ocrImageToText(prepared.blob, options, { start: 32, end: 94 });
  options?.onProgress?.(100, "Done");

  const notices = [
    OCR_NOTICE,
    prepared.notice ? `Image note: ${prepared.notice}` : "",
  ].filter(Boolean);

  return {
    blob: new Blob([text], { type: FORMAT_MIME.txt }),
    fileName: getOutputFileName(fileName, "txt"),
    mimeType: FORMAT_MIME.txt,
    notice: notices.join(" "),
  };
}
