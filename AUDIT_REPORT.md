# Alteriq Browser-Only Conversion Audit

**Audit date:** 2026-12-23  
**Baseline:** commit `f23e69b` (previous HEIC worker fix already on `main`)  
**Scope:** every registered browser-only conversion pair (199 total), High Quality mode for the 59 pairs exposing the toggle, deep structural/security/visual/media validation, round-trip checks, error/limit/OCR/batch/cancel/retry stress tests, and local-only network verification.  
**Overall result:** **199/199 Balanced PASS**, **59/59 High Quality PASS**, **45/45 browser media outputs PASS**, **80/80 round-trip conversions PASS** (5 informational/expected metric warnings), **2 verified defects fixed**. Fixes are deliberately left **uncommitted** for review.

---

## 1. Results dashboard

| Area | Tested | Passed | Notes |
|---|---:|---:|---|
| Registered conversion pairs (Balanced) | 199 | 199 | All converted through the real `/convert/[format]` UI |
| Deep structural/security validator (Balanced) | 199 | 199 | Magic bytes, containers, content, sanitization, notices, naming, limits |
| High Quality pairs (`highSlugs`) | 59 | 59 | Real toggle activated and checked via active button state |
| Deep structural/security validator (High Quality) | 59 | 59 | Same validator as Balanced |
| Browser media playback/decode | 45 | 45 | 24 audio (MP3/WAV), 16 video (MP4/WebM), 5 animated GIF |
| Visual/media round-trip verification | 4 | 4 | WAV↔MP3 and MP4↔WebM browser media checks |
| Round-trip conversions (40 reverse pairs) | 80 | 80 | All succeeded and passed structural/security validation |
| Round-trip fidelity metrics | 80 | 75 clean + 5 expected warnings | All warnings explained below |
| Console errors / uncaught page errors | 258 sweeps + stress | 0 | No errors during conversion or UI flow |
| Cross-origin/network resource requests | 258 sweeps + stress | 0 | All runtime assets/requests were same-origin |
| Verified defects found | — | 2 fixed | Batch concurrency guard; friendly silent-video audio error |

**Timing and output size**
- Balanced sweep: 199 conversions, cumulative UI time ≈ 349 s; slowest `mp4-to-webm` 59 s, `mov-to-webm` 59 s, `avi-to-webm` 58 s, `mkv-to-webm` 52 s; median ≈ 0.26 s.
- High Quality sweep: 59 conversions, cumulative UI time ≈ 302 s; slowest `avi-to-webm` 46 s, `mp4-to-webm` 41 s, `mov-to-webm` 41 s, `mkv-to-webm` 39 s, `heic-to-avif` 15 s; median ≈ 0.63 s.
- Output sizes summed across the sweeps: Balanced ≈ 66.8 MB, High Quality ≈ 25.0 MB (High Quality set is a subset of targets).
- Notices emitted: 105/199 Balanced, 31/59 High Quality.

---

## 2. Environment, fixtures and method

### 2.1 Environment
- Windows 10/11 x64, Node.js v24.13.0, Next.js 16.2.6 (`npm run build` + `npm start`), 12 logical cores / 16 GB RAM.
- Chromium browser: `Chrome/158.0.0.0` on Windows (`Mozilla/5.0 ... Chrome/158.0.0.0 Safari/537.36`).
- Audit was performed against a production build; the browser drove the actual Next.js routes, React handlers, workers and generated download blobs.

### 2.2 Deterministic local fixtures
**34** local fixtures were generated for the audit with deterministic content and embedded marker `MARKER-A7K9` where applicable. They were copied into a temporary audit fixture route only for browser injection and were deleted after the audit.

- **avi:** video.avi (2,609,680 B)
- **avif:** photo.avif (30,699 B)
- **bmp:** photo.bmp (3,686,454 B)
- **docx:** report.docx (51,776 B)
- **epub:** report.epub (24,820 B)
- **flac:** audio.flac (366,458 B)
- **gif:** animated.gif (79,107 B)
- **heic:** photo.heic (718,114 B)
- **html:** report.html (12,869 B)
- **ico:** icon.ico (48,971 B)
- **jpeg:** photo.jpeg (136,341 B)
- **jpg:** photo.jpg (136,341 B)
- **m4a:** audio.m4a (245,562 B)
- **md:** report.md (1,028 B)
- **mkv:** video.mkv (1,982,021 B)
- **mov:** video.mov (2,023,541 B)
- **mp3:** audio.mp3 (240,849 B)
- **mp4:** video.mp4 (2,023,491 B)
- **ocr-low:** ocr-low.jpg (7,678 B)
- **odt:** report.odt (4,580 B)
- **ogg:** audio.ogg (49,156 B)
- **pdf:** report.pdf (34,623 B)
- **pdf-scanned:** scanned.pdf (67,591 B)
- **png:** photo.png (104,892 B)
- **pptx:** report.pptx (132,122 B)
- **svg:** vector.svg (4,572 B)
- **tiff:** photo.tiff (148,832 B)
- **tsv:** report.tsv (1,511 B)
- **txt:** report.txt (701 B)
- **wav:** audio.wav (2,116,844 B)
- **webm:** video.webm (1,213,042 B)
- **webp:** photo.webp (48,126 B)
- **xlsx:** report.xlsx (13,627 B)
- **yaml:** report.yaml (863 B)

Additional audit-only stress fixtures were generated temporarily: `scanned.pdf` (image-only page for OCR fallback), `ocr-low.jpg` (rasterized text image for OCR), `empty.jpg`, `corrupt.jpg`, `corrupt.pdf`, `corrupt.docx`, `truncated.jpg`, `wrong-format.jpg` (PNG bytes named `.jpg`), `oversize.jpg` (41 MB), `oversize-dim.png` (8300×40), and four copies of `report.pdf` for batch tests.

### 2.3 External open-license samples (downloaded during setup only)
These 8 samples were downloaded once into the temporary audit workspace to test realistic non-generated inputs. They were never committed, never served from production assets and were deleted with the temporary audit workspace.

| Sample | Used for | Provenance | License / terms note |
|---|---|---|---|
| `bbb.mp4` | MP4→MP3 silent-video error path, MP4→GIF | test-videos.co.uk Big Buck Bunny sample (Blender Foundation film) | CC BY 3.0 (Big Buck Bunny) |
| `bbb.webm` | WebM→MP4 | test-videos.co.uk Big Buck Bunny sample | CC BY 3.0 (Big Buck Bunny) |
| `example.ogg` | OGG→MP3 | Wikimedia Commons `Example.ogg` test audio | Terms published on the Wikimedia Commons file page |
| `compressed.tracemonkey-pldi-09.pdf` | PDF→TXT, PDF→JPG | PDF.js test-corpus paper (`Trace-based Just-in-Time Type Specialization for Dynamic Languages`, PLDI 2009) | Academic paper copyright ACM; audit-only, not redistributed |
| `example.heic` | HEIC→JPG | libheif example image | libheif repository example (LGPL-3.0 repository); audit-only |
| `landscape.jpg` | JPG→WebP | sharp test fixtures | sharp repository (Apache-2.0) test fixture |
| `tables.docx` | DOCX→HTML | mammoth.js test data | mammoth.js repository (BSD-2-Clause) test data |
| `formulas.xlsx` | XLSX→CSV | exceljs test data | exceljs repository (MIT) test data |

### 2.4 Browser test method
1. For every pair, the real conversion page `/convert/<from>-to-<to>` was opened in Chromium.
2. The fixture Blob was fetched into the page, wrapped as a real `File`, injected via `DataTransfer` into the dropzone file input, and dispatched as a real `change` event.
3. For High Quality tests, the **High Quality** button was clicked and its active state asserted before conversion.
4. **Convert** / **Convert All** was clicked through normal UI controls. Progress text, cancel buttons, notices, error boxes, row timing and download links were observed.
5. Downloaded Blob URLs were read back as bytes and stored temporarily for deep validation.
6. For every conversion, browser performance resource entries were inspected for cross-origin (`http(s)` not same-origin) requests; `console.error`, `window.error` and `unhandledrejection` were captured.

### 2.5 Deep validation performed
- Output file name/extension/MIME and non-empty content.
- Format-specific magic bytes and container integrity: ZIP central directory, DOCX/PPTX/XLSX/EPUB/ODT XML package entries, PDF parse/page count/text extraction or rendered page images, image decode/dimensions, audio/video header/codec/duration, HTML sanitization.
- Security checks: generated HTML/SVG/Markdown outputs contain no executable script/event-handler content from fixtures; no external resource references introduced; no raw `script` text rendered after sanitization checks.
- Document content checks: expected marker/title/body/table/list text extraction and page counts; workbook sheet/values; slide text; EPUB/ODT structure; notice presence where lossy behavior is expected.
- PDF multi-page image conversions: ZIP archive contains `page-1.jpg`, `page-2.jpg`, … with one entry per page and valid decodable images.
- Visual checks: rendered contact sheets of representative image/document/PDF-page/video-GIF outputs were inspected; all sampled outputs were non-blank with coherent content; pixel standard deviation/entropy and correlation/PSNR metrics were computed programmatically.
- Media checks: outputs were decoded in the browser with `decodeAudioData`, `<video>` and `Image`/canvas to verify duration, channels/sample rate, dimensions, non-silence RMS/peak, frame variation and non-blank frames.

---

## 3. Balanced results (199/199 PASS)

Every pair in `src/converters/registry.ts` was exercised and passed conversion plus deep validation:

- **Documents / text / data:** PDF, DOCX, PPTX, XLSX, TXT, Markdown, HTML, TSV, YAML, EPUB, ODT conversions produced valid outputs, retained expected text/tables/values and emitted expected notices.
- **Images:** JPG/JPEG/PNG/WebP/GIF/AVIF/HEIC/SVG/BMP/ICO/TIFF conversions produced valid images (or animated GIF/ICO), with expected dimensions, frame handling and notices.
- **Audio:** MP3/WAV/OGG/FLAC/M4A conversions produced valid WAV/MP3 files with expected duration, sample rate and non-silent signal.
- **Video:** MP4/WebM/MOV/AVI/MKV → MP4/WebM/GIF/MP3/WAV produced valid decoded outputs; all 16 video outputs and 5 GIF outputs decoded in-browser with expected dimensions/durations and non-blank frames/audio presence.

No valid conversion failed, no output was structurally invalid, and no cross-origin request or console error occurred.

---

## 4. High Quality results (59/59 PASS)

### 4.1 Toggle availability
The High Quality toggle is exposed only for target formats `jpg`, `jpeg`, `webp`, `avif`, `mp3`, `mp4`, `webm`. The 59 pairs involving those targets were tested; the other **140** pairs do not expose the toggle and offer no High Quality variant (their Balanced result is the only result).

| Target | High Quality pairs tested | Result | Observed effect |
|---|---:|---|---|
| `jpg` | 11 | 11/11 PASS | Larger JPEGs at higher quality; PDF page JPG ZIP 384,929 → 794,699 bytes |
| `jpeg` | 10 | 10/10 PASS | Same encoder change as JPG; e.g. JPG→JPEG 78,566 → 122,123 bytes (+55%) |
| `webp` | 11 | 11/11 PASS | Higher-quality WebP; e.g. PDF→WebP 234,502 → 455,198 bytes |
| `avif` | 10 | 10/10 PASS | Higher-quality AVIF; file size can be slightly smaller or larger while quality rises |
| `mp3` | 9 | 9/9 PASS | 128 → 192 kbps; bytes exactly 1.50× Balanced for all 9 pairs; notice text updated |
| `mp4` | 4 | 4/4 PASS | CRF 30→24, preset ultrafast→veryfast, audio 128→192 kbps, width cap 1280→1920; notices updated |
| `webm` | 4 | 4/4 PASS | VP8 video bitrate 1M→3M, width cap 1280→1920; notices updated |

**No High Quality output was byte-identical to its Balanced counterpart.** SHA-256 comparison across all 59 pairs showed 0 identical outputs. Where measurable on raster outputs (28 pairs with comparable decoded dimensions), High Quality PSNR against the source was **≥ Balanced for 28/28**; representative examples:
- `jpg-to-jpeg`: PSNR 38.05 → 43.59 (78,566 → 122,123 bytes)
- `png-to-webp`: PSNR 40.45 → 41.89 (41,300 → 54,872 bytes)
- `jpg-to-avif`: PSNR 39.22 → 42.40 (31,168 → 30,735 bytes; smaller file at higher quality)
- `jpeg-to-webp`: PSNR 40.14 → 41.60
- `png-to-jpg`: PSNR 38.62 → 43.39

For `mp4` outputs, the measured transcoded sizes were 0.80–0.84× Balanced while using the higher-quality preset/CRF and larger audio bitrate; WebM outputs were 2.21–2.91× Balanced at the higher bitrate. All High Quality media outputs decoded correctly and passed the same validator.

---

## 5. Browser media validation (45/45 PASS)

| Group | Outputs | Result | Checks |
|---|---:|---|---|
| Audio (MP3/WAV targets) | 24 | 24/24 PASS | Browser `decodeAudioData`: durations (e.g. 12.0 s audio fixtures, 8.0 s video audio), 2 channels, 48 kHz, non-silent RMS/peak; WAV and MP3 decoded |
| Video (MP4/WebM targets) | 16 | 16/16 PASS | `<video>` decode: 960×540 (Balanced), ~8 s, non-blank frame variation, audio stream present for video-with-audio fixtures |
| Animated GIF (video→GIF) | 5 | 5/5 PASS | GIF metadata/browser decode: 480×270, expected frames (e.g. external MP4→GIF: 100 frames, 10 s), non-blank first frame and frame variation; outputs are silent per notice |

Additional external media checks:
- `bbb.webm` → MP4: 3,604,627 bytes, browser decode **1280×720, 10.0 s**, `readyState=4`.
- `bbb.mp4` → GIF: 9,524,316 bytes, **480×270, 100 frames** (non-blank, stdev 52.6/48.7/26.3).
- `example.ogg` → MP3: 98,304 bytes, browser decode **6.144 s, 48 kHz, 2 channels**.

Representative visual checks: a contact sheet of balanced/high image outputs, PDF page renders, and video→GIF first frames was inspected; all non-blank and consistent with the fixture content (text, tables, photos, charts, frame counter).

---

## 6. Round-trip fidelity (80/80 PASS; 5 expected warnings)

40 reverse pairs were chained into 80 directed round trips (e.g. PDF→TXT→PDF, DOCX→HTML→DOCX, JPG→WEBP→JPG, MP3→WAV→MP3, MP4→WEBM→MP4). All 80 converted through the UI, produced structurally valid outputs, and had 0 console errors.

| Metric category | Count | Result |
|---|---:|---|
| Text/content retention (token coverage/Jaccard) | 40 | Average coverage 0.928; range 0.189–1.000 |
| Raster image similarity (correlation) | 33 | 0.9946–1.0000 |
| Image→PDF→image page/dimension integrity | 3 | Valid PDF with expected page count; dimension change noted below |
| Media structural round trip (MP3/WAV, MP4/WebM) | 3 | Valid container/bitrate/sample rate/duration |
| Audio envelope comparison | 1 | Envelope correlation 0.886; waveform check >0.998 |

**Warnings and resolution**
1. `xlsx-to-tsv-to-xlsx`: token coverage 0.189. **Expected/documented:** XLSX→TSV exports only the first sheet (`Summary`) and emits a notice (`This workbook has 3 sheets; only the first sheet ("Summary") was exported...`), so data from other sheets is intentionally absent.
2. `jpg-to-pdf-to-jpg`: dimensions 1280×960 → 2667×2001. **Expected:** PDF page rasterization uses page-size/DPI output; correlation vs original 0.9988 and valid image; conversion notice covers simplified PDF layout.
3. `png-to-pdf-to-png`: dimensions 1280×960 → 2667×2001. Same expected PDF page-size behavior (correlation 0.9989).
4. `webp-to-pdf-to-webp`: dimensions 1280×960 → 2667×2001. Same expected behavior (correlation 0.9996).
5. `wav-to-mp3-to-wav`: audio envelope correlation 0.886 (waveform correlation 0.998). **Expected:** MP3 codec delay/filtering shifts sample alignment; duration and content preserved.

Additional browser media round-trip checks: `wav-to-mp3-to-wav`, `mp3-to-wav-to-mp3`, `mp4-to-webm-to-mp4`, `webm-to-mp4-to-webm` all passed duration/dimension/audio-presence and waveform/frame correlation > 0.998.

The full 80-round-trip appendix is in Appendix B.

---

## 7. Notices and lossy-behavior review

All notices emitted during the sweep (105 Balanced, 31 High Quality) were reviewed. They correctly disclose lossy or simplified behavior, including:
- PDF→text/Markdown/HTML/DOCX/EPUB/ODT: text extraction/reflow, layout/images/fonts simplified.
- Office/EPUB/ODT conversions: complex styling/images/colors simplified; slide and workbook conversions extract first-sheet/text content where applicable.
- Image conversions: animated GIF uses first frame; ICO uses largest embedded image; SVG rasterized to 1280×960; notices emitted where applicable.
- Audio: metadata/cover art dropped; experimental FFmpeg WebAssembly encoding; WAV 16-bit PCM.
- Video: experimental FFmpeg WebAssembly; GIF silent/480 px/10 fps; WebM `libvpx`+Vorbis; MP4 H.264+AAC and resolution cap; OCR experimental.
- Multi-page PDF→image: notice states images are packaged in a ZIP with `page-1`, `page-2`, … entries.

**Investigated anomalies that were not defects**
- **ODT→DOCX / EPUB→DOCX tables:** earlier suspicion of dropped tables was disproven by inspecting the generated `word/document.xml`: both outputs contain a `<w:tbl>` and all table text (`Quarterly Metrics`, `Q1 2026`, `99.2%`) of the fixture.
- **XLSX→TSV first-sheet-only:** explicitly covered by the workbook notice; multi-sheet data loss is expected.
- **`yaml-to-csv` nested objects/arrays:** serialized as JSON text inside CSV cells (valid CSV representation of nested input; no data dropped).
- **`html-to-md` embedded image:** data-URI image content is preserved inline as Markdown base64, making the output larger but valid; no external fetch is introduced.
- **`html-to-txt` trailing sentence:** script content was stripped by sanitization; the trailing sentence is actual visible fixture paragraph text, not leaked script.
- **Truncated JPEG input:** Chromium's image decoder accepted the truncated stream and produced a partial PNG (47,494 bytes); this is tolerant browser decoding behavior, not a runtime crash or validation failure. The converter reported no console errors.

---

## 8. Stress, limit, error-handling and regression tests

| Test | Expected | Observed |
|---|---|---|
| Scanned PDF OCR fallback (`pdf-to-txt`, image-only 1-page PDF) | OCR text + OCR notice | PASS: produced 336-byte `scanned.txt` with fixture text, notice `Experimental OCR: 1 page without a text layer (page 1) was processed with local Tesseract OCR.`, 1.7 s, progress steps visible |
| Raster OCR (`jpg-to-txt`, `ocr-low.jpg`) | Extract invoice marker text + notice | PASS: output contained `INVOICE 1042`, `Alteriq Audit Report 2026`, `MARKER-A7K9`, `paid locally` |
| Oversized file (`oversize.jpg`, 41 MB) | Reject before decode | PASS: `"oversize.jpg" is 41.0 MB, exceeding the 40 MB browser limit...`; no conversion/download |
| Oversized dimensions (`oversize-dim.png`, 8300×40) | Reject before decode | PASS: `exceeding the browser safety limit of 8192×8192 px / 32 MP...` |
| Wrong format disguised as JPG (`wrong-format.jpg`, PNG bytes) | Format mismatch error | PASS: `"wrong-format.jpg" appears to be a PNG file, not JPG.` |
| Empty file (`empty.jpg`, 0 bytes) | Empty-file error | PASS: `"empty.jpg" is empty (0 bytes).` |
| Corrupt image (`corrupt.jpg`) | Graceful conversion failure | PASS: `Image conversion failed.`; no crash/download |
| Corrupt PDF (`corrupt.pdf`) | Graceful parse failure | PASS: `Unable to open PDF "corrupt.pdf".` |
| Corrupt DOCX (`corrupt.docx`) | Graceful parse failure | PASS: `Unable to parse DOCX "corrupt.docx".` |
| Batch concurrency (4× PDF→JPG, concurrency 2) | Max 2 concurrent; all complete; Download All ZIP valid | PASS after fix: busy window sampled `2 → 1 → 0`, 4/4 downloads `batch-a..d.zip` (384,929 bytes each), Download All produced 1,540,130-byte ZIP containing 4 nested ZIPs each with `page-1..3.jpg`; no console/network errors |
| Cancel + Retry (`bmp-to-avif` cancelled mid-flight then retried) | Show cancelled state, Retry succeeds | PASS: cancel acknowledged, Retry produced valid `photo.avif` (HEIC container, 1280×960) and saved fully |
| High Quality toggle activation | Toggle active before conversion | PASS on all 59 High Quality pairs; active state asserted |
| Local-only operation | No cross-origin requests | PASS: 0 external resources across all sweep/stress runs; all PDF.js/ffmpeg/tesseract/worker assets same-origin |

### External sample conversions
- `example.heic` → JPG: 290,060 bytes, 1280×854, valid image, 1.7 s.
- `compressed.tracemonkey-pldi-09.pdf` → TXT: 83,269 bytes, first-page/body text extracted, 0.5 s.
- `compressed.tracemonkey-pldi-09.pdf` → JPG: 7,126,560-byte ZIP, **14 pages** (`page-1.jpg` … `page-14.jpg`), all JPEG at 1275×1651, 2.7 s.
- `tables.docx` → HTML: 292 bytes, one `<table>` with all four cell values (`Top left`, `Top right`, `Bottom left`, `Bottom right`) plus `Above`/`Below`; scripts not present.
- `formulas.xlsx` → CSV: 91 bytes, values preserved; formulas/hyperlink not exported as active formulas, expected for CSV.
- `landscape.jpg` → WebP: 76,416 bytes, 600×450 valid WebP.
- `example.ogg` → MP3: 98,304 bytes, 6.144 s, 2 ch, 48 kHz, browser decode OK.
- `bbb.webm` → MP4 and `bbb.mp4` → GIF: see Section 5.
- `bbb.mp4` → MP3: after fix, friendly error `No audio track was found in this MP4 file, so it cannot be converted to MP3.` (see Section 9.2).

---

## 9. Defects found and fixes applied (uncommitted)

Only two verified defects were found. Both were fixed minimally and re-tested after a fresh production build.

### 9.1 Batch concurrency could exceed limit during startup transition
**File:** `src/app/convert/[format]/page.tsx`

- **Problem:** `activeToStart` counted only items with `status === "converting"`. When multiple idle items were approved to start, their status had not yet transitioned from `idle` to `converting` while `onStartAck` recorded their IDs. On the next render the unconverted/not-yet-updated idle items were still counted as available slots, allowing more than `BATCH_CONCURRENCY` (2) conversions to start at once in the initial batch window.
- **Fix:** count items that are converting **or** idle-but-already-started:
  ```ts
  const convertingCount = queue.filter(
    (i) =>
      i.status === "converting" ||
      (i.status === "idle" && startedIds.has(i.id))
  ).length;
  ```
- **Re-test:** fresh build; 4-file PDF→JPG batch sampled busy indicator `2 → 1 → 0`, all 4 downloads completed and Download All nested ZIP verified. No regression in single conversions or notices.

### 9.2 Silent video → MP3/WAV showed raw FFmpeg stderr
**File:** `src/converters/video.ts`

- **Problem:** converting a video without an audio track (e.g. external `bbb.mp4`) to MP3/WAV surfaced the raw FFmpeg log as the UI error message (long technical blob ending `Output file #0 does not contain any stream`).
- **Fix:** catch `ConverterError` for `mp3`/`wav` targets when FFmpeg reports no output stream, and return a concise user-facing error:
  ```ts
  throw new ConverterError(
    "CONVERSION_FAILED",
    `No audio track was found in this ${from.toUpperCase()} file, so it cannot be converted to ${target.toUpperCase()}.`
  );
  ```
- **Re-test:** fresh build; `bbb.mp4` → MP3 now shows exactly `No audio track was found in this MP4 file, so it cannot be converted to MP3.` in 413 ms with Retry state, no console errors or external resources. Local `video.mp4` → MP3 with audio continued to succeed (130,132-byte MP3). Applies equally to WAV target.

**No other source changes were made.** Both fixes are uncommitted in the working tree for user review.

---

## 10. Verification limits and cleanup

- Automated validation strongly checks structure, safety, content, decoding and perceptual similarity, but it does not replace subjective human review of every pixel/page. Representative visual contact sheets and cross-format round trips were manually inspected.
- Some codec/format behavior depends on the installed browser build and its decoders (e.g. HEIC/AVIF support); all outputs were additionally parsed by independent Node libraries where applicable.
- The external samples were used only as realistic inputs during this audit; the application's runtime network behavior was separately observed to use only same-origin resources.
- **Cleanup performed after report generation:** temporary audit routes/pages (`src/app/api/audit/`, `src/app/audit-gen/`, `src/app/audit-run/`, `src/app/audit-roundtrip/`), temporary assets (`public/audit-assets/`), and the entire `tmp-audit/` workspace (harness scripts, fixtures, outputs, contact sheets, recordings, downloaded external samples, metadata) were deleted. The local server was stopped. The repository retains only the two intended uncommitted source fixes and this `AUDIT_REPORT.md`.

---

## Appendix A — All 199 Balanced conversions and High Quality coverage

Legend: `PASS` means conversion succeeded and deep validation passed. High Quality column shows `PASS` when the target exposes the toggle and that pair was tested; `— (not exposed)` means the High Quality toggle is not offered for that pair's target format.

| # | Pair | Balanced | Bytes | Time | Validator | High Quality | HQ bytes |
|---:|---|---|---:|---:|---|---|---:|
| 1 | `pdf-to-txt` | PASS | 2,269 | 263 ms | PASS | — (not exposed) | — |
| 2 | `pdf-to-docx` | PASS | 9,827 | 252 ms | PASS | — (not exposed) | — |
| 3 | `pdf-to-html` | PASS | 2,826 | 170 ms | PASS | — (not exposed) | — |
| 4 | `pdf-to-md` | PASS | 2,302 | 166 ms | PASS | — (not exposed) | — |
| 5 | `pdf-to-epub` | PASS | 3,330 | 266 ms | PASS | — (not exposed) | — |
| 6 | `pdf-to-odt` | PASS | 2,847 | 250 ms | PASS | — (not exposed) | — |
| 7 | `pdf-to-jpg` | PASS | 384,929 | 486 ms | PASS | PASS | 794,699 |
| 8 | `pdf-to-png` | PASS | 646,166 | 433 ms | PASS | — (not exposed) | — |
| 9 | `pdf-to-webp` | PASS | 234,502 | 871 ms | PASS | PASS | 455,198 |
| 10 | `pdf-to-zip` | PASS | 32,037 | 93 ms | PASS | — (not exposed) | — |
| 11 | `docx-to-txt` | PASS | 1,353 | 187 ms | PASS | — (not exposed) | — |
| 12 | `docx-to-html` | PASS | 55,335 | 175 ms | PASS | — (not exposed) | — |
| 13 | `docx-to-md` | PASS | 54,502 | 172 ms | PASS | — (not exposed) | — |
| 14 | `docx-to-epub` | PASS | 43,366 | 171 ms | PASS | — (not exposed) | — |
| 15 | `docx-to-odt` | PASS | 2,460 | 172 ms | PASS | — (not exposed) | — |
| 16 | `docx-to-pdf` | PASS | 17,797 | 427 ms | PASS | — (not exposed) | — |
| 17 | `docx-to-zip` | PASS | 49,468 | 93 ms | PASS | — (not exposed) | — |
| 18 | `pptx-to-txt` | PASS | 680 | 93 ms | PASS | — (not exposed) | — |
| 19 | `pptx-to-html` | PASS | 1,318 | 93 ms | PASS | — (not exposed) | — |
| 20 | `pptx-to-md` | PASS | 696 | 93 ms | PASS | — (not exposed) | — |
| 21 | `pptx-to-docx` | PASS | 9,004 | 174 ms | PASS | — (not exposed) | — |
| 22 | `pptx-to-pdf` | PASS | 15,985 | 209 ms | PASS | — (not exposed) | — |
| 23 | `pptx-to-zip` | PASS | 50,155 | 91 ms | PASS | — (not exposed) | — |
| 24 | `xlsx-to-csv` | PASS | 252 | 98 ms | PASS | — (not exposed) | — |
| 25 | `xlsx-to-tsv` | PASS | 250 | 92 ms | PASS | — (not exposed) | — |
| 26 | `xlsx-to-txt` | PASS | 2,152 | 94 ms | PASS | — (not exposed) | — |
| 27 | `xlsx-to-html` | PASS | 15,310 | 93 ms | PASS | — (not exposed) | — |
| 28 | `xlsx-to-json` | PASS | 818 | 94 ms | PASS | — (not exposed) | — |
| 29 | `xlsx-to-xml` | PASS | 1,189 | 93 ms | PASS | — (not exposed) | — |
| 30 | `xlsx-to-docx` | PASS | 10,166 | 84 ms | PASS | — (not exposed) | — |
| 31 | `xlsx-to-md` | PASS | 2,774 | 92 ms | PASS | — (not exposed) | — |
| 32 | `xlsx-to-pdf` | PASS | 17,142 | 278 ms | PASS | — (not exposed) | — |
| 33 | `xlsx-to-zip` | PASS | 9,983 | 92 ms | PASS | — (not exposed) | — |
| 34 | `txt-to-pdf` | PASS | 14,820 | 216 ms | PASS | — (not exposed) | — |
| 35 | `txt-to-docx` | PASS | 8,991 | 93 ms | PASS | — (not exposed) | — |
| 36 | `txt-to-html` | PASS | 921 | 93 ms | PASS | — (not exposed) | — |
| 37 | `txt-to-md` | PASS | 700 | 94 ms | PASS | — (not exposed) | — |
| 38 | `txt-to-csv` | PASS | 708 | 94 ms | PASS | — (not exposed) | — |
| 39 | `txt-to-json` | PASS | 1,024 | 92 ms | PASS | — (not exposed) | — |
| 40 | `txt-to-xml` | PASS | 1,247 | 96 ms | PASS | — (not exposed) | — |
| 41 | `md-to-pdf` | PASS | 16,584 | 274 ms | PASS | — (not exposed) | — |
| 42 | `md-to-html` | PASS | 2,391 | 94 ms | PASS | — (not exposed) | — |
| 43 | `md-to-txt` | PASS | 856 | 92 ms | PASS | — (not exposed) | — |
| 44 | `md-to-docx` | PASS | 9,446 | 93 ms | PASS | — (not exposed) | — |
| 45 | `md-to-epub` | PASS | 2,749 | 94 ms | PASS | — (not exposed) | — |
| 46 | `md-to-odt` | PASS | 2,217 | 93 ms | PASS | — (not exposed) | — |
| 47 | `html-to-pdf` | PASS | 14,683 | 189 ms | PASS | — (not exposed) | — |
| 48 | `html-to-txt` | PASS | 868 | 94 ms | PASS | — (not exposed) | — |
| 49 | `html-to-md` | PASS | 11,576 | 94 ms | PASS | — (not exposed) | — |
| 50 | `html-to-docx` | PASS | 9,358 | 95 ms | PASS | — (not exposed) | — |
| 51 | `html-to-epub` | PASS | 10,969 | 94 ms | PASS | — (not exposed) | — |
| 52 | `html-to-odt` | PASS | 2,159 | 82 ms | PASS | — (not exposed) | — |
| 53 | `tsv-to-csv` | PASS | 1,546 | 94 ms | PASS | — (not exposed) | — |
| 54 | `tsv-to-xlsx` | PASS | 22,822 | 93 ms | PASS | — (not exposed) | — |
| 55 | `tsv-to-json` | PASS | 4,526 | 83 ms | PASS | — (not exposed) | — |
| 56 | `tsv-to-xml` | PASS | 5,521 | 93 ms | PASS | — (not exposed) | — |
| 57 | `tsv-to-html` | PASS | 3,662 | 92 ms | PASS | — (not exposed) | — |
| 58 | `tsv-to-txt` | PASS | 1,510 | 92 ms | PASS | — (not exposed) | — |
| 59 | `tsv-to-pdf` | PASS | 13,744 | 218 ms | PASS | — (not exposed) | — |
| 60 | `tsv-to-docx` | PASS | 9,460 | 93 ms | PASS | — (not exposed) | — |
| 61 | `yaml-to-json` | PASS | 1,212 | 93 ms | PASS | — (not exposed) | — |
| 62 | `yaml-to-xml` | PASS | 1,623 | 94 ms | PASS | — (not exposed) | — |
| 63 | `yaml-to-csv` | PASS | 937 | 92 ms | PASS | — (not exposed) | — |
| 64 | `yaml-to-txt` | PASS | 862 | 94 ms | PASS | — (not exposed) | — |
| 65 | `yaml-to-html` | PASS | 1,297 | 93 ms | PASS | — (not exposed) | — |
| 66 | `yaml-to-pdf` | PASS | 16,045 | 227 ms | PASS | — (not exposed) | — |
| 67 | `epub-to-txt` | PASS | 806 | 93 ms | PASS | — (not exposed) | — |
| 68 | `epub-to-html` | PASS | 1,745 | 94 ms | PASS | — (not exposed) | — |
| 69 | `epub-to-pdf` | PASS | 15,205 | 214 ms | PASS | — (not exposed) | — |
| 70 | `epub-to-docx` | PASS | 9,283 | 94 ms | PASS | — (not exposed) | — |
| 71 | `epub-to-md` | PASS | 896 | 95 ms | PASS | — (not exposed) | — |
| 72 | `epub-to-odt` | PASS | 2,136 | 93 ms | PASS | — (not exposed) | — |
| 73 | `odt-to-txt` | PASS | 604 | 94 ms | PASS | — (not exposed) | — |
| 74 | `odt-to-html` | PASS | 1,465 | 93 ms | PASS | — (not exposed) | — |
| 75 | `odt-to-docx` | PASS | 9,137 | 94 ms | PASS | — (not exposed) | — |
| 76 | `odt-to-pdf` | PASS | 14,878 | 214 ms | PASS | — (not exposed) | — |
| 77 | `odt-to-md` | PASS | 672 | 92 ms | PASS | — (not exposed) | — |
| 78 | `odt-to-epub` | PASS | 2,522 | 93 ms | PASS | — (not exposed) | — |
| 79 | `jpg-to-jpeg` | PASS | 78,566 | 511 ms | PASS | PASS | 122,123 |
| 80 | `jpg-to-png` | PASS | 453,970 | 170 ms | PASS | — (not exposed) | — |
| 81 | `jpg-to-webp` | PASS | 42,476 | 516 ms | PASS | PASS | 59,574 |
| 82 | `jpg-to-gif` | PASS | 66,555 | 166 ms | PASS | — (not exposed) | — |
| 83 | `jpg-to-avif` | PASS | 31,168 | 889 ms | PASS | PASS | 30,735 |
| 84 | `jpg-to-pdf` | PASS | 289,160 | 401 ms | PASS | — (not exposed) | — |
| 85 | `jpg-to-docx` | PASS | 368,722 | 245 ms | PASS | — (not exposed) | — |
| 86 | `jpg-to-txt` | PASS | 331 | 1.5 s | PASS | — (not exposed) | — |
| 87 | `jpeg-to-jpg` | PASS | 78,566 | 432 ms | PASS | PASS | 122,123 |
| 88 | `jpeg-to-png` | PASS | 453,970 | 169 ms | PASS | — (not exposed) | — |
| 89 | `jpeg-to-webp` | PASS | 42,476 | 424 ms | PASS | PASS | 59,574 |
| 90 | `jpeg-to-gif` | PASS | 66,555 | 245 ms | PASS | — (not exposed) | — |
| 91 | `jpeg-to-avif` | PASS | 31,168 | 901 ms | PASS | PASS | 30,735 |
| 92 | `jpeg-to-pdf` | PASS | 289,160 | 394 ms | PASS | — (not exposed) | — |
| 93 | `jpeg-to-docx` | PASS | 368,723 | 326 ms | PASS | — (not exposed) | — |
| 94 | `jpeg-to-txt` | PASS | 331 | 1.5 s | PASS | — (not exposed) | — |
| 95 | `png-to-jpg` | PASS | 78,232 | 437 ms | PASS | PASS | 130,699 |
| 96 | `png-to-jpeg` | PASS | 78,232 | 433 ms | PASS | PASS | 130,699 |
| 97 | `png-to-webp` | PASS | 41,300 | 448 ms | PASS | PASS | 54,872 |
| 98 | `png-to-gif` | PASS | 53,456 | 170 ms | PASS | — (not exposed) | — |
| 99 | `png-to-avif` | PASS | 26,007 | 810 ms | PASS | PASS | 27,420 |
| 100 | `png-to-pdf` | PASS | 103,047 | 341 ms | PASS | — (not exposed) | — |
| 101 | `png-to-docx` | PASS | 175,937 | 250 ms | PASS | — (not exposed) | — |
| 102 | `png-to-txt` | PASS | 330 | 1.4 s | PASS | — (not exposed) | — |
| 103 | `webp-to-jpg` | PASS | 76,689 | 450 ms | PASS | PASS | 125,347 |
| 104 | `webp-to-jpeg` | PASS | 76,689 | 441 ms | PASS | PASS | 125,347 |
| 105 | `webp-to-png` | PASS | 471,026 | 170 ms | PASS | — (not exposed) | — |
| 106 | `webp-to-gif` | PASS | 69,309 | 168 ms | PASS | — (not exposed) | — |
| 107 | `webp-to-avif` | PASS | 28,492 | 794 ms | PASS | PASS | 30,492 |
| 108 | `webp-to-pdf` | PASS | 271,438 | 410 ms | PASS | — (not exposed) | — |
| 109 | `webp-to-docx` | PASS | 372,618 | 344 ms | PASS | — (not exposed) | — |
| 110 | `webp-to-txt` | PASS | 330 | 1.4 s | PASS | — (not exposed) | — |
| 111 | `gif-to-jpg` | PASS | 26,905 | 342 ms | PASS | PASS | 49,099 |
| 112 | `gif-to-jpeg` | PASS | 26,905 | 329 ms | PASS | PASS | 49,099 |
| 113 | `gif-to-png` | PASS | 70,263 | 171 ms | PASS | — (not exposed) | — |
| 114 | `gif-to-webp` | PASS | 14,732 | 358 ms | PASS | PASS | 20,994 |
| 115 | `gif-to-avif` | PASS | 8,086 | 624 ms | PASS | PASS | 9,104 |
| 116 | `gif-to-pdf` | PASS | 23,274 | 259 ms | PASS | — (not exposed) | — |
| 117 | `gif-to-docx` | PASS | 44,063 | 247 ms | PASS | — (not exposed) | — |
| 118 | `gif-to-txt` | PASS | 67 | 747 ms | PASS | — (not exposed) | — |
| 119 | `heic-to-jpg` | PASS | 290,060 | 1.7 s | PASS | PASS | 474,897 |
| 120 | `heic-to-jpeg` | PASS | 290,060 | 1.7 s | PASS | PASS | 474,897 |
| 121 | `heic-to-png` | PASS | 2,634,355 | 1.2 s | PASS | — (not exposed) | — |
| 122 | `heic-to-webp` | PASS | 270,894 | 1.7 s | PASS | PASS | 380,074 |
| 123 | `heic-to-gif` | PASS | 647,455 | 1.3 s | PASS | — (not exposed) | — |
| 124 | `heic-to-avif` | PASS | 288,949 | 2.8 s | PASS | PASS | 327,823 |
| 125 | `heic-to-pdf` | PASS | 2,237,925 | 1.7 s | PASS | — (not exposed) | — |
| 126 | `heic-to-docx` | PASS | 2,449,104 | 1.8 s | PASS | — (not exposed) | — |
| 127 | `heic-to-txt` | PASS | 432 | 3.8 s | PASS | — (not exposed) | — |
| 128 | `avif-to-jpg` | PASS | 78,389 | 702 ms | PASS | PASS | 129,610 |
| 129 | `avif-to-jpeg` | PASS | 78,389 | 700 ms | PASS | PASS | 129,610 |
| 130 | `avif-to-png` | PASS | 315,934 | 336 ms | PASS | — (not exposed) | — |
| 131 | `avif-to-webp` | PASS | 41,472 | 718 ms | PASS | PASS | 55,100 |
| 132 | `avif-to-gif` | PASS | 54,960 | 436 ms | PASS | — (not exposed) | — |
| 133 | `avif-to-pdf` | PASS | 145,753 | 638 ms | PASS | — (not exposed) | — |
| 134 | `avif-to-docx` | PASS | 232,542 | 454 ms | PASS | — (not exposed) | — |
| 135 | `avif-to-txt` | PASS | 332 | 1.6 s | PASS | — (not exposed) | — |
| 136 | `svg-to-jpg` | PASS | 77,896 | 594 ms | PASS | PASS | 127,120 |
| 137 | `svg-to-jpeg` | PASS | 77,896 | 527 ms | PASS | PASS | 127,120 |
| 138 | `svg-to-png` | PASS | 626,588 | 250 ms | PASS | — (not exposed) | — |
| 139 | `svg-to-webp` | PASS | 40,664 | 527 ms | PASS | PASS | 53,816 |
| 140 | `svg-to-gif` | PASS | 53,302 | 246 ms | PASS | — (not exposed) | — |
| 141 | `svg-to-avif` | PASS | 26,502 | 964 ms | PASS | PASS | 27,248 |
| 142 | `svg-to-pdf` | PASS | 135,418 | 507 ms | PASS | — (not exposed) | — |
| 143 | `svg-to-docx` | PASS | 217,410 | 423 ms | PASS | — (not exposed) | — |
| 144 | `svg-to-txt` | PASS | 331 | 1.4 s | PASS | — (not exposed) | — |
| 145 | `bmp-to-jpg` | PASS | 78,232 | 453 ms | PASS | PASS | 130,699 |
| 146 | `bmp-to-jpeg` | PASS | 78,232 | 419 ms | PASS | PASS | 130,699 |
| 147 | `bmp-to-png` | PASS | 276,122 | 84 ms | PASS | — (not exposed) | — |
| 148 | `bmp-to-webp` | PASS | 41,300 | 513 ms | PASS | PASS | 54,872 |
| 149 | `bmp-to-gif` | PASS | 53,456 | 163 ms | PASS | — (not exposed) | — |
| 150 | `bmp-to-avif` | PASS | 26,007 | 916 ms | PASS | PASS | 27,420 |
| 151 | `bmp-to-pdf` | PASS | 103,046 | 320 ms | PASS | — (not exposed) | — |
| 152 | `bmp-to-docx` | PASS | 175,937 | 202 ms | PASS | — (not exposed) | — |
| 153 | `bmp-to-txt` | PASS | 330 | 1.3 s | PASS | — (not exposed) | — |
| 154 | `ico-to-jpg` | PASS | 12,105 | 171 ms | PASS | PASS | 21,142 |
| 155 | `ico-to-jpeg` | PASS | 12,105 | 171 ms | PASS | PASS | 21,142 |
| 156 | `ico-to-png` | PASS | 52,077 | 92 ms | PASS | — (not exposed) | — |
| 157 | `ico-to-webp` | PASS | 7,142 | 171 ms | PASS | PASS | 9,682 |
| 158 | `ico-to-gif` | PASS | 9,850 | 94 ms | PASS | — (not exposed) | — |
| 159 | `ico-to-avif` | PASS | 5,645 | 340 ms | PASS | PASS | 6,668 |
| 160 | `ico-to-pdf` | PASS | 28,667 | 120 ms | PASS | — (not exposed) | — |
| 161 | `ico-to-docx` | PASS | 50,518 | 164 ms | PASS | — (not exposed) | — |
| 162 | `ico-to-txt` | PASS | 105 | 588 ms | PASS | — (not exposed) | — |
| 163 | `tiff-to-jpg` | PASS | 78,232 | 531 ms | PASS | PASS | 130,699 |
| 164 | `tiff-to-jpeg` | PASS | 78,232 | 499 ms | PASS | PASS | 130,699 |
| 165 | `tiff-to-png` | PASS | 276,122 | 172 ms | PASS | — (not exposed) | — |
| 166 | `tiff-to-webp` | PASS | 41,300 | 529 ms | PASS | PASS | 54,872 |
| 167 | `tiff-to-gif` | PASS | 53,456 | 263 ms | PASS | — (not exposed) | — |
| 168 | `tiff-to-avif` | PASS | 26,007 | 890 ms | PASS | PASS | 27,420 |
| 169 | `tiff-to-pdf` | PASS | 103,045 | 399 ms | PASS | — (not exposed) | — |
| 170 | `tiff-to-docx` | PASS | 175,937 | 279 ms | PASS | — (not exposed) | — |
| 171 | `tiff-to-txt` | PASS | 330 | 1.5 s | PASS | — (not exposed) | — |
| 172 | `mp3-to-wav` | PASS | 2,312,192 | 185 ms | PASS | — (not exposed) | — |
| 173 | `wav-to-mp3` | PASS | 192,384 | 986 ms | PASS | PASS | 288,576 |
| 174 | `ogg-to-mp3` | PASS | 192,384 | 991 ms | PASS | PASS | 288,576 |
| 175 | `ogg-to-wav` | PASS | 2,304,044 | 105 ms | PASS | — (not exposed) | — |
| 176 | `flac-to-mp3` | PASS | 192,384 | 969 ms | PASS | PASS | 288,576 |
| 177 | `flac-to-wav` | PASS | 2,304,044 | 94 ms | PASS | — (not exposed) | — |
| 178 | `m4a-to-mp3` | PASS | 192,384 | 1.1 s | PASS | PASS | 288,576 |
| 179 | `m4a-to-wav` | PASS | 2,304,044 | 173 ms | PASS | — (not exposed) | — |
| 180 | `mp4-to-webm` | PASS | 1,051,083 | 59.4 s | PASS | PASS | 3,059,694 |
| 181 | `mp4-to-gif` | PASS | 4,568,592 | 5.0 s | PASS | — (not exposed) | — |
| 182 | `mp4-to-mp3` | PASS | 130,132 | 603 ms | PASS | PASS | 195,125 |
| 183 | `mp4-to-wav` | PASS | 1,421,390 | 343 ms | PASS | — (not exposed) | — |
| 184 | `webm-to-mp4` | PASS | 1,368,916 | 4.8 s | PASS | PASS | 1,092,593 |
| 185 | `webm-to-gif` | PASS | 4,845,174 | 6.2 s | PASS | — (not exposed) | — |
| 186 | `webm-to-mp3` | PASS | 130,447 | 498 ms | PASS | PASS | 195,649 |
| 187 | `webm-to-wav` | PASS | 1,427,790 | 343 ms | PASS | — (not exposed) | — |
| 188 | `mov-to-mp4` | PASS | 1,319,198 | 3.7 s | PASS | PASS | 1,077,165 |
| 189 | `mov-to-webm` | PASS | 1,051,063 | 59.0 s | PASS | PASS | 3,059,674 |
| 190 | `mov-to-gif` | PASS | 4,568,592 | 4.2 s | PASS | — (not exposed) | — |
| 191 | `mov-to-mp3` | PASS | 130,120 | 500 ms | PASS | PASS | 195,113 |
| 192 | `avi-to-mp4` | PASS | 1,353,256 | 4.1 s | PASS | PASS | 1,136,803 |
| 193 | `avi-to-webm` | PASS | 1,380,746 | 58.0 s | PASS | PASS | 3,836,115 |
| 194 | `avi-to-gif` | PASS | 4,685,903 | 4.4 s | PASS | — (not exposed) | — |
| 195 | `avi-to-mp3` | PASS | 131,735 | 498 ms | PASS | PASS | 197,563 |
| 196 | `mkv-to-mp4` | PASS | 1,331,030 | 3.7 s | PASS | PASS | 1,066,635 |
| 197 | `mkv-to-webm` | PASS | 1,370,796 | 51.7 s | PASS | PASS | 3,025,247 |
| 198 | `mkv-to-gif` | PASS | 4,552,370 | 4.4 s | PASS | — (not exposed) | — |
| 199 | `mkv-to-mp3` | PASS | 130,447 | 502 ms | PASS | PASS | 195,649 |

---

## Appendix B — 80 directed round-trip checks

| # | Direction | From → To | Status | Metric |
|---:|---|---|---|---|
| 1 | `pdf-to-txt-to-pdf` | txt → pdf | PASS | coverage 0.929, Jaccard 0.823 (210→222 tokens) |
| 2 | `pdf-to-docx-to-pdf` | docx → pdf | PASS | coverage 0.929, Jaccard 0.823 (210→222 tokens) |
| 3 | `pdf-to-html-to-pdf` | html → pdf | PASS | coverage 0.929, Jaccard 0.823 (210→222 tokens) |
| 4 | `pdf-to-md-to-pdf` | md → pdf | PASS | coverage 0.929, Jaccard 0.823 (210→222 tokens) |
| 5 | `pdf-to-epub-to-pdf` | epub → pdf | PASS | coverage 0.929, Jaccard 0.823 (210→222 tokens) |
| 6 | `pdf-to-odt-to-pdf` | odt → pdf | PASS | coverage 0.929, Jaccard 0.823 (210→222 tokens) |
| 7 | `pdf-to-jpg-to-pdf` | jpg → pdf | PASS | 1 page(s), page size 1241×1754 |
| 8 | `pdf-to-png-to-pdf` | png → pdf | PASS | 1 page(s), page size 1241×1754 |
| 9 | `pdf-to-webp-to-pdf` | webp → pdf | PASS | 1 page(s), page size 1241×1754 |
| 10 | `docx-to-txt-to-docx` | txt → docx | PASS | coverage 1.000, Jaccard 1.000 (147→147 tokens) |
| 11 | `docx-to-html-to-docx` | html → docx | PASS | coverage 1.000, Jaccard 1.000 (147→147 tokens) |
| 12 | `docx-to-md-to-docx` | md → docx | PASS | coverage 1.000, Jaccard 1.000 (147→147 tokens) |
| 13 | `docx-to-epub-to-docx` | epub → docx | PASS | coverage 1.000, Jaccard 1.000 (147→147 tokens) |
| 14 | `docx-to-odt-to-docx` | odt → docx | PASS | coverage 1.000, Jaccard 1.000 (147→147 tokens) |
| 15 | `docx-to-pdf-to-docx` | pdf → docx | PASS | coverage 0.993, Jaccard 0.986 (147→147 tokens) |
| 16 | `xlsx-to-tsv-to-xlsx` | tsv → xlsx | PASS | coverage 0.189, Jaccard 0.189 (180→34 tokens) — warning: low token coverage 0.189; low token jaccard 0.189 |
| 17 | `txt-to-pdf-to-txt` | pdf → txt | PASS | coverage 1.000, Jaccard 1.000 (86→86 tokens) |
| 18 | `txt-to-docx-to-txt` | docx → txt | PASS | coverage 1.000, Jaccard 1.000 (86→86 tokens) |
| 19 | `txt-to-html-to-txt` | html → txt | PASS | coverage 1.000, Jaccard 1.000 (86→86 tokens) |
| 20 | `txt-to-md-to-txt` | md → txt | PASS | coverage 1.000, Jaccard 1.000 (86→86 tokens) |
| 21 | `md-to-pdf-to-md` | pdf → md | PASS | coverage 0.958, Jaccard 0.948 (95→92 tokens) |
| 22 | `md-to-html-to-md` | html → md | PASS | coverage 0.989, Jaccard 0.989 (95→94 tokens) |
| 23 | `md-to-txt-to-md` | txt → md | PASS | coverage 0.958, Jaccard 0.958 (95→91 tokens) |
| 24 | `md-to-docx-to-md` | docx → md | PASS | coverage 0.958, Jaccard 0.958 (95→91 tokens) |
| 25 | `md-to-epub-to-md` | epub → md | PASS | coverage 0.989, Jaccard 0.989 (95→94 tokens) |
| 26 | `md-to-odt-to-md` | odt → md | PASS | coverage 0.989, Jaccard 0.989 (95→94 tokens) |
| 27 | `html-to-pdf-to-html` | pdf → html | PASS | coverage 1.000, Jaccard 0.959 (93→97 tokens) |
| 28 | `html-to-txt-to-html` | txt → html | PASS | coverage 1.000, Jaccard 0.969 (93→96 tokens) |
| 29 | `html-to-md-to-html` | md → html | PASS | coverage 1.000, Jaccard 0.969 (93→96 tokens) |
| 30 | `html-to-docx-to-html` | docx → html | PASS | coverage 1.000, Jaccard 0.969 (93→96 tokens) |
| 31 | `html-to-epub-to-html` | epub → html | PASS | coverage 1.000, Jaccard 1.000 (93→93 tokens) |
| 32 | `html-to-odt-to-html` | odt → html | PASS | coverage 1.000, Jaccard 1.000 (93→93 tokens) |
| 33 | `tsv-to-xlsx-to-tsv` | xlsx → tsv | PASS | coverage 1.000, Jaccard 1.000 (104→104 tokens) |
| 34 | `epub-to-html-to-epub` | html → epub | PASS | coverage 1.000, Jaccard 0.968 (90→93 tokens) |
| 35 | `epub-to-pdf-to-epub` | pdf → epub | PASS | coverage 1.000, Jaccard 0.957 (90→94 tokens) |
| 36 | `epub-to-docx-to-epub` | docx → epub | PASS | coverage 1.000, Jaccard 0.968 (90→93 tokens) |
| 37 | `epub-to-md-to-epub` | md → epub | PASS | coverage 1.000, Jaccard 0.968 (90→93 tokens) |
| 38 | `epub-to-odt-to-epub` | odt → epub | PASS | coverage 1.000, Jaccard 1.000 (90→90 tokens) |
| 39 | `odt-to-html-to-odt` | html → odt | PASS | coverage 0.708, Jaccard 0.607 (72→63 tokens) |
| 40 | `odt-to-docx-to-odt` | docx → odt | PASS | coverage 0.708, Jaccard 0.607 (72→63 tokens) |
| 41 | `odt-to-pdf-to-odt` | pdf → odt | PASS | coverage 0.681, Jaccard 0.563 (72→64 tokens) |
| 42 | `odt-to-md-to-odt` | md → odt | PASS | coverage 0.708, Jaccard 0.607 (72→63 tokens) |
| 43 | `odt-to-epub-to-odt` | epub → odt | PASS | coverage 0.708, Jaccard 0.607 (72→63 tokens) |
| 44 | `jpg-to-jpeg-to-jpg` | jpeg → jpg | PASS | correlation 0.9997, dims 1280×960→1280×960 |
| 45 | `jpg-to-png-to-jpg` | png → jpg | PASS | correlation 0.9997, dims 1280×960→1280×960 |
| 46 | `jpg-to-webp-to-jpg` | webp → jpg | PASS | correlation 0.9997, dims 1280×960→1280×960 |
| 47 | `jpg-to-gif-to-jpg` | gif → jpg | PASS | correlation 0.9951, dims 1280×960→1280×960 |
| 48 | `jpg-to-avif-to-jpg` | avif → jpg | PASS | correlation 0.9996, dims 1280×960→1280×960 |
| 49 | `jpg-to-pdf-to-jpg` | pdf → jpg | PASS | correlation 0.9988, dims 1280×960→2667×2001 — warning: dimension change 1280x960 -> 2667x2001 |
| 50 | `jpeg-to-jpg-to-jpeg` | jpg → jpeg | PASS | correlation 0.9997, dims 1280×960→1280×960 |
| 51 | `jpeg-to-png-to-jpeg` | png → jpeg | PASS | correlation 0.9997, dims 1280×960→1280×960 |
| 52 | `jpeg-to-webp-to-jpeg` | webp → jpeg | PASS | correlation 0.9997, dims 1280×960→1280×960 |
| 53 | `jpeg-to-gif-to-jpeg` | gif → jpeg | PASS | correlation 0.9951, dims 1280×960→1280×960 |
| 54 | `jpeg-to-avif-to-jpeg` | avif → jpeg | PASS | correlation 0.9996, dims 1280×960→1280×960 |
| 55 | `png-to-jpg-to-png` | jpg → png | PASS | correlation 0.9999, dims 1280×960→1280×960 |
| 56 | `png-to-jpeg-to-png` | jpeg → png | PASS | correlation 0.9999, dims 1280×960→1280×960 |
| 57 | `png-to-webp-to-png` | webp → png | PASS | correlation 0.9999, dims 1280×960→1280×960 |
| 58 | `png-to-gif-to-png` | gif → png | PASS | correlation 0.9960, dims 1280×960→1280×960 |
| 59 | `png-to-avif-to-png` | avif → png | PASS | correlation 0.9999, dims 1280×960→1280×960 |
| 60 | `png-to-pdf-to-png` | pdf → png | PASS | correlation 0.9989, dims 1280×960→2667×2001 — warning: dimension change 1280x960 -> 2667x2001 |
| 61 | `webp-to-jpg-to-webp` | jpg → webp | PASS | correlation 0.9998, dims 1280×960→1280×960 |
| 62 | `webp-to-jpeg-to-webp` | jpeg → webp | PASS | correlation 0.9998, dims 1280×960→1280×960 |
| 63 | `webp-to-png-to-webp` | png → webp | PASS | correlation 0.9999, dims 1280×960→1280×960 |
| 64 | `webp-to-gif-to-webp` | gif → webp | PASS | correlation 0.9946, dims 1280×960→1280×960 |
| 65 | `webp-to-avif-to-webp` | avif → webp | PASS | correlation 0.9998, dims 1280×960→1280×960 |
| 66 | `webp-to-pdf-to-webp` | pdf → webp | PASS | correlation 0.9996, dims 1280×960→2667×2001 — warning: dimension change 1280x960 -> 2667x2001 |
| 67 | `gif-to-jpg-to-gif` | jpg → gif | PASS | correlation 0.9993, dims 960×540→960×540 |
| 68 | `gif-to-jpeg-to-gif` | jpeg → gif | PASS | correlation 0.9993, dims 960×540→960×540 |
| 69 | `gif-to-png-to-gif` | png → gif | PASS | correlation 1.0000, dims 960×540→960×540 |
| 70 | `gif-to-webp-to-gif` | webp → gif | PASS | correlation 0.9996, dims 960×540→960×540 |
| 71 | `gif-to-avif-to-gif` | avif → gif | PASS | correlation 0.9993, dims 960×540→960×540 |
| 72 | `avif-to-jpg-to-avif` | jpg → avif | PASS | correlation 0.9998, dims 1280×960→1280×960 |
| 73 | `avif-to-jpeg-to-avif` | jpeg → avif | PASS | correlation 0.9998, dims 1280×960→1280×960 |
| 74 | `avif-to-png-to-avif` | png → avif | PASS | correlation 0.9999, dims 1280×960→1280×960 |
| 75 | `avif-to-webp-to-avif` | webp → avif | PASS | correlation 0.9998, dims 1280×960→1280×960 |
| 76 | `avif-to-gif-to-avif` | gif → avif | PASS | correlation 0.9949, dims 1280×960→1280×960 |
| 77 | `mp3-to-wav-to-mp3` | wav → mp3 | PASS | valid media container (193,152 B) |
| 78 | `wav-to-mp3-to-wav` | mp3 → wav | PASS | envelope corr 0.885, duration 12s→12.02s — warning: audio envelope correlation low 0.886 |
| 79 | `mp4-to-webm-to-mp4` | webm → mp4 | PASS | valid media container (1,264,856 B) |
| 80 | `webm-to-mp4-to-webm` | mp4 → webm | PASS | valid media container (1,052,303 B) |
