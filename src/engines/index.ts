import { ArchiveEngine } from "./ArchiveEngine";
import { DataEngine } from "./DataEngine";
import { ImageEngine } from "./ImageEngine";
import { OfficeEngine } from "./OfficeEngine";
import { PdfEngine } from "./PdfEngine";
import { ConversionRegistry } from "./registry";
import { SpreadsheetEngine } from "./SpreadsheetEngine";
import { TextEngine } from "./TextEngine";
import type { ConversionOptions, ConversionResult } from "./types";

export * from "./types";
export * from "./errors";
export * from "./utils";
export { ConversionRegistry } from "./registry";

export const registry = new ConversionRegistry()
  .register(new ArchiveEngine())
  .register(new TextEngine())
  .register(new DataEngine())
  .register(new SpreadsheetEngine())
  .register(new OfficeEngine())
  .register(new ImageEngine())
  .register(new PdfEngine());

export function isEngineSupported(from: string, to: string): boolean {
  return registry.supports(from, to);
}

export async function convertWithEngine(
  input: Blob,
  fileName: string,
  from: string,
  to: string,
  options?: ConversionOptions
): Promise<ConversionResult> {
  return registry.convert(input, fileName, from, to, options);
}
