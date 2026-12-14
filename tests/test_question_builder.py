import tempfile
import unittest
from pathlib import Path
from uuid import uuid4
from unittest.mock import patch

import httpx
from pydantic import ValidationError

from backend import question_builder as store
from backend.main import app
from backend import auth_service as auth
from backend.practice_questions import get_question, get_tests, list_questions
from backend.practice_models import PracticeSubmission
from backend.practice_service import evaluate_submission


def payload(**changes):
    return {"request_id": str(uuid4()), "title": "Double an integer", "topic": "Arithmetic", "difficulty": "easy",
        "statement": "Read an integer and print twice its value.", "input_format": "One integer.",
        "output_format": "One integer.", "constraints": ["-100 <= n <= 100"],
        "supported_languages": ["python", "c", "cpp", "java"],
        "samples": [{"stdin": "3\n", "expected_output": "6\n", "explanation": "3 times 2 is 6."}],
        "hidden_tests": [{"stdin": "-4\n", "expected_output": "-8\n", "explanation": "private-marker"}], **changes}


class QuestionBuilderTests(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.location = patch.object(store, "DATABASE_PATH", Path(self.folder.name) / "practice.sqlite3")
        self.location.start()
        self.addCleanup(self.location.stop)

    def test_publish_is_persistent_and_public_view_has_only_samples(self):
        request = store.QuestionCreate(**payload())
        public = store.create_question(request)
        loaded = get_question(public.id)
        self.assertEqual(loaded.title, "Double an integer")
        self.assertEqual(len(loaded.examples), 1)
        self.assertNotIn("private-marker", loaded.model_dump_json())
        self.assertNotIn("hidden_tests", loaded.model_dump())
        self.assertIn(public.id, [item.id for item in list_questions()])
        self.assertEqual(len(get_tests(public.id, True)), 1)
        self.assertEqual(len(get_tests(public.id, False)), 2)
        self.assertEqual(get_tests(public.id, False)[1].stdin, "-4\n")

    def test_duplicate_request_is_idempotent_but_changed_payload_conflicts(self):
        request = store.QuestionCreate(**payload())
        first = store.create_question(request)
        self.assertEqual(store.create_question(request).id, first.id)
        self.assertEqual(len(store.list_authored()), 1)
        changed = request.model_copy(update={"title": "Changed"})
        with self.assertRaises(store.QuestionConflictError):
            store.create_question(changed)
        self.assertEqual(get_question(first.id).title, request.title)

    def test_published_question_uses_existing_evaluation_without_exposing_answers(self):
        question = store.create_question(store.QuestionCreate(**payload()))
        with patch("backend.practice_service.execute_solution", side_effect=[
            {"status": "completed", "exit_code": 0, "stdout": "6\n"},
            {"status": "completed", "exit_code": 0, "stdout": "0\n"},
        ]):
            result = evaluate_submission(PracticeSubmission(question_id=question.id, code="print(0)", mode="submit"))
        self.assertEqual(result.passed_tests, 1)
        self.assertEqual(result.total_tests, 2)
        self.assertNotIn("expected_output", result.model_dump_json())
        self.assertTrue(all(set(test.model_dump()) == {"number", "verdict", "sample"} for test in result.tests))

    def test_builtin_questions_and_empty_custom_lookup_remain_available(self):
        self.assertEqual(get_question("sum-two").title, "Sum Two Integers")
        self.assertIsNone(get_question("custom-does-not-exist"))
        self.assertEqual(get_tests("custom-does-not-exist", False), [])

    def test_rejects_blank_fields_duplicate_languages_and_missing_tests(self):
        for data in [payload(title="  "), payload(hidden_tests=[]), payload(samples=[]),
                     payload(supported_languages=["python", "python"]), payload(constraints=["x" * 301])]:
            with self.assertRaises(ValidationError): store.QuestionCreate(**data)


class QuestionBuilderApiTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        app.dependency_overrides[auth.require_application_account] = lambda: None
        self.addCleanup(app.dependency_overrides.pop, auth.require_application_account)
        app.dependency_overrides[auth.require_admin] = lambda: auth.Account(id='test-admin', username='test_admin', role='admin')
        self.addCleanup(app.dependency_overrides.pop, auth.require_admin)

    async def test_publish_route_returns_public_question_and_duplicate_retries_match(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(store, "DATABASE_PATH", Path(folder) / "practice.sqlite3"):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
                data = payload()
                first = await client.post("/api/practice/questions", json=data)
                retry = await client.post("/api/practice/questions", json=data)
                self.assertEqual(first.status_code, 201)
                self.assertEqual(first.json()["id"], retry.json()["id"])
                self.assertNotIn("hidden_tests", first.json())
                self.assertNotIn("private-marker", first.text)
                public = await client.get("/api/practice/questions/" + first.json()["id"])
                self.assertEqual(public.status_code, 200)
                conflict = await client.post("/api/practice/questions", json={**data, "title": "Changed"})
                self.assertEqual(conflict.status_code, 409)
