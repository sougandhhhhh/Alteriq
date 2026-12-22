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

// 3. Bundle heic-to LGPL-3.0 license notice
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
