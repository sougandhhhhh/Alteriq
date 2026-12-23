"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";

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
  { name: "gpay", alt: "Google Pay", height: "h-[22px]" },
  { name: "phonepe", alt: "PhonePe", height: "h-[24px]" },
  { name: "paytm", alt: "Paytm", height: "h-[18px]" },
  { name: "bhim", alt: "BHIM", height: "h-[20px]" },
];

const UpiLogos = () => (
  <span
    className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1"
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
          className="glass-button absolute top-3.5 right-3.5 p-1.5 rounded-full text-[#111111] dark:text-[#F4F1EA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5371F] dark:focus-visible:outline-[#FF5A3D] cursor-pointer transition-colors"
        >
          <span aria-hidden="true" className="block text-lg leading-none">&times;</span>
        </button>

        {/* Title + Copy */}
        <div className="flex flex-col items-center text-center">
          <h2
            id="support-modal-title"
            className="text-lg font-extrabold tracking-tight leading-snug pr-4 pl-4"
          >
            Fuel the file magic
          </h2>

          <p className="mt-2 text-xs leading-relaxed text-[#4A4947] dark:text-[#BBB9B4] max-w-[300px]">
            Saved you some time? A small treat keeps the conversions coming. Always optional, always appreciated.
          </p>

          {/* Cropped 4K UPI QR — click to launch any installed UPI app */}
          <a
            href={UPI_LINK}
            aria-label={`Click to pay ${UPI_ID} with any UPI app`}
            title="Click to pay with any UPI app"
            className="mt-4 block cursor-pointer rounded-[12px] border-2 border-[#111111] dark:border-[#F4F1EA] bg-white p-2 transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5371F] dark:focus-visible:outline-[#FF5A3D]"
          >
            <img
              src="/upi-qr.png"
              alt={`UPI QR code for ${UPI_ID}`}
              width={168}
              height={168}
              className="h-[168px] w-[168px] object-contain"
              style={{ imageRendering: "pixelated" }}
            />
          </a>

          {/* UPI ID copy row */}
          <div className="mt-3 flex items-center gap-2 rounded-[10px] border border-[#111111]/25 dark:border-[#F4F1EA]/25 px-3 py-1.5 text-xs">
            <span className="font-sans font-semibold text-[#4A4947] dark:text-[#BBB9B4]">UPI ID:</span>
            <span className="font-mono select-all">{UPI_ID}</span>
            <button
              type="button"
              onClick={handleCopy}
              aria-label="Copy UPI ID"
              className="glass-button inline-flex items-center gap-1 rounded-md px-2 py-1 font-sans text-[11px] font-semibold text-[#B82A17] dark:text-[#FF5A3D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5371F] dark:focus-visible:outline-[#FF5A3D] cursor-pointer"
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>

          {/* UPI app payment button */}
          <a
            href={UPI_LINK}
            className="glass-button mt-4 flex w-full flex-col items-center justify-center rounded-[12px] px-3 py-3 text-center transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5371F] dark:focus-visible:outline-[#FF5A3D] cursor-pointer"
          >
            <span className="mb-2 block text-sm font-bold text-[#111111] dark:text-[#F4F1EA]">
              Click to Pay by Any UPI App
            </span>
            <UpiLogos />
          </a>
        </div>
      </div>
    </div>
  );
}
