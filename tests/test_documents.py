from backend import auth_service as auth
import io
import subprocess
import unittest
from unittest.mock import patch

import httpx
from pypdf import PdfWriter
from pypdf.generic import DictionaryObject, NameObject, DecodedStreamObject

from backend.pdf_worker import parse_pdf
from backend.document_service import extract_pdf
from backend.main import app, pdf_lock


def make_pdf(text="The workshop keyword is aurora.", pages=1, encrypted=False):
    writer = PdfWriter()
    for _ in range(pages):
        page = writer.add_blank_page(width=400, height=400)
        if text:
            font = DictionaryObject({NameObject("/Type"): NameObject("/Font"),
                NameObject("/Subtype"): NameObject("/Type1"), NameObject("/BaseFont"): NameObject("/Helvetica")})
            page[NameObject("/Resources")] = DictionaryObject({NameObject("/Font"):
                DictionaryObject({NameObject("/F1"): writer._add_object(font)})})
            content = DecodedStreamObject()
            safe = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
            content.set_data(f"BT /F1 12 Tf 20 350 Td ({safe}) Tj ET".encode("ascii"))
            page[NameObject("/Contents")] = writer._add_object(content)
    if encrypted:
        writer.encrypt("test-password")
    target = io.BytesIO()
    writer.write(target)
    return target.getvalue()


class DocumentTests(unittest.TestCase):
    def test_real_worker_extracts_text_with_page_reference(self):
        result = extract_pdf(make_pdf())
        self.assertIn("aurora", result.text)
        self.assertIn("[Page 1]", result.text)
        self.assertEqual(result.pages, 1)
        self.assertEqual(result.pages_without_text, 0)

    def test_rejects_invalid_large_encrypted_empty_and_long_documents(self):
        for data, message in [
            (b"not pdf", "valid PDF"),
            (b"%PDF-" + b"x" * 1048576, "valid PDF"),
            (make_pdf(encrypted=True), "Password-protected"),
            (make_pdf(text=""), "OCR"),
            (make_pdf(text="", pages=21), "20 pages"),
            (make_pdf(text="x" * 2501), "2,500"),
        ]:
            with self.subTest(message=message), self.assertRaisesRegex(ValueError, message):
                parse_pdf(data)

    def test_worker_timeout_is_reported(self):
        with patch("backend.document_service.subprocess.run", side_effect=subprocess.TimeoutExpired("parser", 8)):
            with self.assertRaisesRegex(RuntimeError, "too long"):
                extract_pdf(make_pdf())


class DocumentApiTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        app.dependency_overrides[auth.require_application_account] = lambda: None
        self.addCleanup(app.dependency_overrides.pop, auth.require_application_account)

    async def test_http_limits_busy_and_success(self):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            self.assertEqual((await client.post("/api/documents/pdf", content=b"text")).status_code, 415)
            headers = {"Content-Type": "application/pdf"}
            self.assertEqual((await client.post("/api/documents/pdf", content=b"x" * 1048577, headers=headers)).status_code, 413)
            self.assertEqual((await client.post("/api/documents/pdf", content=b"invalid", headers=headers)).status_code, 422)
            async with pdf_lock:
                self.assertEqual((await client.post("/api/documents/pdf", content=make_pdf(), headers=headers)).status_code, 409)
            response = await client.post("/api/documents/pdf", content=make_pdf(), headers=headers)
            self.assertEqual(response.status_code, 200)
            self.assertIn("aurora", response.json()["text"])
            self.assertFalse(pdf_lock.locked())


if __name__ == "__main__":
    unittest.main()
