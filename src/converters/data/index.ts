import { ConverterError, FORMAT_MIME, getOutputFileName } from "../types";
import type { ConvertOptions, ConvertResult, SourceFormat, TargetFormat } from "../types";
import { assertNotAborted, renderTextToPdfResult } from "../shared/pdfText";
import {
  escapeHtml,
  escapeXml,
  htmlDocument,
  sanitizeXmlTag,
  serializeRowsCsv,
  serializeXml,
} from "../shared/text";

const MAX_DOCX_ROWS = 5000;
const MAX_DOCX_COLS = 100;

const TABLE_STYLE = `table { border-collapse: collapse; width: 100%; }
th, td { border: 1px solid #ccc; padding: 6px 10px; text-align: left; vertical-align: top; }
th { background: #f5f5f5; }
pre.yaml { white-space: pre-wrap; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }`;

function getTitle(fileName: string): string {
  return fileName.replace(/\.[^/.]+$/, "").trim() || "Converted";
}

function parseDelimited(text: string, delimiter: string): string[][] {
  const source = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (inQuotes) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"' && field === "") {
      inQuotes = true;
      continue;
    }
    if (ch === delimiter) {
      row.push(field);
      field = "";
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && source[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((cell) => cell.trim().length > 0)) rows.push(row);
      row = [];
      continue;
    }
    field += ch;
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.trim().length > 0)) rows.push(row);
  }
  return rows;
}

function uniqueHeaders(row: string[]): string[] {
  const seen = new Map<string, number>();
  return row.map((raw, index) => {
    const base = raw.trim() || `column_${index + 1}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return count > 1 ? `${base}_${count}` : base;
  });
}

function rowsToObjects(rows: string[][]): Record<string, string>[] {
  if (rows.length <= 1) return [];
  const headers = uniqueHeaders(rows[0]);
  return rows.slice(1).map((cells) => {
    const obj: Record<string, string> = {};
    headers.forEach((header, index) => {
      obj[header] = cells[index] ?? "";
    });
    return obj;
  });
}

function rowsToHtmlTable(rows: string[][]): string {
  if (rows.length === 0) return "<p>No data found.</p>";
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  if (width === 0) return "<p>No data found.</p>";

  const normalize = (row: string[]) => {
    const cells = row.slice(0, width);
    while (cells.length < width) cells.push("");
    return cells;
  };

  const [header, ...body] = rows;
  const headHtml = `<thead><tr>${normalize(header)
    .map((cell) => `<th>${escapeHtml(cell)}</th>`)
    .join("")}</tr></thead>`;
  const bodyHtml =
    body.length > 0
      ? `<tbody>${body
          .map(
            (row) =>
              `<tr>${normalize(row)
                .map((cell) => `<td>${escapeHtml(cell)}</td>`)
                .join("")}</tr>`
          )
          .join("")}</tbody>`
      : "";
  return `<table>${headHtml}${bodyHtml}</table>`;
}

async function buildTsvRowsDocx(
  rows: string[][],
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

  const columnCount = Math.min(
    MAX_DOCX_COLS,
    rows.reduce((max, row) => Math.max(max, row.length), 0)
  );
  const trimmedRows = rows.slice(0, MAX_DOCX_ROWS);
  const truncated =
    rows.length > MAX_DOCX_ROWS || rows.some((row) => row.length > MAX_DOCX_COLS);

  const children: Array<import("docx").Paragraph | import("docx").Table> = [
    new Paragraph({
      text: title,
      heading: HeadingLevel.HEADING_1,
    }),
  ];

  if (trimmedRows.length === 0 || columnCount === 0) {
    children.push(new Paragraph("No data found."));
  } else {
    const cellWidth = Math.max(1, Math.floor(100 / Math.min(columnCount, 10)));
    const tableRows = trimmedRows.map(
      (row) =>
        new TableRow({
          children: Array.from({ length: columnCount }, (_, colIndex) => {
            const text = row[colIndex] ?? "";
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
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: tableRows,
      })
    );
  }

  const doc = new Document({ sections: [{ children }] });
  const blob = await Packer.toBlob(doc);
  return { bytes: new Uint8Array(await blob.arrayBuffer()), truncated };
}

function formatScalar(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function structuredToText(data: unknown): string {
  const lines: string[] = [];

  const walk = (value: unknown, indent: number) => {
    const pad = "  ".repeat(indent);

    if (Array.isArray(value)) {
      if (value.length === 0) {
        lines.push(`${pad}(empty list)`);
        return;
      }
      for (const item of value) {
        if (Array.isArray(item)) {
          lines.push(`${pad}-`);
          walk(item, indent + 1);
        } else if (
          item !== null &&
          typeof item === "object" &&
          !(item instanceof Date)
        ) {
          const entries = Object.entries(item as Record<string, unknown>);
          if (entries.length === 0) {
            lines.push(`${pad}- {}`);
            continue;
          }
          let first = true;
          for (const [key, nestedValue] of entries) {
            const prefix = `${pad}${first ? "- " : "  "}${key}:`;
            first = false;
            if (
              nestedValue !== null &&
              typeof nestedValue === "object" &&
              !(nestedValue instanceof Date)
            ) {
              lines.push(prefix);
              walk(nestedValue, indent + 2);
            } else {
              lines.push(`${prefix} ${formatScalar(nestedValue)}`);
            }
          }
        } else {
          lines.push(`${pad}- ${formatScalar(item)}`);
        }
      }
      return;
    }

    if (
      value !== null &&
      typeof value === "object" &&
      !(value instanceof Date)
    ) {
      const entries = Object.entries(value as Record<string, unknown>);
      if (entries.length === 0) {
        lines.push(`${pad}(empty mapping)`);
        return;
      }
      for (const [key, nestedValue] of entries) {
        if (
          nestedValue !== null &&
          typeof nestedValue === "object" &&
          !(nestedValue instanceof Date)
        ) {
          lines.push(`${pad}${key}:`);
          walk(nestedValue, indent + 1);
        } else {
          lines.push(`${pad}${key}: ${formatScalar(nestedValue)}`);
        }
      }
      return;
    }

    lines.push(`${pad}${formatScalar(value)}`);
  };

  walk(data, 0);
  return lines.join("\n");
}

function structuredXmlNode(tag: string, value: unknown, indent: number): string {
  const pad = "  ".repeat(indent);
  if (value === null || value === undefined) return `${pad}<${tag}/>`;
  if (value instanceof Date) {
    return `${pad}<${tag}>${escapeXml(value.toISOString())}</${tag}>`;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return `${pad}<${tag}/>`;
    const items = value
      .map((item) => structuredXmlNode("item", item, indent + 1))
      .join("\n");
    return `${pad}<${tag}>\n${items}\n${pad}</${tag}>`;
  }
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) return `${pad}<${tag}/>`;
    const inner = entries
      .map(([key, nestedValue]) =>
        structuredXmlNode(sanitizeXmlTag(key), nestedValue, indent + 1)
      )
      .join("\n");
    return `${pad}<${tag}>\n${inner}\n${pad}</${tag}>`;
  }
  return `${pad}<${tag}>${escapeXml(String(value))}</${tag}>`;
}

function structuredToXml(data: unknown): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n${structuredXmlNode("root", data, 0)}`;
}

function cellToText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function collectObjectHeaders(objects: Record<string, unknown>[]): string[] {
  const seen = new Set<string>();
  const headers: string[] = [];
  for (const obj of objects) {
    for (const key of Object.keys(obj)) {
      if (!seen.has(key)) {
        seen.add(key);
        headers.push(key);
      }
    }
  }
  return headers;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    !(value instanceof Date)
  );
}

function structuredToCsv(data: unknown): string {
  if (Array.isArray(data)) {
    if (data.length === 0) return "";
    if (data.every(isPlainObject)) {
      const objects = data as Record<string, unknown>[];
      const headers = collectObjectHeaders(objects);
      if (headers.length === 0) return "";
      return serializeRowsCsv([
        headers,
        ...objects.map((obj) => headers.map((header) => cellToText(obj[header]))),
      ]);
    }
    if (data.every((item) => Array.isArray(item))) {
      return serializeRowsCsv(
        data.map((row) => (row as unknown[]).map((cell) => cellToText(cell)))
      );
    }
    return serializeRowsCsv([["value"], ...data.map((item) => [cellToText(item)])]);
  }
  if (isPlainObject(data)) {
    const objects = [data];
    const headers = collectObjectHeaders(objects);
    if (headers.length === 0) return "";
    return serializeRowsCsv([
      headers,
      headers.map((header) => cellToText(data[header])),
    ]);
  }
  return serializeRowsCsv([["value"], [cellToText(data)]]);
}

function structuredToHtml(data: unknown): string {
  if (
    Array.isArray(data) &&
    data.length > 0 &&
    data.every(isPlainObject)
  ) {
    const objects = data as Record<string, unknown>[];
    const headers = collectObjectHeaders(objects);
    if (headers.length > 0) {
      const head = `<thead><tr>${headers
        .map((header) => `<th>${escapeHtml(header)}</th>`)
        .join("")}</tr></thead>`;
      const body = `<tbody>${objects
        .map(
          (obj) =>
            `<tr>${headers
              .map((header) => `<td>${escapeHtml(cellToText(obj[header]))}</td>`)
              .join("")}</tr>`
        )
        .join("")}</tbody>`;
      return `<table>${head}${body}</table>`;
    }
  }
  return `<pre class="yaml">${escapeHtml(structuredToText(data))}</pre>`;
}

const NESTED_NOTICE =
  "Nested objects and arrays were written as JSON text inside their cells.";

function toCellValue(value: unknown): unknown {
  if (value === null || value === undefined) return "";
  if (typeof value === "object" && !(value instanceof Date)) return cellToText(value);
  return value;
}

/** Flatten parsed JSON/YAML into a rectangular grid for spreadsheets and DOCX. */
function structuredToRows(data: unknown): unknown[][] {
  if (Array.isArray(data)) {
    if (data.length === 0) return [];
    if (data.every(isPlainObject)) {
      const objects = data as Record<string, unknown>[];
      const headers = collectObjectHeaders(objects);
      if (headers.length === 0) return [];
      return [
        headers,
        ...objects.map((obj) => headers.map((header) => toCellValue(obj[header]))),
      ];
    }
    if (data.every((item) => Array.isArray(item))) {
      return (data as unknown[][]).map((row) => row.map(toCellValue));
    }
    return [["value"], ...data.map((item) => [toCellValue(item)])];
  }
  if (isPlainObject(data)) {
    const headers = collectObjectHeaders([data]);
    if (headers.length === 0) return [];
    return [headers, headers.map((header) => toCellValue(data[header]))];
  }
  return [["value"], [toCellValue(data)]];
}

function containsNestedValues(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsNestedValues);
  if (isPlainObject(value)) {
    return Object.values(value).some(
      (entry) => isPlainObject(entry) || Array.isArray(entry) || containsNestedValues(entry)
    );
  }
  return false;
}

export async function convertData(
  file: Blob,
  fileName: string,
  from: SourceFormat,
  to: TargetFormat,
  options?: ConvertOptions
): Promise<ConvertResult> {
  const mimeType = FORMAT_MIME[to];
  const outName = getOutputFileName(fileName, to);

  options?.onProgress?.(15, "Reading file");
  const sourceText = await file.text();
  assertNotAborted(options?.signal);

  if (from === "tsv" || from === "csv") {
    options?.onProgress?.(35, "Parsing table");
    const rows = parseDelimited(sourceText, from === "tsv" ? "\t" : ",");
    if (rows.length === 0) {
      throw new ConverterError(
        "CORRUPTED_FILE",
        `"${fileName}" does not contain readable ${from === "tsv" ? "tab" : "comma"}-separated data.`
      );
    }
    assertNotAborted(options?.signal);

    switch (to) {
      case "csv": {
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([serializeRowsCsv(rows)], { type: mimeType }),
          fileName: outName,
          mimeType,
        };
      }
      case "tsv": {
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([serializeRowsCsv(rows, "\t")], { type: mimeType }),
          fileName: outName,
          mimeType,
        };
      }
      case "xlsx": {
        const XLSX = await import("xlsx");
        options?.onProgress?.(60, "Building XLSX");
        const sheet = XLSX.utils.aoa_to_sheet(rows);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, sheet, "Sheet1");
        const out = XLSX.write(workbook, { type: "array", bookType: "xlsx" });
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([out], { type: mimeType }),
          fileName: outName,
          mimeType,
        };
      }
      case "json": {
        const objects = rowsToObjects(rows);
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([JSON.stringify(objects, null, 2)], { type: mimeType }),
          fileName: outName,
          mimeType,
        };
      }
      case "yaml": {
        const YAML = await import("yaml");
        options?.onProgress?.(70, "Building YAML");
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([YAML.stringify(rowsToObjects(rows))], { type: mimeType }),
          fileName: outName,
          mimeType,
        };
      }
      case "xml": {
        const objects = rowsToObjects(rows);
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([serializeXml(objects)], { type: mimeType }),
          fileName: outName,
          mimeType,
        };
      }
      case "html": {
        const html = htmlDocument(
          getTitle(fileName),
          rowsToHtmlTable(rows),
          TABLE_STYLE
        );
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([html], { type: mimeType }),
          fileName: outName,
          mimeType,
        };
      }
      case "txt": {
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([rows.map((row) => row.join("\t")).join("\n")], {
            type: mimeType,
          }),
          fileName: outName,
          mimeType,
        };
      }
      case "pdf": {
        const text = rows.map((row) => row.join("\t")).join("\n");
        return renderTextToPdfResult(text, fileName, {
          ...options,
          notice:
            "Basic text layout was used; table grid lines and column alignment are not preserved.",
        });
      }
      case "docx": {
        options?.onProgress?.(55, "Building DOCX");
        assertNotAborted(options?.signal);
        const { bytes, truncated } = await buildTsvRowsDocx(
          rows,
          getTitle(fileName)
        );
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
          fileName: outName,
          mimeType,
          notice: truncated
            ? `Very large tables were truncated to the first ${MAX_DOCX_ROWS.toLocaleString()} rows and ${MAX_DOCX_COLS} columns.`
            : undefined,
        };
      }
      default:
        throw new ConverterError(
          "UNSUPPORTED_CONVERSION",
          `Unsupported ${from.toUpperCase()} conversion: ${from.toUpperCase()} → ${to.toUpperCase()}`
        );
    }
  }

  if (from === "json") {
    options?.onProgress?.(35, "Parsing JSON");
    let data: unknown;
    try {
      data = JSON.parse(sourceText);
    } catch (cause) {
      throw new ConverterError("CORRUPTED_FILE", `Unable to parse JSON "${fileName}".`, {
        from,
        to,
        cause,
      });
    }
    assertNotAborted(options?.signal);
    const nestedNotice = containsNestedValues(data) ? NESTED_NOTICE : undefined;

    switch (to) {
      case "yaml": {
        const YAML = await import("yaml");
        options?.onProgress?.(70, "Building YAML");
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([YAML.stringify(data)], { type: mimeType }),
          fileName: outName,
          mimeType,
        };
      }
      case "csv": {
        options?.onProgress?.(70, "Building CSV");
        return {
          blob: new Blob([structuredToCsv(data)], { type: mimeType }),
          fileName: outName,
          mimeType,
          notice: nestedNotice,
        };
      }
      case "xlsx": {
        const XLSX = await import("xlsx");
        options?.onProgress?.(60, "Building XLSX");
        const sheet = XLSX.utils.aoa_to_sheet(structuredToRows(data));
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, sheet, "Sheet1");
        const out = XLSX.write(workbook, { type: "array", bookType: "xlsx" });
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([out], { type: mimeType }),
          fileName: outName,
          mimeType,
          notice: nestedNotice,
        };
      }
      case "xml": {
        options?.onProgress?.(70, "Building XML");
        return {
          blob: new Blob([structuredToXml(data)], { type: mimeType }),
          fileName: outName,
          mimeType,
        };
      }
      case "html": {
        options?.onProgress?.(70, "Building HTML");
        return {
          blob: new Blob(
            [htmlDocument(getTitle(fileName), structuredToHtml(data), TABLE_STYLE)],
            { type: mimeType }
          ),
          fileName: outName,
          mimeType,
        };
      }
      case "txt": {
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([structuredToText(data)], { type: mimeType }),
          fileName: outName,
          mimeType,
        };
      }
      case "pdf": {
        options?.onProgress?.(45, "Laying out text");
        return renderTextToPdfResult(structuredToText(data), fileName, options);
      }
      case "docx": {
        options?.onProgress?.(55, "Building DOCX");
        assertNotAborted(options?.signal);
        const rows = structuredToRows(data).map((row) =>
          row.map((cell) => cellToText(cell))
        );
        const { bytes, truncated } = await buildTsvRowsDocx(rows, getTitle(fileName));
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([new Uint8Array(bytes)], { type: mimeType }),
          fileName: outName,
          mimeType,
          notice: truncated
            ? `Very large tables were truncated to the first ${MAX_DOCX_ROWS.toLocaleString()} rows and ${MAX_DOCX_COLS} columns.`
            : nestedNotice,
        };
      }
      default:
        throw new ConverterError(
          "UNSUPPORTED_CONVERSION",
          `Unsupported JSON conversion: JSON → ${to.toUpperCase()}`
        );
    }
  }

  if (from === "yaml") {
    options?.onProgress?.(35, "Parsing YAML");
    const YAML = await import("yaml");
    let data: unknown;
    try {
      data = YAML.parse(sourceText, { prettyErrors: false });
    } catch (cause) {
      throw new ConverterError("CORRUPTED_FILE", `Unable to parse YAML "${fileName}".`, {
        from,
        to,
        cause,
      });
    }
    if (data === undefined) {
      throw new ConverterError(
        "CORRUPTED_FILE",
        `"${fileName}" does not contain any YAML data.`
      );
    }
    assertNotAborted(options?.signal);

    switch (to) {
      case "json": {
        let json: string;
        try {
          json = JSON.stringify(data, null, 2) ?? "null";
        } catch (cause) {
          throw new ConverterError(
            "CONVERSION_FAILED",
            `YAML data in "${fileName}" cannot be represented as JSON (it may contain cyclic references).`,
            { cause }
          );
        }
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([json], { type: mimeType }),
          fileName: outName,
          mimeType,
        };
      }
      case "xml": {
        options?.onProgress?.(70, "Building XML");
        const xml = structuredToXml(data);
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([xml], { type: mimeType }),
          fileName: outName,
          mimeType,
        };
      }
      case "csv": {
        options?.onProgress?.(70, "Building CSV");
        const csv = structuredToCsv(data);
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([csv], { type: mimeType }),
          fileName: outName,
          mimeType,
        };
      }
      case "txt": {
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([structuredToText(data)], { type: mimeType }),
          fileName: outName,
          mimeType,
        };
      }
      case "html": {
        options?.onProgress?.(70, "Building HTML");
        const html = htmlDocument(
          getTitle(fileName),
          structuredToHtml(data),
          TABLE_STYLE
        );
        options?.onProgress?.(100, "Done");
        return {
          blob: new Blob([html], { type: mimeType }),
          fileName: outName,
          mimeType,
        };
      }
      case "pdf": {
        options?.onProgress?.(45, "Laying out text");
        return renderTextToPdfResult(structuredToText(data), fileName, options);
      }
      default:
        throw new ConverterError(
          "UNSUPPORTED_CONVERSION",
          `Unsupported YAML conversion: YAML → ${to.toUpperCase()}`
        );
    }
  }

  throw new ConverterError(
    "UNSUPPORTED_CONVERSION",
    `Unsupported data source: ${from.toUpperCase()}`
  );
}
