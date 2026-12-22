"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import {
  Search,
  FileText,
  FileSpreadsheet,
  Presentation,
  FileImage,
  FileCode,
  Music,
  Film,
  ScanText,
  ArrowRight,
  ArrowLeft,
} from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { listAllPairs } from "@/converters/registry";
import type { ConverterFamily } from "@/converters/types";

const FAMILY_LABELS: Record<ConverterFamily | "all", string> = {
  all: "All",
  images: "Images",
  pdf: "PDF",
  documents: "Documents",
  spreadsheets: "Spreadsheets",
  text: "Text",
  data: "Data",
  ebooks: "E-Books",
  archive: "ZIP Archive",
  ocr: "OCR",
  audio: "Audio",
  video: "Video",
};

function getFamilyIcon(family: ConverterFamily) {
  switch (family) {
    case "images":
      return FileImage;
    case "pdf":
      return FileText;
    case "spreadsheets":
    case "data":
      return FileSpreadsheet;
    case "documents":
      return Presentation;
    case "ebooks":
      return FileText;
    case "ocr":
      return ScanText;
    case "audio":
      return Music;
    case "video":
      return Film;
    default:
      return FileCode;
  }
}

export default function ToolsPage() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<ConverterFamily | "all">("all");

  const allPairs = useMemo(() => listAllPairs(), []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allPairs.filter((pair) => {
      if (category !== "all" && pair.family !== category) return false;
      if (!q) return true;
      return (
        pair.slug.includes(q) ||
        pair.from.includes(q) ||
        pair.to.includes(q) ||
        `${pair.from} to ${pair.to}`.includes(q)
      );
    });
  }, [allPairs, query, category]);

  return (
    <div className="flex flex-col min-h-screen text-foreground">
      <Navbar />

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground mb-6"
        >
          <ArrowLeft size={14} /> Home
        </Link>

        <div className="max-w-3xl mb-10">
          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight mb-3">
            All <span className="gradient-brand-text">{allPairs.length}</span> Supported Conversions
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground">
            Every pair below runs 100% in your browser. Unsupported pairs (including HEIC output) are hidden.
          </p>
        </div>

        {/* Search & Filter */}
        <div className="flex flex-col sm:flex-row gap-4 mb-8">
          <div className="relative flex-1 max-w-md">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search formats (e.g. heic to png, pdf)..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-border/60 bg-card text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {(Object.keys(FAMILY_LABELS) as (ConverterFamily | "all")[]).map((key) => (
              <button
                key={key}
                onClick={() => setCategory(key)}
                className={`glass-button px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                  category === key
                    ? "glass-button-primary"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {FAMILY_LABELS[key]}
              </button>
            ))}
          </div>
        </div>

        {/* Results */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {filtered.map((pair) => {
            const Icon = getFamilyIcon(pair.family);
            return (
              <Link
                key={pair.slug}
                href={`/convert/${pair.slug}`}
                className="glass-button group flex items-center justify-between p-4 rounded-2xl hover:border-primary/50 transition-all"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl border border-primary/25 bg-primary/10 flex items-center justify-center shrink-0">
                    <Icon size={16} className="text-primary" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-foreground truncate">
                      {pair.from.toUpperCase()} → {pair.to.toUpperCase()}
                    </div>
                    <div className="text-[11px] text-muted-foreground capitalize">
                      {FAMILY_LABELS[pair.family]} &bull; Local
                    </div>
                  </div>
                </div>
                <ArrowRight size={15} className="text-muted-foreground group-hover:text-primary transition-colors shrink-0" />
              </Link>
            );
          })}
        </div>

        {filtered.length === 0 && (
          <p className="text-center text-sm text-muted-foreground py-16">
            No supported conversions match &ldquo;{query}&rdquo;.
          </p>
        )}
      </main>

      <Footer />
    </div>
  );
}
