from contextlib import closing
import sqlite3
import tempfile
import unittest
from pathlib import Path
from uuid import uuid4
from backend.cloud_migration import snapshot,TABLES,MigrationError,validate

class CloudSnapshotTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name)
        user_id=str(uuid4())
        self.rows={'users':[{'id':user_id,'username':'test_admin','password_hash':'scrypt$'+'00'*16+'$'+'00'*32,'role':'admin'}],
                   'projects':[{'id':str(uuid4()),'name':'Saved project','language':'python','code':'original code','stdin':'input','version':3,'created_at':'now','updated_at':'now','owner_id':user_id}],'attempts':[]}
        for table,(filename,columns) in TABLES.items():
            with closing(sqlite3.connect(self.root/filename)) as db, db:
                db.execute('CREATE TABLE '+table+' ('+','.join(columns)+')')
                for row in self.rows[table]: db.execute('INSERT INTO '+table+' VALUES ('+','.join('?' for _ in columns)+')',tuple(row[column] for column in columns))
    def test_backup_is_consistent_and_source_remains_intact(self):
        backup=self.root/'backups'/'snapshot'
        rows=snapshot(self.root,backup)
        self.assertEqual(rows,self.rows)
        with closing(sqlite3.connect(self.root/'projects.sqlite3')) as db, db: db.execute("UPDATE projects SET code='later edit'")
        with closing(sqlite3.connect(backup/'projects.sqlite3')) as db, db: self.assertEqual(db.execute('SELECT code FROM projects').fetchone()[0],'original code')
        self.assertEqual(rows['users'][0]['role'],'admin')
        self.assertNotIn('sessions',rows)
        self.assertNotIn('authored_questions',rows)
    def test_missing_owner_or_bad_hash_is_rejected(self):
        bad={**self.rows,'projects':[{**self.rows['projects'][0],'owner_id':str(uuid4())}]}
        with self.assertRaises(MigrationError): validate(bad)
        with self.assertRaises(MigrationError): validate({**self.rows,'users':[{**self.rows['users'][0],'password_hash':'plaintext'}]})
