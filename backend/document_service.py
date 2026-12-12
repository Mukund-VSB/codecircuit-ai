import json
from pathlib import Path
import subprocess
import sys

from pydantic import BaseModel, Field


class PdfText(BaseModel):
    text: str = Field(min_length=1, max_length=2500)
    pages: int = Field(ge=1, le=20)
    pages_without_text: int = Field(ge=0, le=20)


def extract_pdf(data: bytes) -> PdfText:
    if len(data) > 1024 * 1024 or not data.startswith(b"%PDF-"):
        raise ValueError("Choose a valid PDF no larger than 1 MB.")
    try:
        completed = subprocess.run(
            [sys.executable, "-m", "backend.pdf_worker"],
            cwd=Path(__file__).resolve().parent.parent,
            input=data, capture_output=True, timeout=8,
            creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0,
            check=False,
        )
    except subprocess.TimeoutExpired as error:
        raise RuntimeError("PDF extraction took too long. Try a simpler or smaller PDF.") from error
    if completed.returncode != 0:
        raise RuntimeError("PDF extraction could not finish. Check the backend setup.")
    try:
        result = json.loads(completed.stdout)
        if isinstance(result, dict) and isinstance(result.get("error"), str):
            raise ValueError(result["error"])
        return PdfText.model_validate(result)
    except (json.JSONDecodeError, TypeError) as error:
        raise RuntimeError("PDF extraction returned an unreadable result.") from error
