"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDropzone } from "react-dropzone";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  UploadCloud,
  FileText,
  X,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Download,
  Monitor,
  Info,
  StopCircle,
  Archive,
  ChevronDown,
} from "lucide-react";
import JSZip from "jszip";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { getRegistryEntryBySlug, getSupportedTargets } from "@/converters/registry";
import { FORMAT_MIME } from "@/converters/types";
import type { SourceFormat, TargetFormat } from "@/converters/types";
import { BATCH_CONCURRENCY, getLimitForFormat } from "@/converters/limits";
import { useClientConvert } from "@/hooks/useClientConvert";
import type { ConversionQuality, ConvertStatus } from "@/hooks/useClientConvert";
import { triggerSupportAfterDownload } from "@/components/SupportModal";

interface QueueItem {
  id: string;
  file: File;
  status: ConvertStatus;
  downloadUrl: string | null;
  downloadName: string | null;
}

function buildAcceptMap(from: SourceFormat): Record<string, string[]> {
  const mime = FORMAT_MIME[from].split(";")[0];
  const exts = [`.${from}`];
  if (from === "jpg") exts.push(".jpeg");
  if (from === "jpeg") exts.push(".jpg");
  if (from === "md") exts.push(".markdown");
  if (from === "html") exts.push(".htm");
  if (from === "yaml") exts.push(".yml");
  if (from === "tiff") exts.push(".tif");
  return { [mime]: exts };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function FileRow({
  item,
  from,
  to,
  quality,
  shouldStart,
  onStartAck,
  onRemove,
  onStateChange,
}: {
  item: QueueItem;
  from: SourceFormat;
  to: TargetFormat;
  quality: ConversionQuality;
  shouldStart: boolean;
  onStartAck: (id: string) => void;
  onRemove: (id: string) => void;
  onStateChange: (
    id: string,
    status: ConvertStatus,
    downloadUrl: string | null,
    downloadName: string | null
  ) => void;
}) {
  const {
    convert,
    cancel,
    status,
    error,
    notice,
    stage,
    durationMs,
    progress,
    downloadUrl,
    downloadName,
  } = useClientConvert();

  useEffect(() => {
    if (shouldStart && status === "idle") {
      onStartAck(item.id);
      convert(item.file, from, to, quality);
    }
  }, [shouldStart, status, onStartAck, item.id, item.file, from, to, quality, convert]);

  useEffect(() => {
    onStateChange(item.id, status, downloadUrl, downloadName);
  }, [item.id, status, downloadUrl, downloadName, onStateChange]);

  const isBusy = status === "converting";

  return (
    <div className="p-4 sm:p-5 rounded-2xl border border-border/50 bg-card/70 backdrop-blur-sm flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="shrink-0 w-10 h-10 rounded-xl border border-primary/25 bg-primary/10 flex items-center justify-center">
            <FileText size={18} className="text-primary" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground truncate">{item.file.name}</p>
            <p className="text-xs text-muted-foreground">
              {formatBytes(item.file.size)}
              {durationMs !== null && status === "done" && (
                <span> &bull; {durationMs >= 1000 ? `${(durationMs / 1000).toFixed(2)}s` : `${durationMs}ms`}</span>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {status === "idle" && (
            <button
              onClick={() => convert(item.file, from, to, quality)}
              className="glass-button glass-button-primary px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer touch-target"
            >
              Convert
            </button>
          )}
          {isBusy && (
            <button
              onClick={cancel}
              className="glass-button inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-foreground cursor-pointer touch-target"
              aria-label="Cancel conversion"
            >
              <StopCircle size={14} /> Cancel
            </button>
          )}
          {status === "done" && downloadUrl && downloadName && (
            <a
              href={downloadUrl}
              download={downloadName}
              onClick={triggerSupportAfterDownload}
              className="glass-button glass-button-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold touch-target"
            >
              <Download size={14} /> Download
            </a>
          )}
          {(status === "error" || status === "cancelled") && (
            <button
              onClick={() => convert(item.file, from, to, quality)}
              className="glass-button inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-foreground cursor-pointer touch-target"
            >
              <RefreshCw size={13} /> Retry
            </button>
          )}
          <button
            onClick={() => {
              if (isBusy) cancel();
              onRemove(item.id);
            }}
            className="glass-button p-2 rounded-xl text-muted-foreground hover:text-foreground cursor-pointer touch-target"
            aria-label="Remove file"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {isBusy && (
        <div className="space-y-1.5">
          <div className="h-2 w-full rounded-full bg-secondary overflow-hidden">
            <div
              className="h-full bg-primary transition-all duration-200"
              style={{ width: `${Math.max(5, progress)}%` }}
            />
          </div>
          <p className="text-[11px] text-muted-foreground">
            {stage || "Converting"} ({progress}%)
          </p>
        </div>
      )}

      {status === "done" && (
        <div className="flex items-start gap-2 text-xs text-green-700 dark:text-green-400">
          <CheckCircle2 size={14} className="shrink-0 mt-0.5" />
          <span>Ready: {downloadName}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-900 dark:text-amber-300">
          <Info size={14} className="shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {status === "error" && error && (
        <div className="flex items-start gap-2 p-2.5 rounded-xl bg-destructive/10 border border-destructive/25 text-xs text-destructive">
          <AlertCircle size={14} className="shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {status === "cancelled" && (
        <p className="text-xs text-muted-foreground">Cancelled by user.</p>
      )}
    </div>
  );
}

export default function ConvertPage() {
  const params = useParams();
  const slug = String(params?.format || "").toLowerCase();
  const entry = getRegistryEntryBySlug(slug);

  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [quality, setQuality] = useState<ConversionQuality>("fast");
  const [batchRunning, setBatchRunning] = useState(false);
  const [startedIds, setStartedIds] = useState<Set<string>>(new Set());
  const [zipping, setZipping] = useState(false);
  const [showOtherConversions, setShowOtherConversions] = useState(false);
  const idRef = useRef(0);

  const acceptMap = useMemo(() => (entry ? buildAcceptMap(entry.from) : undefined), [entry]);
  const limit = entry ? getLimitForFormat(entry.from) : null;
  const siblingTargets = entry ? getSupportedTargets(entry.from) : [];

  const onDrop = useCallback((accepted: File[]) => {
    const newItems: QueueItem[] = accepted.map((file) => ({
      id: `f-${++idRef.current}-${Date.now()}`,
      file,
      status: "idle",
      downloadUrl: null,
      downloadName: null,
    }));
    setQueue((prev) => [...prev, ...newItems]);
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: acceptMap,
    multiple: true,
    disabled: !entry,
  });

  const handleStateChange = useCallback(
    (
      id: string,
      status: ConvertStatus,
      downloadUrl: string | null,
      downloadName: string | null
    ) => {
      setQueue((prev) =>
        prev.map((item) =>
          item.id === id &&
          (item.status !== status ||
            item.downloadUrl !== downloadUrl ||
            item.downloadName !== downloadName)
            ? { ...item, status, downloadUrl, downloadName }
            : item
        )
      );
    },
    []
  );

  const handleStartAck = useCallback((id: string) => {
    setStartedIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  // Process batch queue with concurrency = 2 (prevents mobile/tab OOM)
  const activeToStart = useMemo(() => {
    if (!batchRunning) return new Set<string>();
    const convertingCount = queue.filter(
      (i) =>
        i.status === "converting" || (i.status === "idle" && startedIds.has(i.id))
    ).length;
    const slots = Math.max(0, BATCH_CONCURRENCY - convertingCount);
    const nextIds = queue
      .filter((i) => i.status === "idle" && !startedIds.has(i.id))
      .slice(0, slots)
      .map((i) => i.id);
    return new Set(nextIds);
  }, [batchRunning, queue, startedIds]);

  useEffect(() => {
    if (!batchRunning) return;
    const hasPending = queue.some((i) => i.status === "idle" || i.status === "converting");
    if (hasPending) return;
    const timer = window.setTimeout(() => setBatchRunning(false), 0);
    return () => window.clearTimeout(timer);
  }, [batchRunning, queue]);

  const handleRemove = useCallback((id: string) => {
    setQueue((prev) => prev.filter((item) => item.id !== id));
    setStartedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const doneItems = queue.filter((i) => i.status === "done" && i.downloadUrl && i.downloadName);
  const idleCount = queue.filter((i) => i.status === "idle").length;

  const handleDownloadAll = async () => {
    if (doneItems.length === 0) return;
    if (doneItems.length === 1) {
      const a = document.createElement("a");
      a.href = doneItems[0].downloadUrl!;
      a.download = doneItems[0].downloadName!;
      a.click();
      triggerSupportAfterDownload();
      return;
    }
    setZipping(true);
    try {
      const zip = new JSZip();
      for (const item of doneItems) {
        const res = await fetch(item.downloadUrl!);
        const blob = await res.blob();
        zip.file(item.downloadName!, blob);
      }
      const out = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(out);
      const a = document.createElement("a");
      a.href = url;
      a.download = `alteriq-${entry?.from}-to-${entry?.to}.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      triggerSupportAfterDownload();
    } finally {
      setZipping(false);
    }
  };

  if (!entry) {
    return (
      <div className="flex flex-col min-h-screen text-foreground">
        <Navbar />
        <main className="flex-1 flex flex-col items-center justify-center px-4 py-24 text-center">
          <AlertCircle size={36} className="text-primary mb-4" />
          <h1 className="text-2xl sm:text-3xl font-extrabold mb-2">Unsupported Conversion</h1>
          <p className="text-sm text-muted-foreground max-w-md mb-6">
            This conversion pair is not supported in browser-only mode. Please pick one of the available conversions from the home page.
          </p>
          <Link
            href="/"
            className="glass-button glass-button-primary inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold"
          >
            <ArrowLeft size={15} /> Back to Formats
          </Link>
        </main>
        <Footer />
      </div>
    );
  }

  const showQualityToggle = [
    "jpg",
    "jpeg",
    "webp",
    "avif",
    "mp3",
    "mp4",
    "webm",
  ].includes(entry.to);

  return (
    <div className="flex flex-col min-h-screen text-foreground">
      <Navbar />

      <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground mb-6 transition-colors"
        >
          <ArrowLeft size={14} /> All Formats
        </Link>

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <div className="glass-button no-glow inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-[11px] font-semibold tracking-wide text-foreground/85 mb-3">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400 shrink-0" aria-hidden="true" />
              <Monitor size={12} className="text-foreground/70 shrink-0" />
              <span>100% In-Browser &bull; Files never leave your device</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
              {entry.from.toUpperCase()} <span className="gradient-brand-text">→</span>{" "}
              {entry.to.toUpperCase()}
            </h1>
          </div>

          {showQualityToggle && (
            <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-border/60 bg-card self-start">
              {(["fast", "high"] as const).map((q) => (
                <button
                  key={q}
                  onClick={() => setQuality(q)}
                  className={`glass-button px-3 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer transition-colors ${
                    quality === q
                      ? "glass-button-primary"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {q === "fast" ? "Balanced" : "High Quality"}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Dropzone */}
        <div
          {...getRootProps()}
          className={`rounded-3xl border-2 border-dashed p-8 sm:p-12 text-center cursor-pointer transition-all mb-6 ${
            isDragActive
              ? "border-primary bg-primary/10"
              : "border-border/70 bg-card/50 hover:border-primary/60 hover:bg-card/80"
          }`}
        >
          <input {...getInputProps()} />
          <div className="mx-auto w-14 h-14 rounded-2xl border border-primary/30 bg-primary/10 flex items-center justify-center mb-4">
            <UploadCloud size={24} className="text-primary" />
          </div>
          <p className="text-base sm:text-lg font-bold text-foreground mb-1">
            {isDragActive
              ? `Drop ${entry.from.toUpperCase()} files here`
              : `Drag & drop ${entry.from.toUpperCase()} files, or tap to browse`}
          </p>
          <p className="text-xs text-muted-foreground">
            Batch supported ({BATCH_CONCURRENCY} at a time to protect browser memory)
          </p>
        </div>

        {/* Limits Explanation */}
        {limit && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-2xl border border-border/40 bg-secondary/20 text-xs text-muted-foreground mb-6">
            <Info size={14} className="shrink-0 mt-0.5 text-primary" />
            <div>
              <strong className="text-foreground">Limits:</strong> Max{" "}
              <strong className="text-foreground">{limit.maxLabel}</strong> per file
              {limit.maxWidth && limit.maxPixels && (
                <>
                  {" "}
                  and{" "}
                  <strong className="text-foreground">
                    {limit.maxWidth}&times;{limit.maxHeight} px ({Math.round(limit.maxPixels / 1_000_000)} MP)
                  </strong>
                </>
              )}
              . {limit.reason}
              {entry.from === "heic" && (
                <>
                  {" "}
                  HEIC decoding uses{" "}
                  <a
                    href="/licenses/heic-to-LGPL-3.0.txt"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline text-foreground"
                  >
                    heic-to (LGPL-3.0)
                  </a>
                  .
                </>
              )}
            </div>
          </div>
        )}

        {/* Batch Actions */}
        {queue.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <p className="text-xs font-semibold text-muted-foreground">
              {queue.length} {queue.length === 1 ? "file" : "files"} &bull; {doneItems.length} completed
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {idleCount > 0 && (
                <button
                  onClick={() => setBatchRunning(true)}
                  disabled={batchRunning}
                  className="glass-button glass-button-primary px-4 py-2 rounded-xl text-xs font-bold disabled:opacity-50 cursor-pointer touch-target"
                >
                  {batchRunning ? "Converting batch..." : `Convert All (${idleCount})`}
                </button>
              )}
              {doneItems.length > 0 && (
                <button
                  onClick={handleDownloadAll}
                  disabled={zipping}
                  className="glass-button inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-[var(--link)] text-xs font-bold cursor-pointer touch-target"
                >
                  <Archive size={14} />{" "}
                  {zipping
                    ? "Zipping..."
                    : doneItems.length === 1
                    ? "Download"
                    : `Download All (${doneItems.length})`}
                </button>
              )}
              <button
                onClick={() => {
                  setBatchRunning(false);
                  setQueue([]);
                  setStartedIds(new Set());
                }}
                className="glass-button px-3 py-2 rounded-xl text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer touch-target"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {/* Queue */}
        <div className="space-y-3 mb-12">
          {queue.map((item) => (
            <FileRow
              key={item.id}
              item={item}
              from={entry.from}
              to={entry.to}
              quality={quality}
              shouldStart={activeToStart.has(item.id)}
              onStartAck={handleStartAck}
              onRemove={handleRemove}
              onStateChange={handleStateChange}
            />
          ))}
        </div>

        {/* Sibling Targets (shown in dropdown only at default before files are queued) */}
        {queue.length === 0 && siblingTargets.length > 1 && (
          <div className="border-t border-border/30 pt-6">
            <button
              type="button"
              onClick={() => setShowOtherConversions((v) => !v)}
              aria-expanded={showOtherConversions}
              className="glass-button inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
            >
              <span>Other {entry.from.toUpperCase()} Conversions</span>
              <ChevronDown
                size={14}
                aria-hidden="true"
                className={`transition-transform duration-200 ${showOtherConversions ? "rotate-180" : ""}`}
              />
            </button>

            {showOtherConversions && (
              <div className="flex flex-wrap gap-2 mt-3">
                {siblingTargets.map((t) => (
                  <Link
                    key={t}
                    href={`/convert/${entry.from}-to-${t}`}
                    className={`glass-button px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      t === entry.to
                        ? "glass-button-primary"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {entry.from.toUpperCase()} → {t.toUpperCase()}
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
