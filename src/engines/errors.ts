export type ConversionErrorCode =
  | "EMPTY_FILE"
  | "UNSUPPORTED_CONVERSION"
  | "CORRUPTED_FILE"
  | "INVALID_CONTENT"
  | "BROWSER_UNSUPPORTED"
  | "CANCELLED";

export class ConversionError extends Error {
  readonly code: ConversionErrorCode;
  readonly from?: string;
  readonly to?: string;

  constructor(
    code: ConversionErrorCode,
    message: string,
    meta?: { from?: string; to?: string; cause?: unknown }
  ) {
    super(message, meta?.cause ? { cause: meta.cause } : undefined);
    this.name = "ConversionError";
    this.code = code;
    this.from = meta?.from;
    this.to = meta?.to;
  }
}
