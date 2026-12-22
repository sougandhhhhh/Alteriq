import { ConverterError, FORMAT_MIME, getOutputFileName } from "./types";
import type { ConvertOptions, ConvertResult, SourceFormat, TargetFormat } from "./types";
import { assertNotAborted } from "./shared/pdfText";
import { runFfmpeg } from "./shared/ffmpeg";

const MP3_SAMPLE_RATES = [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000];

interface PcmData {
  channels: Float32Array[];
  sampleRate: number;
  reducedChannels: boolean;
}

type AudioContextCtor = typeof AudioContext;
type OfflineAudioContextCtor = typeof OfflineAudioContext;

interface LameEncoder {
  encodeBuffer(left: Int16Array, right?: Int16Array): Int8Array;
  flush(): Int8Array;
}

interface LameGlobal {
  Mp3Encoder: new (channels: number, sampleRate: number, kbps: number) => LameEncoder;
}

let lamePromise: Promise<LameGlobal> | null = null;

function localAssetUrl(path: string): string {
  if (typeof window === "undefined") return path;
  return new URL(path, window.location.origin + "/").href;
}

/**
 * Load the concatenated browser build of lamejs from /lame. The npm source
 * build is not module-safe (its files share globals), so serve the local
 * distribution script instead of bundling it through webpack.
 */
function loadLame(): Promise<LameGlobal> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.reject(new Error("The local MP3 encoder requires a browser."));
  }
  const w = window as unknown as { lamejs?: LameGlobal };
  if (w.lamejs?.Mp3Encoder) return Promise.resolve(w.lamejs);
  if (!lamePromise) {
    lamePromise = new Promise<LameGlobal>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = localAssetUrl("/lame/lame.min.js");
      script.async = true;
      script.onload = () => {
        if (w.lamejs?.Mp3Encoder) {
          resolve(w.lamejs);
        } else {
          lamePromise = null;
          reject(new Error("The local MP3 encoder did not initialize."));
        }
      };
      script.onerror = () => {
        lamePromise = null;
        reject(new Error("The local MP3 encoder could not be loaded."));
      };
      document.head.appendChild(script);
    });
  }
  return lamePromise;
}

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function getOfflineAudioContextCtor(): OfflineAudioContextCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    OfflineAudioContext?: OfflineAudioContextCtor;
    webkitOfflineAudioContext?: OfflineAudioContextCtor;
  };
  return w.OfflineAudioContext ?? w.webkitOfflineAudioContext ?? null;
}

function copyChannel(data: Float32Array): Float32Array {
  return new Float32Array(data);
}

function extractChannels(buffer: AudioBuffer): PcmData {
  const total = buffer.numberOfChannels;
  if (total <= 1) {
    return {
      channels: [copyChannel(buffer.getChannelData(0))],
      sampleRate: buffer.sampleRate,
      reducedChannels: false,
    };
  }
  // Keep the standard stereo pair; extra surround channels are dropped.
  return {
    channels: [copyChannel(buffer.getChannelData(0)), copyChannel(buffer.getChannelData(1))],
    sampleRate: buffer.sampleRate,
    reducedChannels: total > 2,
  };
}

async function resamplePcm(pcm: PcmData, targetRate: number): Promise<PcmData> {
  if (pcm.sampleRate === targetRate) return pcm;
  const Offline = getOfflineAudioContextCtor();
  if (!Offline) {
    throw new Error("OfflineAudioContext is unavailable.");
  }
  const length = Math.max(1, Math.ceil((pcm.channels[0].length * targetRate) / pcm.sampleRate));
  const ctx = new Offline(pcm.channels.length, length, targetRate);
  const sourceBuffer = ctx.createBuffer(pcm.channels.length, pcm.channels[0].length, pcm.sampleRate);
  pcm.channels.forEach((channel, index) => {
    sourceBuffer.copyToChannel(new Float32Array(channel), index);
  });
  const source = ctx.createBufferSource();
  source.buffer = sourceBuffer;
  source.connect(ctx.destination);
  source.start();
  const rendered = await ctx.startRendering();
  const channels: Float32Array[] = [];
  for (let c = 0; c < rendered.numberOfChannels; c++) {
    channels.push(new Float32Array(rendered.getChannelData(c)));
  }
  return { channels, sampleRate: targetRate, reducedChannels: pcm.reducedChannels };
}

async function decodeAudio(file: Blob): Promise<PcmData> {
  const Ctor = getAudioContextCtor();
  if (!Ctor) throw new Error("Web Audio API is unavailable.");
  const ctx = new Ctor();
  try {
    const data = await file.arrayBuffer();
    const buffer = await ctx.decodeAudioData(data);
    return extractChannels(buffer);
  } finally {
    try {
      await ctx.close();
    } catch {
      // Some implementations disallow closing a suspended context.
    }
  }
}

function encodeWav(pcm: PcmData): Uint8Array {
  const channelCount = pcm.channels.length;
  const frames = pcm.channels[0].length;
  const bytesPerSample = 2;
  const dataSize = frames * channelCount * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeString = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channelCount, true);
  view.setUint32(24, pcm.sampleRate, true);
  view.setUint32(28, pcm.sampleRate * channelCount * bytesPerSample, true);
  view.setUint16(32, channelCount * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channelCount; c++) {
      const sample = Math.max(-1, Math.min(1, pcm.channels[c][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Uint8Array(buffer);
}

function floatToInt16(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const sample = Math.max(-1, Math.min(1, input[i]));
    out[i] = sample < 0 ? Math.round(sample * 0x8000) : Math.round(sample * 0x7fff);
  }
  return out;
}

async function encodeMp3(
  pcm: PcmData,
  kbps: number,
  options?: ConvertOptions
): Promise<Uint8Array> {
  const lame = await loadLame();
  const channelCount = pcm.channels.length;
  const left = floatToInt16(pcm.channels[0]);
  const right = channelCount === 2 ? floatToInt16(pcm.channels[1]) : null;
  const encoder = new lame.Mp3Encoder(channelCount, pcm.sampleRate, kbps);
  const parts: Uint8Array[] = [];
  const blockSize = 1152;
  const totalBlocks = Math.max(1, Math.ceil(left.length / blockSize));

  for (let offset = 0, block = 0; offset < left.length; offset += blockSize, block++) {
    if (block % 48 === 0) assertNotAborted(options?.signal);
    const leftChunk = left.subarray(offset, offset + blockSize);
    const rightChunk = right ? right.subarray(offset, offset + blockSize) : undefined;
    const encoded = rightChunk
      ? encoder.encodeBuffer(leftChunk, rightChunk)
      : encoder.encodeBuffer(leftChunk);
    if (encoded.length > 0) parts.push(new Uint8Array(encoded));
    if (block % 64 === 0) {
      options?.onProgress?.(
        Math.round(38 + (block / totalBlocks) * 52),
        "Encoding MP3"
      );
    }
  }
  const flushed = encoder.flush();
  if (flushed.length > 0) parts.push(new Uint8Array(flushed));
  assertNotAborted(options?.signal);

  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let position = 0;
  for (const part of parts) {
    out.set(part, position);
    position += part.length;
  }
  return out;
}

function fallbackArgs(from: SourceFormat, to: TargetFormat, quality: "fast" | "high") {
  return (inputName: string, outputName: string): string[] => {
    if (to === "mp3") {
      return [
        "-i",
        inputName,
        "-vn",
        "-c:a",
        "libmp3lame",
        "-b:a",
        quality === "high" ? "192k" : "128k",
        outputName,
      ];
    }
    if (to === "wav") {
      return ["-i", inputName, "-vn", "-c:a", "pcm_s16le", outputName];
    }
    throw new ConverterError(
      "UNSUPPORTED_CONVERSION",
      `Unsupported audio conversion: ${from.toUpperCase()} → ${to.toUpperCase()}`
    );
  };
}

export async function convertAudio(
  file: Blob,
  fileName: string,
  from: SourceFormat,
  to: TargetFormat,
  options?: ConvertOptions
): Promise<ConvertResult> {
  if (to !== "mp3" && to !== "wav") {
    throw new ConverterError(
      "UNSUPPORTED_CONVERSION",
      `Unsupported audio conversion: ${from.toUpperCase()} → ${to.toUpperCase()}`
    );
  }

  const mimeType = FORMAT_MIME[to];
  const outName = getOutputFileName(fileName, to);
  const quality = options?.quality ?? "fast";
  const kbps = quality === "high" ? 192 : 128;
  const signal = options?.signal;

  options?.onProgress?.(12, "Decoding audio");
  assertNotAborted(signal);

  try {
    let pcm = await decodeAudio(file);
    if (signal?.aborted) {
      throw new ConverterError("CANCELLED", "Conversion cancelled.");
    }

    options?.onProgress?.(34, "Preparing audio");
    let extraNotice = "";
    if (pcm.reducedChannels) {
      extraNotice = " Multi-channel audio was reduced to stereo.";
    }

    if (to === "mp3") {
      if (!MP3_SAMPLE_RATES.includes(pcm.sampleRate)) {
        options?.onProgress?.(36, "Resampling audio");
        pcm = await resamplePcm(pcm, 44100);
      }
      const bytes = await encodeMp3(pcm, kbps, options);
      options?.onProgress?.(100, "Done");
      return {
        blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
        fileName: outName,
        mimeType,
        notice: `Experimental: Audio was decoded and encoded to MP3 locally in your browser at ${kbps} kbps. Metadata and cover art are not preserved.${extraNotice}`,
      };
    }

    const bytes = encodeWav(pcm);
    options?.onProgress?.(100, "Done");
    return {
      blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
      fileName: outName,
      mimeType,
      notice: `Experimental: Audio was decoded to uncompressed 16-bit PCM WAV locally in your browser. Metadata and cover art are not preserved.${extraNotice}`,
    };
  } catch (cause) {
    if (signal?.aborted || (cause instanceof ConverterError && cause.code === "CANCELLED")) {
      throw new ConverterError("CANCELLED", "Conversion cancelled.");
    }
    if (cause instanceof ConverterError && cause.code === "UNSUPPORTED_CONVERSION") {
      throw cause;
    }

    // Native browser decoding can fail for codecs such as AAC/FLAC on some
    // builds. Use the local FFmpeg WebAssembly fallback instead of uploading.
    options?.onProgress?.(15, "Trying local FFmpeg fallback");
    assertNotAborted(signal);
    try {
      const bytes = await runFfmpeg(
        file,
        from,
        to,
        fallbackArgs(from, to, quality),
        options,
        { start: 15, end: 96 }
      );
      options?.onProgress?.(100, "Done");
      return {
        blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
        fileName: outName,
        mimeType,
        notice:
          "Experimental: Audio was converted locally with the FFmpeg WebAssembly fallback because this browser could not decode the source natively. Metadata and cover art are not preserved.",
      };
    } catch (fallbackError) {
      if (fallbackError instanceof ConverterError) throw fallbackError;
      throw new ConverterError(
        "CONVERSION_FAILED",
        "Audio conversion failed. The file may use an unsupported codec or be corrupted.",
        { cause: fallbackError }
      );
    }
  }
}
