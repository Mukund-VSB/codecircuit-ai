import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from fastapi.testclient import TestClient
from backend.main import app
from backend import auth_service as auth, project_service as projects, attempt_service as attempts, question_builder as questions
from backend.practice_models import PracticeResult
from test_question_builder import payload
from backend.project_models import ProjectCreate

class AccountTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.patches = [patch.object(attempts, 'DATABASE_PATH', Path(self.tmp.name)/'attempts.db'), patch.object(questions, 'DATABASE_PATH', Path(self.tmp.name)/'questions.db'), patch.object(auth, 'DATABASE_PATH', Path(self.tmp.name)/'accounts.db'), patch.object(projects, 'DATABASE_PATH', Path(self.tmp.name)/'projects.db')]
        for item in self.patches: item.start()
        self.a = TestClient(app)
        self.b = TestClient(app)
        self.headers = {'X-CodeCircuit-Client': '1', 'Origin': 'http://127.0.0.1:5173'}
    def tearDown(self):
        self.a.close(); self.b.close()
        for item in self.patches: item.stop()
        self.tmp.cleanup()
    def signup(self, client, name):
        response = client.post('/api/auth/register', json={'username': name, 'password': 'Synthetic-test-passphrase!'}, headers=self.headers)
        self.assertEqual(response.status_code, 201, response.text)
        self.assertEqual(response.json()['user']['role'], 'user')
        return {**self.headers, 'X-CSRF-Token': response.json()['csrf_token']}
    def test_private_projects_and_conflicts(self):
        legacy = projects.create_project(ProjectCreate(name='Legacy', language='python', code='print(1)', stdin=''))
        ah = self.signup(self.a, 'alice'); bh = self.signup(self.b, 'bob')
        payload = {'name':'Private', 'language':'python', 'code':'print(1)', 'stdin':''}
        response = self.a.post('/api/projects', json=payload, headers=ah)
        self.assertEqual(response.status_code, 201, response.text)
        project_id = response.json()['id']
        self.assertEqual(self.b.get('/api/projects').json(), [])
        self.assertEqual(self.a.get('/api/projects/'+legacy.id).status_code, 404)
        self.assertEqual(self.b.get('/api/projects/'+project_id).status_code, 404)
        self.assertEqual(self.b.put('/api/projects/'+project_id, json={**payload,'expected_version':1}, headers=bh).status_code,404)
        self.assertEqual(self.a.put('/api/projects/'+project_id, json={**payload,'expected_version':1}, headers=ah).status_code,200)
        self.assertEqual(self.a.put('/api/projects/'+project_id, json={**payload,'expected_version':1}, headers=ah).status_code,409)
    def test_csrf_logout_and_cookie(self):
        self.assertEqual(self.a.get('/api/projects').status_code,401)
        headers = self.signup(self.a,'alice')
        token = self.a.cookies.get(auth.COOKIE)
        self.assertEqual(self.a.post('/api/auth/logout',json={},headers=self.headers).status_code,403)
        self.assertEqual(self.a.post('/api/auth/logout',json={},headers={**headers,'Origin':'https://foreign.example'}).status_code,403)
        with auth.database() as db:
            stored = db.execute('SELECT token_hash FROM sessions').fetchone()['token_hash']
            self.assertNotEqual(stored,token)
            self.assertTrue(db.execute('SELECT password_hash FROM users').fetchone()['password_hash'].startswith('scrypt$'))
        self.assertEqual(self.a.post('/api/auth/logout',json={},headers=headers).status_code,204)
        self.b.cookies.set(auth.COOKIE,token)
        self.assertEqual(self.b.get('/api/auth/session').status_code,401)
    def test_validation_login_expiry(self):
        headers=self.signup(self.a,'Alice')
        bad={'username':'alice','password':'short-secret','role':'admin'}
        response=self.b.post('/api/auth/register',json=bad,headers=self.headers)
        self.assertEqual(response.status_code,422)
        self.assertNotIn('short-secret',response.text)
        response=self.b.post('/api/auth/login',json={'username':'alice','password':'Wrong-password-123'},headers=self.headers)
        self.assertEqual(response.status_code,401)
        response=self.b.post('/api/auth/login',json={'username':'ALICE','password':'Synthetic-test-passphrase!'},headers=self.headers)
        self.assertEqual(response.status_code,200)
        self.assertIn('HttpOnly',response.headers['set-cookie'])
        self.assertIn('SameSite=strict',response.headers['set-cookie'])
        with auth.database() as db: db.execute('UPDATE sessions SET expires_at=0')
        self.assertEqual(self.b.get('/api/auth/session').status_code,401)
    def test_rate_limit(self):
        for _ in range(20): auth.rate_limit('test-address')
        with self.assertRaises(Exception) as error: auth.rate_limit('test-address')
        self.assertEqual(error.exception.status_code,429)

    def test_admin_publishing(self):
        self.assertEqual(self.a.post('/api/practice/questions', json=payload(), headers=self.headers).status_code,401)
        headers=self.signup(self.a,'publisher')
        self.assertEqual(self.a.post('/api/practice/questions', json=payload(), headers=headers).status_code,403)
        with auth.database() as db: db.execute("UPDATE users SET role='admin' WHERE username='publisher'")
        response=self.a.post('/api/practice/questions', json=payload(), headers=headers)
        self.assertEqual(response.status_code,201,response.text)
        self.assertNotIn('hidden_tests',response.text)
        self.assertNotIn('private-marker',response.text)
        self.assertEqual(self.a.post('/api/practice/questions',json=payload(),headers=self.headers).status_code,403)
        with auth.database() as db: db.execute("UPDATE users SET role='user' WHERE username='publisher'")
        self.assertEqual(self.a.post('/api/practice/questions',json=payload(),headers=headers).status_code,403)

    def test_attempt_history_is_private_and_contains_no_source(self):
        self.assertEqual(self.a.get('/api/practice/attempts').status_code,401)
        ah=self.signup(self.a,'alice'); self.signup(self.b,'bob')
        result=PracticeResult(question_id='sum-two',language='python',mode='submit',verdict='accepted',passed_tests=5,total_tests=5,passed_percentage=100,tests=[],feedback='Passed configured tests.')
        request={'question_id':'sum-two','language':'python','mode':'submit','code':'secret_source_marker'}
        with patch('backend.main.evaluate_submission',return_value=result):
            response=self.a.post('/api/practice/submit',json=request,headers=ah)
        self.assertEqual(response.status_code,200,response.text)
        history=self.a.get('/api/practice/attempts')
        self.assertEqual(len(history.json()),1)
        self.assertEqual(history.json()[0]['result']['verdict'],'accepted')
        self.assertNotIn('secret_source_marker',history.text)
        self.assertNotIn('expected_output',history.text)
        self.assertEqual(self.b.get('/api/practice/attempts').json(),[])
        self.assertEqual(history.headers['cache-control'],'no-store')
        with patch('backend.main.evaluate_submission',side_effect=RuntimeError('runner unavailable')):
            self.assertEqual(self.a.post('/api/practice/submit',json=request,headers=ah).status_code,503)
        self.assertEqual(len(self.a.get('/api/practice/attempts').json()),1)

    def test_every_application_route_is_guarded_by_default(self):
        from fastapi.routing import APIRoute
        public={'/api/health','/api/auth/register','/api/auth/login','/api/auth/logout','/api/auth/session'}
        routes=[route for route in app.routes if isinstance(route,APIRoute) and route.path not in public]
        self.assertGreater(len(routes),10)
        for route in routes:
            guards=[dependency.call for dependency in route.dependant.dependencies]
            self.assertIn(auth.require_application_account,guards,route.path)
        for path in ['/api/readiness','/api/chat/models','/api/practice/questions','/api/projects','/api/practice/attempts']:
            self.assertEqual(self.a.get(path).status_code,401,path)
        for path,body in [('/api/execute',{'code':'print(1)'}),('/api/generate',{'prompt':'Print 1','language':'python'}),('/api/review',{'code':'print(1)'}),('/api/review/run',{'code':'print(1)'}),('/api/chat',{'message':'Hello'}),('/api/practice/submit',{'question_id':'sum-two','code':'print(1)'})]:
            self.assertEqual(self.a.post(path,json=body).status_code,401,path)
        self.assertEqual(self.a.post('/api/documents/pdf',content=b'%PDF-test',headers={'Content-Type':'application/pdf'}).status_code,401)
        self.assertEqual(self.a.get('/api/health').status_code,200)

    def test_signed_in_tool_calls_enforce_csrf_and_logout(self):
        headers=self.signup(self.a,'alice')
        output={'status':'completed','stage':'execution','exit_code':0,'stdout':'1\n','stderr':'','output_limited':False,'compiler_output':''}
        with patch('backend.main.run_python',return_value=output) as runner:
            self.assertEqual(self.a.post('/api/execute',json={'code':'print(1)'},headers=self.headers).status_code,403)
            self.assertEqual(self.a.post('/api/execute',json={'code':'print(1)'},headers={**headers,'Origin':'https://foreign.example'}).status_code,403)
            runner.assert_not_called()
            self.assertEqual(self.a.post('/api/execute',json={'code':'print(1)'},headers=headers).status_code,200)
            self.assertEqual(runner.call_count,1)
            self.a.post('/api/auth/logout',json={},headers=headers)
            self.assertEqual(self.a.post('/api/execute',json={'code':'print(1)'},headers=headers).status_code,401)
            self.assertEqual(runner.call_count,1)

    def test_browser_account_binding_rejects_stale_tab(self):
        headers=self.signup(self.a,'alice')
        response=self.a.get('/api/auth/session')
        account_id=response.json()['user']['id']
        bound={**headers,'X-CodeCircuit-Account':account_id}
        self.assertEqual(self.a.get('/api/projects',headers=bound).status_code,200)
        self.signup(self.a,'bob')  # Shared browser cookie now belongs to a different account.
        self.assertEqual(self.a.get('/api/projects',headers=bound).status_code,401)
        self.assertEqual(self.a.get('/api/auth/session',headers=bound).json()['user']['username'],'bob')
