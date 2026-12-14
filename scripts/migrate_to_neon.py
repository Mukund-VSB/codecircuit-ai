"""Back up and import local accounts/projects into an empty Neon database. Secrets are never printed."""
import argparse
from datetime import datetime, timezone
from pathlib import Path
import socket
import sys
from urllib.parse import urlsplit,parse_qs
import httpx
import psycopg
from psycopg.rows import dict_row
from dotenv import dotenv_values
sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
from backend.cloud_migration import snapshot,migrate,target_counts,MigrationError

root=Path(__file__).resolve().parent.parent
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--confirm',action='store_true',help='Copy the verified snapshot after checking the destination is empty.')
args=parser.parse_args()
url=dotenv_values(root/'.env.cloud',interpolate=False).get('DATABASE_URL','')
try:
    parts=urlsplit(url)
    if parts.scheme not in {'postgres','postgresql'} or not parts.hostname or not parts.hostname.endswith('.neon.tech') or parse_qs(parts.query).get('sslmode',[''])[0] not in {'require','verify-ca','verify-full'}:
        raise MigrationError('Save a valid encrypted Neon connection in .env.cloud first.')
    backup=root/'runtime'/'backups'/('cloud-migration-'+datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S-%f'))
    rows=snapshot(root/'runtime',backup)
    print('Local backup prepared: '+str(backup),flush=True)
    print('Snapshot counts: '+', '.join(f'{table}={len(values)}' for table,values in rows.items()),flush=True)
    options={}
    try: socket.getaddrinfo(parts.hostname,parts.port or 5432)
    except OSError:
        # Temporary lookup only; keep the TLS hostname and do not change network settings.
        with httpx.Client(timeout=10,trust_env=False) as client:
            response=client.get('https://dns.google/resolve',params={'name':parts.hostname,'type':'A'})
            response.raise_for_status()
            addresses=[item['data'] for item in response.json().get('Answer',[]) if item.get('type')==1]
        if not addresses: raise MigrationError('The Neon hostname could not be resolved.')
        options['hostaddr']=addresses[0]
    with psycopg.connect(url,autocommit=True,row_factory=dict_row,connect_timeout=15,**options) as connection:
        if not connection.pgconn.ssl_in_use: raise MigrationError('Client TLS was not verified; import stopped.')
        counts=target_counts(connection)
        if any(counts.values()): raise MigrationError('Cloud destination is not empty. Nothing was overwritten.')
        print('Cloud destination is empty; encrypted connection verified.',flush=True)
        if args.confirm:
            counts=migrate(connection,rows)
            print('Verified cloud import committed: '+', '.join(f'{table}={count}' for table,count in counts.items()),flush=True)
        else: print('Preview only. Repeat with --confirm to copy this workspace.',flush=True)
    print('Local data remains intact. Login sessions and unpublished question data were not transferred.',flush=True)
except MigrationError as error:
    print(str(error),flush=True);sys.exit(1)
except Exception as error:
    print('Migration stopped safely: '+type(error).__name__+'. Connection details were not printed.',flush=True);sys.exit(1)
