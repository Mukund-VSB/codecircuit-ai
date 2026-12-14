"""Optional no-key Wandbox execution. Local Docker remains the default."""
import os
import json
import re
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import datetime, timezone
from pathlib import Path
import httpx
from backend import storage

PROVIDER=os.environ.get('EXECUTION_PROVIDER','docker')
if PROVIDER not in {'docker','wandbox'}: raise ValueError('EXECUTION_PROVIDER must be docker or wandbox.')
COMPILERS={'python':'cpython-3.13.18','c':'gcc-13.2.0-c','cpp':'gcc-13.2.0','java':'openjdk-jdk-21+35'}
# Zero disables the installation's daily cap; provider limits still apply.
DAILY_LIMIT=int(os.environ.get('EXECUTION_DAILY_LIMIT','0'))
if DAILY_LIMIT < 0: raise ValueError('EXECUTION_DAILY_LIMIT must be zero or positive.')
OUTPUT_LIMIT=65536
USAGE_PATH=Path(__file__).resolve().parent.parent/'runtime'/'execution_usage.sqlite3'
_reserved=ContextVar('hosted_execution_reserved',default=False)

def remote_enabled(): return PROVIDER=='wandbox'

def provider_info():
    return {'provider':PROVIDER,'label':'Wandbox hosted runner' if remote_enabled() else 'Local Docker runner',
            'notice':('Code and standard input are sent to Wandbox for execution. Practice also sends each test input to this provider. The app does not request a public saved link. Provider resource limits and availability apply; do not submit confidential code or inputs.' if remote_enabled() else 'Programs run in restricted Docker containers on this server. Execution limit: 5 seconds; native/Java compilation limit: 15 seconds.'),
            'daily_limit':DAILY_LIMIT if remote_enabled() else None}

def reserve_runs(count):
    if DAILY_LIMIT == 0:
        return
    day=datetime.now(timezone.utc).date().isoformat()
    try:
        with storage.database(USAGE_PATH,'CREATE TABLE IF NOT EXISTS execution_usage (day TEXT PRIMARY KEY, runs INTEGER NOT NULL)',41006) as db:
            db.execute('DELETE FROM execution_usage WHERE day < ?',(day,))
            row=db.execute('SELECT runs FROM execution_usage WHERE day=?',(day,)).fetchone()
            used=row['runs'] if row else 0
            if used+count>DAILY_LIMIT:
                raise RuntimeError('The shared hosted execution allowance is insufficient for this run or test batch. Try after midnight UTC. No tests from this batch were sent.')
            db.execute('INSERT INTO execution_usage (day,runs) VALUES (?,?) ON CONFLICT(day) DO UPDATE SET runs=execution_usage.runs+excluded.runs',(day,count))
    except storage.DATABASE_ERRORS:
        raise RuntimeError('Hosted execution usage tracking is unavailable. No code was sent.') from None

@contextmanager
def batch(count):
    if not remote_enabled():
        yield
        return
    reserve_runs(count)
    token=_reserved.set(True)
    try: yield
    finally: _reserved.reset(token)

def parse_result(data):
    if not isinstance(data,dict): raise RuntimeError('Hosted runner returned an unreadable response.')
    if not {'program_output','program_error'}.issubset(data): raise RuntimeError('Hosted runner omitted execution fields. The attempt was not graded.')
    value=data.get('status')
    if isinstance(value,bool) or not re.fullmatch(r'-?\d{1,3}',str(value)):
        raise RuntimeError('Hosted runner did not report a valid process status. The attempt was not graded.')
    exit_code=int(value)
    fields={}
    limited=False
    for key in ['program_output','program_error','compiler_output','compiler_error']:
        value=data.get(key,'')
        if not isinstance(value,str): raise RuntimeError('Hosted runner returned invalid diagnostic text.')
        raw=value.encode('utf-8')
        limited=limited or len(raw)>=OUTPUT_LIMIT
        fields[key]=raw[:OUTPUT_LIMIT].decode('utf-8',errors='replace')
    combined=fields['compiler_output']+fields['compiler_error']
    limited=limited or len(combined.encode('utf-8'))>=OUTPUT_LIMIT
    compiler=combined.encode('utf-8')[:OUTPUT_LIMIT].decode('utf-8',errors='replace')
    signal=data.get('signal','')
    if not isinstance(signal,str): raise RuntimeError('Hosted runner returned an invalid signal.')
    if signal in {'SIGXCPU','CPU time limit exceeded'}:
        status,stage,exit_code='timeout','container',None
    elif limited or signal in {'SIGXFSZ','File size limit exceeded'}:
        status,stage='output_limit','container'
        limited=True
    elif signal:
        # SIGKILL can mean several different limits; do not invent a timeout or memory verdict.
        raise RuntimeError('The hosted provider terminated the process without a specific supported cause. The attempt was not graded.')
    elif exit_code==0:
        status,stage='completed','execution'
    elif compiler and not fields['program_output'] and not fields['program_error']:
        # Compilation diagnostics can also be warnings from a program that later failed silently.
        # Report an unknown phase rather than claiming a compile failure without reliable evidence.
        status,stage='runtime_error','container'
    else:
        status,stage='runtime_error','execution'
    return {'status':status,'stage':stage,'exit_code':exit_code,'stdout':fields['program_output'],'stderr':fields['program_error'],'output_limited':limited,'compiler_output':compiler}

def run_remote(language,code,stdin=''):
    if language not in COMPILERS: raise ValueError('Unsupported execution language.')
    if not _reserved.get(): reserve_runs(1)
    payload={'compiler':COMPILERS[language],'code':code,'stdin':stdin,'save':False}
    if language=='c': payload['compiler-option-raw']='-std=c17'
    if language=='cpp': payload.update({'compiler-option-raw':'-std=c++17','options':'boost-nothing-gcc-13.2.0'})
    if language=='java':
        # Wandbox compiles prog.java. Keep submitted public Main in its own source file.
        payload.update({'code':'class prog { public static void main(String[] args) throws Throwable { Main.main(args); } }','codes':[{'file':'Main.java','code':code}]})
    try:
        with httpx.Client(timeout=httpx.Timeout(45,connect=10),trust_env=False) as client:
            with client.stream('POST','https://wandbox.org/api/compile.json',json=payload) as response:
                if response.status_code==429: raise RuntimeError('Hosted compiler rate limit reached. Wait before trying again; no automatic retry was made.')
                if response.status_code!=200: raise RuntimeError('Hosted compiler is unavailable. The attempt was not graded.')
                chunks=[]
                size=0
                for chunk in response.iter_bytes():
                    size+=len(chunk)
                    if size>1024*1024: raise RuntimeError('Hosted compiler response exceeded the safe transfer limit. The attempt was not graded.')
                    chunks.append(chunk)
        data=json.loads(b''.join(chunks))
    except httpx.TimeoutException:
        raise RuntimeError('Waiting for the hosted compiler timed out. Its process outcome is unknown; the attempt was not graded.') from None
    except (httpx.HTTPError,ValueError):
        raise RuntimeError('Could not read the hosted compiler result. The attempt was not graded.') from None
    return parse_result(data)
