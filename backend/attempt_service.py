from backend import storage
import json
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4
from backend.practice_models import PracticeResult

DATABASE_PATH = Path(__file__).resolve().parent.parent / 'runtime' / 'attempts.sqlite3'

@contextmanager
def database():
    schema = """
        CREATE TABLE IF NOT EXISTS attempts (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, created_at TEXT NOT NULL, result TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS attempts_owner ON attempts(owner_id, created_at)
    """
    try:
        with storage.database(DATABASE_PATH, schema, 41004) as connection:
            yield connection
    except storage.DATABASE_ERRORS:
        raise RuntimeError('Attempt history storage is unavailable.') from None


def save_attempt(owner_id: str, result: PracticeResult):
    with database() as db:
        db.execute('INSERT INTO attempts VALUES (?, ?, ?, ?)', (str(uuid4()), owner_id, datetime.now(timezone.utc).isoformat(), result.model_dump_json()))

def list_attempts(owner_id: str):
    with database() as db:
        rows = db.execute('SELECT id, created_at, result FROM attempts WHERE owner_id=? ORDER BY created_at DESC, id LIMIT 100', (owner_id,)).fetchall()
        return [{'id': row['id'], 'created_at': row['created_at'], 'result': json.loads(row['result'])} for row in rows]
