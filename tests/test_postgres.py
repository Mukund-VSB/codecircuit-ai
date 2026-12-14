"""Real PostgreSQL integration tests; use scripts/test_postgres.py for an isolated server."""
import os
import unittest
from uuid import uuid4
from unittest.mock import patch
import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo
from backend import storage, question_builder, project_service
import test_accounts
from test_question_builder import payload

@unittest.skipUnless(os.environ.get('CODECIRCUIT_TEST_DATABASE_URL'), 'Temporary PostgreSQL integration server not requested')
class PostgresTests(test_accounts.AccountTests):
    def setUp(self):
        self.dsn=os.environ['CODECIRCUIT_TEST_DATABASE_URL']
        self.schema='codecircuit_test_'+uuid4().hex
        with psycopg.connect(self.dsn) as db:
            db.execute(sql.SQL('CREATE SCHEMA {}').format(sql.Identifier(self.schema)))
        self.cloud=patch.object(storage,'DATABASE_URL',make_conninfo(self.dsn, options='-csearch_path='+self.schema))
        self.cloud.start()
        super().setUp()
    def tearDown(self):
        try: super().tearDown()
        finally:
            self.cloud.stop()
            with psycopg.connect(self.dsn) as db:
                db.execute(sql.SQL('DROP SCHEMA {} CASCADE').format(sql.Identifier(self.schema)))
    def test_question_idempotency_and_transaction_rollback(self):
        request=question_builder.QuestionCreate(**payload())
        first=question_builder.create_question(request)
        self.assertEqual(question_builder.create_question(request).id,first.id)
        self.assertEqual(len(question_builder.list_authored()),1)
        self.assertEqual(question_builder.get_authored(first.id).title,request.title)
        with self.assertRaises(ValueError):
            with project_service.database() as db:
                db.execute("INSERT INTO projects VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",('rolled-back','test','python','print(1)','',1,'now','now','alice'))
                raise ValueError('Simulated failed transaction')
        self.assertIsNone(project_service.get_project('rolled-back','alice'))

    def test_cloud_ai_budget_uses_persistent_postgres_transactions(self):
        from backend import ai_provider
        with patch.object(ai_provider,'DAILY_LIMIT',2):
            ai_provider.reserve_request(); ai_provider.reserve_request()
            with self.assertRaisesRegex(RuntimeError,'daily allowance'): ai_provider.reserve_request()

    def test_hosted_execution_batch_budget_is_persistent(self):
        from runner import hosted_runner
        with patch.object(hosted_runner,'DAILY_LIMIT',3):
            hosted_runner.reserve_runs(2)
            with self.assertRaisesRegex(RuntimeError,'allowance'): hosted_runner.reserve_runs(2)
            hosted_runner.reserve_runs(1)
            with self.assertRaisesRegex(RuntimeError,'allowance'): hosted_runner.reserve_runs(1)
