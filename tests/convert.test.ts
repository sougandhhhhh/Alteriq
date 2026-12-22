import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { POST } from "../src/app/api/convert/route.ts";

describe("Conversion API (/api/convert)", () => {
  const originalFetch = globalThis.fetch;
  const originalBackendUrl = process.env.CONVERTO_BACKEND_URL;
  const originalFallbackBackendUrl = process.env.BACKEND_URL;
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    process.env.CONVERTO_BACKEND_URL = "http://backend.test";
    delete process.env.BACKEND_URL;
    (process.env as Record<string, string | undefined>).NODE_ENV = "test";
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalBackendUrl === undefined) {
      delete process.env.CONVERTO_BACKEND_URL;
    } else {
      process.env.CONVERTO_BACKEND_URL = originalBackendUrl;
    }
    if (originalFallbackBackendUrl === undefined) {
      delete process.env.BACKEND_URL;
    } else {
      process.env.BACKEND_URL = originalFallbackBackendUrl;
    }
    (process.env as Record<string, string | undefined>).NODE_ENV = originalNodeEnv;
  });

  function createRequest(fields: Record<string, string | File>) {
    const formData = new FormData();
    for (const [k, v] of Object.entries(fields)) {
      formData.append(k, v);
    }
    return new NextRequest("http://localhost/api/convert", {
      method: "POST",
      body: formData,
    });
  }

  it("returns 400 when required parameters are missing", async () => {
    const req = createRequest({ format: ".pdf" });
    const res = await POST(req);
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.error, "Conversion failed");
  });

  it("returns 413 when uploaded file exceeds 4.5 MB", async () => {
    const oversized = new File([new Uint8Array(5 * 1024 * 1024)], "big.pdf", {
      type: "application/pdf",
    });
    const req = createRequest({ file: oversized, format: ".pdf", to: ".docx" });
    const res = await POST(req);
    assert.equal(res.status, 413);
  });

  it("proxies upload -> convert -> status -> download through backend", async () => {
    const calls: string[] = [];
    globalThis.fetch = (async (input: URL | RequestInfo) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith("/api/upload")) {
        return new Response(JSON.stringify({ file_id: "abc-123" }), { status: 200 });
      }
      if (url.includes("/api/convert?")) {
        return new Response(JSON.stringify({ task_id: "task-99" }), { status: 200 });
      }
      if (url.endsWith("/api/status/task-99")) {
        return new Response(JSON.stringify({ status: "SUCCESS" }), { status: 200 });
      }
      if (url.endsWith("/api/download/task-99")) {
        return new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), {
          status: 200,
          headers: { "content-disposition": 'attachment; filename="sample.docx"' },
        });
      }
      return new Response("not found", { status: 404 });
    }) as typeof fetch;

    const file = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], "sample.pdf", {
      type: "application/pdf",
    });
    const req = createRequest({ file, format: ".pdf", to: "docx", quality: "high" });
    const res = await POST(req);

    assert.equal(res.status, 200);
    assert.equal(
      res.headers.get("content-type"),
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    );
    assert.equal(res.headers.get("content-disposition"), 'attachment; filename="sample.docx"');
    assert.equal(calls.length, 4);
    assert.ok(calls[1].includes("file_id=abc-123"));
    assert.ok(calls[1].includes("target_ext=.docx"));
    assert.ok(calls[1].includes("quality=high"));
  });

  it("returns 500 in production when backend URL points to localhost and fallback fails", async () => {
    process.env.CONVERTO_BACKEND_URL = "http://localhost:8000";
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";

    const invalidPdf = new File([new Uint8Array([1, 2, 3])], "bad.pdf", {
      type: "application/pdf",
    });
    const req = createRequest({ file: invalidPdf, format: "PDF", to: "DOCX" });
    const res = await POST(req);

    assert.equal(res.status, 500);
    const body = await res.json();
    assert.match(body.details, /CONVERTO_BACKEND_URL/);
  });

  it("returns 502 when backend upload fails", async () => {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ detail: "Upload rejected" }), { status: 500 })) as typeof fetch;

    const file = new File([new Uint8Array([1, 2, 3])], "doc.txt", { type: "text/plain" });
    const req = createRequest({ file, format: ".txt", to: ".pdf" });
    const res = await POST(req);

    assert.equal(res.status, 502);
    const body = await res.json();
    assert.equal(body.details, "Upload rejected");
  });
});
