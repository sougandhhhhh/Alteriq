"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { Bug, ChevronDown, Loader2, Send, X } from "lucide-react";
import { motion } from "framer-motion";

const REPORT_TYPES = [
  "Bug / Broken Feature",
  "Conversion Error",
  "UI / Layout Issue",
  "Performance / Slow",
  "Feature Request",
  "Other",
] as const;

export function openReportBugModal() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("open-report-bug-modal"));
  }
}

export default function ReportBugModal() {
  const [open, setOpen] = useState(false);
  const [reportType, setReportType] = useState("");
  const [affectedPage, setAffectedPage] = useState("");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [email, setEmail] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const close = useCallback(() => {
    setOpen(false);
    setSubmittedId(null);
  }, []);

  useEffect(() => {
    const handleOpen = () => {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      setError(null);
      setSubmittedId(null);
      setOpen(true);
    };
    window.addEventListener("open-report-bug-modal", handleOpen);
    return () => window.removeEventListener("open-report-bug-modal", handleOpen);
  }, []);

  // Auto-close and return to the page after 3s on successful submission
  useEffect(() => {
    if (!open || !submittedId) return;
    const timer = setTimeout(() => {
      close();
    }, 3000);
    return () => clearTimeout(timer);
  }, [open, submittedId, close]);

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
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null);
    };

    const raf = requestAnimationFrame(() => {
      dialog?.focus();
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
        if (document.activeElement === dialog) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
          return;
        }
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

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (!reportType.trim()) {
      setError("Please select a report type.");
      return;
    }
    if (!subject.trim()) {
      setError("Please enter a subject.");
      return;
    }
    if (!description.trim()) {
      setError("Please describe what happened.");
      return;
    }
    const trimmedEmail = email.trim();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/report-bug", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          website: "Website",
          reportType: reportType.trim(),
          affectedPage: affectedPage.trim(),
          subject: subject.trim(),
          description: description.trim(),
          email: trimmedEmail,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "Failed to send report. Please try again.");
        return;
      }

      setSubmittedId(data?.reportId || "submitted");
      setReportType("");
      setAffectedPage("");
      setSubject("");
      setDescription("");
      setEmail("");
    } catch {
      setError("Network error while sending report. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (!open || typeof document === "undefined") return null;

  const inputBaseClass =
    "w-full rounded-xl border border-[#111111]/20 dark:border-[#F4F1EA]/20 bg-white dark:bg-[#1C1C1C] px-3.5 py-2.5 text-sm text-[#111111] dark:text-[#F4F1EA] placeholder:text-[#111111]/45 dark:placeholder:text-[#F4F1EA]/45 focus:outline-none focus:border-[#E5371F] dark:focus:border-[#FF5A3D] focus:ring-2 focus:ring-[#E5371F]/20 dark:focus:ring-[#FF5A3D]/25 transition-colors";

  const labelClass =
    "block text-xs font-bold uppercase tracking-wider text-[#111111]/80 dark:text-[#F4F1EA]/80 mb-1.5";

  return createPortal(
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
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-bug-modal-title"
        className="relative z-10 w-full max-w-[500px] max-h-[92vh] flex flex-col overflow-hidden rounded-t-[24px] sm:rounded-[24px] border-2 border-[#111111] dark:border-[#F4F1EA]/85 bg-[#F4F1EA] dark:bg-[#141414] text-[#111111] dark:text-[#F4F1EA] shadow-[0_24px_70px_-16px_rgba(17,17,17,0.55)] dark:shadow-[0_24px_80px_-12px_rgba(229,55,31,0.22)] outline-none animate-support-in motion-reduce:animate-none"
      >
        {/* Accent top rule */}
        <div className="h-1.5 w-full shrink-0 bg-gradient-to-r from-[#E5371F] via-[#FF5A3D] to-[#E5371F]" />

        {/* Header */}
        <div className="relative shrink-0 px-6 pt-5 pb-4 sm:px-7 sm:pt-6 border-b border-[#111111]/12 dark:border-[#F4F1EA]/12">
          <button
            type="button"
            onClick={close}
            aria-label="Close report a bug dialog"
            className="absolute top-4 right-4 p-2 rounded-lg text-[#111111]/70 dark:text-[#F4F1EA]/70 hover:text-[#111111] dark:hover:text-[#F4F1EA] hover:bg-[#111111]/8 dark:hover:bg-[#F4F1EA]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5371F] dark:focus-visible:outline-[#FF5A3D] cursor-pointer transition-colors"
          >
            <X size={18} aria-hidden="true" />
          </button>

          <div className="flex items-center gap-2.5 pr-8">
            <Bug size={22} className="text-[#E5371F] dark:text-[#FF5A3D] shrink-0" aria-hidden="true" />
            <h2
              id="report-bug-modal-title"
              className="font-[family-name:var(--font-space-grotesk)] text-2xl font-extrabold tracking-tight leading-[1.1]"
            >
              Report a bug
            </h2>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-6 py-5 sm:px-7 sm:py-6">
          {submittedId ? (
            <div className="flex flex-col items-center text-center py-8">
              <motion.div
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", stiffness: 360, damping: 22 }}
                className="flex h-16 w-16 items-center justify-center rounded-full bg-[#E5371F]/12 dark:bg-[#FF5A3D]/15 text-[#E5371F] dark:text-[#FF5A3D] mb-4"
              >
                <svg
                  viewBox="0 0 52 52"
                  className="h-10 w-10"
                  fill="none"
                  aria-hidden="true"
                >
                  <motion.circle
                    cx="26"
                    cy="26"
                    r="23"
                    stroke="currentColor"
                    strokeWidth="3"
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 0.4, ease: "easeOut" }}
                  />
                  <motion.path
                    d="M15 27l7 7 15-15"
                    stroke="currentColor"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 0.35, delay: 0.25, ease: "easeOut" }}
                  />
                </svg>
              </motion.div>

              <motion.h3
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: 0.2 }}
                className="font-[family-name:var(--font-space-grotesk)] text-xl font-bold tracking-tight"
              >
                Report sent
              </motion.h3>

              <div
                className="mt-6 w-full max-w-[240px] h-1.5 overflow-hidden rounded-full bg-[#111111]/12 dark:bg-[#F4F1EA]/12"
                role="progressbar"
                aria-label="Closing dialog"
              >
                <motion.div
                  initial={{ width: "0%" }}
                  animate={{ width: "100%" }}
                  transition={{ duration: 3, ease: "linear" }}
                  className="h-full rounded-full bg-[#E5371F] dark:bg-[#FF5A3D]"
                />
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#E5371F]/40 dark:border-[#FF5A3D]/40 bg-[#E5371F]/10 dark:bg-[#FF5A3D]/12 px-3.5 py-2.5 text-xs font-semibold text-[#B82A17] dark:text-[#FF7A63]"
                >
                  {error}
                </div>
              )}

              {/* Report Type */}
              <div>
                <label htmlFor="bug-report-type" className={labelClass}>
                  Report Type
                </label>
                <div className="relative">
                  <select
                    id="bug-report-type"
                    name="reportType"
                    value={reportType}
                    onChange={(e) => setReportType(e.target.value)}
                    required
                    className={`${inputBaseClass} appearance-none pr-9 cursor-pointer ${
                      !reportType ? "text-[#111111]/50 dark:text-[#F4F1EA]/50" : ""
                    }`}
                  >
                    <option value="" disabled>
                      Select a report type
                    </option>
                    {REPORT_TYPES.map((type) => (
                      <option
                        key={type}
                        value={type}
                        className="bg-white dark:bg-[#1C1C1C] text-[#111111] dark:text-[#F4F1EA]"
                      >
                        {type}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={16}
                    aria-hidden="true"
                    className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#111111]/55 dark:text-[#F4F1EA]/55"
                  />
                </div>
              </div>

              {/* Affected Page */}
              <div>
                <label htmlFor="bug-affected-page" className={labelClass}>
                  Affected Page
                </label>
                <input
                  id="bug-affected-page"
                  name="affectedPage"
                  type="text"
                  value={affectedPage}
                  onChange={(e) => setAffectedPage(e.target.value)}
                  placeholder="Where did you encounter this issue?"
                  className={inputBaseClass}
                />
              </div>

              {/* Subject */}
              <div>
                <label htmlFor="bug-subject" className={labelClass}>
                  Subject
                </label>
                <input
                  id="bug-subject"
                  name="subject"
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Briefly summarize the issue"
                  className={inputBaseClass}
                />
              </div>

              {/* Description */}
              <div>
                <label htmlFor="bug-description" className={labelClass}>
                  Description
                </label>
                <textarea
                  id="bug-description"
                  name="description"
                  required
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Tell us what happened and what you expected instead..."
                  className={`${inputBaseClass} resize-y min-h-[100px]`}
                />
              </div>

              {/* Email Address (Optional) */}
              <div>
                <label htmlFor="bug-email" className={labelClass}>
                  Email Address (Optional)
                </label>
                <input
                  id="bug-email"
                  name="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Where can we reach you?"
                  className={inputBaseClass}
                />
              </div>

              {/* Submit */}
              <button
                type="submit"
                disabled={submitting}
                className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl border-2 border-[#111111] dark:border-[#FF5A3D] bg-[#E5371F] dark:bg-[#FF5A3D] px-4 py-3 font-[family-name:var(--font-space-grotesk)] text-sm font-bold tracking-tight text-white dark:text-[#111111] shadow-[3px_3px_0_0_#111111] dark:shadow-[3px_3px_0_0_rgba(244,241,234,0.2)] transition-all duration-150 hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-0 active:translate-y-0 disabled:opacity-60 disabled:pointer-events-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5371F] dark:focus-visible:outline-[#FF5A3D]"
              >
                {submitting ? (
                  <>
                    <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                    <span>Sending...</span>
                  </>
                ) : (
                  <>
                    <Send size={15} aria-hidden="true" />
                    <span>Send report</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
