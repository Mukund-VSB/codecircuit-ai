"""Run cloud storage tests on a disposable loopback-only PostgreSQL container."""
import os
import secrets
import subprocess
import sys
import time
from pathlib import Path
import docker
import psycopg
from psycopg.conninfo import make_conninfo

root=Path(__file__).resolve().parent.parent
client=docker.from_env(timeout=15)
print('Preparing temporary PostgreSQL image...',flush=True)
client.images.pull('postgres:17-alpine')
password=secrets.token_urlsafe(24)
container=client.containers.run('postgres:17-alpine',detach=True,environment={'POSTGRES_PASSWORD':password,'POSTGRES_DB':'codecircuit_test'},ports={'5432/tcp':('127.0.0.1',None)},tmpfs={'/var/lib/postgresql/data':'rw'},mem_limit='256m',labels={'codecircuit.purpose':'temporary-storage-test'})
try:
    container.reload()
    port=container.attrs['NetworkSettings']['Ports']['5432/tcp'][0]['HostPort']
    dsn=make_conninfo(host='127.0.0.1',port=port,dbname='codecircuit_test',user='postgres',password=password,connect_timeout=2)
    for _ in range(40):
        try:
            with psycopg.connect(dsn): break
        except psycopg.OperationalError: time.sleep(0.5)
    else: raise RuntimeError('Temporary database did not become ready.')
    environment={**os.environ,'CODECIRCUIT_TEST_DATABASE_URL':dsn}
    print('Running real PostgreSQL account and persistence tests...',flush=True)
    result=subprocess.run([sys.executable,'-m','unittest','discover','-s','tests','-p','test_postgres.py','-v'],cwd=root,env=environment)
finally:
    # Only the exact disposable container returned by this script is removed.
    container.remove(force=True,v=True)
    client.close()
    print('Temporary database removed.',flush=True)
sys.exit(result.returncode)
