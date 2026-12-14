import unittest
from backend.settings import load_settings

class DeploymentSettingsTests(unittest.TestCase):
    def test_local_defaults_remain_local(self):
        result=load_settings({})
        self.assertFalse(result.production)
        self.assertFalse(result.serve_frontend)
        self.assertIn('http://127.0.0.1:5173',result.origins)
    def test_production_requires_https_persistent_storage_and_encryption(self):
        good={'CODECIRCUIT_ENV':'production','CODECIRCUIT_ORIGINS':'https://demo.example','DATABASE_URL':'postgresql://user:synthetic@db.example/app?sslmode=require'}
        result=load_settings(good)
        self.assertTrue(result.production)
        self.assertEqual(result.origins,frozenset({'https://demo.example'}))
        for change in [{'DATABASE_URL':''},{'DATABASE_URL':'postgresql://db.example/app'},{'CODECIRCUIT_ORIGINS':''},{'CODECIRCUIT_ORIGINS':'http://demo.example'},{'CODECIRCUIT_ORIGINS':'https://demo.example/path'},{'CODECIRCUIT_ORIGINS':'https://*.example'},{'CODECIRCUIT_ORIGINS':'https://user:synthetic@demo.example'}]:
            with self.subTest(change=change), self.assertRaises(ValueError): load_settings({**good,**change})

    def test_production_cookie_host_and_website_serving(self):
        import os
        import subprocess
        import sys
        from pathlib import Path
        root=Path(__file__).resolve().parent.parent
        if not (root/'frontend/dist/index.html').exists(): self.skipTest('Frontend build needed for website serving test')
        code = """
from unittest.mock import patch
from fastapi import Response
from fastapi.testclient import TestClient
from backend.main import app, issue_session
from backend.auth_service import Account
client=TestClient(app, base_url='https://demo.example')
assert client.get('/api/health').status_code == 200
assert client.get('/api/health', headers={'Host':'foreign.example'}).status_code == 400
assert client.get('/').status_code == 200
assert client.get('/docs').status_code == 404
assert client.get('/api/projects').status_code == 401
with patch('backend.main.auth.create_session', return_value=('dummy-session','dummy-csrf')):
    response=Response()
    issue_session(response,Account(id='test',username='test_user',role='user'),None)
    cookie=response.headers['set-cookie']
    assert 'Secure' in cookie and 'HttpOnly' in cookie and 'SameSite=strict' in cookie
"""
        env={**os.environ,'CODECIRCUIT_ENV':'production','CODECIRCUIT_ORIGINS':'https://demo.example','CODECIRCUIT_SERVE_FRONTEND':'1','DATABASE_URL':'postgresql://test@db.example/test?sslmode=require'}
        result=subprocess.run([sys.executable,'-c',code],cwd=root,env=env,capture_output=True,text=True,timeout=30)
        self.assertEqual(result.returncode,0,result.stderr)

    def test_render_uses_its_assigned_url_without_guessing_a_hostname(self):
        env={'CODECIRCUIT_ENV':'production','RENDER_EXTERNAL_URL':'https://assigned-service.onrender.com/','DATABASE_URL':'postgresql://test@db.example/app?sslmode=require'}
        self.assertEqual(load_settings(env).origins,frozenset({'https://assigned-service.onrender.com'}))
        with self.assertRaises(ValueError): load_settings({**env,'RENDER_EXTERNAL_URL':'http://assigned-service.onrender.com'})
        self.assertEqual(load_settings({**env,'CODECIRCUIT_ORIGINS':'https://custom.example'}).origins,frozenset({'https://custom.example'}))
