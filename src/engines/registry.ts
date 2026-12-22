import { ConversionError } from "./errors";
import type { ConversionEngine, ConversionOptions, ConversionResult } from "./types";
import { assertNonEmpty, normalizeExt } from "./utils";

export class ConversionRegistry {
  private readonly engines: ConversionEngine[] = [];

  register(engine: ConversionEngine): this {
    this.engines.push(engine);
    return this;
  }

  listEngines(): readonly ConversionEngine[] {
    return this.engines;
  }

  resolve(from: string, to: string): ConversionEngine | null {
    const f = normalizeExt(from);
    const t = normalizeExt(to);
    if (!f || !t || f === t) return null;
    for (const engine of this.engines) {
      if (engine.supports(f, t)) return engine;
    }
    return null;
  }

  supports(from: string, to: string): boolean {
    return this.resolve(from, to) !== null;
  }

  async convert(
    input: Blob,
    fileName: string,
    from: string,
    to: string,
    options?: ConversionOptions
  ): Promise<ConversionResult> {
    const f = normalizeExt(from);
    const t = normalizeExt(to);

    if (options?.signal?.aborted) {
      throw new ConversionError("CANCELLED", "Conversion was cancelled.");
    }

    assertNonEmpty(input, fileName);

    const engine = this.resolve(f, t);
    if (!engine) {
      throw new ConversionError(
        "UNSUPPORTED_CONVERSION",
        `Browser-side conversion from ${f.toUpperCase()} to ${t.toUpperCase()} is not supported yet.`,
        { from: f, to: t }
      );
    }

    options?.onProgress?.(5);
    const result = await engine.convert(input, fileName, f, t, options);
    options?.onProgress?.(100);
    return result;
  }
}
