import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const ensureDir = (dir) => mkdirSync(dir, { recursive: true });

function copyIfExists(src, dest) {
  if (!existsSync(src)) return false;
  ensureDir(path.dirname(dest));
  copyFileSync(src, dest);
  console.log(`[assets] ${path.relative(root, src)} -> ${path.relative(root, dest)}`);
  return true;
}

// 1. Version-matched pdf.js worker
const pdfWorkerCandidates = [
  path.join(root, "node_modules/pdfjs-dist/build/pdf.worker.min.mjs"),
  path.join(root, "node_modules/pdfjs-dist/build/pdf.worker.mjs"),
];
let pdfCopied = false;
for (const candidate of pdfWorkerCandidates) {
  if (copyIfExists(candidate, path.join(root, "public/workers/pdf.worker.min.mjs"))) {
    pdfCopied = true;
    break;
  }
}
if (!pdfCopied) {
  console.warn("[assets] WARNING: pdfjs-dist worker not found.");
}

// 2. Local jSquash WASM codecs (no runtime CDN calls)
const wasmCopies = [
  ["node_modules/@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm", "public/wasm/mozjpeg_dec.wasm"],
  ["node_modules/@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm", "public/wasm/mozjpeg_enc.wasm"],
  ["node_modules/@jsquash/png/codec/pkg/squoosh_png_bg.wasm", "public/wasm/squoosh_png_bg.wasm"],
  ["node_modules/@jsquash/webp/codec/dec/webp_dec.wasm", "public/wasm/webp_dec.wasm"],
  ["node_modules/@jsquash/webp/codec/enc/webp_enc.wasm", "public/wasm/webp_enc.wasm"],
  ["node_modules/@jsquash/avif/codec/dec/avif_dec.wasm", "public/wasm/avif_dec.wasm"],
  ["node_modules/@jsquash/avif/codec/enc/avif_enc.wasm", "public/wasm/avif_enc.wasm"],
];
for (const [srcRel, destRel] of wasmCopies) {
  if (!copyIfExists(path.join(root, srcRel), path.join(root, destRel))) {
    console.warn(`[assets] WARNING: WASM not found at ${srcRel}`);
  }
}

// 3. Verify bundled text-to-PDF fonts and license (checked into public/fonts)
for (const asset of [
  "public/fonts/NotoSans-Regular.ttf",
  "public/fonts/NotoSansMalayalam-Regular.ttf",
  "public/licenses/NotoSans-OFL-1.1.txt",
]) {
  if (!existsSync(path.join(root, asset))) {
    console.warn(`[assets] WARNING: required font asset missing: ${asset}`);
  }
}

// 4. Bundle heic-to LGPL-3.0 license notice
const licenseDir = path.join(root, "public/licenses");
ensureDir(licenseDir);
const heicPkgDir = path.join(root, "node_modules/heic-to");
if (existsSync(heicPkgDir)) {
  const licenseFiles = readdirSync(heicPkgDir).filter((f) => /^licen[sc]e/i.test(f));
  if (licenseFiles.length > 0) {
    copyIfExists(
      path.join(heicPkgDir, licenseFiles[0]),
      path.join(licenseDir, "heic-to-LGPL-3.0.txt")
    );
  } else {
    writeFileSync(
      path.join(licenseDir, "heic-to-LGPL-3.0.txt"),
      "heic-to (https://github.com/hoppergee/heic-to) is licensed under the GNU Lesser General Public License v3.0 (LGPL-3.0).\n" +
        "It wraps libheif and libde265 (LGPL-3.0). Source code is available at the upstream repository.\n",
      "utf8"
    );
    console.log("[assets] Wrote public/licenses/heic-to-LGPL-3.0.txt");
  }
  const pkgJson = JSON.parse(readFileSync(path.join(heicPkgDir, "package.json"), "utf8"));
  console.log(`[assets] heic-to version: ${pkgJson.version}, license: ${pkgJson.license || "LGPL-3.0"}`);
}

// 5. Local OCR assets: worker, SIMD/standard LSTM cores, and bundled language data
for (const [srcRel, destRel] of [
  ["node_modules/tesseract.js/dist/worker.min.js", "public/ocr/worker.min.js"],
  [
    "node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js",
    "public/ocr/tesseract-core-simd-lstm.wasm.js",
  ],
  [
    "node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js",
    "public/ocr/tesseract-core-lstm.wasm.js",
  ],
  // lamejs ships a concatenated browser build; the module entry in src/
  // relies on shared globals and is not safe to bundle through webpack.
  ["node_modules/lamejs/lame.min.js", "public/lame/lame.min.js"],
]) {
  if (!copyIfExists(path.join(root, srcRel), path.join(root, destRel))) {
    console.warn(`[assets] WARNING: OCR asset not found at ${srcRel}`);
  }
}
for (const asset of ["public/ocr/lang/eng.traineddata.gz"]) {
  if (!existsSync(path.join(root, asset))) {
    console.warn(`[assets] WARNING: bundled OCR language data missing: ${asset}`);
  }
}

// 6. Local FFmpeg WebAssembly single-thread core. Next compiles the worker
// bundle as a classic worker, so use the UMD core loaded via importScripts.
for (const [srcRel, destRel] of [
  ["node_modules/@ffmpeg/core/dist/umd/ffmpeg-core.js", "public/ffmpeg/ffmpeg-core.js"],
  ["node_modules/@ffmpeg/core/dist/umd/ffmpeg-core.wasm", "public/ffmpeg/ffmpeg-core.wasm"],
]) {
  if (!copyIfExists(path.join(root, srcRel), path.join(root, destRel))) {
    console.warn(`[assets] WARNING: FFmpeg asset not found at ${srcRel}`);
  }
}

// 7. Third-party notices for bundled OCR/audio/video libraries
for (const [srcRel, destRel] of [
  ["node_modules/tesseract.js/LICENSE.md", "public/licenses/tesseract.js-Apache-2.0.txt"],
  ["node_modules/tesseract.js-core/LICENSE", "public/licenses/tesseract.js-core-Apache-2.0.txt"],
  ["node_modules/lamejs/LICENSE", "public/licenses/lamejs-LGPL-3.0.txt"],
]) {
  copyIfExists(path.join(root, srcRel), path.join(root, destRel));
}
writeFileSync(
  path.join(licenseDir, "ffmpeg-wasm-NOTICE.txt"),
  "@ffmpeg/core 0.12.10 is licensed under GPL-2.0-or-later.\n" +
    "@ffmpeg/ffmpeg 0.12.15 is licensed under MIT.\n" +
    "Source code: https://github.com/ffmpegwasm/ffmpeg.wasm\n",
  "utf8"
);
writeFileSync(
  path.join(licenseDir, "tesseract-eng-traineddata-NOTICE.txt"),
  "eng.traineddata.gz (fast LSTM model) is from the tesseract-ocr/tessdata_fast repository,\n" +
    "licensed under the Apache License 2.0.\n" +
    "Source: https://github.com/tesseract-ocr/tessdata_fast\n",
  "utf8"
);
