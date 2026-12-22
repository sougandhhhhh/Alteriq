import { useState, useEffect, useCallback, useRef } from "react";
import { runConversion } from "@/converters/registry";
import { ConverterError } from "@/converters/types";

export type ConvertStatus = "idle" | "converting" | "done" | "error" | "cancelled";
export type ConversionQuality = "fast" | "high";

export interface UseClientConvertResult {
  convert: (file: File, fromFormat: string, toFormat: string, quality?: ConversionQuality) => Promise<void>;
  cancel: () => void;
  reset: () => void;
  status: ConvertStatus;
  error: string | null;
  notice: string | null;
  stage: string | null;
  durationMs: number | null;
  progress: number;
  downloadUrl: string | null;
  downloadName: string | null;
}

export function useClientConvert(): UseClientConvertResult {
  const [status, setStatus] = useState<ConvertStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [stage, setStage] = useState<string | null>(null);
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [progress, setProgress] = useState<number>(0);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [downloadName, setDownloadName] = useState<string | null>(null);

  const objectUrlRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const revokeUrl = useCallback(() => {
    if (objectUrlRef.current && objectUrlRef.current.startsWith("blob:")) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      revokeUrl();
    };
  }, [revokeUrl]);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    revokeUrl();
    setStatus("idle");
    setError(null);
    setNotice(null);
    setStage(null);
    setDurationMs(null);
    setProgress(0);
    setDownloadUrl(null);
    setDownloadName(null);
  }, [revokeUrl]);

  const cancel = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setStatus("cancelled");
    setStage("Cancelled");
    setProgress(0);
  }, []);

  const convert = useCallback(
    async (file: File, fromFormat: string, toFormat: string, quality: ConversionQuality = "fast") => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      revokeUrl();
      setStatus("converting");
      setError(null);
      setNotice(null);
      setStage("Starting");
      setDurationMs(null);
      setProgress(5);
      setDownloadUrl(null);
      setDownloadName(null);

      try {
        const result = await runConversion(file, file.name, fromFormat, toFormat, {
          quality,
          signal: controller.signal,
          onProgress: (pct, stg) => {
            setProgress(pct);
            if (stg) setStage(stg);
          },
        });

        if (controller.signal.aborted) {
          setStatus("cancelled");
          return;
        }

        const url = URL.createObjectURL(result.blob);
        objectUrlRef.current = url;
        setDownloadUrl(url);
        setDownloadName(result.fileName);
        setNotice(result.notice ?? null);
        setDurationMs(result.durationMs ?? null);
        setStatus("done");
        setStage("Done");
        setProgress(100);
      } catch (err) {
        if (
          controller.signal.aborted ||
          (err instanceof ConverterError && err.code === "CANCELLED")
        ) {
          setStatus("cancelled");
          setStage("Cancelled");
          setProgress(0);
          return;
        }
        setStatus("error");
        setError(err instanceof Error ? err.message : "Conversion failed.");
        setStage(null);
        setProgress(0);
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
      }
    },
    [revokeUrl]
  );

  return {
    convert,
    cancel,
    reset,
    status,
    error,
    notice,
    stage,
    durationMs,
    progress,
    downloadUrl,
    downloadName,
  };
}
