import { ConverterError, FORMAT_MIME, getOutputFileName } from "./types";
import type { ConvertOptions, ConvertResult, SourceFormat, TargetFormat } from "./types";
import { assertNotAborted } from "./shared/pdfText";
import { runFfmpeg } from "./shared/ffmpeg";

type VideoTarget = "mp4" | "webm" | "gif" | "mp3" | "wav";

const VIDEO_TARGETS = new Set<VideoTarget>(["mp4", "webm", "gif", "mp3", "wav"]);

function scaleFilter(maxWidth: number): string {
  return `scale='min(${maxWidth},iw)':-2`;
}

function buildVideoArgs(
  from: SourceFormat,
  to: VideoTarget,
  quality: "fast" | "high"
): (inputName: string, outputName: string) => string[] {
  const high = quality === "high";
  const maxWidth = high ? 1920 : 1280;
  return (inputName, outputName) => {
    switch (to) {
      case "mp4":
        return [
          "-i",
          inputName,
          "-c:v",
          "libx264",
          "-preset",
          high ? "veryfast" : "ultrafast",
          "-crf",
          high ? "24" : "30",
          "-pix_fmt",
          "yuv420p",
          "-vf",
          scaleFilter(maxWidth),
          "-c:a",
          "aac",
          "-b:a",
          high ? "192k" : "128k",
          "-movflags",
          "+faststart",
          outputName,
        ];
      case "webm":
        // libvpx-vp9 + audio streams crash the single-thread core (memory
        // access out of bounds), while VP8 + Vorbis is stable and plays in
        // all major browsers.
        return [
          "-i",
          inputName,
          "-c:v",
          "libvpx",
          "-b:v",
          high ? "3M" : "1M",
          "-vf",
          scaleFilter(maxWidth),
          "-c:a",
          "libvorbis",
          "-b:a",
          high ? "192k" : "128k",
          outputName,
        ];
      case "gif":
        return [
          "-i",
          inputName,
          "-filter_complex",
          "[0:v] fps=10,scale=480:-1:flags=lanczos,split [a][b];[a] palettegen [p];[b][p] paletteuse",
          "-loop",
          "0",
          outputName,
        ];
      case "mp3":
        return [
          "-i",
          inputName,
          "-vn",
          "-c:a",
          "libmp3lame",
          "-b:a",
          high ? "192k" : "128k",
          outputName,
        ];
      case "wav":
        return ["-i", inputName, "-vn", "-c:a", "pcm_s16le", outputName];
      default:
        throw new ConverterError(
          "UNSUPPORTED_CONVERSION",
          `Unsupported video conversion: ${from.toUpperCase()} → ${String(to).toUpperCase()}`
        );
    }
  };
}

function buildNotice(
  from: SourceFormat,
  to: VideoTarget,
  quality: "fast" | "high"
): string {
  const maxWidth = quality === "high" ? 1920 : 1280;
  if (to === "mp3") {
    return `Experimental: Audio was extracted from the ${from.toUpperCase()} video and encoded to MP3 locally with FFmpeg WebAssembly at ${
      quality === "high" ? "192" : "128"
    } kbps. Metadata and cover art are not preserved.`;
  }
  if (to === "wav") {
    return `Experimental: Audio was extracted from the ${from.toUpperCase()} video and decoded to 16-bit PCM WAV locally with FFmpeg WebAssembly. Multi-channel audio may be reduced to stereo.`;
  }
  if (to === "gif") {
    return `Experimental: The video was converted to an animated GIF (10 fps, max 480 px wide) locally with FFmpeg WebAssembly. GIF output is silent, palette colors are limited, and long videos may take a long time.`;
  }
  if (to === "webm") {
    return `Experimental: The video was transcoded to WebM (VP8 video + Vorbis audio${quality === "high" ? ", up to 1920 px wide" : ", up to 1280 px wide"}) locally with FFmpeg WebAssembly. Long or high-resolution videos can be slow or hit browser memory limits.`;
  }
  return `Experimental: The video was transcoded to MP4 (H.264 video + AAC audio, up to ${maxWidth} px wide) locally with FFmpeg WebAssembly. Long or high-resolution videos can be slow or hit browser memory limits.`;
}

export async function convertVideo(
  file: Blob,
  fileName: string,
  from: SourceFormat,
  to: TargetFormat,
  options?: ConvertOptions
): Promise<ConvertResult> {
  if (!VIDEO_TARGETS.has(to as VideoTarget)) {
    throw new ConverterError(
      "UNSUPPORTED_CONVERSION",
      `Unsupported video conversion: ${from.toUpperCase()} → ${to.toUpperCase()}`
    );
  }
  const target = to as VideoTarget;
  const mimeType = FORMAT_MIME[target];
  const quality = options?.quality ?? "fast";

  options?.onProgress?.(4, "Preparing video");
  assertNotAborted(options?.signal);

  let bytes: Uint8Array;
  try {
    bytes = await runFfmpeg(
      file,
      from,
      target,
      buildVideoArgs(from, target, quality),
      options,
      { start: 6, end: 95 }
    );
  } catch (err) {
    if (
      (target === "mp3" || target === "wav") &&
      err instanceof ConverterError &&
      /Output file #0 does not contain any stream/i.test(err.message)
    ) {
      throw new ConverterError(
        "CONVERSION_FAILED",
        `No audio track was found in this ${from.toUpperCase()} file, so it cannot be converted to ${target.toUpperCase()}.`
      );
    }
    throw err;
  }

  options?.onProgress?.(100, "Done");
  return {
    blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
    fileName: getOutputFileName(fileName, target),
    mimeType,
    notice: buildNotice(from, target, quality),
  };
}
