import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import httpx
from backend import ai_provider, storage
from backend.ai_service import generate_code
from backend.chat_service import ChatRequest, chat_reply
from backend.chat_models import list_chat_models
from backend.review_models import ReviewRequest
from backend.review_service import request_ai_review

class CloudAITests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.folder=tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        for item in [patch.object(ai_provider,'PROVIDER','gemini'),patch.object(ai_provider,'GEMINI_API_KEY','synthetic-test-key'),patch.object(ai_provider,'USAGE_PATH',Path(self.folder.name)/'usage.db'),patch.object(storage,'DATABASE_URL','')]:
            item.start(); self.addCleanup(item.stop)
    def client(self, handler):
        original=httpx.AsyncClient
        transport=httpx.MockTransport(handler)
        return patch('backend.ai_provider.httpx.AsyncClient',side_effect=lambda **kwargs:original(transport=transport,**kwargs))
    def response(self,text,reason='STOP'):
        return httpx.Response(200,json={'candidates':[{'finishReason':reason,'content':{'parts':[{'text':text}]}}]})
    async def test_writer_and_reviewer_validate_structured_output(self):
        def handler(request):
            self.assertEqual(request.headers['x-goog-api-key'],'synthetic-test-key')
            self.assertNotIn('key=',str(request.url))
            payload=json.loads(request.content)
            self.assertNotIn('tools',payload)
            schema=payload['generationConfig']['responseJsonSchema']
            return self.response(json.dumps({'code':'print(42)','explanation':'Prints 42.'} if 'code' in schema['properties'] else {'summary':'Prints a number.','program_flow':['Print 42.'],'findings':[]}))
        with self.client(handler):
            self.assertEqual((await generate_code('python','Print 42')).code,'print(42)')
            self.assertEqual((await request_ai_review(ReviewRequest(code='print(42)'))).findings,[])
    async def test_cloud_chat_preserves_roles_and_ignores_thoughts(self):
        def handler(request):
            payload=json.loads(request.content)
            self.assertEqual([item['role'] for item in payload['contents']],['user','model','user'])
            return httpx.Response(200,json={'candidates':[{'finishReason':'STOP','content':{'parts':[{'text':'private reasoning','thought':True},{'text':'Hello.'}]}}]})
        with self.client(handler):
            reply=await chat_reply(ChatRequest(model=ai_provider.GEMINI_MODEL,messages=[{'role':'user','content':'Hi'},{'role':'assistant','content':'Hello'},{'role':'user','content':'Again'}]))
        self.assertEqual(reply.content,'Hello.')
    async def test_quota_error_never_retries(self):
        calls=[]
        def handler(request): calls.append(request); return httpx.Response(429,json={'error':{'message':'provider details'}})
        with self.client(handler), self.assertRaisesRegex(RuntimeError,'quota or rate limit'):
            await ai_provider.gemini_response('system',[{'role':'user','content':'Hi'}])
        self.assertEqual(len(calls),1)
    async def test_rejects_missing_filtered_and_invalid_responses(self):
        cases=[{}, {'candidates':[{'finishReason':'SAFETY'}]}, {'candidates':[{'finishReason':'STOP','content':{'parts':[]}}]}]
        for data in cases:
            with self.subTest(data=data), self.client(lambda request:httpx.Response(200,json=data)), self.assertRaises(RuntimeError):
                await ai_provider.gemini_response('system',[{'role':'user','content':'Hi'}])
        with self.client(lambda request:self.response('not-json')), self.assertRaisesRegex(RuntimeError,'invalid code'):
            await generate_code('python','Print 42')
        with self.client(lambda request:self.response('{}','MAX_TOKENS')), self.assertRaisesRegex(RuntimeError,'length limit'):
            await generate_code('python','Print 42')
    async def test_cloud_model_selection_is_server_controlled(self):
        models=await list_chat_models()
        self.assertEqual(models.models,[ai_provider.GEMINI_MODEL])
        with self.assertRaisesRegex(RuntimeError,'unavailable'):
            await chat_reply(ChatRequest(model='unauthorized-model',messages=[{'role':'user','content':'Hi'}]))
        self.assertNotIn('synthetic-test-key',str(ai_provider.provider_info()))
    async def test_missing_key_sends_no_request(self):
        with patch.object(ai_provider,'GEMINI_API_KEY',''), self.client(lambda request:self.fail('Must not send request')), self.assertRaisesRegex(RuntimeError,'not configured'):
            await ai_provider.gemini_response('system',[{'role':'user','content':'Hi'}])
    def test_daily_budget_is_persistent_and_shared(self):
        with patch.object(ai_provider,'DAILY_LIMIT',2):
            ai_provider.reserve_request(); ai_provider.reserve_request()
            with self.assertRaisesRegex(RuntimeError,'daily allowance'): ai_provider.reserve_request()
    async def test_provider_failures_are_safe_and_bounded(self):
        for status in [400,401,403,404,503]:
            with self.subTest(status=status), self.client(lambda request:httpx.Response(status,json={'error':'synthetic-secret-provider-details'})), self.assertRaises(RuntimeError) as error:
                await ai_provider.gemini_response('system',[{'role':'user','content':'Hi'}])
            self.assertNotIn('synthetic-secret-provider-details',str(error.exception))
