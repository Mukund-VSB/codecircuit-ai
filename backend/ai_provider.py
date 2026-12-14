"""Explicit provider selection; cloud requests never fall back to a paid model."""
import asyncio
import os
import re
from datetime import datetime, timezone
from pathlib import Path
import httpx
from backend import storage

PROVIDER = os.environ.get('AI_PROVIDER', 'ollama')
if PROVIDER not in {'ollama','gemini'}:
    raise ValueError('AI_PROVIDER must be ollama or gemini.')
GEMINI_MODEL = os.environ.get('GEMINI_MODEL','gemini-3.1-flash-lite')
if not re.fullmatch(r'gemini-[a-zA-Z0-9.-]{1,100}',GEMINI_MODEL):
    raise ValueError('Invalid GEMINI_MODEL name.')
GEMINI_API_KEY = os.environ.get('GEMINI_API_KEY','').strip()
USAGE_PATH = Path(__file__).resolve().parent.parent/'runtime'/'provider_usage.sqlite3'
DAILY_LIMIT = 20

def default_model():
    return GEMINI_MODEL if PROVIDER == 'gemini' else 'qwen2.5-coder:7b'

def provider_info():
    return {'provider':PROVIDER,'model':default_model(),'label':'Google Gemini' if PROVIDER == 'gemini' else 'Local Ollama',
            'notice':('Prompts, submitted code, approved attachment text, and included diagnostics are sent to Google. Free-tier content may be used to improve Google products; do not submit confidential information.' if PROVIDER == 'gemini' else 'AI requests are processed by Ollama on this server. Content is not sent to Google.'),
            'daily_limit':DAILY_LIMIT if PROVIDER == 'gemini' else None}

def reserve_request():
    day=datetime.now(timezone.utc).date().isoformat()
    try:
        with storage.database(USAGE_PATH,'CREATE TABLE IF NOT EXISTS provider_usage (day TEXT PRIMARY KEY, requests INTEGER NOT NULL)',41005) as db:
            db.execute('DELETE FROM provider_usage WHERE day < ?', (day,))
            row=db.execute('SELECT requests FROM provider_usage WHERE day=?',(day,)).fetchone()
            if row and row['requests'] >= DAILY_LIMIT:
                raise RuntimeError('The shared cloud AI daily allowance has been reached. Try again after midnight UTC. No automatic upgrade is enabled.')
            db.execute('INSERT INTO provider_usage (day, requests) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET requests=provider_usage.requests+1',(day,))
    except storage.DATABASE_ERRORS:
        raise RuntimeError('Cloud AI usage tracking is unavailable. No request was sent.') from None

async def gemini_response(system, messages, schema=None, temperature=0.1, max_tokens=2048):
    if not GEMINI_API_KEY:
        raise RuntimeError('Cloud AI is not configured. The server needs GEMINI_API_KEY.')
    await asyncio.to_thread(reserve_request)
    config={'temperature':temperature,'maxOutputTokens':max_tokens}
    if schema is not None:
        config.update({'responseMimeType':'application/json','responseJsonSchema':schema})
    contents=[{'role':'model' if message['role']=='assistant' else 'user','parts':[{'text':message['content']}]} for message in messages]
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(90,connect=10),trust_env=False) as client:
            response=await client.post('https://generativelanguage.googleapis.com/v1beta/models/'+GEMINI_MODEL+':generateContent',
                headers={'x-goog-api-key':GEMINI_API_KEY},json={'systemInstruction':{'parts':[{'text':system}]},'contents':contents,'generationConfig':config})
            if response.status_code == 429:
                raise RuntimeError('Google AI quota or rate limit reached. Wait and try later; no automatic retries or model upgrades were made.')
            if response.status_code in {401,403}:
                raise RuntimeError('Google rejected cloud AI access. Check the server key and free-tier eligibility.')
            if response.status_code == 404:
                raise RuntimeError('The configured Gemini model is unavailable. No substitute model was used.')
            if response.status_code != 200:
                raise RuntimeError('Google AI could not complete the request. Try later.')
            data=response.json()
    except httpx.TimeoutException:
        raise RuntimeError('Cloud AI timed out. Wait before retrying; the request may have been processed.') from None
    except (httpx.HTTPError, ValueError):
        raise RuntimeError('Could not read the cloud AI response. Try later.') from None
    candidates=data.get('candidates') if isinstance(data,dict) else None
    if not isinstance(candidates,list) or not candidates or not isinstance(candidates[0],dict):
        raise RuntimeError('Cloud AI returned no reply. The request may have been filtered.')
    candidate=candidates[0]
    reason=candidate.get('finishReason')
    if reason not in {'STOP','MAX_TOKENS'}:
        raise RuntimeError('Cloud AI could not finish this reply. Try a different request.')
    content=candidate.get('content',{})
    parts=content.get('parts',[]) if isinstance(content,dict) else []
    if not isinstance(parts,list): raise RuntimeError('Cloud AI returned an unreadable reply.')
    text=''.join(part['text'] for part in parts if isinstance(part,dict) and isinstance(part.get('text'),str) and not part.get('thought'))
    if not text.strip(): raise RuntimeError('Cloud AI returned an empty reply.')
    return {'done':True,'done_reason':'length' if reason=='MAX_TOKENS' else 'stop','message':{'content':text}}
