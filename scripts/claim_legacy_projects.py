"""Assign preserved pre-account projects to an explicitly selected local account."""
import argparse
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from backend import auth_service as auth, project_service as projects, storage

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('username')
parser.add_argument('--confirm', action='store_true', help='Back up and assign all unowned projects to this account.')
args = parser.parse_args()
if storage.DATABASE_URL: parser.error('This legacy assignment command is local SQLite only. Cloud import must be performed explicitly.')
with auth.database() as db:
    user = db.execute('SELECT id, username FROM users WHERE username=?', (args.username.lower(),)).fetchone()
if not user:
    parser.error('Create this account in the application first. No projects were changed.')
if not projects.DATABASE_PATH.exists():
    print('No older project database exists.'); sys.exit(0)
# Back up before schema migration or ownership changes. SQLite backup is consistent with a running server.
backup = projects.DATABASE_PATH.parent/'backups'/('projects-'+datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S-%f')+'.sqlite3')
if args.confirm:
    backup.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(projects.DATABASE_PATH) as source, sqlite3.connect(backup) as target:
        source.backup(target)
with sqlite3.connect(projects.DATABASE_PATH) as db:
    columns = {row[1] for row in db.execute('PRAGMA table_info(projects)')}
    count = db.execute('SELECT COUNT(*) FROM projects'+(' WHERE owner_id IS NULL' if 'owner_id' in columns else '')).fetchone()[0]
print(f'{count} unassigned projects; chosen account: {user["username"]}.')
if not args.confirm:
    print('Preview only. Repeat with --confirm to back up and assign these projects.'); sys.exit(0)
with projects.database() as db:
    cursor = db.execute('UPDATE projects SET owner_id=? WHERE owner_id IS NULL', (user['id'],))
    print(f'Assigned {cursor.rowcount} projects. Backup: {backup}')
