import { htmlToPlainText } from "./text";

type Docx = typeof import("docx");

interface InlineStyle {
  bold?: boolean;
  italics?: boolean;
  code?: boolean;
}

const IGNORED_TAGS = new Set([
  "script",
  "style",
  "noscript",
  "template",
  "iframe",
  "object",
  "embed",
]);

const BLOCK_TAGS = new Set([
  "address",
  "article",
  "aside",
  "blockquote",
  "div",
  "dl",
  "fieldset",
  "figcaption",
  "figure",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hr",
  "li",
  "main",
  "nav",
  "ol",
  "p",
  "pre",
  "section",
  "table",
  "ul",
]);

function cleanInlineText(text: string): string {
  return text.replace(/\u00a0/g, " ").replace(/\s+/g, " ");
}

function appendNodeRuns(
  docx: Docx,
  node: Node,
  style: InlineStyle,
  runs: import("docx").TextRun[]
): void {
  const { TextRun } = docx;

  if (node.nodeType === 3) {
    const raw = node.textContent || "";
    const text = style.code ? raw.replace(/\u00a0/g, " ") : cleanInlineText(raw);
    if (!text) return;
    runs.push(
      new TextRun({
        text,
        bold: style.bold,
        italics: style.italics,
        font: style.code ? "Courier New" : undefined,
      })
    );
    return;
  }

  if (node.nodeType !== 1) return;
  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (IGNORED_TAGS.has(tag)) return;
  if (tag === "br") {
    runs.push(new TextRun({ break: 1 }));
    return;
  }
  if (tag === "pre") {
    const lines = (el.textContent || "").replace(/\r\n/g, "\n").split("\n");
    lines.forEach((line, index) => {
      if (index > 0) runs.push(new TextRun({ break: 1 }));
      if (line) runs.push(new TextRun({ text: line, font: "Courier New" }));
    });
    return;
  }

  const next: InlineStyle = {
    bold: style.bold || tag === "strong" || tag === "b",
    italics: style.italics || tag === "em" || tag === "i",
    code: style.code || tag === "code",
  };
  el.childNodes.forEach((child) => appendNodeRuns(docx, child, next, runs));
}

function buildRuns(docx: Docx, node: Node): import("docx").TextRun[] {
  const runs: import("docx").TextRun[] = [];
  node.childNodes.forEach((child) => appendNodeRuns(docx, child, {}, runs));
  return runs;
}

function collapseRuns(runs: import("docx").TextRun[]): import("docx").TextRun[] {
  // Drop leading/trailing pure-whitespace runs so block wrapping looks clean.
  return runs;
}

function makeParagraph(
  docx: Docx,
  runs: import("docx").TextRun[],
  extra: Pick<import("docx").IParagraphOptions, "heading" | "bullet" | "indent" | "spacing"> = {}
): import("docx").Paragraph {
  const { Paragraph, TextRun } = docx;
  const cleaned = collapseRuns(runs);
  if (cleaned.length === 0) {
    return new Paragraph({ ...extra, children: [new TextRun({ text: "" })] });
  }
  return new Paragraph({ ...extra, children: cleaned });
}

/** Convert HTML markup into a DOCX document using basic block layout. */
export async function renderHtmlToDocxBytes(html: string): Promise<Uint8Array> {
  const docx = await import("docx");
  const {
    Document,
    Packer,
    Paragraph,
    TextRun,
    HeadingLevel,
    Table,
    TableRow,
    TableCell,
    WidthType,
  } = docx;

  const children: Array<import("docx").Paragraph | import("docx").Table> = [];

  const headingMap: Record<
    string,
    (typeof HeadingLevel)[keyof typeof HeadingLevel]
  > = {
    h1: HeadingLevel.HEADING_1,
    h2: HeadingLevel.HEADING_2,
    h3: HeadingLevel.HEADING_3,
    h4: HeadingLevel.HEADING_4,
    h5: HeadingLevel.HEADING_5,
    h6: HeadingLevel.HEADING_6,
  };

  if (typeof DOMParser !== "undefined") {
    const doc = new DOMParser().parseFromString(html, "text/html");
    doc.querySelectorAll("script, style, noscript, template, iframe, object, embed").forEach(
      (el) => el.remove()
    );

    const addList = (listEl: Element, ordered: boolean, level: number) => {
      const items = Array.from(listEl.children).filter(
        (child) => child.tagName.toLowerCase() === "li"
      );
      items.forEach((li, index) => {
        const runs: import("docx").TextRun[] = [];
        const nestedLists: Element[] = [];

        li.childNodes.forEach((child) => {
          if (child.nodeType === 1) {
            const tag = (child as Element).tagName.toLowerCase();
            if (tag === "ul" || tag === "ol") {
              nestedLists.push(child as Element);
              return;
            }
            if (tag === "p" || tag === "div") {
              runs.push(...buildRuns(docx, child));
              return;
            }
          }
          appendNodeRuns(docx, child, {}, runs);
        });

        if (ordered) {
          runs.unshift(new TextRun({ text: `${index + 1}. ` }));
          children.push(
            makeParagraph(docx, runs, { indent: { left: 360 * (level + 1) } })
          );
        } else {
          children.push(makeParagraph(docx, runs, { bullet: { level } }));
        }

        for (const nested of nestedLists) {
          addList(nested, nested.tagName.toLowerCase() === "ol", level + 1);
        }
      });
    };

    const addTable = (tableEl: Element) => {
      const rowEls = Array.from(tableEl.querySelectorAll("tr"));
      const rows: import("docx").TableRow[] = [];

      for (const rowEl of rowEls) {
        const cellEls = Array.from(rowEl.children).filter((cell) =>
          ["td", "th"].includes(cell.tagName.toLowerCase())
        );
        if (cellEls.length === 0) continue;

        const cells = cellEls.map((cellEl) => {
          const runs = buildRuns(docx, cellEl);
          return new TableCell({
            children: [
              makeParagraph(docx, runs),
            ],
          });
        });
        rows.push(new TableRow({ children: cells }));
      }

      if (rows.length > 0) {
        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows,
          })
        );
      }
    };

    const addBlockNode = (node: Node) => {
      if (node.nodeType === 3) {
        const text = cleanInlineText(node.textContent || "").trim();
        if (text) {
          children.push(new Paragraph({ children: [new TextRun({ text })] }));
        }
        return;
      }
      if (node.nodeType !== 1) return;

      const el = node as Element;
      const tag = el.tagName.toLowerCase();
      if (IGNORED_TAGS.has(tag)) return;

      if (headingMap[tag]) {
        children.push(
          makeParagraph(docx, buildRuns(docx, el), { heading: headingMap[tag] })
        );
        return;
      }

      if (tag === "ul" || tag === "ol") {
        addList(el, tag === "ol", 0);
        return;
      }

      if (tag === "table") {
        addTable(el);
        return;
      }

      if (tag === "pre") {
        const runs: import("docx").TextRun[] = [];
        appendNodeRuns(docx, el, {}, runs);
        children.push(makeParagraph(docx, runs, { spacing: { after: 160 } }));
        return;
      }

      if (tag === "blockquote") {
        const hasBlockChild = Array.from(el.children).some((child) =>
          BLOCK_TAGS.has(child.tagName.toLowerCase())
        );
        if (!hasBlockChild) {
          const runs = buildRuns(docx, el);
          if (runs.length > 0) {
            children.push(makeParagraph(docx, runs, { indent: { left: 360 } }));
          }
        } else {
          Array.from(el.childNodes).forEach(addBlockNode);
        }
        return;
      }

      if (tag === "hr") {
        children.push(new Paragraph({ children: [new TextRun({ text: "—" })] }));
        return;
      }

      if (tag === "p" || tag === "div" || BLOCK_TAGS.has(tag)) {
        const hasBlockChild = Array.from(el.children).some((child) =>
          BLOCK_TAGS.has(child.tagName.toLowerCase())
        );
        if (hasBlockChild) {
          Array.from(el.childNodes).forEach(addBlockNode);
          return;
        }
        children.push(makeParagraph(docx, buildRuns(docx, el)));
        return;
      }

      // Top-level inline content.
      const runs = buildRuns(docx, el);
      if (runs.length > 0) {
        children.push(makeParagraph(docx, runs));
      }
    };

    Array.from(doc.body.childNodes).forEach(addBlockNode);
  }

  if (children.length === 0) {
    const text = htmlToPlainText(html);
    const paragraphs = text
      .replace(/\r\n/g, "\n")
      .split(/\n{2,}/)
      .map((part) => part.trim())
      .filter(Boolean);
    for (const part of paragraphs) {
      children.push(new Paragraph({ children: [new TextRun({ text: part })] }));
    }
  }

  const document = new Document({
    sections: [
      {
        children:
          children.length > 0 ? children : [new Paragraph({ children: [new TextRun({ text: "" })] })],
      },
    ],
  });

  const blob = await Packer.toBlob(document);
  return new Uint8Array(await blob.arrayBuffer());
}
