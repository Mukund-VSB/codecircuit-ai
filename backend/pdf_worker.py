"""Short-lived PDF parser. Reads bytes on stdin and returns only JSON on stdout."""
import io
import json
import sys

from pypdf import PdfReader, overwrite_configuration

MAX_BYTES = 1024 * 1024
MAX_TEXT = 2500


def parse_pdf(data: bytes) -> dict:
    if len(data) > MAX_BYTES or not data.startswith(b"%PDF-"):
        raise ValueError("Choose a valid PDF no larger than 1 MB.")
    # Use the parser's public configuration API for bounded decoded streams.
    overwrite_configuration(
        maximum_declared_stream_length=4 * 1024 * 1024,
        array_based_stream_maximum_output_length=4 * 1024 * 1024,
        zlib_maximum_output_length=4 * 1024 * 1024,
        lzw_maximum_output_length=4 * 1024 * 1024,
        run_length_maximum_output_length=4 * 1024 * 1024,
        stream_decoding_work_maximum_length=8 * 1024 * 1024,
        stream_parsing_work_maximum_count=100000,
        page_tree_maximum_entries=200,
        page_tree_maximum_page_entries=20000,
    )
    reader = PdfReader(io.BytesIO(data), strict=True, xref_stream_maximum_entries=20000,
                       xref_rebuild_maximum_entries=20000)
    if reader.is_encrypted:
        raise ValueError("Password-protected PDFs are not supported. Attach an unlocked copy you are allowed to use.")
    pages = len(reader.pages)
    if not 1 <= pages <= 20:
        raise ValueError("Attach a PDF with 1 to 20 pages.")
    parts = []
    empty_pages = 0
    for number, page in enumerate(reader.pages, start=1):
        text = (page.extract_text() or "").strip()
        if not text:
            empty_pages += 1
            continue
        parts.append(f"[Page {number}]\n{text}")
        if sum(len(part) for part in parts) + 2 * (len(parts) - 1) > MAX_TEXT:
            raise ValueError("Extracted text exceeds 2,500 characters. Attach a shorter PDF excerpt; text is never silently truncated.")
    if not parts:
        raise ValueError("No readable text was found. This PDF may be scanned or image-only and needs OCR, which is not included yet.")
    return {"text": "\n\n".join(parts), "pages": pages, "pages_without_text": empty_pages}


def main():
    try:
        result = parse_pdf(sys.stdin.buffer.read(MAX_BYTES + 1))
    except ValueError as error:
        result = {"error": str(error)}
    except Exception:
        result = {"error": "This PDF could not be read. Try exporting a fresh text-based PDF."}
    print(json.dumps(result))


if __name__ == "__main__":
    main()
