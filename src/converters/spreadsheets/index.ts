import { ConverterError, FORMAT_MIME, getOutputFileName } from "../types";
import type { ConvertOptions, ConvertResult, SourceFormat, TargetFormat } from "../types";
import { assertNotAborted, renderTextToPdfResult } from "../shared/pdfText";
import { escapeHtml, htmlToMarkdown, serializeXml } from "../shared/text";

const MAX_DOCX_ROWS = 5000;
const MAX_DOCX_COLS = 100;

type Sheet = import("xlsx").WorkSheet;

function getTitle(fileName: string): string {
  return fileName.replace(/\.[^/.]+$/, "").trim() || "Spreadsheet";
}

function normalizeCell(value: unknown): unknown {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : value.toISOString();
  }
  return value === null || value === undefined ? "" : value;
}

function normalizeRows(rows: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
  return rows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row)) {
      out[key] = normalizeCell(value);
    }
    return out;
  });
}

function getSheetGrid(XLSX: typeof import("xlsx"), sheet: Sheet): unknown[][] {
  const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    blankrows: false,
    defval: "",
  });
  return grid.map((row) => row.map(normalizeCell));
}

async function buildDocxBytes(
  XLSX: typeof import("xlsx"),
  workbook: import("xlsx").WorkBook,
  title: string
): Promise<{ bytes: Uint8Array; truncated: boolean }> {
  const {
    Document,
    HeadingLevel,
    Packer,
    Paragraph,
    Table,
    TableCell,
    TableRow,
    TextRun,
    WidthType,
  } = await import("docx");

  const children: Array<import("docx").Paragraph | import("docx").Table> = [
    new Paragraph({
      text: title,
      heading: HeadingLevel.HEADING_1,
    }),
  ];

  let truncated = false;

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;

    const grid = getSheetGrid(XLSX, sheet);
    const trimmedRows = grid.slice(0, MAX_DOCX_ROWS);
    if (grid.length > MAX_DOCX_ROWS) truncated = true;

    const columnCount = Math.min(
      MAX_DOCX_COLS,
      trimmedRows.reduce((max, row) => Math.max(max, row.length), 0)
    );
    if (trimmedRows.some((row) => row.length > MAX_DOCX_COLS)) truncated = true;

    if (workbook.SheetNames.length > 1) {
      children.push(
        new Paragraph({
          text: sheetName || "Sheet",
          heading: HeadingLevel.HEADING_2,
        })
      );
    }

    if (trimmedRows.length === 0 || columnCount === 0) {
      children.push(new Paragraph("This sheet is empty."));
      continue;
    }

    const cellWidth = Math.max(
      1,
      Math.floor(100 / Math.min(columnCount, 10))
    );

    const rows = trimmedRows
      .filter((row) => row.some((cell) => String(cell).length > 0))
      .map(
        (row) =>
          new TableRow({
            children: Array.from({ length: columnCount }, (_, colIndex) => {
              const text = String(row[colIndex] ?? "");
              return new TableCell({
                width:
                  columnCount <= 10
                    ? { size: cellWidth, type: WidthType.PERCENTAGE }
                    : undefined,
                children: [
                  new Paragraph({
                    children: [new TextRun({ text, size: 18 })],
                  }),
                ],
              });
            }),
          })
      );

    if (rows.length === 0) {
      children.push(new Paragraph("This sheet is empty."));
      continue;
    }

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows,
      })
    );
  }

  const doc = new Document({ sections: [{ children }] });
  const blob = await Packer.toBlob(doc);
  return { bytes: new Uint8Array(await blob.arrayBuffer()), truncated };
}

export async function convertSpreadsheet(
  file: Blob,
  fileName: string,
  from: SourceFormat,
  to: TargetFormat,
  options?: ConvertOptions
): Promise<ConvertResult> {
  if (from !== "xlsx") {
    throw new ConverterError(
      "UNSUPPORTED_CONVERSION",
      `Unsupported spreadsheet source: ${from.toUpperCase()}`
    );
  }

  const XLSX = await import("xlsx");
  options?.onProgress?.(15, "Reading workbook");
  const data = new Uint8Array(await file.arrayBuffer());
  assertNotAborted(options?.signal);

  let workbook: import("xlsx").WorkBook;
  try {
    workbook = XLSX.read(data, { type: "array", cellDates: true });
  } catch (cause) {
    throw new ConverterError("CORRUPTED_FILE", `Unable to parse spreadsheet "${fileName}".`, {
      from,
      to,
      cause,
    });
  }

  if (!workbook.SheetNames.length) {
    throw new ConverterError("CORRUPTED_FILE", "Spreadsheet contains no sheets.");
  }

  const mimeType = FORMAT_MIME[to];
  const outName = getOutputFileName(fileName, to);
  const firstSheetName = workbook.SheetNames[0];
  const firstSheet = workbook.Sheets[firstSheetName];
  if (!firstSheet) {
    throw new ConverterError("CORRUPTED_FILE", "Spreadsheet contains no readable sheets.");
  }

  const multiSheetNotice =
    workbook.SheetNames.length > 1
      ? `This workbook has ${workbook.SheetNames.length} sheets; only the first sheet ("${firstSheetName}") was exported to ${to.toUpperCase()}.`
      : undefined;

  options?.onProgress?.(40, "Extracting data");
  assertNotAborted(options?.signal);

  switch (to) {
    case "csv": {
      const csv = XLSX.utils.sheet_to_csv(firstSheet);
      options?.onProgress?.(100, "Done");
      return {
        blob: new Blob([csv], { type: mimeType }),
        fileName: outName,
        mimeType,
        notice: multiSheetNotice,
      };
    }
    case "tsv": {
      const tsv = XLSX.utils.sheet_to_csv(firstSheet, { FS: "\t" });
      options?.onProgress?.(100, "Done");
      return {
        blob: new Blob([tsv], { type: mimeType }),
        fileName: outName,
        mimeType,
        notice: multiSheetNotice,
      };
    }
    case "txt": {
      const parts = workbook.SheetNames.map((sheetName) => {
        const sheet = workbook.Sheets[sheetName];
        if (!sheet) return "";
        const tsv = XLSX.utils.sheet_to_csv(sheet, { FS: "\t" });
        return workbook.SheetNames.length > 1 ? `${sheetName}\n${tsv}` : tsv;
      }).filter((part) => part.length > 0);
      options?.onProgress?.(100, "Done");
      return {
        blob: new Blob([parts.join("\n\n")], { type: mimeType }),
        fileName: outName,
        mimeType,
      };
    }
    case "html": {
      const sections = workbook.SheetNames.map((sheetName, index) => {
        const sheet = workbook.Sheets[sheetName];
        if (!sheet) return "";
        const table = XLSX.utils.sheet_to_html(sheet, {
          id: `sheet-${index + 1}`,
          header: "",
          footer: "",
        });
        const heading =
          workbook.SheetNames.length > 1
            ? `<h2>${escapeHtml(sheetName)}</h2>\n`
            : "";
        return `${heading}${table}`;
      }).join("\n");
      const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(getTitle(fileName))}</title>
<style>
table { border-collapse: collapse; margin-bottom: 1.5rem; }
td { border: 1px solid #ccc; padding: 4px 8px; vertical-align: top; }
</style>
</head>
<body>
${sections}
</body>
</html>`;
      options?.onProgress?.(100, "Done");
      return {
        blob: new Blob([html], { type: mimeType }),
        fileName: outName,
        mimeType,
      };
    }
    case "json": {
      const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, {
        defval: "",
      });
      const rows = normalizeRows(raw);
      options?.onProgress?.(100, "Done");
      return {
        blob: new Blob([JSON.stringify(rows, null, 2)], { type: mimeType }),
        fileName: outName,
        mimeType,
        notice: multiSheetNotice,
      };
    }
    case "xml": {
      const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, {
        defval: "",
      });
      const rows = normalizeRows(raw);
      options?.onProgress?.(100, "Done");
      return {
        blob: new Blob([serializeXml(rows)], { type: mimeType }),
        fileName: outName,
        mimeType,
        notice: multiSheetNotice,
      };
    }
    case "docx": {
      options?.onProgress?.(55, "Building DOCX");
      assertNotAborted(options?.signal);
      const { bytes, truncated } = await buildDocxBytes(XLSX, workbook, getTitle(fileName));
      options?.onProgress?.(100, "Done");
      const messages: string[] = [];
      if (truncated) {
        messages.push(
          `Very large sheets were truncated to the first ${MAX_DOCX_ROWS.toLocaleString()} rows and ${MAX_DOCX_COLS} columns.`
        );
      }
      return {
        blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
        fileName: outName,
        mimeType,
        notice: messages.length ? messages.join(" ") : undefined,
      };
    }
    case "md": {
      options?.onProgress?.(55, "Building Markdown");
      assertNotAborted(options?.signal);
      const sections = workbook.SheetNames.map((sheetName, index) => {
        const sheet = workbook.Sheets[sheetName];
        if (!sheet) return "";
        const table = XLSX.utils.sheet_to_html(sheet, {
          id: `sheet-${index + 1}`,
          header: "",
          footer: "",
        });
        const heading =
          workbook.SheetNames.length > 1 ? `## ${sheetName}\n\n` : "";
        return `${heading}${htmlToMarkdown(table)}`.trim();
      }).filter(Boolean);
      options?.onProgress?.(100, "Done");
      return {
        blob: new Blob([sections.join("\n\n")], { type: mimeType }),
        fileName: outName,
        mimeType,
        notice:
          "Basic layout: workbook cells were exported as Markdown tables; formulas, merged-cell styling, charts, and colors are simplified.",
      };
    }
    case "pdf": {
      options?.onProgress?.(50, "Laying out sheets");
      assertNotAborted(options?.signal);
      const parts = workbook.SheetNames.map((sheetName) => {
        const sheet = workbook.Sheets[sheetName];
        if (!sheet) return "";
        const table = XLSX.utils.sheet_to_csv(sheet, { FS: "\t" });
        return workbook.SheetNames.length > 1 ? `${sheetName}\n${table}` : table;
      }).filter((part) => part.length > 0);
      if (!parts.join("").trim()) {
        throw new ConverterError(
          "CONVERSION_FAILED",
          "No readable cell data was found in this workbook."
        );
      }
      return renderTextToPdfResult(parts.join("\n\n"), fileName, {
        ...options,
        notice:
          "Basic layout: workbook cells were reflowed as plain-text tables in PDF; formulas, styling, charts, and original sheet layout are simplified.",
      });
    }
    default:
      throw new ConverterError(
        "UNSUPPORTED_CONVERSION",
        `Unsupported spreadsheet conversion: XLSX → ${to.toUpperCase()}`
      );
  }
}
