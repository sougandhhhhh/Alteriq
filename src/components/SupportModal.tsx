"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { X, Copy, Check } from "lucide-react";

export const SUPPORT_STORAGE_KEY = "converto_support_last_shown";
export const SUPPORT_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const UPI_ID = "sougandhkp@slc";
export const UPI_LINK = `upi://pay?pa=${encodeURIComponent(UPI_ID)}&pn=${encodeURIComponent("Sougandh K P")}&cu=INR`;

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

const CoffeeIcon = () => (
  <svg
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M17 8h1a4 4 0 1 1 0 8h-1" />
    <path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z" />
    <line x1="6" y1="2" x2="6" y2="4" />
    <line x1="10" y1="2" x2="10" y2="4" />
    <line x1="14" y1="2" x2="14" y2="4" />
  </svg>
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

    // Focus first focusable element after mount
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
      {/* Dimmed backdrop */}
      <div
        className="fixed inset-0 bg-[#111111]/60 transition-opacity duration-200 motion-reduce:transition-none"
        aria-hidden="true"
        onClick={close}
      />

      {/* Dialog card */}
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="support-modal-title"
        className="relative z-10 w-full max-w-[380px] rounded-t-[16px] sm:rounded-[16px] border-2 border-[#111111] dark:border-[#F4F1EA] bg-[#F4F1EA] dark:bg-[#111111] text-[#111111] dark:text-[#F4F1EA] p-6 animate-support-in motion-reduce:animate-none"
      >
        {/* Close button */}
        <button
          type="button"
          onClick={close}
          aria-label="Close support dialog"
          className="absolute top-3.5 right-3.5 p-1.5 rounded-full text-[#111111] dark:text-[#F4F1EA] hover:bg-[#111111]/10 dark:hover:bg-[#F4F1EA]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5371F] dark:focus-visible:outline-[#FF5A3D] cursor-pointer transition-colors"
        >
          <X size={18} />
        </button>

        {/* Icon + Title + Copy */}
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border-2 border-[#111111] dark:border-[#F4F1EA] text-[#111111] dark:text-[#F4F1EA]">
            <CoffeeIcon />
          </div>

          <h2
            id="support-modal-title"
            className="text-lg font-extrabold tracking-tight leading-snug pr-4 pl-4"
          >
            Buy our little converter a coffee ☕
          </h2>

          <p className="mt-2 text-xs leading-relaxed text-[#4A4947] dark:text-[#BBB9B4] max-w-[300px]">
            If it saved your day (or your deadline), a small treat helps keep it running. Totally optional. 💌
          </p>

          {/* Cropped 4K UPI QR */}
          <div className="mt-4 rounded-[12px] border-2 border-[#111111] dark:border-[#F4F1EA] bg-white p-2">
            <img
              src="/upi-qr.png"
              alt={`UPI QR code for ${UPI_ID}`}
              width={168}
              height={168}
              className="h-[168px] w-[168px] object-contain"
              style={{ imageRendering: "pixelated" }}
            />
          </div>

          {/* UPI ID copy row */}
          <div className="mt-3 flex items-center gap-2 rounded-[10px] border border-[#111111]/25 dark:border-[#F4F1EA]/25 px-3 py-1.5 text-xs font-mono">
            <span className="select-all">{UPI_ID}</span>
            <button
              type="button"
              onClick={handleCopy}
              aria-label="Copy UPI ID"
              className="inline-flex items-center gap-1 font-sans text-[11px] font-semibold text-[#B82A17] dark:text-[#FF5A3D] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5371F] dark:focus-visible:outline-[#FF5A3D] cursor-pointer"
            >
              {copied ? (
                <>
                  <Check size={12} /> Copied
                </>
              ) : (
                <>
                  <Copy size={12} /> Copy
                </>
              )}
            </button>
          </div>

          {/* Primary button */}
          <a
            href={UPI_LINK}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 w-full rounded-[12px] bg-[#E5371F] dark:bg-[#FF5A3D] text-[#0A0A0A] dark:text-[#111111] hover:bg-[#C5311D] dark:hover:bg-[#FD7157] py-2.5 text-sm font-bold text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111111] dark:focus-visible:outline-[#F4F1EA]"
          >
            Send some love 🍓
          </a>

          {/* Secondary dismiss button */}
          <button
            type="button"
            onClick={close}
            className="mt-2.5 text-xs font-semibold text-[#4A4947] dark:text-[#BBB9B4] hover:text-[#111111] dark:hover:text-[#F4F1EA] py-1 px-2 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5371F] dark:focus-visible:outline-[#FF5A3D] cursor-pointer transition-colors"
          >
            Maybe later
          </button>
        </div>
      </div>
    </div>
  );
}
