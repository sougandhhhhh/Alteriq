from typing import Tuple

import httpx
from fastapi import HTTPException

from app.config import CONVERSION_TIMEOUT_SECONDS, GOTENBERG_URL

OFFICE_MIME_MAP = {
    "doc": "application/msword",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "odt": "application/vnd.oasis.opendocument.text",
    "ppt": "application/vnd.ms-powerpoint",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "xls": "application/vnd.ms-excel",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}


async def convert_office_to_pdf(
    data: bytes,
    source_ext: str,
    timeout_seconds: int = CONVERSION_TIMEOUT_SECONDS,
) -> Tuple[bytes, str]:
    """
    Send an Office document to the internal-only Gotenberg LibreOffice route.
    Uses a fixed random-free internal filename (`input.<ext>`) so raw user
    filenames never reach LibreOffice or logs.
    """
    ext = source_ext.lower().lstrip(".")
    mime = OFFICE_MIME_MAP.get(ext, "application/octet-stream")
    endpoint = f"{GOTENBERG_URL}/forms/libreoffice/convert"

    try:
        async with httpx.AsyncClient(timeout=timeout_seconds, follow_redirects=False) as client:
            response = await client.post(
                endpoint,
                files={"files": (f"input.{ext}", data, mime)},
            )
    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=504,
            detail="Office-to-PDF conversion timed out.",
        ) from exc
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=502,
            detail="Internal conversion service is unavailable.",
        ) from exc

    if response.status_code != 200 or not response.content.startswith(b"%PDF-"):
        raise HTTPException(
            status_code=502,
            detail="Office-to-PDF conversion failed.",
        )

    return response.content, "application/pdf"
