import { ConverterError } from "../types";
import type { ConvertOptions } from "../types";
import { assertNotAborted } from "./pdfText";

function localAssetUrl(path: string): string {
  if (typeof window === "undefined") return path;
  return new URL(path, window.location.origin + "/").href;
}

export interface FfmpegProgressRange {
  start?: number;
  end?: number;
}

/**
 * Run an FFmpeg WebAssembly command against a Blob using locally hosted
 * core assets from /ffmpeg. All processing happens inside a browser worker.
 */
export async function runFfmpeg(
  input: Blob,
  inputExt: string,
  outputExt: string,
  buildArgs: (inputName: string, outputName: string) => string[],
  options?: ConvertOptions,
  progressRange: FfmpegProgressRange = {}
): Promise<Uint8Array> {
  if (typeof Worker === "undefined") {
    throw new ConverterError(
      "BROWSER_UNSUPPORTED",
      "Your browser does not support Web Workers required for local audio/video conversion."
    );
  }

  assertNotAborted(options?.signal);
  const start = Math.min(90, Math.max(2, progressRange.start ?? 8));
  const end = Math.max(start + 1, Math.min(100, progressRange.end ?? 94));
  const loadEnd = Math.max(start + 1, Math.round(start + (end - start) * 0.2));
  const execEnd = Math.max(loadEnd + 1, Math.round(start + (end - start) * 0.96));

  const { FFmpeg } = await import("@ffmpeg/ffmpeg");
  const ffmpeg = new FFmpeg();
  let aborted = false;
  const onAbort = () => {
    aborted = true;
    try {
      ffmpeg.terminate();
    } catch {
      // Ignore termination errors during cancellation.
    }
  };
  options?.signal?.addEventListener("abort", onAbort, { once: true });

  const logs: string[] = [];
  let lastProgress = 0;
  ffmpeg.on("log", ({ message }) => {
    if (!message) return;
    logs.push(message);
    if (logs.length > 24) logs.shift();
  });
  ffmpeg.on("progress", ({ progress }) => {
    if (!Number.isFinite(progress)) return;
    const next = Math.min(0.98, Math.max(0, progress));
    if (next < lastProgress) return;
    lastProgress = next;
    options?.onProgress?.(
      Math.max(loadEnd, Math.round(loadEnd + next * (execEnd - loadEnd))),
      "Transcoding locally"
    );
  });

  const inputName = `input.${inputExt}`;
  const outputName = `output.${outputExt}`;

  try {
    options?.onProgress?.(start, "Loading FFmpeg engine");
    assertNotAborted(options?.signal);
    try {
      await ffmpeg.load({
        coreURL: localAssetUrl("/ffmpeg/ffmpeg-core.js"),
        wasmURL: localAssetUrl("/ffmpeg/ffmpeg-core.wasm"),
      });
    } catch (cause) {
      if (options?.signal?.aborted || aborted) {
        throw new ConverterError("CANCELLED", "Conversion cancelled.");
      }
      throw new ConverterError(
        "CONVERSION_FAILED",
        "The local FFmpeg WebAssembly engine could not be loaded.",
        { cause }
      );
    }

    assertNotAborted(options?.signal);
    options?.onProgress?.(loadEnd, "Preparing media");
    await ffmpeg.writeFile(inputName, new Uint8Array(await input.arrayBuffer()));
    assertNotAborted(options?.signal);

    const args = buildArgs(inputName, outputName);
    options?.onProgress?.(loadEnd, "Transcoding locally");
    let exitCode: number;
    try {
      exitCode = await ffmpeg.exec(args, -1, { signal: options?.signal });
    } catch (cause) {
      if (options?.signal?.aborted || aborted) {
        throw new ConverterError("CANCELLED", "Conversion cancelled.");
      }
      const tail = logs
        .slice(-10)
        .join(" | ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(-600);
      throw new ConverterError(
        "CONVERSION_FAILED",
        `FFmpeg failed to convert this file${tail ? `: ${tail}` : "."}`,
        { cause }
      );
    }
    if (options?.signal?.aborted || aborted) {
      throw new ConverterError("CANCELLED", "Conversion cancelled.");
    }
    if (exitCode !== 0) {
      const tail = logs
        .slice(-10)
        .join(" | ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(-600);
      throw new ConverterError(
        "CONVERSION_FAILED",
        `FFmpeg could not convert this file${tail ? `: ${tail}` : "."}`
      );
    }

    options?.onProgress?.(execEnd, "Reading output");
    const data = await ffmpeg.readFile(outputName);
    if (!(data instanceof Uint8Array) || data.byteLength === 0) {
      throw new ConverterError(
        "CONVERSION_FAILED",
        "FFmpeg produced an empty output file."
      );
    }
    options?.onProgress?.(end, "Done");
    return new Uint8Array(data);
  } finally {
    options?.signal?.removeEventListener("abort", onAbort);
    try {
      ffmpeg.terminate();
    } catch {
      // Ignore cleanup failures.
    }
  }
}
