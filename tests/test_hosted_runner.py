import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import httpx
from backend import storage
from backend.practice_models import PracticeSubmission
from backend.practice_service import evaluate_submission
from runner import hosted_runner as hosted
from runner.python_runner import run_python
from runner.native_runner import run_native
from runner.java_runner import run_java

class HostedRunnerTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        for item in [patch.object(hosted,'PROVIDER','wandbox'),patch.object(hosted,'USAGE_PATH',Path(self.tmp.name)/'usage.db'),patch.object(storage,'DATABASE_URL','')]:
            item.start(); self.addCleanup(item.stop)
    def client(self,handler):
        original=httpx.Client
        return patch('runner.hosted_runner.httpx.Client',side_effect=lambda **kwargs:original(transport=httpx.MockTransport(handler),**kwargs))
    def result(self,**changes):
        return {'status':'0','signal':'','program_output':'42\n','program_error':'','compiler_output':'','compiler_error':'',**changes}
    def test_disabled_daily_cap_does_not_access_usage_storage(self):
        with patch.object(hosted,'DAILY_LIMIT',0),patch.object(storage,'database',side_effect=AssertionError('No daily tracking needed')):
            hosted.reserve_runs(100000)

    def test_all_languages_route_without_docker(self):
        requests=[]
        def handler(request):
            import json
            requests.append(json.loads(request.content))
            return httpx.Response(200,json=self.result())
        with self.client(handler),patch('docker.from_env',side_effect=AssertionError('Docker must not be used')):
            for function,args in [(run_python,('print(42)','input')),(run_native,('c','source','input')),(run_native,('cpp','source','input')),(run_java,('public class Main {}','input'))]:
                self.assertEqual(function(*args)['stdout'],'42\n')
        self.assertTrue(all(item['save'] is False for item in requests))
        self.assertEqual(requests[-1]['codes'][0]['file'],'Main.java')
        self.assertEqual(requests[-1]['codes'][0]['code'],'public class Main {}')
        self.assertEqual(requests[1]['compiler-option-raw'],'-std=c17')
    def test_nonzero_and_unknown_outcomes_never_become_success(self):
        self.assertEqual(hosted.parse_result(self.result(status='1',program_error='error'))['status'],'runtime_error')
        result=hosted.parse_result(self.result(status='1',program_output='',compiler_error='diagnostic'))
        self.assertEqual(result['stage'],'container')
        self.assertNotEqual(result['status'],'completed')
        for data in [self.result(status=None),self.result(status=True),{},self.result(signal='Killed')]:
            with self.subTest(data=data),self.assertRaises(RuntimeError): hosted.parse_result(data)
    def test_response_and_output_bounds(self):
        result=hosted.parse_result(self.result(program_output='x'*70000))
        self.assertEqual(result['status'],'output_limit')
        self.assertEqual(len(result['stdout']),65536)
        self.assertTrue(result['output_limited'])
        with self.client(lambda request:httpx.Response(200,content=b'x'*(1024*1024+1))),self.assertRaisesRegex(RuntimeError,'transfer limit'):
            hosted.run_remote('python','print(42)')
    def test_http_failures_and_timeout_are_not_graded_as_code_failures(self):
        for status in [429,500,503]:
            with self.subTest(status=status),self.client(lambda request:httpx.Response(status,json={})),self.assertRaises(RuntimeError): hosted.run_remote('python','print(42)')
        def timeout(request): raise httpx.ReadTimeout('test timeout')
        with self.client(timeout),self.assertRaisesRegex(RuntimeError,'outcome is unknown'): hosted.run_remote('python','print(42)')
    def test_batch_reservation_is_atomic_and_not_double_counted(self):
        with patch.object(hosted,'DAILY_LIMIT',2),self.client(lambda request:httpx.Response(200,json=self.result())):
            with hosted.batch(2):
                hosted.run_remote('python','print(42)'); hosted.run_remote('python','print(42)')
            with self.assertRaisesRegex(RuntimeError,'allowance'): hosted.run_remote('python','print(42)')
    def test_insufficient_budget_does_not_start_partial_test_batch(self):
        with patch.object(hosted,'DAILY_LIMIT',1),patch('backend.practice_service.execute_solution') as execute:
            with self.assertRaisesRegex(RuntimeError,'allowance'):
                evaluate_submission(PracticeSubmission(question_id='sum-two',code='print(12)',mode='submit'))
            execute.assert_not_called()
    def test_output_comparison_uses_only_stdout(self):
        with self.client(lambda request:httpx.Response(200,json=self.result(program_output='12\n',compiler_error='warning'))):
            result=evaluate_submission(PracticeSubmission(question_id='sum-two',code='print(12)',mode='submit'))
        self.assertEqual(result.passed_tests,1)
        self.assertEqual(result.total_tests,5)
        self.assertEqual(result.verdict,'wrong_answer')
