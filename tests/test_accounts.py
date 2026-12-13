import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from fastapi.testclient import TestClient
from backend.main import app
from backend import auth_service as auth, project_service as projects
from backend.project_models import ProjectCreate

class AccountTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.patches = [patch.object(auth, 'DATABASE_PATH', Path(self.tmp.name)/'accounts.db'), patch.object(projects, 'DATABASE_PATH', Path(self.tmp.name)/'projects.db')]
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
            stored = db.execute('SELECT token_hash FROM sessions').fetchone()[0]
            self.assertNotEqual(stored,token)
            self.assertTrue(db.execute('SELECT password_hash FROM users').fetchone()[0].startswith('scrypt$'))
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
