"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { listAllPairs } from "@/converters/registry";

const TOTAL_PAIRS = listAllPairs().length;

export default function TermsPage() {
  const sections = [
    {
      title: "1. Acceptance of Terms",
      paras: ['By accessing or using Alteriq (the "Service"), you agree to be bound by these Terms of Service. If you disagree with any part of these terms, you may not use the Service.'],
      items: [] as string[],
    },
    {
      title: "2. Description of Service",
      paras: [`Alteriq is a free, 100% browser-local file conversion platform supporting ${TOTAL_PAIRS} verified conversion pairs across documents, spreadsheets, presentations, images, e-books, text, data, OCR, archives, audio, and video. All conversions run directly in your browser using WebAssembly (WASM), Canvas, and JavaScript libraries — no file uploads or account registration are required. The Service is provided free of charge for personal, educational, and commercial use.`],
      items: [] as string[],
    },
    {
      title: "3. Acceptable Use",
      paras: ["You agree to use the Service only for lawful purposes. You must not:"],
      items: [
        "Process or distribute files that infringe on third-party copyrights or intellectual property rights",
        "Attempt to overload, abuse, or spam the website or the Report a bug submission endpoint",
        "Attempt to reverse-engineer, disrupt, or exploit the Service infrastructure",
        "Use the Service for any unlawful or malicious activity",
      ],
    },
    {
      title: "4. File Responsibility",
      paras: ["You are solely responsible for the files you convert on your device. By using the Service, you confirm that you have the right to process and convert that content. Because conversions run locally in your browser, Alteriq never receives, inspects, or stores your files."],
      items: [] as string[],
    },
    {
      title: "5. Service Availability",
      paras: ["Alteriq is provided on an as-is and as-available basis. We do not guarantee 100% uptime. The Service may be temporarily unavailable due to maintenance, updates, or factors outside our control. We reserve the right to modify or discontinue any feature or supported format at any time without notice."],
      items: [] as string[],
    },
    {
      title: "6. Device & File Size Limits",
      paras: ["Because all conversions execute locally inside your browser, there are no server-side upload limits. Maximum file size and conversion speed depend on your device's available memory, CPU, and browser capabilities."],
      items: [] as string[],
    },
    {
      title: "7. Disclaimer of Warranties",
      paras: ["The Service is provided without warranties of any kind, express or implied, including but not limited to merchantability, fitness for a particular purpose, or non-infringement. Alteriq does not warrant that conversion output will be error-free or preserve 100% formatting fidelity in every case."],
      items: [] as string[],
    },
    {
      title: "8. Limitation of Liability",
      paras: ["To the maximum extent permitted by applicable law, Alteriq shall not be liable for any indirect, incidental, special, consequential, or punitive damages arising from your use of the Service, including loss of data, loss of profits, or any other damages even if advised of the possibility of such damages."],
      items: [] as string[],
    },
    {
      title: "9. Bug Reports & Voluntary Support",
      paras: ["If you voluntarily submit a bug report through the Report a bug form, you grant us permission to use the submitted details to diagnose issues and improve Alteriq. Optional UPI donations made via the Support modal are voluntary and non-refundable."],
      items: [] as string[],
    },
    {
      title: "10. Changes to Terms & Governing Law",
      paras: ["We reserve the right to update these Terms at any time. Continued use of the Service following any changes constitutes your acceptance of the revised terms. The Last updated date at the bottom of this page indicates when the most recent revision was made. These Terms shall be governed by and construed in accordance with applicable laws."],
      items: [] as string[],
    },
  ];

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

        <div className="mb-8 sm:mb-10">
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight leading-none">
            Terms of <span className="gradient-brand-text">Service</span>
          </h1>
        </div>

        <div className="h-px bg-border/40 mb-8 sm:mb-12" />

        {sections.map((section) => (
          <div key={section.title} className="mb-8 sm:mb-11">
            <h2 className="text-fluid-xl sm:text-fluid-2xl font-bold tracking-tight text-foreground mb-3 sm:mb-4">{section.title}</h2>
            {section.paras.map((p, i) => (
              <p key={i} className="text-fluid-sm sm:text-fluid-base text-muted-foreground leading-relaxed mb-3">{p}</p>
            ))}
            {section.items.length > 0 && (
              <ul className="list-disc pl-4 sm:pl-6 flex flex-col gap-2 sm:gap-2.5 mt-2 text-fluid-sm sm:text-fluid-base text-muted-foreground leading-relaxed">
                {section.items.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            )}
          </div>
        ))}

        <p className="text-fluid-xs text-muted-foreground pt-6 border-t border-border/40">Last updated: December 2026</p>
      </main>

      <Footer />
    </div>
  );
}
