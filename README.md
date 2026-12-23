# Alteriq

> File conversion, without compromise.

Fast, private file converter built with **Next.js 16**, **React 19**, **WebAssembly**, and **Web Workers**. Conversions run **100% in your browser** — your files never leave your device.

---

## Highlights

- **100% Browser-Local Conversions** — No uploads, no accounts, no file retention. Verify directly in your browser Network tab.
- **Dedicated Web Workers & Local WASM** — Codecs and workers are copied locally at build time (`scripts/copy-assets.mjs`), with zero runtime CDN calls.
- **Single Conversion Registry** — Every supported pair in the UI comes from `src/converters/registry.ts`; unsupported pairs (including HEIC output) are hidden.
- **Smart Validation & Safety Limits** — Magic-byte + extension detection, file size caps, pixel-dimension limits for images, animated GIF first-frame notice, and batch concurrency capped at 2 to avoid tab out-of-memory crashes.
- **Frosted Glass UI & Animated Theme Wipe** — Dark/light theme toggle with a side-to-side View Transition wipe, fill hover effect, and mobile-friendly drag-and-drop queue.
- **Optional Hardened Server Backend** — Permissive-only FastAPI + internal-only Gotenberg stack (with Malayalam fonts) for server-side Office, OCR, and table extraction routes.

---

## Tech Stack

**Frontend (Browser-Only Core)**
- [Next.js 16](https://nextjs.org/) (App Router) + [React 19](https://react.dev/) + TypeScript
- [Tailwind CSS v4](https://tailwindcss.com/) + [Framer Motion](https://motion.dev/) + [Lucide React](https://lucide.dev/)
- [jSquash](https://github.com/jamsinclair/jSquash) (`@jsquash/jpeg`, `@jsquash/png`, `@jsquash/webp`, `@jsquash/avif`) — WASM image codecs
- [heic-to](https://github.com/hoppergee/heic-to) (`LGPL-3.0`, lazy-loaded) — HEIC decoding
- [gifenc](https://github.com/mattdesl/gifenc) & [gifuct-js](https://github.com/matt-way/gifuct-js) — GIF encoding/decoding
- [pdfjs-dist](https://github.com/mozilla/pdf.js) & [@cantoo/pdf-lib](https://github.com/cantoo/pdf-lib) — PDF reading, rendering & writing
- [SheetJS](https://cdn.sheetjs.com/) (`xlsx` `0.20.3`) — spreadsheet conversions
- [mammoth](https://github.com/mwilliamson/mammoth.js) & [docx](https://github.com/dolanmiu/docx) — DOCX read/write
- [JSZip](https://github.com/Stuk/jszip), [marked](https://github.com/markedjs/marked), [DOMPurify](https://github.com/cure53/DOMPurify)

**Optional Server Backend (`backend/`)**
- [FastAPI](https://fastapi.tiangolo.com/) (Python 3.11, non-root `appuser`, `read_only: true` container)
- [Gotenberg 8](https://gotenberg.dev/) on an `internal: true` Docker network with Malayalam fonts (`fonts-noto-core`, `fonts-lohit-mlym`)
- [OCRmyPDF](https://github.com/ocrmypdf/OCRmyPDF) (`--output-type pdf --optimize 0`), [pdfplumber](https://github.com/jsvine/pdfplumber), [Poppler](https://poppler.freedesktop.org/), [Pandoc](https://pandoc.org/), `python-docx`, `python-pptx`, `openpyxl`, `Pillow`

---

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) 20+
- [Git](https://git-scm.com/)
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) *(optional — only for `backend/`)*

### Run the Frontend

```bash
git clone https://github.com/sougandhhhhh/Alteriq.git
cd Alteriq
npm install
npm run dev
```

Open **[http://localhost:3000](http://localhost:3000)**. `predev` and `prebuild` automatically copy version-matched `pdf.worker.min.mjs`, local jSquash `.wasm` files, and the `heic-to` license notice into `public/`.

### Run the Optional Backend (Docker)

```bash
docker compose up --build -d
```

See [backend/.env.example](backend/.env.example) for `ALLOWED_ORIGINS`, file/page limits, concurrency, timeouts, and rate limiting.

---

## Project Structure

```text
public/
  logo.png, logo-dark.png    Transparent Alteriq logo (light & dark variants)
  support-icon.png           Support jar icon
  workers/                   Version-matched pdf.js worker (copied at build)
  wasm/                      Local jSquash WASM codecs (no runtime CDN calls)
  licenses/                  heic-to LGPL-3.0 license notice

scripts/
  copy-assets.mjs            Copies local worker, WASM, and license files

src/
  app/                       Next.js App Router pages (/, /tools, /convert/[format], ...)
  components/                Navbar, Footer, ThemeProvider, SupportModal
  converters/                Single registry + lazy-loaded converter families & workers
  hooks/                     useClientConvert (progress, cancel, notices)

backend/
  Dockerfile                 Non-root FastAPI + Poppler + Pandoc + OCRmyPDF + Malayalam fonts
  Dockerfile.gotenberg       Gotenberg 8 + Malayalam fonts (internal network only)
  app/                       FastAPI routes, security validators, conversion services
```

---

## Attribution & Licenses

- **Code:** MIT
- **HEIC decoding:** `heic-to` is licensed under **LGPL-3.0** (full notice bundled at `/licenses/heic-to-LGPL-3.0.txt`).
- **Support icon:** Donation icon by **Made by Made** from [The Noun Project](https://thenounproject.com/icon/donation-1148967/).
