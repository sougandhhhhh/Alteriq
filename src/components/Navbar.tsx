"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Sun, Moon, Heart, HelpCircle, X } from "lucide-react";
import { useTheme } from "@/components/ThemeProvider";
import SupportModal, { openSupportModal } from "@/components/SupportModal";
import { AnimatePresence, motion } from "framer-motion";

export default function Navbar() {
  const { theme, toggleTheme } = useTheme();
  const [helpOpen, setHelpOpen] = useState(false);

  const isDark = theme === "dark";

  useEffect(() => {
    const handleOpenFaq = () => setHelpOpen(true);
    window.addEventListener("open-faq-modal", handleOpenFaq);
    return () => window.removeEventListener("open-faq-modal", handleOpenFaq);
  }, []);

  return (
    <>
      <header className="sticky top-0 z-50 w-full border-b border-border/40 bg-background/80 backdrop-blur-md transition-all duration-300">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          
          {/* Logo */}
          <div className="flex items-center gap-8">
            <Link href="/" className="flex items-center gap-2 text-[1.44375rem] leading-none font-extrabold tracking-tight select-none">
              <img src="/logo.png" alt="Alteriq logo" width={22} height={22} className="h-[22.4px] w-[22.4px] object-contain dark:hidden" />
              <img src="/logo-dark.png" alt="Alteriq logo" width={22} height={22} className="h-[22.4px] w-[22.4px] object-contain hidden dark:block" />
              <span className="text-foreground">Alter<span className="gradient-brand-text">iq</span></span>
            </Link>
          </div>

          {/* Right side controls */}
          <div className="flex items-center gap-2">
            {/* Support */}
            <button
              type="button"
              onClick={openSupportModal}
              className="glass-button group touch-target rounded-full p-2 text-muted-foreground hover:text-[var(--link)] transition-all focus:outline-none cursor-pointer"
              aria-label="Support Alteriq"
              title="Support Alteriq"
            >
              <Heart
                size={18}
                aria-hidden="true"
                className="fill-transparent text-[var(--link)] transition-all duration-200 group-hover:fill-current group-hover:scale-110 group-focus-visible:fill-current group-active:fill-current group-active:scale-95"
              />
            </button>

            {/* Theme Toggle */}
            <button
              onClick={toggleTheme}
              className={`glass-button group touch-target rounded-full p-2 text-muted-foreground transition-all focus:outline-none cursor-pointer ${
                isDark ? "hover:text-[var(--link)]" : "hover:text-slate-700"
              }`}
              aria-label="Toggle theme"
              title="Toggle theme"
            >
              {isDark ? (
                <Sun
                  size={18}
                  aria-hidden="true"
                  className="fill-transparent transition-all duration-200 group-hover:fill-current group-hover:scale-110 group-focus-visible:fill-current group-active:fill-current group-active:scale-95"
                />
              ) : (
                <Moon
                  size={18}
                  aria-hidden="true"
                  className="fill-transparent transition-all duration-200 group-hover:fill-current group-hover:scale-110 group-focus-visible:fill-current group-active:fill-current group-active:scale-95"
                />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Global FAQ Modal */}
      <AnimatePresence>
        {helpOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setHelpOpen(false)}
              className="absolute inset-0 bg-black/75 backdrop-blur-md"
            />
            
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ type: "spring", duration: 0.4 }}
              className="relative w-full max-w-lg bg-card border border-border/80 rounded-3xl p-6 sm:p-8 max-h-[85vh] overflow-hidden shadow-2xl flex flex-col justify-between"
            >
              <div>
                <button 
                  onClick={() => setHelpOpen(false)}
                  className="glass-button absolute top-4 right-4 p-2 text-muted-foreground hover:text-foreground rounded-full transition-all focus:outline-none touch-target"
                >
                  <X size={16} />
                </button>

                <h3 className="text-lg sm:text-xl font-bold tracking-tight text-foreground mb-6 flex items-center gap-2">
                  <HelpCircle size={18} className="text-primary" /> Frequently Asked Questions
                </h3>

                <div className="space-y-4 overflow-y-auto max-h-[50vh] pr-2">
                  {[
                    { q: "How do I convert a file?", a: "Select your source format, pick a supported target format, drag & drop your files, then click Convert. Download starts locally right away." },
                    { q: "Are my files uploaded anywhere?", a: "No. Every conversion runs 100% in your browser using WebAssembly and Web Workers. Your files never leave your device." },
                    { q: "What are the file size and image dimension limits?", a: "Limits depend on the format (30–50 MB per file, plus 8192×8192 px / 32 MP for images) to keep your browser tab from running out of memory. Batch files process 2 at a time." },
                    { q: "Why is HEIC output not listed?", a: "HEIC encoding is not reliably supported in browser-only mode. HEIC input is supported using the lazy-loaded heic-to (LGPL-3.0) decoder." },
                    { q: "What happens with animated GIFs or scanned PDFs?", a: "Animated GIFs convert using the first frame with a clear notice. Scanned PDFs with no text layer show a clear message because OCR is not included in v1." },
                  ].map(({ q, a }, idx) => (
                    <div key={idx} className="p-4 rounded-xl border border-border/30 bg-secondary/10">
                      <h4 className="text-xs sm:text-sm font-bold text-foreground mb-1.5">{q}</h4>
                      <p className="text-[11px] sm:text-xs text-muted-foreground leading-relaxed">{a}</p>
                    </div>
                  ))}
                </div>
              </div>
              
              <button 
                onClick={() => setHelpOpen(false)}
                className="glass-button glass-button-primary mt-6 w-full py-3 rounded-xl text-sm font-bold transition-all cursor-pointer"
              >
                Close FAQ
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      <SupportModal />
    </>
  );
}
