"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Copy, ArrowUpRight, X } from "lucide-react";

export const SUPPORT_STORAGE_KEY = "converto_support_last_shown";
export const SUPPORT_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const UPI_ID = "sougandhkp@slc";
export const UPI_LINK = `upi://pay?pa=${UPI_ID}&pn=${encodeURIComponent("Sougandh K P")}&cu=INR`;

export function openSupportModal() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("open-support-modal"));
  }
}

export function triggerSupportAfterDownload() {
  if (typeof window === "undefined") return;
  try {
    const last = Number(localStorage.getItem(SUPPORT_STORAGE_KEY) || "0");
    if (Date.now() - last < SUPPORT_COOLDOWN_MS) return;
    localStorage.setItem(SUPPORT_STORAGE_KEY, String(Date.now()));
  } catch {
    // Ignore storage errors (e.g. private browsing)
  }
  // Never block or delay the download
  setTimeout(() => openSupportModal(), 600);
}

const UPI_LOGO_SIZES = [
  { name: "gpay", alt: "Google Pay", height: "h-[21px]" },
  { name: "phonepe", alt: "PhonePe", height: "h-[23px]" },
  { name: "paytm", alt: "Paytm", height: "h-[17px]" },
  { name: "bhim", alt: "BHIM", height: "h-[19px]" },
];

const UpiLogos = () => (
  <span
    className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5"
    aria-label="Google Pay, PhonePe, Paytm, BHIM"
  >
    {UPI_LOGO_SIZES.map((logo) => (
      <React.Fragment key={logo.name}>
        <img
          src={`/logos/${logo.name}.svg`}
          alt={logo.alt}
          className={`${logo.height} w-auto object-contain dark:hidden`}
        />
        <img
          src={`/logos/${logo.name}-dark.svg`}
          alt={logo.alt}
          className={`${logo.height} hidden w-auto object-contain dark:block`}
        />
      </React.Fragment>
    ))}
  </span>
);

export default function SupportModal() {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const close = useCallback(() => {
    setOpen(false);
  }, []);

  useEffect(() => {
    const handleOpen = () => {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      setOpen(true);
    };
    window.addEventListener("open-support-modal", handleOpen);
    return () => window.removeEventListener("open-support-modal", handleOpen);
  }, []);

  // Scroll lock, focus management, Esc, and focus trap
  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const dialog = dialogRef.current;
    const focusables = () => {
      if (!dialog) return [];
      return Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null);
    };

    const raf = requestAnimationFrame(() => {
      const items = focusables();
      items[0]?.focus();
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
        return;
      }
      if (e.key === "Tab") {
        const items = focusables();
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", onKeyDown);

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
      previousFocusRef.current?.focus();
    };
  }, [open, close]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(UPI_ID);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-[#111111]/65 backdrop-blur-sm transition-opacity duration-200 motion-reduce:transition-none"
        aria-hidden="true"
        onClick={close}
      />

      {/* Editorial Ink & Vermilion Dialog Card */}
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="support-modal-title"
        className="relative z-10 w-full max-w-[460px] overflow-hidden rounded-t-[24px] sm:rounded-[24px] border-2 border-[#111111] dark:border-[#F4F1EA]/85 bg-[#F4F1EA] dark:bg-[#141414] text-[#111111] dark:text-[#F4F1EA] shadow-[0_24px_70px_-16px_rgba(17,17,17,0.55)] dark:shadow-[0_24px_80px_-12px_rgba(229,55,31,0.22)] animate-support-in motion-reduce:animate-none"
      >
        {/* Accent top rule */}
        <div className="h-1.5 w-full bg-gradient-to-r from-[#E5371F] via-[#FF5A3D] to-[#E5371F]" />

        {/* Header */}
        <div className="relative px-7 pt-6 pb-5 sm:px-8 sm:pt-7 border-b border-[#111111]/12 dark:border-[#F4F1EA]/12">
          {/* Close button — no oval outline */}
          <button
            type="button"
            onClick={close}
            aria-label="Close support dialog"
            className="absolute top-5 right-5 p-2 rounded-lg text-[#111111]/70 dark:text-[#F4F1EA]/70 hover:text-[#111111] dark:hover:text-[#F4F1EA] hover:bg-[#111111]/8 dark:hover:bg-[#F4F1EA]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5371F] dark:focus-visible:outline-[#FF5A3D] cursor-pointer transition-colors"
          >
            <X size={18} aria-hidden="true" />
          </button>

          <h2
            id="support-modal-title"
            className="font-[family-name:var(--font-space-grotesk)] text-2xl sm:text-[1.75rem] font-extrabold tracking-tight leading-[1.1] pr-8"
          >
            Fuel the file magic
          </h2>
          <p className="mt-2.5 text-[13px] sm:text-sm leading-relaxed text-[#3F3E3B] dark:text-[#C5C2BC]">
            Saved you some time? Your support helps us fix bugs, add new formats and keep your conversions running smoothly.
          </p>
        </div>

        {/* Body */}
        <div className="px-7 py-6 sm:px-8 sm:py-7 flex flex-col items-center">
          {/* Specimen-framed QR code */}
          <a
            href={UPI_LINK}
            aria-label={`Click to pay ${UPI_ID} with any UPI app`}
            title="Scan or tap to pay with any UPI app"
            className="group relative block p-1 rounded-[16px] bg-white border border-[#111111]/15 dark:border-[#F4F1EA]/20 shadow-[6px_6px_0_0_#111111] dark:shadow-[6px_6px_0_0_rgba(255,90,61,0.75)] transition-transform duration-200 hover:-translate-x-0.5 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E5371F] dark:focus-visible:outline-[#FF5A3D]"
          >
            {/* Corner registration marks */}
            <span className="pointer-events-none absolute top-1.5 left-1.5 h-2.5 w-2.5 border-t-2 border-l-2 border-[#E5371F]" />
            <span className="pointer-events-none absolute top-1.5 right-1.5 h-2.5 w-2.5 border-t-2 border-r-2 border-[#E5371F]" />
            <span className="pointer-events-none absolute bottom-1.5 left-1.5 h-2.5 w-2.5 border-b-2 border-l-2 border-[#E5371F]" />
            <span className="pointer-events-none absolute bottom-1.5 right-1.5 h-2.5 w-2.5 border-b-2 border-r-2 border-[#E5371F]" />
            <img
              src="/upi-qr.png"
              alt={`UPI QR code for ${UPI_ID}`}
              width={256}
              height={256}
              className="h-[244px] w-[244px] sm:h-[256px] sm:w-[256px] object-contain"
            />
          </a>
          <p className="mt-2.5 text-[11px] font-semibold tracking-wide text-[#111111]/55 dark:text-[#F4F1EA]/55">
            Scan by any UPI app
          </p>

          {/* Sleek UPI ID strip */}
          <div className="mt-4 w-full flex items-stretch overflow-hidden rounded-2xl border border-[#111111]/12 dark:border-[#F4F1EA]/12 bg-white dark:bg-[#1C1C1C]">
            <div className="min-w-0 flex-1 flex flex-col justify-center px-4 py-2.5 text-left">
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#111111]/45 dark:text-[#F4F1EA]/45 leading-none">
                UPI Handle
              </span>
              <span className="mt-1 font-mono text-[13.5px] font-semibold tracking-tight text-[#111111] dark:text-[#F4F1EA] truncate select-all">
                {UPI_ID}
              </span>
            </div>
            <button
              type="button"
              onClick={handleCopy}
              aria-label={copied ? "UPI ID copied" : "Copy UPI ID"}
              className={`inline-flex min-w-[92px] shrink-0 items-center justify-center border-l border-[#111111]/10 dark:border-[#F4F1EA]/10 px-4 text-xs font-bold tracking-wide transition-colors duration-200 cursor-pointer active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#E5371F] ${
                copied
                  ? "bg-[#E5371F] text-white dark:bg-[#FF5A3D] dark:text-[#111111]"
                  : "bg-[#111111]/[0.03] text-[#111111] hover:bg-[#111111] hover:text-[#F4F1EA] dark:bg-[#F4F1EA]/[0.04] dark:text-[#F4F1EA] dark:hover:bg-[#F4F1EA] dark:hover:text-[#111111]"
              }`}
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={copied ? "copied" : "copy"}
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -5 }}
                  transition={{ duration: 0.15, ease: "easeOut" }}
                  className="inline-flex items-center gap-1.5"
                >
                  {copied ? <Check size={12} /> : <Copy size={12} />}
                  {copied ? "Copied" : "Copy"}
                </motion.span>
              </AnimatePresence>
            </button>
          </div>

          {/* Primary UPI App CTA */}
          <a
            href={UPI_LINK}
            className="group mt-4 flex w-full flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-[#111111] dark:border-[#F4F1EA]/30 bg-white dark:bg-[#1E1E1E] px-4 py-3.5 text-center transition-all duration-200 hover:-translate-y-0.5 hover:border-[#E5371F] dark:hover:border-[#FF5A3D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5371F] dark:focus-visible:outline-[#FF5A3D] cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5 font-[family-name:var(--font-space-grotesk)] text-sm font-bold tracking-tight text-[#111111] dark:text-[#F4F1EA]">
              Pay by Any UPI App
              <ArrowUpRight
                size={15}
                className="text-[#E5371F] dark:text-[#FF5A3D] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
              />
            </span>
            <UpiLogos />
          </a>
        </div>
      </div>
    </div>
  );
}
