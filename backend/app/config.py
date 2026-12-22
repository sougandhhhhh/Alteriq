import os
from typing import Dict, List, Tuple


def _parse_origins(raw: str) -> List[str]:
    origins = [o.strip().rstrip("/") for o in raw.split(",") if o.strip()]
    return origins or ["http://localhost:3000"]


# Internal Gotenberg URL (must stay on internal Docker network)
GOTENBERG_URL = os.getenv("GOTENBERG_URL", "http://gotenberg:3000").rstrip("/")

# Strict CORS allowlist (never "*" in production)
ALLOWED_ORIGINS = _parse_origins(os.getenv("ALLOWED_ORIGINS", "http://localhost:3000"))

# Resource & safety limits
MAX_FILE_SIZE_MB = int(os.getenv("MAX_FILE_SIZE_MB", "50"))
MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024
MAX_PDF_PAGES = int(os.getenv("MAX_PDF_PAGES", "100"))
MAX_OCR_PAGES = int(os.getenv("MAX_OCR_PAGES", "30"))
CONVERSION_CONCURRENCY = max(1, int(os.getenv("CONVERSION_CONCURRENCY", "2")))
CONVERSION_TIMEOUT_SECONDS = max(10, int(os.getenv("CONVERSION_TIMEOUT_SECONDS", "90")))
RATE_LIMIT_PER_MINUTE = max(1, int(os.getenv("RATE_LIMIT_PER_MINUTE", "30")))

OFFICE_TO_PDF_SOURCES = {"doc", "docx", "odt", "ppt", "pptx", "xls", "xlsx"}
OFFICE_TO_IMAGE_SOURCES = {"docx", "pptx", "xlsx"}
IMAGE_TARGETS = {"jpg", "png", "webp"}

# Permissive-only route registry (NO AGPL pdf2docx/PyMuPDF, NO HEIC output)
# Maps (source_ext, target_ext) -> (quality_label, tool_name)
ROUTE_MAP: Dict[Tuple[str, str], Tuple[str, str]] = {}

for _src in sorted(OFFICE_TO_PDF_SOURCES):
    ROUTE_MAP[(_src, "pdf")] = ("high-fidelity", "gotenberg")

for _src in sorted(OFFICE_TO_IMAGE_SOURCES):
    for _tgt in sorted(IMAGE_TARGETS):
        ROUTE_MAP[(_src, _tgt)] = ("high-fidelity", "gotenberg+pdftoppm")

ROUTE_MAP[("pdf", "docx")] = ("basic-layout", "ocrmypdf+pdfplumber+python-docx")
ROUTE_MAP[("pdf", "xlsx")] = ("basic-layout", "pdfplumber+openpyxl")
ROUTE_MAP[("pdf", "csv")] = ("basic-layout", "pdfplumber")
ROUTE_MAP[("pdf", "pptx")] = ("basic-layout", "pdftoppm+python-pptx")
ROUTE_MAP[("pdf", "html")] = ("basic-layout", "pdftohtml")

ROUTE_MAP[("docx", "xlsx")] = ("basic-layout", "python-docx+openpyxl")
ROUTE_MAP[("docx", "csv")] = ("basic-layout", "python-docx")
ROUTE_MAP[("docx", "pptx")] = ("basic-layout", "pandoc")

ROUTE_MAP[("pptx", "docx")] = ("basic-layout", "python-pptx+python-docx")
ROUTE_MAP[("pptx", "html")] = ("basic-layout", "python-pptx")

SERVER_ROUTES = [
    {"from": src, "to": tgt, "quality": quality, "tool": tool}
    for (src, tgt), (quality, tool) in sorted(ROUTE_MAP.items())
]
