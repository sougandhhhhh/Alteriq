FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

# System dependencies (permissive-friendly CLI tools invoked via shell=False):
# - poppler-utils: pdftoppm, pdftohtml, pdfinfo
# - pandoc: DOCX -> PPTX
# - tesseract-ocr + eng + mal: OCRmyPDF text layer (--output-type pdf avoids Ghostscript)
# - fonts-noto-core + fonts-lohit-mlym: Malayalam & international font coverage
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    poppler-utils \
    pandoc \
    qpdf \
    tesseract-ocr \
    tesseract-ocr-eng \
    tesseract-ocr-mal \
    tesseract-ocr-osd \
    fonts-noto-core \
    fonts-lohit-mlym \
    fonts-dejavu \
    fonts-liberation \
    && fc-cache -fv \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

# Create unprivileged runtime user
RUN groupadd --gid 10001 appgroup \
    && useradd --uid 10001 --gid appgroup --create-home --shell /usr/sbin/nologin appuser

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY --chown=appuser:appgroup . .

USER appuser

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
