import unittest
from unittest.mock import AsyncMock, patch

import httpx
from pydantic import ValidationError

from backend.chat_service import ChatRequest, chat_reply
from backend.main import app, ai_lock


class ChatTests(unittest.IsolatedAsyncioTestCase):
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
            post = AsyncMock(return_value=response)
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
            client.return_value.__aenter__.return_value.post = AsyncMock(return_value=response)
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


if __name__ == "__main__":
    unittest.main()
