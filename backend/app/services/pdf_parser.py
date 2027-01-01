import io
from typing import Any, Dict, List
import pdfplumber


class PDFParser:
    def parse_pdf_pages_bytes(self, pdf_bytes: bytes) -> List[Dict[str, Any]]:
        """Extracts text per page from PDF bytes with 1-indexed page numbers."""
        pages: List[Dict[str, Any]] = []
        with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
            for idx, page in enumerate(pdf.pages, start=1):
                text = page.extract_text()
                if text and text.strip():
                    pages.append({
                        "page_number": idx,
                        "text": text.strip(),
                    })
        return pages

    def parse_pdf_bytes(self, pdf_bytes: bytes) -> str:
        """Extracts concatenated text from PDF bytes."""
        pages = self.parse_pdf_pages_bytes(pdf_bytes)
        return "\n".join(p["text"] for p in pages).strip()

    def parse_pdf(self, file_path: str) -> str:
        """Extracts concatenated text from a PDF file path."""
        with pdfplumber.open(file_path) as pdf:
            text = "\n".join(page.extract_text() for page in pdf.pages if page.extract_text())
        return text.strip()
