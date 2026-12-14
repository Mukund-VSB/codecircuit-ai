"""Local administrator role assignment; never exposed as a registration option."""
import argparse
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from backend import auth_service as auth
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('username')
parser.add_argument('role', choices=['user', 'admin'])
parser.add_argument('--confirm', action='store_true')
args = parser.parse_args()
with auth.database() as db:
    row = db.execute('SELECT id, username, role FROM users WHERE username=?', (args.username.lower(),)).fetchone()
    if not row: parser.error('Create this account in the application first.')
    print(f'Account: {row["username"]}; current role: {row["role"]}; requested role: {args.role}.')
    if args.confirm:
        db.execute('UPDATE users SET role=? WHERE id=?', (args.role, row['id']))
        db.execute('DELETE FROM sessions WHERE user_id=?', (row['id'],))
        print('Role updated. Existing sessions revoked; sign in again.')
    else: print('Preview only. Repeat with --confirm to apply.')
