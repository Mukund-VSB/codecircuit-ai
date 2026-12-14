# CodeCircuit.AI

**Write. Run. Review. Improve.**

Version **1.0.0 - local portfolio edition**. A single-user coding and AI workspace for Windows, built with React, TypeScript, Monaco, FastAPI, Docker, SQLite and Ollama. It uses a downloaded local model and requires no paid AI API or hosting.

This release is a local application, not a public multi-user service. [Demo guide](docs/DEMO.md) · [Architecture](docs/architecture.md) · [Release checks](docs/RELEASE.md) · [Version 1 scope](docs/requirements.md)

## Features

| Area | Implemented behavior |
| --- | --- |
| Compiler | Single-file Python, C, C++ and Java; stdin; compiler/runtime diagnostics; execution limits. |
| AI Writer | Local code generation and explanation; guarded transfer to Compiler. Generated code is never automatically executed. |
| Reviewer | Ruff checks for Python, AI review for all four languages, optional approved Docker execution, observed errors, and text/JSON reports. |
| Practice | Sample and hidden tests, actual execution-based verdicts and pass percentages. |
| Question Builder | Local authoring with sample/hidden tests and duplicate-publish protection. Not an authenticated admin console. |
| Personal AI | Local model selection, saved named conversations and drafts, export/restore, text/PDF attachments with preview and approval, text-only message input and optional local-voice read-aloud. |
| Projects | SQLite create/open/update, optimistic version conflicts, project JSON import/export. |
| Settings | Three themes, shared editor preferences, saved browser state and live service-readiness checks. |

## Setup (Windows 11, Command Prompt)

Install Git, Python 3.13, Node.js 24, Docker Desktop with WSL 2/Linux containers, and Ollama. Enable virtualization for Docker. Initial downloads need internet access; ordinary execution and local AI then use installed assets.

```bat
git clone https://github.com/Mukund-VSB/codecircuit-ai.git
cd codecircuit-ai
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
cd frontend
npm ci
cd ..
```

Start Ollama and Docker Desktop, then prepare assets:

```bat
ollama pull qwen2.5-coder:7b
docker pull python:3.13-slim
docker build -f runner/Dockerfile.native -t localcodeai-native:1 .
docker build -f runner/Dockerfile.java -t localcodeai-java:1 .
```

The internal image names remain `localcodeai-*`. Model speed depends on available memory; the development laptop has 24 GB RAM and a 6 GB RTX 4050. The Windows dependency file includes `pywin32`; other operating systems need dependency adjustments. No universal minimum hardware specification is claimed.

## Start and stop

Keep Ollama and Docker running. In terminal 1, from the repository root:

```bat
.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

In terminal 2:

```bat
cd frontend
npm run dev
```

Open **http://127.0.0.1:5173/**. API docs: **http://127.0.0.1:8000/docs**. Stop the two servers with **Ctrl+C**. Backend `--reload` is optional during development; omit it for a steady demo or live smoke check. The frontend dev server's API proxy is required by this setup; `npm run build` does not deploy or start the backend.

Use the same browser and address consistently: `localhost` and `127.0.0.1` have separate storage. If a service becomes unavailable, check Home or Settings readiness, confirm Docker/Ollama are running, and refresh the check. If a backend reload interrupted a request, let it finish restarting before retrying.

## Verification

From the repository root:

```bat
.venv\Scripts\python.exe -m unittest discover -s tests -v
.venv\Scripts\python.exe -m pip check
cd frontend
npm test
npm run lint
npm run build
npm audit
cd ..
```

With the backend, Docker and Ollama running, exercise the real installation:

```bat
.venv\Scripts\python.exe scripts/check_local.py
```

Add `--ai` for two real local AI requests. They may take several minutes; generated code is not executed by the checker. The checker does not create or change saved projects, questions, or conversations. Backend regression tests use temporary databases. The Monaco editor remains a large, separately loaded asset; its build chunk-size warning is expected and is not a build failure. Dependency audits describe advisories known at the time of the check, not a guarantee of security.

## Data and backups

| Data | Location |
| --- | --- |
| Named projects and optimistic versions | `runtime/projects.sqlite3` |
| Published custom questions and test cases | `runtime/practice.sqlite3` |
| Editor drafts, AI/review results, chats, preferences, authoring drafts | Browser storage for this origin |

`runtime/`, `.env*`, virtual environments, dependencies and generated builds are excluded from Git. A Git push does **not** back up user data. Export named projects and chats from the interface; copy local databases while the backend is stopped for a complete database backup. Keep browser drafts separately if important. Multiple tabs do not merge simultaneous chat edits.

Review reports describe the saved submission, not later editor changes. Full source and recorded input are optional; findings and diagnostics can still contain code or user data. Review before sharing.

## Limits and honest scope

- Single-file programs using standard libraries. Supply all stdin before running; Java uses `public class Main` without a package declaration. No interactive terminal, arbitrary package installs or breakpoint debugger.
- Execution: five seconds. C/C++/Java compilation: 15 seconds, with overall container deadlines. Memory: Python 256 MB; native/Java 512 MB, with additional JVM heap settings.
- Runners disable networking, use non-root users/read-only root filesystems, drop capabilities and limit CPU/process/output resources. These restrictions are not enough to accept hostile public submissions without further hardening.
- AI summaries, fixes, severity and line references can be wrong. Tool findings are kept separate. One run or a configured test score does not establish universal correctness.
- Text/source attachment: 16 KB and 2,500 characters. PDF: 1 MB, 20 pages, at most 2,500 extracted characters. No OCR, image understanding, Office-document parsing or web research. Selection, extraction and AI inclusion are separate user actions.
- Personal AI accepts text input and approved attachments. Voice dictation and microphone permissions have been removed. Optional read-aloud uses installed device voices.
- Up to 20 local chat sessions and 50 exchanges each, subject to browser quota. Chat context includes at most ten recent complete exchanges within the configured text budget. Cloud models are rejected by Personal AI.
- Local authored questions are immutable in this release, with 100-question and ten-test limits. Authors supply expected answers. Hidden values are omitted from solver responses but readable to someone with local database access.
- **No login, per-user ownership, protected administrator role, public hosting or claim of free unlimited cloud usage.**

## Version 2 (separate future work)

Authenticated users and ownership, admin-only practice publishing, question versioning, stronger public execution/upload isolation, rate limits, and deployment/provider choices with verified quotas. These do not block completion of the local portfolio release.

Maintained as one integrated repository by [Mukund-VSB](https://github.com/Mukund-VSB).

## Accounts work in progress

The current branch adds local sign-in and private saved projects. See [account setup and existing project migration](docs/ACCOUNTS.md). The `v1.0.0` tag remains the earlier local release. Public multi-user deployment is not ready yet.

Cloud adaptation is in progress; see [cloud storage and deployment settings](docs/CLOUD.md). Gemini cloud AI and no-key Wandbox hosted execution are connected. Backup-first cloud migration tooling is available; live deployment verification is still pending.
