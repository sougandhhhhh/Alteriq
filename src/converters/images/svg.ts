import { getLimitForFormat, IMAGE_MAX_DIMENSION, IMAGE_MAX_PIXELS } from "../limits";
import { ConverterError } from "../types";

const SVG_NS = "http://www.w3.org/2000/svg";
const DEFAULT_SVG_WIDTH = 300;
const DEFAULT_SVG_HEIGHT = 150;

const FORBIDDEN_SVG_TAGS = new Set([
  "script",
  "foreignobject",
  "iframe",
  "embed",
  "object",
  "applet",
  "audio",
  "video",
  "source",
  "track",
  "canvas",
  "frame",
  "frameset",
  "form",
  "input",
  "button",
  "textarea",
  "select",
  "option",
  "link",
  "meta",
  "base",
  "handler",
  "listener",
  "animate",
  "animatemotion",
  "animatetransform",
  "set",
  "discard",
  "mpath",
]);

const UNIT_FACTORS: Record<string, number> = {
  "": 1,
  px: 1,
  in: 96,
  cm: 96 / 2.54,
  mm: 96 / 25.4,
  pt: 96 / 72,
  pc: 16,
  em: 16,
  rem: 16,
  ex: 8,
};

export interface SvgRasterResult {
  pngBuffer: ArrayBuffer;
  width: number;
  height: number;
  notice: string;
}

function parseSvgLength(raw: string | null): number | null {
  if (!raw) return null;
  const match = raw
    .trim()
    .match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*([a-z%]*)$/i);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value <= 0) return null;
  const unit = (match[2] || "").toLowerCase();
  const factor = UNIT_FACTORS[unit];
  if (factor === undefined) return null;
  const px = value * factor;
  return Number.isFinite(px) && px > 0 ? px : null;
}

function getStyleDimension(
  style: string | null,
  property: "width" | "height"
): number | null {
  if (!style) return null;
  const match = style.match(
    new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;!]+)`, "i")
  );
  return match ? parseSvgLength(match[1]) : null;
}

function parseViewBox(value: string | null): { width: number; height: number } | null {
  if (!value) return null;
  const parts = value
    .trim()
    .split(/[\s,]+/)
    .map((part) => Number(part));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
  if (parts[2] <= 0 || parts[3] <= 0) return null;
  return { width: parts[2], height: parts[3] };
}

function isSafeSvgReference(raw: string): boolean {
  const normalized = raw.replace(/[\u0000-\u0020]+/g, "").toLowerCase();
  if (!normalized) return true;
  if (normalized.startsWith("#")) return true;
  return /^data:image\/(?:png|jpe?g|gif|webp|bmp|avif);/.test(normalized);
}

function decodeCssEscapes(input: string): string {
  return input.replace(
    /\\\r\n|\\[\n\r\f]|\\([0-9a-fA-F]{1,6})[ \t\r\n\f]?|\\([^\r\n\f])/g,
    (_match, hex: string | undefined, char: string | undefined) => {
      if (hex) {
        const codePoint = parseInt(hex, 16);
        if (
          !Number.isFinite(codePoint) ||
          codePoint <= 0 ||
          codePoint > 0x10ffff
        ) {
          return "";
        }
        try {
          return String.fromCodePoint(codePoint);
        } catch {
          return "";
        }
      }
      return char ?? "";
    }
  );
}

function sanitizeCss(text: string): string {
  let out = decodeCssEscapes(text);
  out = out.replace(/@import\b[^;]*(?:;|$)/gi, "");
  out = out.replace(/image-set\s*\([^)]*\)/gi, "none");
  out = out.replace(
    /url\(\s*(['"]?)([\s\S]*?)\1\s*\)/gi,
    (match, _quote: string, target: string) =>
      isSafeSvgReference(String(target)) ? match : "none"
  );
  return out;
}

function parseSvgDocument(source: string, fileName: string): Document {
  const parser = new DOMParser();
  let doc = parser.parseFromString(source, "image/svg+xml");
  const isInvalid = (candidate: Document): boolean => {
    const root = candidate.documentElement;
    return (
      !root ||
      root.localName !== "svg" ||
      candidate.getElementsByTagName("parsererror").length > 0
    );
  };

  if (isInvalid(doc)) {
    throw new ConverterError(
      "CORRUPTED_FILE",
      `"${fileName}" is not a valid SVG image.`
    );
  }

  if (doc.documentElement.namespaceURI !== SVG_NS) {
    if (!/<svg\b[^>]*\bxmlns\s*=/i.test(source)) {
      const patched = source.replace(
        /<svg\b/i,
        `<svg xmlns="${SVG_NS}"`
      );
      const reparsed = parser.parseFromString(patched, "image/svg+xml");
      if (!isInvalid(reparsed) && reparsed.documentElement.namespaceURI === SVG_NS) {
        doc = reparsed;
      }
    }
    if (doc.documentElement.namespaceURI !== SVG_NS) {
      throw new ConverterError(
        "CORRUPTED_FILE",
        `"${fileName}" is missing the SVG XML namespace.`
      );
    }
  }

  return doc;
}

function sanitizeSvgDocument(doc: Document): void {
  const root = doc.documentElement;
  const removals: Element[] = [];
  const elements = [root, ...Array.from(root.querySelectorAll("*"))];

  for (const el of elements) {
    const tag = el.localName.toLowerCase();
    if (el !== root && FORBIDDEN_SVG_TAGS.has(tag)) {
      removals.push(el);
      continue;
    }

    if (tag === "style") {
      const original = el.textContent || "";
      const cleaned = sanitizeCss(original);
      if (cleaned !== original) el.textContent = cleaned;
    }

    for (const attr of Array.from(el.attributes)) {
      const local = (attr.localName || attr.name).toLowerCase();
      const name = attr.name.toLowerCase();

      if (local.startsWith("on") || name.startsWith("on")) {
        el.removeAttributeNode(attr);
        continue;
      }

      if (
        local === "href" ||
        local === "src" ||
        local === "action" ||
        local === "formaction"
      ) {
        if (!isSafeSvgReference(attr.value)) {
          el.removeAttributeNode(attr);
        }
        continue;
      }

      if (
        local === "style" ||
        /\\|url\s*\(|@import|image-set/i.test(attr.value)
      ) {
        const cleaned = sanitizeCss(attr.value);
        if (cleaned !== attr.value) attr.value = cleaned;
      }
    }
  }

  for (const el of removals) {
    el.remove();
  }
}

function loadSvgImage(url: string, fileName: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(
        new ConverterError(
          "CONVERSION_FAILED",
          `Unable to render SVG "${fileName}" in this browser.`
        )
      );
    img.src = url;
  });
}

export async function rasterizeSvgToPng(
  file: Blob,
  fileName: string
): Promise<SvgRasterResult> {
  if (
    typeof document === "undefined" ||
    typeof Image === "undefined" ||
    typeof DOMParser === "undefined"
  ) {
    throw new ConverterError(
      "BROWSER_UNSUPPORTED",
      "SVG rendering requires a browser environment."
    );
  }

  const source = await file.text();
  if (!source.trim()) {
    throw new ConverterError(
      "CORRUPTED_FILE",
      `"${fileName}" is an empty SVG file.`
    );
  }
  if (/<!\s*ENTITY\b/i.test(source)) {
    throw new ConverterError(
      "CORRUPTED_FILE",
      `"${fileName}" contains XML entities that cannot be rendered safely.`
    );
  }

  const doc = parseSvgDocument(source, fileName);
  const root = doc.documentElement;
  const rawStyle = root.getAttribute("style");

  const viewBox =
    parseViewBox(root.getAttribute("viewBox")) ||
    parseViewBox(root.getAttribute("viewbox"));
  const widthAttr =
    parseSvgLength(root.getAttribute("width")) ??
    getStyleDimension(rawStyle, "width");
  const heightAttr =
    parseSvgLength(root.getAttribute("height")) ??
    getStyleDimension(rawStyle, "height");

  let baseWidth: number;
  let baseHeight: number;
  if (widthAttr && heightAttr) {
    baseWidth = widthAttr;
    baseHeight = heightAttr;
  } else if (widthAttr && viewBox) {
    baseWidth = widthAttr;
    baseHeight = (widthAttr * viewBox.height) / viewBox.width;
  } else if (heightAttr && viewBox) {
    baseHeight = heightAttr;
    baseWidth = (heightAttr * viewBox.width) / viewBox.height;
  } else if (viewBox) {
    baseWidth = viewBox.width;
    baseHeight = viewBox.height;
  } else if (widthAttr) {
    baseWidth = widthAttr;
    baseHeight = DEFAULT_SVG_HEIGHT;
  } else if (heightAttr) {
    baseWidth = DEFAULT_SVG_WIDTH;
    baseHeight = heightAttr;
  } else {
    baseWidth = DEFAULT_SVG_WIDTH;
    baseHeight = DEFAULT_SVG_HEIGHT;
  }

  if (
    !Number.isFinite(baseWidth) ||
    !Number.isFinite(baseHeight) ||
    baseWidth <= 0 ||
    baseHeight <= 0
  ) {
    throw new ConverterError(
      "CORRUPTED_FILE",
      `"${fileName}" has invalid SVG dimensions.`
    );
  }

  sanitizeSvgDocument(doc);

  const limit = getLimitForFormat("svg");
  const maxWidth = limit.maxWidth ?? IMAGE_MAX_DIMENSION;
  const maxHeight = limit.maxHeight ?? IMAGE_MAX_DIMENSION;
  const maxPixels = limit.maxPixels ?? IMAGE_MAX_PIXELS;
  const basePixels = baseWidth * baseHeight;
  const needsScaling =
    baseWidth > maxWidth ||
    baseHeight > maxHeight ||
    !Number.isFinite(basePixels) ||
    basePixels > maxPixels;

  let scale = 1;
  if (needsScaling) {
    scale = Math.min(maxWidth / baseWidth, maxHeight / baseHeight);
    if (Number.isFinite(basePixels) && basePixels > 0) {
      scale = Math.min(scale, Math.sqrt(maxPixels / basePixels));
    }
    if (!Number.isFinite(scale) || scale <= 0) scale = 0.000001;
  }

  const renderWidth = Math.max(1, Math.floor(baseWidth * scale));
  const renderHeight = Math.max(1, Math.floor(baseHeight * scale));

  root.setAttribute("width", String(renderWidth));
  root.setAttribute("height", String(renderHeight));
  if (!viewBox) {
    root.setAttribute("viewBox", `0 0 ${baseWidth} ${baseHeight}`);
  }

  const rootStyle = root.getAttribute("style");
  if (rootStyle) {
    const cleanedStyle = rootStyle
      .replace(/(?:^|;)\s*(?:width|height)\s*:[^;]*/gi, "")
      .replace(/^;+|;+$/g, "")
      .trim();
    if (cleanedStyle) root.setAttribute("style", cleanedStyle);
    else root.removeAttribute("style");
  }

  const serialized = new XMLSerializer().serializeToString(doc);
  const svgBlob = new Blob([serialized], {
    type: "image/svg+xml;charset=utf-8",
  });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await loadSvgImage(url, fileName);
    const canvas = document.createElement("canvas");
    canvas.width = renderWidth;
    canvas.height = renderHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new ConverterError(
        "BROWSER_UNSUPPORTED",
        "Your browser could not provide a 2D canvas for SVG rendering."
      );
    }
    ctx.drawImage(img, 0, 0, renderWidth, renderHeight);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else
          reject(
            new ConverterError(
              "CONVERSION_FAILED",
              `Unable to rasterize SVG "${fileName}".`
            )
          );
      }, "image/png");
    });

    return {
      pngBuffer: await pngBlob.arrayBuffer(),
      width: renderWidth,
      height: renderHeight,
      notice: `SVG rendered at ${renderWidth}×${renderHeight}px${
        needsScaling ? " (scaled down to fit the browser limit)" : ""
      }.`,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
