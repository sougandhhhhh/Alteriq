"use client";

import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";

export default function TermsPage() {
  const sections = [
    {
      title: "1. Acceptance of Terms",
      paras: ['By accessing or using Alteriq (the "Service"), you agree to be bound by these Terms of Service. If you disagree with any part of these terms, you may not use the Service.'],
      items: [] as string[],
    },
    {
      title: "2. Description of Service",
      paras: ["Alteriq is a free, browser-based file conversion platform that converts documents, spreadsheets, presentations, and images between 68+ formats. The Service uses a dual architecture: Tier 1 conversions (images, text, DOCX→TXT, XLSX→CSV/JSON, HTML→PDF, and similar) run entirely in your browser using Canvas, WASM, and JavaScript libraries — no file upload required. Tier 2-4 conversions use server-side professional engines (LibreOffice, Camelot, OCRmyPDF) for complex formatting. The Service is provided free of charge for personal and educational use."],
      items: [] as string[],
    },
    {
      title: "3. Acceptable Use",
      paras: ["You agree to use the Service only for lawful purposes. You must not:"],
      items: [
        "Upload files containing malware, viruses, or malicious code",
        "Convert, distribute, or process files that infringe on third-party copyrights or intellectual property rights",
        "Attempt to overload, exploit, or reverse-engineer the Service infrastructure",
        "Use automated scripts to submit large volumes of conversion requests without permission",
        "Upload files containing illegal content of any kind",
      ],
    },
    {
      title: "4. File Upload Responsibility",
      paras: ["You are solely responsible for the files you upload. By uploading a file, you confirm that you have the right to convert and download that content. Alteriq does not inspect, store, or review the contents of uploaded files beyond what is necessary for conversion processing."],
      items: [] as string[],
    },
    {
      title: "5. Service Availability",
      paras: ["Alteriq is provided on an as-is and as-available basis. We do not guarantee 100% uptime. The Service may be temporarily unavailable due to maintenance, updates, or factors outside our control. We reserve the right to modify or discontinue the Service at any time without notice."],
      items: [] as string[],
    },
    {
      title: "6. File Size & Rate Limits",
      paras: ["Server-side conversions: individual files are limited to 50 MB per upload. Client-side (browser) conversions: no file size limit — your device memory is the only constraint. We reserve the right to implement rate limits on server-side conversions to ensure fair access for all users. Abuse of the Service may result in IP-level restrictions."],
      items: [] as string[],
    },
    {
      title: "7. Disclaimer of Warranties",
      paras: ["The Service is provided without warranties of any kind, express or implied, including but not limited to merchantability, fitness for a particular purpose, or non-infringement. Alteriq does not warrant that conversion output will be perfectly accurate or maintain 100% fidelity in all cases."],
      items: [] as string[],
    },
    {
      title: "8. Limitation of Liability",
      paras: ["To the maximum extent permitted by applicable law, Alteriq shall not be liable for any indirect, incidental, special, consequential, or punitive damages arising from your use of the Service, including loss of data, loss of profits, or any other damages even if advised of the possibility of such damages."],
      items: [] as string[],
    },
    {
      title: "9. Changes to Terms",
      paras: ["We reserve the right to update these Terms at any time. Continued use of the Service following any changes constitutes your acceptance of the revised terms. The Last Updated date at the bottom of this page indicates when the most recent revision was made."],
      items: [] as string[],
    },
    {
      title: "10. Governing Law",
      paras: ["These Terms shall be governed by and construed in accordance with applicable laws. Any disputes arising under these terms shall be subject to the jurisdiction of applicable courts."],
      items: [] as string[],
    },
  ];

  return (
    <div className="flex flex-col min-h-screen relative overflow-hidden text-foreground transition-colors duration-300">
      <Navbar />

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-16">
        <div className="mb-8 sm:mb-10">
          <h1 className="text-fluid-3xl sm:text-fluid-4xl md:text-fluid-5xl font-extrabold tracking-tight leading-none text-balance">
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

        <p className="text-fluid-xs text-muted-foreground pt-6 border-t border-border/40">Last updated: June 2026</p>
      </main>

      <Footer />
    </div>
  );
}