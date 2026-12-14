from contextlib import closing
"""One-time, atomic import of a local account workspace into an empty cloud database."""
import re
import sqlite3
from pathlib import Path
from uuid import UUID
from psycopg import sql

TABLES={
    'users':('accounts.sqlite3',('id','username','password_hash','role')),
    'projects':('projects.sqlite3',('id','name','language','code','stdin','version','created_at','updated_at','owner_id')),
    'attempts':('attempts.sqlite3',('id','owner_id','created_at','result')),
}
SCHEMA="""
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY,username TEXT NOT NULL UNIQUE,password_hash TEXT NOT NULL,role TEXT NOT NULL DEFAULT 'user');
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL,csrf TEXT NOT NULL,expires_at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS auth_attempts (address TEXT PRIMARY KEY,window_start BIGINT NOT NULL,attempts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY,name TEXT NOT NULL,language TEXT NOT NULL,code TEXT NOT NULL,stdin TEXT NOT NULL,version INTEGER NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,owner_id TEXT);
CREATE INDEX IF NOT EXISTS projects_owner ON projects(owner_id);
CREATE TABLE IF NOT EXISTS attempts (id TEXT PRIMARY KEY,owner_id TEXT NOT NULL,created_at TEXT NOT NULL,result TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS attempts_owner ON attempts(owner_id,created_at)
"""

class MigrationError(RuntimeError): pass

def snapshot(runtime: Path, backup: Path):
    backup.mkdir(parents=True,exist_ok=False)
    rows={}
    for table,(filename,columns) in TABLES.items():
        source=runtime/filename
        if not source.exists():
            rows[table]=[]
            continue
        target=backup/filename
        with closing(sqlite3.connect(source.resolve().as_uri()+'?mode=ro',uri=True,timeout=5)) as original,closing(sqlite3.connect(target)) as copy:
            original.backup(copy)
        with closing(sqlite3.connect(target)) as copy:
            copy.row_factory=sqlite3.Row
            if copy.execute('PRAGMA integrity_check').fetchone()[0]!='ok': raise MigrationError('A local snapshot failed its integrity check.')
            exists=copy.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",(table,)).fetchone()
            rows[table]=[dict(row) for row in copy.execute('SELECT '+','.join(columns)+' FROM '+table)] if exists else []
    validate(rows)
    return rows

def validate(rows):
    users={row['id'] for row in rows['users']}
    if not users: raise MigrationError('No local accounts were found; refusing an empty account migration.')
    for row in rows['users']:
        UUID(row['id'])
        if row['role'] not in {'user','admin'} or not re.fullmatch(r'[a-z0-9_]{3,32}',row['username']): raise MigrationError('Invalid local account metadata.')
        if not re.fullmatch(r'scrypt\$[a-f0-9]{32}\$[a-f0-9]{64}',row['password_hash']): raise MigrationError('Unsupported password hash; no credentials were copied.')
    for table in ['projects','attempts']:
        for row in rows[table]:
            if row['owner_id'] is not None and row['owner_id'] not in users: raise MigrationError('A saved record references a missing account.')

def target_counts(connection,schema="public"):
    counts={}
    for table in [*TABLES,'sessions']:
        exists=connection.execute('SELECT to_regclass(%s) AS name',(schema+'.'+table,)).fetchone()['name']
        counts[table]=connection.execute(sql.SQL('SELECT COUNT(*) AS count FROM {}').format(sql.Identifier(schema,table))).fetchone()['count'] if exists else 0
    return counts

def migrate(connection,rows,schema="public"):
    validate(rows)
    with connection.transaction():
        connection.execute(sql.SQL('SET LOCAL search_path TO {}').format(sql.Identifier(schema)))
        connection.execute('SET LOCAL lock_timeout=10000')
        connection.execute('SET LOCAL statement_timeout=15000')
        for namespace in [41001,41002,41004]: connection.execute('SELECT pg_advisory_xact_lock(%s)',(namespace,))
        if any(target_counts(connection,schema).values()): raise MigrationError('The cloud destination already contains account data. Nothing was overwritten.')
        for statement in SCHEMA.split(';'):
            if statement.strip(): connection.execute(statement)
        for table,(_,columns) in TABLES.items():
            query=sql.SQL('INSERT INTO {} ({}) VALUES ({})').format(sql.Identifier(schema,table),sql.SQL(',').join(map(sql.Identifier,columns)),sql.SQL(',').join(sql.Placeholder() for _ in columns))
            for row in rows[table]: connection.execute(query,tuple(row[column] for column in columns))
            copied=connection.execute(sql.SQL('SELECT {} FROM {} ORDER BY id').format(sql.SQL(',').join(map(sql.Identifier,columns)),sql.Identifier(schema,table))).fetchall()
            if [dict(row) for row in copied]!=sorted(rows[table],key=lambda row:row['id']): raise MigrationError('Cloud verification failed. The import was rolled back.')
    return {table:len(values) for table,values in rows.items()}
