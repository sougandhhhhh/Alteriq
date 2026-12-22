import csv
import html as html_lib
import io
import zipfile
from pathlib import Path
from typing import List, Tuple

import openpyxl
import pdfplumber
from docx import Document as DocxDocument
from fastapi import HTTPException
from PIL import Image
from pptx import Presentation
from pptx.util import Inches

from app.config import (
    CONVERSION_TIMEOUT_SECONDS,
    MAX_OCR_PAGES,
    MAX_PDF_PAGES,
)
from app.security import (
    enforce_pdf_page_limit,
    isolated_temp_dir,
    run_subprocess,
)
from app.services.gotenberg import convert_office_to_pdf

MEDIA_TYPES = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "csv": "text/csv; charset=utf-8",
    "html": "text/html; charset=utf-8",
    "jpg": "image/jpeg",
    "png": "image/png",
    "webp": "image/webp",
    "zip": "application/zip",
}


def _pack_zip(entries: List[Tuple[str, bytes]]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for name, content in entries:
            zf.writestr(name, content)
    return buf.getvalue()


def _rows_to_csv_bytes(rows: List[List[str]]) -> bytes:
    buf = io.StringIO()
    writer = csv.writer(buf)
    for row in rows:
        writer.writerow(row)
    return buf.getvalue().encode("utf-8")


def _pdf_has_text_layer(pdf_path: Path) -> bool:
    with pdfplumber.open(pdf_path) as pdf:
        for page in pdf.pages:
            text = (page.extract_text() or "").strip()
            if text:
                return True
    return False


def _run_ocrmypdf_no_gs(src_pdf: Path, dst_pdf: Path) -> None:
    """
    Run OCRmyPDF with `--output-type pdf --optimize 0` so it writes via pikepdf (MPL-2.0)
    and avoids invoking Ghostscript (AGPL-3.0). Supports English + Malayalam.
    """
    run_subprocess(
        [
            "ocrmypdf",
            "--output-type",
            "pdf",
            "--optimize",
            "0",
            "--skip-text",
            "-l",
            "eng+mal",
            str(src_pdf),
            str(dst_pdf),
        ],
        timeout_seconds=CONVERSION_TIMEOUT_SECONDS,
    )


def _render_pdf_pages_to_images(
    pdf_path: Path,
    work_dir: Path,
    fmt: str,
    dpi: int = 150,
) -> List[Path]:
    prefix = work_dir / "page"
    if fmt == "jpg":
        run_subprocess(
            ["pdftoppm", "-jpeg", "-r", str(dpi), str(pdf_path), str(prefix)],
            timeout_seconds=CONVERSION_TIMEOUT_SECONDS,
        )
        return sorted(work_dir.glob("page-*.jpg"))

    run_subprocess(
        ["pdftoppm", "-png", "-r", str(dpi), str(pdf_path), str(prefix)],
        timeout_seconds=CONVERSION_TIMEOUT_SECONDS,
    )
    pngs = sorted(work_dir.glob("page-*.png"))
    if fmt == "png":
        return pngs

    # WEBP via Pillow
    webps: List[Path] = []
    for png_path in pngs:
        webp_path = png_path.with_suffix(".webp")
        with Image.open(png_path) as im:
            im.save(webp_path, format="WEBP", quality=82)
        webps.append(webp_path)
    return webps


def _images_result(image_paths: List[Path], fmt: str) -> Tuple[bytes, str, str]:
    if not image_paths:
        raise HTTPException(status_code=500, detail="No rendered pages produced.")
    if len(image_paths) == 1:
        return image_paths[0].read_bytes(), MEDIA_TYPES[fmt], fmt
    entries = [(f"page-{i}.{fmt}", p.read_bytes()) for i, p in enumerate(image_paths, start=1)]
    return _pack_zip(entries), MEDIA_TYPES["zip"], "zip"


def convert_pdf_to_docx(data: bytes) -> Tuple[bytes, str, str]:
    """Permissive-only PDF -> DOCX: OCRmyPDF (--output-type pdf) if needed -> pdfplumber + python-docx."""
    with isolated_temp_dir() as tmp:
        src_pdf = tmp / "input.pdf"
        src_pdf.write_bytes(data)
        enforce_pdf_page_limit(src_pdf, MAX_PDF_PAGES)

        working_pdf = src_pdf
        if not _pdf_has_text_layer(src_pdf):
            enforce_pdf_page_limit(src_pdf, MAX_OCR_PAGES)
            ocr_pdf = tmp / "ocr.pdf"
            _run_ocrmypdf_no_gs(src_pdf, ocr_pdf)
            working_pdf = ocr_pdf

        doc = DocxDocument()
        with pdfplumber.open(working_pdf) as pdf:
            for idx, page in enumerate(pdf.pages):
                if idx > 0:
                    doc.add_page_break()

                text = (page.extract_text() or "").strip()
                if text:
                    for line in text.splitlines():
                        doc.add_paragraph(line)

                for table in page.extract_tables() or []:
                    clean_rows = [[str(c or "").strip() for c in row] for row in table if row]
                    if not clean_rows:
                        continue
                    cols = max(len(r) for r in clean_rows)
                    word_table = doc.add_table(rows=len(clean_rows), cols=cols)
                    for r_idx, row in enumerate(clean_rows):
                        for c_idx in range(cols):
                            word_table.cell(r_idx, c_idx).text = row[c_idx] if c_idx < len(row) else ""

        out = io.BytesIO()
        doc.save(out)
        return out.getvalue(), MEDIA_TYPES["docx"], "docx"


def _extract_pdf_tables(data: bytes) -> List[List[List[str]]]:
    with isolated_temp_dir() as tmp:
        src_pdf = tmp / "input.pdf"
        src_pdf.write_bytes(data)
        enforce_pdf_page_limit(src_pdf, MAX_PDF_PAGES)

        tables: List[List[List[str]]] = []
        with pdfplumber.open(src_pdf) as pdf:
            for page in pdf.pages:
                for raw_table in page.extract_tables() or []:
                    clean_rows = [[str(c or "").strip() for c in row] for row in raw_table if row]
                    if clean_rows:
                        tables.append(clean_rows)
        if not tables:
            raise HTTPException(
                status_code=422,
                detail="No structured tables were detected in this PDF.",
            )
        return tables


def convert_pdf_to_xlsx(data: bytes) -> Tuple[bytes, str, str]:
    tables = _extract_pdf_tables(data)
    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    for idx, rows in enumerate(tables, start=1):
        ws = wb.create_sheet(title=f"Table_{idx}")
        for row in rows:
            ws.append(row)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue(), MEDIA_TYPES["xlsx"], "xlsx"


def convert_pdf_to_csv(data: bytes) -> Tuple[bytes, str, str]:
    tables = _extract_pdf_tables(data)
    if len(tables) == 1:
        return _rows_to_csv_bytes(tables[0]), MEDIA_TYPES["csv"], "csv"
    entries = [(f"table_{i}.csv", _rows_to_csv_bytes(t)) for i, t in enumerate(tables, start=1)]
    return _pack_zip(entries), MEDIA_TYPES["zip"], "zip"


def convert_pdf_to_pptx(data: bytes) -> Tuple[bytes, str, str]:
    with isolated_temp_dir() as tmp:
        src_pdf = tmp / "input.pdf"
        src_pdf.write_bytes(data)
        enforce_pdf_page_limit(src_pdf, MAX_PDF_PAGES)

        img_paths = _render_pdf_pages_to_images(src_pdf, tmp, "png", dpi=150)
        if not img_paths:
            raise HTTPException(status_code=500, detail="PDF rendering produced no slides.")

        prs = Presentation()
        blank_layout = prs.slide_layouts[6]
        with Image.open(img_paths[0]) as first:
            ratio = first.height / max(1, first.width)
        prs.slide_width = Inches(10)
        prs.slide_height = Inches(max(4.0, min(14.0, 10 * ratio)))

        for p in img_paths:
            slide = prs.slides.add_slide(blank_layout)
            slide.shapes.add_picture(str(p), Inches(0), Inches(0), width=prs.slide_width, height=prs.slide_height)

        out = io.BytesIO()
        prs.save(out)
        return out.getvalue(), MEDIA_TYPES["pptx"], "pptx"


def convert_pdf_to_html(data: bytes) -> Tuple[bytes, str, str]:
    with isolated_temp_dir() as tmp:
        src_pdf = tmp / "input.pdf"
        src_pdf.write_bytes(data)
        enforce_pdf_page_limit(src_pdf, MAX_PDF_PAGES)

        out_base = tmp / "output"
        run_subprocess(
            ["pdftohtml", "-s", "-noframes", "-enc", "UTF-8", str(src_pdf), str(out_base)],
            timeout_seconds=CONVERSION_TIMEOUT_SECONDS,
        )
        html_path = tmp / "output.html"
        if not html_path.exists():
            # Some Poppler versions write output-html.html or similar
            candidates = list(tmp.glob("*.html"))
            if not candidates:
                raise HTTPException(status_code=500, detail="pdftohtml produced no HTML output.")
            html_path = candidates[0]
        return html_path.read_bytes(), MEDIA_TYPES["html"], "html"


async def convert_office_to_images(
    data: bytes,
    source_ext: str,
    target_ext: str,
) -> Tuple[bytes, str, str]:
    pdf_bytes, _ = await convert_office_to_pdf(data, source_ext)
    with isolated_temp_dir() as tmp:
        pdf_path = tmp / "rendered.pdf"
        pdf_path.write_bytes(pdf_bytes)
        enforce_pdf_page_limit(pdf_path, MAX_PDF_PAGES)
        paths = _render_pdf_pages_to_images(pdf_path, tmp, target_ext, dpi=150)
        return _images_result(paths, target_ext)


def _extract_docx_tables(data: bytes) -> List[List[List[str]]]:
    doc = DocxDocument(io.BytesIO(data))
    tables: List[List[List[str]]] = []
    for table in doc.tables:
        rows = [[cell.text.strip() for cell in row.cells] for row in table.rows]
        if rows:
            tables.append(rows)
    if not tables:
        raise HTTPException(status_code=422, detail="No tables found in this DOCX document.")
    return tables


def convert_docx_to_xlsx(data: bytes) -> Tuple[bytes, str, str]:
    tables = _extract_docx_tables(data)
    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    for idx, rows in enumerate(tables, start=1):
        ws = wb.create_sheet(title=f"Table_{idx}")
        for row in rows:
            ws.append(row)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue(), MEDIA_TYPES["xlsx"], "xlsx"


def convert_docx_to_csv(data: bytes) -> Tuple[bytes, str, str]:
    tables = _extract_docx_tables(data)
    if len(tables) == 1:
        return _rows_to_csv_bytes(tables[0]), MEDIA_TYPES["csv"], "csv"
    entries = [(f"table_{i}.csv", _rows_to_csv_bytes(t)) for i, t in enumerate(tables, start=1)]
    return _pack_zip(entries), MEDIA_TYPES["zip"], "zip"


def convert_docx_to_pptx(data: bytes) -> Tuple[bytes, str, str]:
    with isolated_temp_dir() as tmp:
        src = tmp / "input.docx"
        dst = tmp / "output.pptx"
        src.write_bytes(data)
        run_subprocess(
            ["pandoc", str(src), "-o", str(dst)],
            timeout_seconds=CONVERSION_TIMEOUT_SECONDS,
        )
        if not dst.exists():
            raise HTTPException(status_code=500, detail="Pandoc produced no PPTX output.")
        return dst.read_bytes(), MEDIA_TYPES["pptx"], "pptx"


def _extract_pptx_slides(data: bytes) -> List[List[str]]:
    prs = Presentation(io.BytesIO(data))
    slides: List[List[str]] = []
    for slide in prs.slides:
        texts: List[str] = []
        for shape in slide.shapes:
            if shape.has_text_frame:
                t = shape.text_frame.text.strip()
                if t:
                    texts.append(t)
            if shape.has_table:
                for row in shape.table.rows:
                    line = " | ".join(c.text.strip() for c in row.cells)
                    if line.strip(" |"):
                        texts.append(line)
        slides.append(texts)
    return slides


def convert_pptx_to_docx(data: bytes) -> Tuple[bytes, str, str]:
    slides = _extract_pptx_slides(data)
    doc = DocxDocument()
    for idx, lines in enumerate(slides, start=1):
        if idx > 1:
            doc.add_page_break()
        doc.add_heading(f"Slide {idx}", level=2)
        for line in lines:
            doc.add_paragraph(line)
    out = io.BytesIO()
    doc.save(out)
    return out.getvalue(), MEDIA_TYPES["docx"], "docx"


def convert_pptx_to_html(data: bytes) -> Tuple[bytes, str, str]:
    slides = _extract_pptx_slides(data)
    sections = []
    for idx, lines in enumerate(slides, start=1):
        paras = "\n".join(f"<p>{html_lib.escape(line)}</p>" for line in lines)
        sections.append(f"<section><h2>Slide {idx}</h2>\n{paras}\n</section>")
    doc = (
        "<!DOCTYPE html><html lang='en'><head><meta charset='utf-8'>"
        "<title>Converted Presentation</title></head><body>\n"
        + "\n".join(sections)
        + "\n</body></html>"
    )
    return doc.encode("utf-8"), MEDIA_TYPES["html"], "html"
