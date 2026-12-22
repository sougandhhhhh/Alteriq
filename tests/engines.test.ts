import { describe, it } from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import PptxGenJS from "pptxgenjs";
import { Document, Packer, Paragraph, TextRun } from "docx";
import { PDFDocument } from "pdf-lib";

import {
  registry,
  convertWithEngine,
  isEngineSupported,
  ConversionError,
} from "../src/engines/index.ts";
import { ArchiveEngine } from "../src/engines/ArchiveEngine.ts";

async function hasMagic(blob: Blob, bytes: number[]): Promise<boolean> {
  const arr = new Uint8Array(await blob.arrayBuffer());
  if (arr.length < bytes.length) return false;
  return bytes.every((b, i) => arr[i] === b);
}

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04]; // PK\x03\x04

async function makeSampleDocx(text: string): Promise<Blob> {
  const doc = new Document({
    sections: [{ children: [new Paragraph({ children: [new TextRun(text)] })] }],
  });
  const blob = await Packer.toBlob(doc);
  return new Blob([await blob.arrayBuffer()], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
}

async function makeSamplePptx(text: string): Promise<Blob> {
  const pptx = new PptxGenJS();
  const slide = pptx.addSlide();
  slide.addText(text, { x: 1, y: 1, w: 6, h: 2 });
  const bytes = (await pptx.write({ outputType: "uint8array" })) as Uint8Array;
  return new Blob([new Uint8Array(bytes)], {
    type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  });
}

function makeSampleXlsx(): Blob {
  const ws = XLSX.utils.aoa_to_sheet([
    ["Name", "Score", "Note"],
    ["Alice", 95, "Top, student"],
    ["Bob", 88, "Good"],
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  const out = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return new Blob([out], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

function makeSimpleUncompressedPdf(line: string): Blob {
  const raw = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj
4 0 obj << /Length 44 >> stream
BT /F1 12 Tf 72 720 Td (${line}) Tj ET
endstream endobj
5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
xref
0 6
0000000000 65535 f 
trailer << /Size 6 /Root 1 0 R >>
startxref
9
%%EOF`;
  return new Blob([raw], { type: "application/pdf" });
}

describe("ConversionRegistry core", () => {
  it("registers all 7 modular engines", () => {
    assert.equal(registry.listEngines().length, 7);
  });

  it("rejects empty files with EMPTY_FILE error", async () => {
    await assert.rejects(
      () => convertWithEngine(new Blob([]), "empty.txt", ".txt", ".pdf"),
      (err: unknown) => err instanceof ConversionError && err.code === "EMPTY_FILE"
    );
  });

  it("rejects unsupported pairs honestly", async () => {
    assert.equal(isEngineSupported(".png", ".heic"), false);
    assert.equal(isEngineSupported(".pdf", ".png"), false);
    assert.equal(isEngineSupported(".txt", ".txt"), false);
    await assert.rejects(
      () => convertWithEngine(new Blob(["abc"]), "a.png", ".png", ".heic"),
      (err: unknown) => err instanceof ConversionError && err.code === "UNSUPPORTED_CONVERSION"
    );
  });
});

describe("ArchiveEngine", () => {
  it("zips single file and preserves contents", async () => {
    const res = await convertWithEngine(new Blob(["hello zip"]), "note.txt", ".txt", ".zip");
    assert.equal(res.engine, "archive");
    assert.equal(res.fileName, "note.zip");
    assert.equal(res.mimeType, "application/zip");
    assert.equal(await hasMagic(res.blob, ZIP_MAGIC), true);

    const unzipped = await JSZip.loadAsync(await res.blob.arrayBuffer());
    assert.equal(await unzipped.file("note.txt")?.async("text"), "hello zip");
  });

  it("zips multiple files in batch", async () => {
    const engine = new ArchiveEngine();
    const res = await engine.convertBatch(
      [
        { blob: new Blob(["one"]), fileName: "a.txt" },
        { blob: new Blob(["two"]), fileName: "b.txt" },
      ],
      ".txt",
      ".zip"
    );
    const unzipped = await JSZip.loadAsync(await res.blob.arrayBuffer());
    assert.equal(await unzipped.file("a.txt")?.async("text"), "one");
    assert.equal(await unzipped.file("b.txt")?.async("text"), "two");
  });
});

describe("DataEngine", () => {
  const csvSample = 'name,city,note\n"Alice","New York","hello, world"\n"Bob","London","ok"\n';
  const jsonSample = JSON.stringify([
    { name: "Alice", city: "New York" },
    { name: "Bob", city: "London" },
  ]);
  const xmlSample = '<?xml version="1.0"?><rows><row><name>Alice</name><city>NYC</city></row></rows>';
  const htmlSample = "<html><body><table><tr><th>name</th><th>city</th></tr><tr><td>Alice</td><td>NYC</td></tr></table></body></html>";

  const pairs: [string, string, string, string][] = [
    [csvSample, "data.csv", ".csv", ".json"],
    [csvSample, "data.csv", ".csv", ".xml"],
    [csvSample, "data.csv", ".csv", ".html"],
    [csvSample, "data.csv", ".csv", ".txt"],
    [jsonSample, "data.json", ".json", ".csv"],
    [jsonSample, "data.json", ".json", ".xml"],
    [jsonSample, "data.json", ".json", ".html"],
    [jsonSample, "data.json", ".json", ".txt"],
    [xmlSample, "data.xml", ".xml", ".csv"],
    [xmlSample, "data.xml", ".xml", ".json"],
    [xmlSample, "data.xml", ".xml", ".html"],
    [xmlSample, "data.xml", ".xml", ".txt"],
    [htmlSample, "data.html", ".html", ".csv"],
    [htmlSample, "data.html", ".html", ".json"],
    [htmlSample, "data.html", ".html", ".xml"],
    [htmlSample, "data.html", ".html", ".txt"],
  ];

  for (const [sample, name, from, to] of pairs) {
    it(`converts ${from} -> ${to}`, async () => {
      const res = await convertWithEngine(new Blob([sample]), name, from, to);
      assert.equal(res.fileName, `data${to}`);
      assert.ok(res.blob.size > 0);
      if (to === ".json") {
        const parsed = JSON.parse(await res.blob.text());
        assert.ok(Array.isArray(parsed) && parsed.length > 0);
      }
      if (from === ".csv" && to === ".json") {
        const parsed = JSON.parse(await res.blob.text());
        assert.equal(parsed[0].note, "hello, world");
      }
    });
  }

  it("handles corrupted JSON and XML", async () => {
    await assert.rejects(
      () => convertWithEngine(new Blob(["{bad json"]), "bad.json", ".json", ".csv"),
      (err: unknown) => err instanceof ConversionError && err.code === "CORRUPTED_FILE"
    );
    await assert.rejects(
      () => convertWithEngine(new Blob(["not xml at all"]), "bad.xml", ".xml", ".json"),
      (err: unknown) => err instanceof ConversionError && err.code === "CORRUPTED_FILE"
    );
  });

  it("handles large CSV (2,000 rows) -> JSON", async () => {
    const lines = ["id,label"];
    for (let i = 0; i < 2000; i++) lines.push(`${i},row_${i}`);
    const res = await convertWithEngine(new Blob([lines.join("\n")]), "big.csv", ".csv", ".json");
    const parsed = JSON.parse(await res.blob.text());
    assert.equal(parsed.length, 2000);
  });
});

describe("TextEngine", () => {
  it("converts TXT to PDF, DOCX, HTML, CSV, JSON, XML", async () => {
    const blob = new Blob(["Hello Converto\nSecond line"]);
    for (const to of [".pdf", ".docx", ".html", ".csv", ".json", ".xml"]) {
      const res = await convertWithEngine(blob, "sample.txt", ".txt", to);
      assert.equal(res.fileName, `sample${to}`);
      assert.ok(res.blob.size > 0);
      if (to === ".pdf") assert.equal(await hasMagic(res.blob, PDF_MAGIC), true);
      if (to === ".docx") assert.equal(await hasMagic(res.blob, ZIP_MAGIC), true);
    }
  });

  it("paginates multi-page TXT -> PDF properly", async () => {
    const bigText = Array.from({ length: 180 }, (_, i) => `Line number ${i + 1} for pagination check.`).join("\n");
    const res = await convertWithEngine(new Blob([bigText]), "long.txt", ".txt", ".pdf");
    const loaded = await PDFDocument.load(await res.blob.arrayBuffer());
    assert.ok(loaded.getPageCount() >= 3, `Expected >= 3 pages, got ${loaded.getPageCount()}`);
  });

  it("converts MD to HTML, PDF, TXT, DOCX", async () => {
    const md = new Blob(["# Title\n\nParagraph with **bold** text."]);
    for (const to of [".html", ".pdf", ".txt", ".docx"]) {
      const res = await convertWithEngine(md, "readme.md", ".md", to);
      assert.equal(res.fileName, `readme${to}`);
      assert.ok(res.blob.size > 0);
    }
  });

  it("converts HTML -> PDF", async () => {
    const html = new Blob(["<h1>Hello</h1><p>World</p>"]);
    const res = await convertWithEngine(html, "page.html", ".html", ".pdf");
    assert.equal(await hasMagic(res.blob, PDF_MAGIC), true);
  });
});

describe("SpreadsheetEngine", () => {
  it("converts XLSX to CSV, JSON, XML, TXT, HTML, DOCX, PDF", async () => {
    const xlsx = makeSampleXlsx();
    for (const to of [".csv", ".json", ".xml", ".txt", ".html", ".docx", ".pdf"]) {
      const res = await convertWithEngine(xlsx, "sheet.xlsx", ".xlsx", to);
      assert.equal(res.fileName, `sheet${to}`);
      assert.ok(res.blob.size > 0);
      if (to === ".pdf") assert.equal(await hasMagic(res.blob, PDF_MAGIC), true);
      if (to === ".docx") assert.equal(await hasMagic(res.blob, ZIP_MAGIC), true);
      if (to === ".json") {
        const rows = JSON.parse(await res.blob.text());
        assert.equal(rows[0].Name, "Alice");
      }
    }
  });
});

describe("OfficeEngine", () => {
  it("converts DOCX to TXT, HTML, PDF, PPTX, XLSX", async () => {
    const docx = await makeSampleDocx("Hello from DOCX test document.");
    for (const to of [".txt", ".html", ".pdf", ".pptx", ".xlsx"]) {
      const res = await convertWithEngine(docx, "doc.docx", ".docx", to);
      assert.equal(res.fileName, `doc${to}`);
      assert.ok(res.blob.size > 0);
      if (to === ".pdf") assert.equal(await hasMagic(res.blob, PDF_MAGIC), true);
      if (to === ".pptx" || to === ".xlsx") assert.equal(await hasMagic(res.blob, ZIP_MAGIC), true);
    }
  });

  it("converts PPTX to TXT, HTML, DOCX, PDF", async () => {
    const pptx = await makeSamplePptx("Quarterly Update Slide");
    for (const to of [".txt", ".html", ".docx", ".pdf"]) {
      const res = await convertWithEngine(pptx, "deck.pptx", ".pptx", to);
      assert.equal(res.fileName, `deck${to}`);
      assert.ok(res.blob.size > 0);
      if (to === ".txt") assert.ok((await res.blob.text()).includes("Quarterly Update Slide"));
      if (to === ".pdf") assert.equal(await hasMagic(res.blob, PDF_MAGIC), true);
      if (to === ".docx") assert.equal(await hasMagic(res.blob, ZIP_MAGIC), true);
    }
  });

  it("rejects corrupted DOCX/PPTX files", async () => {
    await assert.rejects(
      () => convertWithEngine(new Blob(["not a docx"]), "bad.docx", ".docx", ".txt"),
      (err: unknown) => err instanceof ConversionError && err.code === "CORRUPTED_FILE"
    );
    await assert.rejects(
      () => convertWithEngine(new Blob(["not a pptx"]), "bad.pptx", ".pptx", ".txt"),
      (err: unknown) => err instanceof ConversionError && err.code === "CORRUPTED_FILE"
    );
  });
});

describe("PdfEngine", () => {
  it("converts basic uncompressed PDF to TXT, HTML, CSV, XLSX, DOCX, PPTX", async () => {
    const pdf = makeSimpleUncompressedPdf("Hello PDF Engine");
    for (const to of [".txt", ".html", ".csv", ".xlsx", ".docx", ".pptx"]) {
      const res = await convertWithEngine(pdf, "sample.pdf", ".pdf", to);
      assert.equal(res.fileName, `sample${to}`);
      assert.ok(res.blob.size > 0);
      if (to === ".txt") assert.ok((await res.blob.text()).includes("Hello PDF Engine"));
      if (to === ".docx" || to === ".xlsx" || to === ".pptx") {
        assert.equal(await hasMagic(res.blob, ZIP_MAGIC), true);
      }
    }
  });

  it("rejects invalid non-PDF files", async () => {
    await assert.rejects(
      () => convertWithEngine(new Blob(["not a pdf"]), "bad.pdf", ".pdf", ".txt"),
      (err: unknown) => err instanceof ConversionError && err.code === "CORRUPTED_FILE"
    );
  });
});
