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

AI can now use Google Gemini instead of local Ollama. Execution still uses Docker and needs a hosted execution adapter before deploying all tools on a small free web service. No cloud service has been created by these changes. No real database URL, API credentials or user data were sent to a cloud service during development.

Candidate providers:

- Render Free web service: https://render.com/docs/free — sleeps after inactivity, limited compute, no persistent local disk.
- Neon Free PostgreSQL: https://neon.com/pricing — no card required, storage/compute quotas.
- Gemini Developer API free tier: https://firebase.google.com/docs/ai-logic/pricing — supported models and quotas depend on account and availability; keep billing disabled.
- JDoodle Compiler API Free: https://www.jdoodle.com/docs/api/credits — currently 20 credits/day; a simple run costs one and every practice test consumes a run. The API plan is distinct from its web IDE plan. Check the actual account allowance and eligibility before integrating. Source and stdin would be sent to that provider, so the interface must disclose this change.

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
