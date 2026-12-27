"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { listAllPairs } from "@/converters/registry";

const TOTAL_PAIRS = listAllPairs().length;

type Block =
  | { type: "p"; text: string }
  | { type: "ul"; items: string[] };

const SECTIONS: { title: string; content: Block[] }[] = [
  {
    title: "1. 100% Browser-Local Processing",
    content: [
      {
        type: "p",
        text: `All ${TOTAL_PAIRS} supported conversions on Alteriq run entirely in your browser using client-side JavaScript, Canvas, and WebAssembly (WASM) engines (such as pdf-lib, pdfjs-dist, ffmpeg, tesseract.js, libheif-js, and jSquash). Your files never leave your device — no file upload occurs.`,
      },
    ],
  },
  {
    title: "2. Information We Collect",
    content: [
      { type: "p", text: "Alteriq is designed to work without collecting personal data:" },
      {
        type: "ul",
        items: [
          "File Conversion Data: None. No account, sign-up, or file upload is required to convert files.",
          "Bug Reports (Optional): If you choose to submit a report via the Report a bug form, we collect only the details you enter (report type, affected page, subject, description, and optional email address) so we can investigate and reply if needed.",
        ],
      },
    ],
  },
  {
    title: "3. Zero File Retention",
    content: [
      {
        type: "p",
        text: "Because all conversions happen locally on your device, Alteriq has no file-storage database, no cloud file bucket, and no server-side access to your documents, images, spreadsheets, or media at any time.",
      },
    ],
  },
  {
    title: "4. Local Storage & Cookies",
    content: [
      {
        type: "p",
        text: "Alteriq does not use advertising cookies or cross-site tracking. We store only minimal browser localStorage values on your device — specifically your theme preference (dark or light) and the support prompt cooldown timestamp — which are never transmitted to our servers.",
      },
    ],
  },
  {
    title: "5. Third-Party Services",
    content: [
      { type: "p", text: "Alteriq uses minimal infrastructure to serve the web app and handle optional bug reports:" },
      {
        type: "ul",
        items: [
          "Vercel — hosts the web application and serves static/WASM assets.",
          "Telegram Bot API — delivers voluntary submissions from the Report a bug modal to our private bug-tracking group. Converted files and file contents are never sent to any third party.",
        ],
      },
    ],
  },
  {
    title: "6. Security",
    content: [
      {
        type: "p",
        text: "All website traffic and optional bug report submissions are encrypted in transit over HTTPS (TLS). Because file processing happens locally in your browser sandbox, your files remain under your direct control.",
      },
    ],
  },
  {
    title: "7. Children's Privacy",
    content: [
      {
        type: "p",
        text: "Alteriq does not knowingly collect any personal information from children under the age of 13. The conversion tools require no registration or personal details.",
      },
    ],
  },
  {
    title: "8. Changes to This Policy",
    content: [
      {
        type: "p",
        text: "We may update this Privacy Policy from time to time. Changes will be reflected by the 'Last updated' date at the bottom of this page. Continued use of Alteriq after changes constitutes acceptance of the updated policy.",
      },
    ],
  },
];

export default function PrivacyPage() {
  return (
    <div className="flex flex-col min-h-screen relative overflow-hidden text-foreground transition-colors duration-300">
      <Navbar />

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-16">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground mb-6 transition-colors"
        >
          <ArrowLeft size={14} aria-hidden="true" /> Home
        </Link>

        {/* Hero */}
        <div className="mb-8 sm:mb-10">
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight leading-none">
            Privacy <span className="gradient-brand-text">Policy</span>
          </h1>
        </div>

        <div className="h-px bg-border/40 mb-8 sm:mb-12" />

        {/* Sections */}
        {SECTIONS.map((section) => (
          <div key={section.title} className="mb-8 sm:mb-11">
            <h2 className="text-fluid-xl sm:text-fluid-2xl font-bold tracking-tight text-foreground mb-3 sm:mb-4">{section.title}</h2>
            {section.content.map((block, bi) =>
              block.type === "p" ? (
                <p key={bi} className="text-fluid-sm sm:text-fluid-base text-muted-foreground leading-relaxed mb-3">{block.text}</p>
              ) : (
                <ul key={bi} className="list-disc pl-4 sm:pl-6 flex flex-col gap-2 sm:gap-2.5 mt-2 text-fluid-sm sm:text-fluid-base text-muted-foreground leading-relaxed">
                  {block.items.map((item, ii) => (
                    <li key={ii}>{item}</li>
                  ))}
                </ul>
              )
            )}
          </div>
        ))}

        <p className="text-fluid-xs text-muted-foreground pt-6 border-t border-border/40">Last updated: December 2026</p>
      </main>

      <Footer />
    </div>
  );
}
