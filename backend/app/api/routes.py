import asyncio
import logging
import subprocess
from pathlib import Path

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import Response

from app.config import (
    CONVERSION_CONCURRENCY,
    CONVERSION_TIMEOUT_SECONDS,
    IMAGE_TARGETS,
    MAX_FILE_SIZE_MB,
    MAX_OCR_PAGES,
    MAX_PDF_PAGES,
    OFFICE_TO_IMAGE_SOURCES,
    OFFICE_TO_PDF_SOURCES,
    ROUTE_MAP,
    SERVER_ROUTES,
)
from app.security import (
    build_safe_download_name,
    enforce_rate_limit,
    normalize_ext,
    validate_file_size,
    validate_magic_bytes,
)
from app.services.conversions import (
    convert_docx_to_csv,
    convert_docx_to_pptx,
    convert_docx_to_xlsx,
    convert_office_to_images,
    convert_pdf_to_csv,
    convert_pdf_to_docx,
    convert_pdf_to_html,
    convert_pdf_to_pptx,
    convert_pdf_to_xlsx,
    convert_pptx_to_docx,
    convert_pptx_to_html,
)
from app.services.gotenberg import convert_office_to_pdf

logger = logging.getLogger(__name__)
router = APIRouter()

_conversion_semaphore = asyncio.Semaphore(CONVERSION_CONCURRENCY)


@router.get("/health")
async def health():
    return {
        "status": "ok",
        "concurrency": CONVERSION_CONCURRENCY,
        "max_file_size_mb": MAX_FILE_SIZE_MB,
        "max_pdf_pages": MAX_PDF_PAGES,
        "max_ocr_pages": MAX_OCR_PAGES,
    }


@router.get("/routes")
async def list_routes():
    return {"routes": SERVER_ROUTES}


async def _dispatch(data: bytes, source_ext: str, target_ext: str):
    pair = (source_ext, target_ext)

    if source_ext in OFFICE_TO_PDF_SOURCES and target_ext == "pdf":
        out, mime = await convert_office_to_pdf(
            data, source_ext, timeout_seconds=CONVERSION_TIMEOUT_SECONDS
        )
        return out, mime, "pdf"

    if source_ext in OFFICE_TO_IMAGE_SOURCES and target_ext in IMAGE_TARGETS:
        return await convert_office_to_images(data, source_ext, target_ext)

    sync_handlers = {
        ("pdf", "docx"): convert_pdf_to_docx,
        ("pdf", "xlsx"): convert_pdf_to_xlsx,
        ("pdf", "csv"): convert_pdf_to_csv,
        ("pdf", "pptx"): convert_pdf_to_pptx,
        ("pdf", "html"): convert_pdf_to_html,
        ("docx", "xlsx"): convert_docx_to_xlsx,
        ("docx", "csv"): convert_docx_to_csv,
        ("docx", "pptx"): convert_docx_to_pptx,
        ("pptx", "docx"): convert_pptx_to_docx,
        ("pptx", "html"): convert_pptx_to_html,
    }

    handler = sync_handlers.get(pair)
    if handler is None:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported server route: .{source_ext} -> .{target_ext}",
        )
    return await asyncio.to_thread(handler, data)


@router.post("/convert")
async def convert_document(
    request: Request,
    file: UploadFile = File(...),
    target: str = Form(...),
):
    """
    Synchronous conversion endpoint bounded by asyncio.Semaphore + strict timeouts.
    Validates rate limit, file size, and magic bytes. Never logs file contents or
    raw user filenames. Temporary directories are deleted unconditionally.
    """
    enforce_rate_limit(request)

    source_ext = normalize_ext(Path(file.filename or "").suffix)
    target_ext = normalize_ext(target)

    if target_ext == "heic":
        raise HTTPException(status_code=400, detail="HEIC output is not supported.")

    route_meta = ROUTE_MAP.get((source_ext, target_ext))
    if not route_meta:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported server route: .{source_ext} -> .{target_ext}",
        )

    quality_label, _tool = route_meta
    data = await file.read()
    try:
        validate_file_size(data)
        validate_magic_bytes(data, source_ext)

        logger.info("Converting %s -> %s (%d bytes)", source_ext, target_ext, len(data))

        async with _conversion_semaphore:
            output_bytes, media_type, out_ext = await _dispatch(data, source_ext, target_ext)

        download_name = build_safe_download_name(out_ext)
        return Response(
            content=output_bytes,
            media_type=media_type,
            headers={
                "Content-Disposition": f'attachment; filename="{download_name}"',
                "X-Conversion-Quality": quality_label,
                "Cache-Control": "no-store",
            },
        )
    except subprocess.TimeoutExpired as exc:
        raise HTTPException(status_code=504, detail="Conversion timed out.") from exc
    except subprocess.CalledProcessError as exc:
        logger.error("Subprocess failed for %s -> %s (code %d)", source_ext, target_ext, exc.returncode)
        raise HTTPException(status_code=500, detail="Conversion tool failed.") from exc
    finally:
        await file.close()
        del data
