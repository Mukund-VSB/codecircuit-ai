"""Shared transactions: existing SQLite locally, PostgreSQL when DATABASE_URL is set."""
import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path
import psycopg
from psycopg.rows import dict_row

DATABASE_URL = os.environ.get('DATABASE_URL', '').strip()
DATABASE_ERRORS = (sqlite3.Error, psycopg.Error)
INTEGRITY_ERRORS = (sqlite3.IntegrityError, psycopg.IntegrityError)

class PostgresConnection:
    def __init__(self, connection):
        self.connection = connection
    def execute(self, sql, parameters=()):
        # Only application-owned SQL passes through this adapter; values remain bound parameters.
        if sql.strip().upper() == 'BEGIN IMMEDIATE':
            return self.connection.execute('SELECT 1')
        sql = sql.replace('owner_id IS ?', 'owner_id IS NOT DISTINCT FROM ?')
        return self.connection.execute(sql.replace('?', '%s'), parameters)

@contextmanager
def database(path: Path, schema: str, namespace: int):
    if DATABASE_URL:
        # Each store has a transaction-scoped lock, preserving SQLite's serialized updates.
        # A single connection/transaction covers initialization, reads and mutations.
        with psycopg.connect(DATABASE_URL, row_factory=dict_row, connect_timeout=10) as raw:
            raw.execute('SET LOCAL statement_timeout = 15000')
            raw.execute('SELECT pg_advisory_xact_lock(%s)', (namespace,))
            connection = PostgresConnection(raw)
            for statement in schema.split(';'):
                if statement.strip(): connection.execute(statement)
            yield connection
    else:
        path.parent.mkdir(parents=True, exist_ok=True)
        connection = sqlite3.connect(str(path), timeout=5)
        connection.row_factory = sqlite3.Row
        try:
            connection.execute('BEGIN IMMEDIATE')
            with connection:
                for statement in schema.split(';'):
                    if statement.strip(): connection.execute(statement)
                yield connection
        finally: connection.close()
