import io
import re
import subprocess
import tempfile
import threading
import time
import zipfile
from collections import defaultdict, deque
from contextlib import contextmanager
from pathlib import Path
from typing import Deque, Dict, Iterator, List, Optional, Sequence
from uuid import uuid4

from fastapi import HTTPException, Request, status

from app.config import MAX_FILE_SIZE_BYTES, MAX_FILE_SIZE_MB, RATE_LIMIT_PER_MINUTE

# Magic byte signatures
PDF_MAGIC = b"%PDF-"
OLE2_MAGIC = bytes.fromhex("D0CF11E0A1B11AE1")
ZIP_MAGIC = b"PK\x03\x04"

OFFICE_OOXML_MARKERS = {
    "docx": "word/document.xml",
    "pptx": "ppt/presentation.xml",
    "xlsx": "xl/workbook.xml",
}

OLE2_EXTENSIONS = {"doc", "ppt", "xls"}
ODF_EXTENSIONS = {"odt"}


class SlidingWindowRateLimiter:
    """In-memory per-IP sliding-window rate limiter."""

    def __init__(self, max_requests: int, window_seconds: int = 60) -> None:
        self._max_requests = max_requests
        self._window_seconds = window_seconds
        self._hits: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: str) -> None:
        now = time.monotonic()
        cutoff = now - self._window_seconds
        with self._lock:
            bucket = self._hits[key]
            while bucket and bucket[0] < cutoff:
                bucket.popleft()
            if len(bucket) >= self._max_requests:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Rate limit exceeded. Please wait a minute and try again.",
                )
            bucket.append(now)


rate_limiter = SlidingWindowRateLimiter(max_requests=RATE_LIMIT_PER_MINUTE, window_seconds=60)


def enforce_rate_limit(request: Request) -> None:
    # Prefer direct client IP; never trust arbitrary unvalidated headers blindly
    client_ip = request.client.host if request.client else "unknown"
    rate_limiter.check(client_ip)


def normalize_ext(value: str) -> str:
    return (value or "").strip().lower().lstrip(".")


def validate_file_size(data: bytes) -> None:
    if len(data) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(data) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"File exceeds the {MAX_FILE_SIZE_MB} MB server limit.",
        )


def validate_magic_bytes(data: bytes, expected_ext: str) -> None:
    """Verify file header / container structure matches the declared extension."""
    ext = normalize_ext(expected_ext)

    if ext == "pdf":
        if not data[:8].startswith(PDF_MAGIC):
            raise HTTPException(status_code=400, detail="File header does not match PDF.")
        return

    if ext in OLE2_EXTENSIONS:
        if not data[:8].startswith(OLE2_MAGIC):
            raise HTTPException(
                status_code=400,
                detail=f"File header does not match legacy Office .{ext} format.",
            )
        return

    if ext in OFFICE_OOXML_MARKERS:
        if not data[:4].startswith(ZIP_MAGIC):
            raise HTTPException(
                status_code=400,
                detail=f"File does not appear to be a valid .{ext} container.",
            )
        marker = OFFICE_OOXML_MARKERS[ext]
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as zf:
                if marker not in zf.namelist():
                    raise HTTPException(
                        status_code=400,
                        detail=f"Archive is missing required .{ext} structure.",
                    )
        except zipfile.BadZipFile as exc:
            raise HTTPException(
                status_code=400,
                detail=f"Corrupted .{ext} archive.",
            ) from exc
        return

    if ext in ODF_EXTENSIONS:
        if not data[:4].startswith(ZIP_MAGIC):
            raise HTTPException(
                status_code=400,
                detail="File does not appear to be a valid ODT container.",
            )
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as zf:
                if "mimetype" not in zf.namelist():
                    raise HTTPException(status_code=400, detail="Invalid ODT archive structure.")
                mime = zf.read("mimetype").decode("utf-8", errors="ignore").strip()
                if "oasis.opendocument.text" not in mime:
                    raise HTTPException(status_code=400, detail="Archive is not an ODT document.")
        except zipfile.BadZipFile as exc:
            raise HTTPException(status_code=400, detail="Corrupted ODT archive.") from exc
        return

    raise HTTPException(status_code=400, detail=f"Unsupported server input format: .{ext}")


@contextmanager
def isolated_temp_dir() -> Iterator[Path]:
    """Create a random UUID temp directory and delete it unconditionally on exit."""
    with tempfile.TemporaryDirectory(prefix=f"alteriq-{uuid4().hex[:8]}-") as tmp:
        yield Path(tmp)


def run_subprocess(
    args: Sequence[str],
    timeout_seconds: int,
    cwd: Optional[Path] = None,
) -> subprocess.CompletedProcess[bytes]:
    """Run an external CLI tool strictly without a shell and with a hard timeout."""
    return subprocess.run(
        list(args),
        shell=False,
        check=True,
        capture_output=True,
        timeout=timeout_seconds,
        cwd=str(cwd) if cwd else None,
    )


def get_pdf_page_count(pdf_path: Path, timeout_seconds: int = 15) -> int:
    """Read PDF page count safely via Poppler pdfinfo (shell=False)."""
    proc = run_subprocess(["pdfinfo", str(pdf_path)], timeout_seconds=timeout_seconds)
    text = proc.stdout.decode("utf-8", errors="ignore")
    match = re.search(r"^Pages:\s*(\d+)\s*$", text, re.MULTILINE)
    if not match:
        raise HTTPException(status_code=400, detail="Unable to determine PDF page count.")
    return int(match.group(1))


def enforce_pdf_page_limit(pdf_path: Path, max_pages: int) -> int:
    pages = get_pdf_page_count(pdf_path)
    if pages > max_pages:
        raise HTTPException(
            status_code=413,
            detail=f"PDF has {pages} pages, exceeding the server limit of {max_pages} pages.",
        )
    return pages


def build_safe_download_name(target_ext: str) -> str:
    """Generate a safe random download filename without reflecting raw user input."""
    ext = normalize_ext(target_ext)
    return f"converted-{uuid4().hex[:10]}.{ext}"
