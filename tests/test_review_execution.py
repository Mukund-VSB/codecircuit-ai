from backend import auth_service as auth
import json
import unittest
from unittest.mock import AsyncMock, patch

import httpx

from backend.main import app, ai_lock, execution_lock
from backend.review_models import AIReview, ReviewExecution, ReviewRequest
from backend.review_service import request_ai_review


RUNTIME_ERROR = {"status": "runtime_error", "stage": "execution", "exit_code": 1,
                 "stdout": "", "stderr": "ZeroDivisionError: division by zero", "output_limited": False}
AI_RESULT = AIReview(summary="Potential division by zero.", program_flow=["Divide two values."], findings=[])


class ExecutionReviewTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        app.dependency_overrides[auth.require_application_account] = lambda: None
        self.addCleanup(app.dependency_overrides.pop, auth.require_application_account)
        self.transport = httpx.ASGITransport(app=app)
        self.client = httpx.AsyncClient(transport=self.transport, base_url="http://test")
        self.addAsyncCleanup(self.client.aclose)
        self.checks = patch("backend.review_service.check_python", return_value=[])
        self.checks.start()
        self.addCleanup(self.checks.stop)

    async def test_source_only_never_calls_runner(self):
        with patch("backend.main.run_python") as runner, patch("backend.review_service.request_ai_review", AsyncMock(return_value=AI_RESULT)):
            response = await self.client.post("/api/review", json={"code": "print(1 / 0)"})
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.json()["run_requested"])
        self.assertFalse(response.json()["executed"])
        runner.assert_not_called()

    async def test_observed_failure_is_retained_and_forwarded(self):
        with patch("backend.main.run_python", return_value=RUNTIME_ERROR) as runner, patch("backend.review_service.request_ai_review", AsyncMock(return_value=AI_RESULT)) as review:
            response = await self.client.post("/api/review/run", json={"code": "print(1 / 0)", "stdin": "input"})
        self.assertEqual(response.status_code, 200)
        result = response.json()
        self.assertTrue(result["executed"])
        self.assertTrue(result["run_requested"])
        self.assertIn("ZeroDivisionError", result["execution"]["stderr"])
        self.assertEqual(review.call_args.args[1].status, "runtime_error")
        runner.assert_called_once_with("print(1 / 0)", "input")
        self.assertFalse(execution_lock.locked())
        self.assertFalse(ai_lock.locked())

    async def test_ai_failure_does_not_lose_execution_evidence(self):
        with patch("backend.main.run_python", return_value=RUNTIME_ERROR), patch("backend.review_service.request_ai_review", AsyncMock(side_effect=RuntimeError("Ollama unavailable"))):
            response = await self.client.post("/api/review/run", json={"code": "print(1 / 0)"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["execution"]["status"], "runtime_error")
        self.assertIn("Ollama unavailable", response.json()["limitations"])

    async def test_runner_failure_and_busy_lock_are_handled(self):
        with patch("backend.main.run_python", side_effect=RuntimeError("Docker unavailable")), patch("backend.review_service.request_ai_review", AsyncMock(return_value=AI_RESULT)):
            response = await self.client.post("/api/review/run", json={"code": "print(1)"})
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.json()["executed"])
        self.assertIsNone(response.json()["execution"])
        self.assertTrue(any("Docker unavailable" in item for item in response.json()["limitations"]))
        execution_lock.acquire()
        try:
            with patch("backend.main.run_python") as runner:
                response = await self.client.post("/api/review/run", json={"code": "print(1)"})
                runner.assert_not_called()
            self.assertEqual(response.status_code, 409)
            self.assertFalse(ai_lock.locked())
        finally:
            execution_lock.release()

    async def test_compile_failure_is_not_claimed_as_program_execution(self):
        compile_error = {**RUNTIME_ERROR, "status": "compile_error", "stage": "compilation", "compiler_output": "expected semicolon"}
        with patch("backend.main.run_native", return_value=compile_error), patch("backend.review_service.request_ai_review", AsyncMock(return_value=AI_RESULT)):
            response = await self.client.post("/api/review/run", json={"language": "c", "code": "int main() { invalid }"})
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.json()["executed"])
        self.assertEqual(response.json()["execution"]["stage"], "compilation")

    async def test_model_receives_clipped_diagnostics_as_data(self):
        response = httpx.Response(200, json={"done": True, "message": {"content": AI_RESULT.model_dump_json()}}, request=httpx.Request("POST", "http://localhost"))
        with patch("backend.review_service.httpx.AsyncClient") as client:
            post = AsyncMock(return_value=response)
            client.return_value.__aenter__.return_value.post = post
            await request_ai_review(ReviewRequest(code="print(1 / 0)"), ReviewExecution(**{**RUNTIME_ERROR, "stderr": "x" * 5000}))
        payload = json.loads(post.call_args.kwargs["json"]["messages"][1]["content"])
        self.assertEqual(len(payload["execution_observations"]["stderr"]), 2000)
        self.assertEqual(payload["execution_observations"]["status"], "runtime_error")


if __name__ == "__main__":
    unittest.main()
