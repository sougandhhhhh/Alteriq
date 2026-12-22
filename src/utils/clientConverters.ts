import { convertWithEngine } from "@/engines";

export interface ClientConvertResult {
  blob: Blob;
  fileName: string;
}

/**
 * Delegates client-side conversion to the modular engine registry (`src/engines`).
 * Files never leave the user's device.
 */
export async function clientConvert(
  file: File,
  from: string,
  to: string
): Promise<ClientConvertResult> {
  const result = await convertWithEngine(file, file.name, from, to);
  return {
    blob: result.blob,
    fileName: result.fileName,
  };
}
