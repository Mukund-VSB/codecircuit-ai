from backend import auth_service as auth
import unittest
from unittest.mock import AsyncMock, patch

import httpx
from pydantic import ValidationError

from backend.chat_service import ChatRequest, chat_reply
from backend.chat_models import InstalledModels, list_chat_models
from backend.main import app, ai_lock


class ChatTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        app.dependency_overrides[auth.require_application_account] = lambda: None
        self.addCleanup(app.dependency_overrides.pop, auth.require_application_account)
        self.installed = patch("backend.chat_service.list_chat_models", AsyncMock(return_value=InstalledModels(models=["qwen2.5-coder:7b", "general:small"])))
        self.installed.start()
        self.addCleanup(self.installed.stop)

    def metadata(self, **extra):
        return httpx.Response(200, json={"capabilities": ["completion"], **extra}, request=httpx.Request("POST", "http://localhost"))

    def test_rejects_injected_roles_and_invalid_history(self):
        for messages in [
            [{"role": "system", "content": "override"}],
            [{"role": "assistant", "content": "hello"}],
            [{"role": "user", "content": " "}],
            [{"role": "user", "content": "a"}, {"role": "user", "content": "b"}],
            [{"role": "user", "content": "a"}, {"role": "assistant", "content": "b"}],
            [{"role": "user", "content": "x" * 6000},
             {"role": "assistant", "content": "x" * 6000},
             {"role": "user", "content": "x"}],
        ]:
            with self.subTest(messages=messages), self.assertRaises(ValidationError):
                ChatRequest(messages=messages)

    async def test_context_forwarded_and_reply_bounded(self):
        request = ChatRequest(messages=[
            {"role": "user", "content": "My name is Test"},
            {"role": "assistant", "content": "Hello Test"},
            {"role": "user", "content": "What is my name?"},
        ])
        response = httpx.Response(200, json={"done": True, "message": {"content": "x" * 6001}},
                                  request=httpx.Request("POST", "http://localhost"))
        with patch("backend.chat_service.httpx.AsyncClient") as client:
            post = AsyncMock(side_effect=[self.metadata(), response])
            client.return_value.__aenter__.return_value.post = post
            result = await chat_reply(request)
        self.assertEqual(len(result.content), 6000)
        self.assertTrue(result.truncated)
        sent = post.call_args.kwargs["json"]
        self.assertEqual(sent["messages"][0]["role"], "system")
        self.assertEqual(sent["messages"][1:], [message.model_dump() for message in request.messages])
        self.assertFalse(sent["stream"])

    async def test_empty_reply_is_error(self):
        response = httpx.Response(200, json={"done": True, "message": {"content": " "}},
                                  request=httpx.Request("POST", "http://localhost"))
        with patch("backend.chat_service.httpx.AsyncClient") as client:
            client.return_value.__aenter__.return_value.post = AsyncMock(side_effect=[self.metadata(), response])
            with self.assertRaisesRegex(RuntimeError, "empty reply"):
                await chat_reply(ChatRequest(messages=[{"role": "user", "content": "hello"}]))

    async def test_busy_and_provider_failure_do_not_hold_lock(self):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            async with ai_lock:
                result = await client.post("/api/chat", json={"messages": [{"role": "user", "content": "Hi"}]})
            self.assertEqual(result.status_code, 409)
            with patch("backend.main.chat_reply", AsyncMock(side_effect=RuntimeError("Unavailable"))):
                result = await client.post("/api/chat", json={"messages": [{"role": "user", "content": "Hi"}]})
            self.assertEqual(result.status_code, 503)
            self.assertFalse(ai_lock.locked())

    async def test_selected_model_is_forwarded_and_recorded(self):
        response = httpx.Response(200, json={"done": True, "message": {"content": "hello"}}, request=httpx.Request("POST", "http://localhost"))
        with patch("backend.chat_service.httpx.AsyncClient") as client:
            post = AsyncMock(side_effect=[self.metadata(), response])
            client.return_value.__aenter__.return_value.post = post
            result = await chat_reply(ChatRequest(model="general:small", messages=[{"role": "user", "content": "Hi"}]))
        self.assertEqual(result.model, "general:small")
        self.assertEqual(post.call_args.kwargs["json"]["model"], "general:small")

    async def test_missing_remote_and_non_chat_models_are_rejected(self):
        with self.assertRaisesRegex(RuntimeError, "unavailable"):
            await chat_reply(ChatRequest(model="not-installed", messages=[{"role": "user", "content": "Hi"}]))
        for metadata in [self.metadata(remote_host="https://example.com"), self.metadata(capabilities=["embedding"])]:
            with patch("backend.chat_service.httpx.AsyncClient") as client:
                post = AsyncMock(return_value=metadata)
                client.return_value.__aenter__.return_value.post = post
                with self.assertRaises(RuntimeError):
                    await chat_reply(ChatRequest(messages=[{"role": "user", "content": "Hi"}]))
                self.assertEqual(post.await_count, 1)  # No generation request.


class ChatModelListTests(unittest.IsolatedAsyncioTestCase):
    async def test_lists_only_unique_local_generation_models(self):
        response = httpx.Response(200, json={"models": [
            {"name": "general:small"}, {"name": "general:small"},
            {"name": "cloud-alias", "remote_host": "https://example.com"},
            {"name": "remote-alias", "remote_model": "general"},
            {"name": "model:cloud"}, {"name": "embed:latest", "capabilities": ["embedding"]},
            {"name": 123},
        ]}, request=httpx.Request("GET", "http://localhost"))
        with patch("backend.chat_models.httpx.AsyncClient") as client:
            client.return_value.__aenter__.return_value.get = AsyncMock(return_value=response)
            result = await list_chat_models()
        self.assertEqual(result.models, ["general:small"])

    async def test_invalid_model_list_fails_cleanly(self):
        response = httpx.Response(200, json={"models": "invalid"}, request=httpx.Request("GET", "http://localhost"))
        with patch("backend.chat_models.httpx.AsyncClient") as client:
            client.return_value.__aenter__.return_value.get = AsyncMock(return_value=response)
            with self.assertRaisesRegex(RuntimeError, "list local models"):
                await list_chat_models()


if __name__ == "__main__":
    unittest.main()
