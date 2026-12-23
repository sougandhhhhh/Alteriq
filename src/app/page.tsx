"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  X,
  ArrowRight,
  ChevronRight,
  ArrowUpRight,
} from "lucide-react";
import {
  getFormatVisual,
  WasmChipMark,
  FormatPairsMark,
  LocalDeviceMark,
} from "@/components/FormatBadge";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { motion, AnimatePresence } from "framer-motion";
import { SOURCE_FORMATS, listAllPairs } from "@/converters/registry";
import type { SourceFormat } from "@/converters/types";

const TOTAL_PAIRS = listAllPairs().length;

/** The 12 most commonly used source formats shown as cards; the rest live in a dropdown. */
const FEATURED_FORMAT_IDS = [
  "pdf",
  "jpg",
  "png",
  "docx",
  "heic",
  "webp",
  "mp4",
  "mp3",
  "xlsx",
  "txt",
  "html",
  "md",
] as const;
const FEATURED_FORMAT_SET = new Set<string>(FEATURED_FORMAT_IDS);
const FEATURED_FORMATS = FEATURED_FORMAT_IDS.map((id) =>
  SOURCE_FORMATS.find((format) => format.id === id)
).filter((format): format is (typeof SOURCE_FORMATS)[number] => Boolean(format));
const OTHER_FORMATS = SOURCE_FORMATS.filter(
  (format) => !FEATURED_FORMAT_SET.has(format.id)
);

export default function HomePage() {
  const router = useRouter();
  const [activeFormat, setActiveFormat] = useState<SourceFormat | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if ("scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, []);

  const activeConfig = SOURCE_FORMATS.find((f) => f.id === activeFormat) ?? null;

  return (
    <div className="flex flex-col min-h-screen relative overflow-hidden text-foreground transition-colors duration-300">
      <Navbar />

      {/* ── HERO SECTION ── */}
      <section className="relative px-4 sm:px-6 lg:px-8 py-16 lg:py-24 text-center max-w-7xl mx-auto flex flex-col items-center">
        <motion.h1
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.1 }}
          className="text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-extrabold tracking-tight leading-none mb-6 max-w-4xl"
        >
          Convert Any File <span className="gradient-brand-text">In Your Browser</span>
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.2 }}
          className="text-base sm:text-lg md:text-xl text-muted-foreground leading-relaxed max-w-2xl mb-10"
        >
          {TOTAL_PAIRS} format conversions running 100% locally with WebAssembly and Web Workers. Your files never leave your device.
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.3 }}
          className="flex justify-center gap-4 w-full mb-16"
        >
          <button
            onClick={() => document.getElementById("formats")?.scrollIntoView({ behavior: "smooth" })}
            className="glass-button glass-button-primary no-glow flex items-center justify-center gap-2 px-8 py-4 rounded-2xl font-semibold hover:scale-[1.02] active:scale-[0.98] transition-all cursor-pointer"
          >
            Start Converting <ArrowRight size={16} />
          </button>
          <Link
            href="/tools"
            className="glass-button no-glow flex items-center justify-center gap-2 px-8 py-4 rounded-2xl text-foreground font-semibold hover:scale-[1.02] active:scale-[0.98] transition-all"
          >
            Browse Formats
          </Link>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.6, delay: 0.4 }}
          className="grid grid-cols-2 md:grid-cols-4 gap-4 w-full max-w-4xl p-6 rounded-3xl glassmorphism glass-card border-border/40"
        >
          {[
            { value: String(TOTAL_PAIRS), label: "Supported Conversions" },
            { value: "100%", label: "Browser-Local" },
            { value: "Zero", label: "File Uploads" },
            { value: "Free", label: "No Account Needed" },
          ].map((stat, i) => (
            <div key={i} className="text-center p-4">
              <div className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">{stat.value}</div>
              <div className="text-xs sm:text-sm text-muted-foreground mt-1 font-medium">{stat.label}</div>
            </div>
          ))}
        </motion.div>
      </section>

      {/* ── FORMAT PICKER SECTION ── */}
      <section
        id="formats"
        className="px-4 sm:px-6 lg:px-8 py-20 border-t border-border/20 max-w-7xl mx-auto w-full scroll-margin-top-[64px]"
      >
        <div className="text-center max-w-3xl mx-auto mb-16">
          <span className="text-xs font-bold tracking-widest text-muted-foreground uppercase">Supported Formats</span>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground mt-3 mb-4">
            Pick Your Source Format
          </h2>
          <p className="text-muted-foreground sm:text-lg">
            Only verified browser-side pairs are shown. No hidden uploads or servers.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {FEATURED_FORMATS.map((fmt) => {
            const visual = getFormatVisual(fmt.id);
            const Icon = visual.icon;
            return (
              <motion.button
                whileHover={{ y: -4 }}
                transition={{ type: "spring", stiffness: 300, damping: 20 }}
                key={fmt.id}
                onClick={() => setActiveFormat(fmt.id)}
                className="glass-button group relative flex flex-col items-start p-6 rounded-2xl hover:border-foreground/20 text-left cursor-pointer transition-all duration-200 select-none overflow-hidden"
              >
                <div className={`flex items-center justify-center w-12 h-12 rounded-xl border mb-6 transition-transform duration-200 group-hover:scale-105 ${visual.tileClass}`}>
                  <Icon size={21} className={visual.iconClass} />
                </div>

                <div className="w-full flex items-end justify-between mt-auto">
                  <div>
                    <h3 className="text-xl font-bold tracking-tight text-foreground mb-1">
                      {fmt.label}
                      <span className="ml-1.5 align-middle font-mono text-[11px] font-semibold text-muted-foreground">
                        .{fmt.id}
                      </span>
                    </h3>
                    <p className="text-xs text-muted-foreground font-medium">
                      {fmt.targets.length} {fmt.targets.length === 1 ? "target" : "targets"} available
                    </p>
                  </div>
                  <div className="p-1.5 rounded-lg bg-secondary text-muted-foreground group-hover:text-foreground transition-colors duration-200">
                    <ChevronRight size={15} />
                  </div>
                </div>
              </motion.button>
            );
          })}
        </div>

        <div className="mt-10 flex flex-col items-center gap-2.5">
          <label
            htmlFor="more-formats"
            className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground"
          >
            More formats
          </label>
          <select
            id="more-formats"
            defaultValue=""
            onChange={(event) => {
              const next = event.target.value;
              if (next) setActiveFormat(next as SourceFormat);
              event.target.value = "";
            }}
            className="glass-button w-full sm:w-72 px-4 py-3 rounded-xl text-sm font-semibold text-foreground bg-card cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <option value="" disabled>
              Choose a format…
            </option>
            {OTHER_FORMATS.map((fmt) => (
              <option key={fmt.id} value={fmt.id}>
                {fmt.label} (.{fmt.id})
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* ── BENTO GRID FEATURES ── */}
      <section className="px-4 sm:px-6 lg:px-8 py-20 border-t border-border/20 bg-secondary/20 dark:bg-transparent max-w-7xl mx-auto w-full">
        <div className="text-center max-w-3xl mx-auto mb-16">
          <span className="text-xs font-bold tracking-widest text-muted-foreground uppercase">Private by Architecture</span>
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground mt-3 mb-4">
            Zero Servers. Zero Uploads.
          </h2>
          <p className="text-muted-foreground sm:text-lg">
            Every codec and worker is bundled locally and runs inside your own browser.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="flex flex-col justify-between p-8 rounded-3xl border border-border/40 bg-card/60 backdrop-blur-sm hover:border-foreground/15 transition-all duration-300">
            <div>
              <div className="flex items-center justify-center w-12 h-12 rounded-2xl border border-border/50 bg-background/80 mb-6">
                <WasmChipMark className="h-7 w-7" />
              </div>
              <h3 className="text-2xl font-bold tracking-tight text-foreground mb-3">Local WebAssembly</h3>
              <p className="text-muted-foreground text-sm leading-relaxed">
                jSquash (MozJPEG, libwebp, libavif, PNG), heic-to, gifenc, and pdf.js run in dedicated workers with zero runtime CDN calls.
              </p>
            </div>
            <span className="mt-8 text-xs font-bold text-muted-foreground">Instant start &bull; No upload wait</span>
          </div>

          <div className="flex flex-col justify-between p-8 rounded-3xl border border-border/40 bg-card/60 backdrop-blur-sm hover:border-foreground/15 transition-all duration-300">
            <div>
              <div className="flex items-center justify-center w-12 h-12 rounded-2xl border border-border/50 bg-background/80 text-foreground mb-6">
                <FormatPairsMark className="h-7 w-7" />
              </div>
              <h3 className="text-2xl font-bold tracking-tight text-foreground mb-3">{TOTAL_PAIRS} Exact Pairs</h3>
              <p className="text-muted-foreground text-sm leading-relaxed">
                Driven from a single registry covering images, PDF, spreadsheets, documents, and text. Unsupported pairs are hidden.
              </p>
            </div>
            <Link href="/tools" className="mt-8 flex items-center gap-1 text-xs font-bold text-foreground hover:underline">
              Browse all formats <ArrowUpRight size={13} />
            </Link>
          </div>

          <div className="flex flex-col justify-between p-8 rounded-3xl border border-border/40 bg-card/60 backdrop-blur-sm hover:border-foreground/15 transition-all duration-300">
            <div>
              <div className="flex items-center justify-center w-12 h-12 rounded-2xl border border-border/50 bg-background/80 text-foreground mb-6">
                <LocalDeviceMark className="h-7 w-7" />
              </div>
              <h3 className="text-2xl font-bold tracking-tight text-foreground mb-3">100% On-Device</h3>
              <p className="text-muted-foreground text-sm leading-relaxed">
                No backend, no serverless functions, and no third-party conversion APIs. Verify directly in your browser Network tab.
              </p>
            </div>
            <div className="mt-8 flex items-center gap-4 text-xs font-semibold text-muted-foreground">
              <span>Offline-capable</span>
              <span>•</span>
              <span>Zero retention</span>
            </div>
          </div>
        </div>
      </section>

      <Footer />

      {/* ── TARGET PICKER MODAL ── */}
      <AnimatePresence>
        {activeConfig && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setActiveFormat(null)}
              className="absolute inset-0 bg-black/75 backdrop-blur-md"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ type: "spring", duration: 0.4 }}
              className="relative w-full max-w-2xl bg-card border border-border/80 rounded-3xl p-6 sm:p-8 max-h-[90vh] overflow-y-auto shadow-2xl flex flex-col justify-between"
            >
              <div>
                <button
                  onClick={() => setActiveFormat(null)}
                  className="glass-button absolute top-4 right-4 p-2 text-muted-foreground hover:text-foreground rounded-full transition-all focus:outline-none touch-target cursor-pointer"
                  aria-label="Close modal"
                >
                  <X size={16} />
                </button>

                <div className="flex items-center gap-4 mb-6">
                  {(() => {
                    const visual = getFormatVisual(activeConfig.id);
                    const ModalIcon = visual.icon;
                    return (
                      <div className={`flex items-center justify-center w-12 h-12 rounded-xl border ${visual.tileClass}`}>
                        <ModalIcon size={21} className={visual.iconClass} />
                      </div>
                    );
                  })()}
                  <div>
                    <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                      Convert from {activeConfig.label}
                    </h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Select a target format to open the local converter
                    </p>
                  </div>
                </div>

                <div className="h-px bg-border/40 my-6" />

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {activeConfig.targets.map((toFmt) => {
                    const slug = `${activeConfig.id}-to-${toFmt}`;
                    const targetVisual = getFormatVisual(toFmt);
                    return (
                      <button
                        key={slug}
                        onClick={() => {
                          setActiveFormat(null);
                          router.push(`/convert/${slug}`);
                        }}
                        className="glass-button group flex flex-col items-center justify-center p-4 rounded-xl hover:border-primary/40 text-center cursor-pointer transition-all duration-150"
                      >
                        <div className={`text-[10px] font-bold px-2 py-0.5 rounded border mb-2 ${targetVisual.tagClass}`}>
                          {toFmt.toUpperCase()}
                        </div>
                        <span className="text-xs font-semibold text-foreground group-hover:text-[var(--link)] transition-colors">
                          {activeConfig.label} → {toFmt.toUpperCase()}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
