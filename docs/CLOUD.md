# Free cloud adaptation — in progress

Goal: no laptop dependency, no payment card, and no paid plan. This branch is not a complete cloud deployment yet.

## Implemented foundation

- Local mode still uses the existing SQLite files under `runtime/`.
- When `DATABASE_URL` is configured, accounts, sessions, projects, authored questions and practice results use PostgreSQL. Do not point it at an unrelated application's database.
- Production mode rejects missing PostgreSQL storage, unencrypted database connections and non-HTTPS origins. Session cookies become Secure.
- The built frontend can be served from the same FastAPI service, preserving same-origin cookies without a separate cross-origin login setup.
- Windows-only dependencies are marked so Linux installation can skip them.

Set these in the eventual cloud dashboard, not in frontend files or Git:

```
CODECIRCUIT_ENV=production
CODECIRCUIT_ORIGINS=https://YOUR_SERVICE.onrender.com
CODECIRCUIT_SERVE_FRONTEND=1
DATABASE_URL=<your private PostgreSQL connection URL with sslmode=require>
```

The sample file is a reference only; the application reads environment variables and does not automatically load `.env`. Build `frontend` before enabling frontend serving. Production permits the exact configured website hostname, disables API documentation pages and keeps API responses out of caches.

## Remaining cloud work

AI can now use Google Gemini instead of local Ollama. Execution can now use Wandbox without a separate account or API key. Migration tooling is available; each deployment must import or create its own accounts and verify the live Render service. No cloud service has been created by these changes. No real database URL, API credentials or user data were sent to a cloud service during development.

Candidate providers:

- Render Free web service: https://render.com/docs/free — sleeps after inactivity, limited compute, no persistent local disk.
- Neon Free PostgreSQL: https://neon.com/pricing — no card required, storage/compute quotas.
- Gemini Developer API free tier: https://firebase.google.com/docs/ai-logic/pricing — supported models and quotas depend on account and availability; keep billing disabled.
- Wandbox hosted execution: https://github.com/melpon/wandbox — a public API with per-IP restrictions and no availability guarantee. No account or API key is required. The app has no daily execution cap by default; Wandbox restrictions still apply.

Free allowances can change. Exhausting a quota must stop that feature and report the limit; do not add automatic paid upgrades or additional accounts to evade quotas. This is a modest demo target, not an unlimited service or an availability guarantee.

## Storage testing

Normal checks preserve SQLite behavior:

```
.venv\Scripts\python.exe -m unittest discover -s tests -v
```

For real PostgreSQL integration tests, Docker is used only as a temporary development test dependency (not as the future cloud deployment):

```
.venv\Scripts\python.exe scripts/test_postgres.py
```

The script downloads PostgreSQL, starts a temporary database bound only to loopback with a random test password, runs isolated-schema tests, and removes the exact test container and its data afterward. Existing project databases are untouched. Production database migration/import is a separate deliberate operation; old SQLite files are not automatically uploaded.

On Render, `CODECIRCUIT_ORIGINS` may be omitted: production uses Render's assigned `RENDER_EXTERNAL_URL` as the exact HTTPS origin. An explicit `CODECIRCUIT_ORIGINS` overrides this for a custom domain. Do not guess an onrender.com hostname before the service has been assigned one.

## Cloud AI configuration

In Render, add:

```
AI_PROVIDER=gemini
GEMINI_MODEL=gemini-3.1-flash-lite
GEMINI_API_KEY=<the private key saved in .env.cloud>
```

The default remains local Ollama unless AI_PROVIDER is explicitly set. The cloud provider is used by AI Writer, Reviewer and Personal AI. The server controls the cloud model; browsers cannot request arbitrary models. Existing drafts with a local model remain preserved; choose the available cloud model in Personal AI after deployment.

The interface discloses that prompts, code, approved attachments and included execution diagnostics are sent to Google. Google's free-tier terms may allow content to improve its products; do not submit confidential information. A server-side counter allows at most 20 cloud generation requests per UTC day, shared across users and AI tools. It uses PostgreSQL in cloud mode, survives restarts, and counts attempted requests conservatively. Google's own quota can be lower or already partly used by other applications. A rejected request does not trigger automatic retries, paid upgrades, grounding tools or model switching. Keep Google billing disabled; the application cannot inspect or control the Google account's billing settings.

Keys stay on the backend and must not use VITE_ variable names. The model-list check verifies access only; successful live generation is tested separately with synthetic content. Readiness says whether a key is configured and does not claim generation or quota has been checked.

## Hosted execution

Add this in Render:

```
EXECUTION_PROVIDER=wandbox
```

No extra secret or signup is needed. Python, C17, C++17 and Java 21 use pinned compiler IDs verified against the provider list. Java uses a small launcher while preserving the original public Main source in Main.java. Local mode continues to use the existing Docker runners unless the provider is explicitly switched.

Code and stdin are sent to Wandbox; practice submits test inputs as well. This is disclosed in Compiler, Reviewer, Practice and Settings. The application sends save=false and does not request public permalink creation, but it cannot guarantee provider retention policies. Do not submit confidential content. The provider has per-IP restrictions and no SLA; this is a limited demo, not guaranteed production execution.

Requests are not automatically retried or sent to a fallback service. There is no installation daily cap by default. Set EXECUTION_DAILY_LIMIT to a positive number to enable a shared UTC-day cap with persistent PostgreSQL tracking; zero disables that cap. A practice batch reserves all its tests before any source is sent, so an insufficient allowance cannot launch a partial test batch. Failed or interrupted requests may consume reserved slots conservatively. A source edit does not refund the prior allocation.

Grading compares standard output only after a reported zero process status. Provider failures, malformed results, unsupported termination signals, and HTTP timeouts are not converted to accepted or wrong-answer verdicts. Because the provider can combine compiler warnings with a silent nonzero run, nonzero diagnostics with an ambiguous phase are reported as a failure with stage=container, rather than claiming confirmed execution or a compile failure. Provider CPU/file-size signals are reported only when explicit; the local Docker time and memory limits are not claimed for hosted runs.

## Deployment form (not deployed yet)

Use Python 3, branch main, Singapore, a blank root directory, and Free compute. Build:

```
pip install -r requirements.txt && npm ci --prefix frontend && npm run build --prefix frontend
```

Start:

```
python -m uvicorn backend.main:app --host 0.0.0.0 --port $PORT --workers 1
```

Keep one worker because the execution and AI busy locks are process-local. Set CODECIRCUIT_ENV=production, CODECIRCUIT_SERVE_FRONTEND=1, the private DATABASE_URL and GEMINI_API_KEY, AI_PROVIDER=gemini, GEMINI_MODEL=gemini-3.1-flash-lite, and EXECUTION_PROVIDER=wandbox. Do not create Render's expiring free Postgres database; use the prepared Neon database.

## One-time local-to-Neon import

With the private DATABASE_URL in `.env.cloud`, preview the transfer:

```
.venv\Scripts\python.exe scripts/migrate_to_neon.py
```

The preview makes consistent SQLite backups under ignored `runtime/backups/`, verifies record ownership and password-hash format, and checks the encrypted Neon destination is empty. It does not upload records. Repeat with `--confirm` to import accounts, named projects and available practice-attempt history in a single verified transaction.

Existing IDs, password hashes, roles, project versions and ownership are preserved. Plaintext passwords are never read or printed. Active sessions, authentication-attempt counters and authored practice questions are not transferred. The local databases remain untouched. Browser drafts/chats are not server records and are not uploaded by this utility; a new website address has separate browser storage. Save important drafts to projects or use conversation export/import when moving between addresses.

The utility refuses to overwrite a nonempty cloud destination. A failed transaction rolls back all imported records. The command does not enable or charge a paid plan. If local DNS fails, it can resolve the public database hostname through Google's DNS-over-HTTPS endpoint for this connection only, retaining the TLS hostname and without modifying system network settings. PostgreSQL integration tests use a separate temporary database and do not contact the live Neon project.
