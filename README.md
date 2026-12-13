# CodeCircuit.AI

**Write. Run. Review. Improve.**

A local AI coding workspace that brings a four-language compiler, code generation, source review, and coding practice into one application. Built with React, TypeScript, FastAPI, Docker, SQLite, and Ollama.

> Work in progress. The current application runs locally for personal use. It does not yet provide user accounts or public multi-user hosting.

## Features

| Tool | Current capabilities |
| --- | --- |
| Compiler | Edit and execute single-file Python, C, C++, and Java programs; supply standard input; inspect output, compiler messages, and execution errors. |
| AI Writer | Generate code and explanations using a local model; transfer generated code to the compiler after confirmation. |
| Reviewer | Explain program flow and suggest improvements; display Ruff findings separately from AI suggestions. Ruff checks currently support Python only. |
| Coding Practice | Solve curated questions; run samples or submit against the complete configured test set; receive per-test verdicts and pass percentages. |
| Project storage | Create, open, and update named projects in SQLite; reject updates from stale project versions. |
| Export and import | Download saved projects as JSON; preview imports and create separate project copies without executing code. |
| Settings and themes | Midnight, Forest, and Daylight themes; saved font size, tab width, line wrapping, minimap, line numbers, and editor color preferences. |
| Persistence and readiness | Restore browser drafts and selected results; check backend, Ollama, model, and Docker availability. |

## Architecture

```text
React + TypeScript + Monaco Editor
               |
        Vite /api proxy
               |
          FastAPI backend
          /     |      \
     Ollama   SQLite   Docker runners
       |                 |
 Local coding model   Python / GCC / G++ / Java
```

Submitted programs run in temporary Docker containers. The backend coordinates execution, local AI requests, static analysis, practice evaluation, and project storage.

## Requirements

The documented setup targets **Windows 11 with Command Prompt**, Python 3.13, and Node.js 24.

Install:

- Git
- Python 3.13 with pip
- Node.js 24 with npm
- Docker Desktop configured for Linux containers through WSL 2
- Ollama

Local model speed depends on available RAM and GPU memory. The development machine used 24 GB RAM and an NVIDIA RTX 4050 Laptop GPU with 6 GB dedicated memory; the model used both CPU and GPU memory.

Internet access is needed for the initial dependency, image, and model downloads. Core execution and AI features run locally once their required assets are installed. No paid AI API is required for this configuration; existing hardware, storage, electricity, and internet are still needed.

## Installation

### 1. Clone the repository

```bat
git clone https://github.com/Mukund-VSB/codecircuit-ai.git
cd codecircuit-ai
```

Run the following setup commands from this repository root unless instructed otherwise.

### 2. Install backend dependencies

```bat
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
```

The dependency file was captured on Windows and includes Windows-specific packages. Other operating systems may require dependency adjustments.

### 3. Prepare the local AI model

Start Ollama, then download the configured model:

```bat
ollama pull qwen2.5-coder:7b
```

The backend expects Ollama at `http://127.0.0.1:11434`. Model configuration currently lives in `backend/ai_service.py`.

For local-only operation, add the user environment variable `OLLAMA_NO_CLOUD` with value `1`, then restart Ollama. Optionally set `OLLAMA_MODELS` to a storage folder of your choice before downloading models.

### 4. Prepare execution images

Start Docker Desktop and wait until its engine is running. From the repository root:

```bat
docker pull python:3.13-slim
docker build -f runner/Dockerfile.native -t localcodeai-native:1 .
docker build -f runner/Dockerfile.java -t localcodeai-java:1 .
```

The `localcodeai-*` image names are retained internal identifiers required by the current runners.

### 5. Install frontend dependencies

```bat
cd frontend
npm ci
cd ..
```

## Run the application

Keep Docker Desktop and Ollama running.

**Terminal 1 - backend**, from the repository root:

```bat
.venv\Scripts\python.exe -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

**Terminal 2 - frontend**, from the repository root:

```bat
cd frontend
npm run dev
```

Open **http://127.0.0.1:5173**.

- API documentation: http://127.0.0.1:8000/docs
- Backend health: http://127.0.0.1:8000/api/health
- Service readiness: http://127.0.0.1:8000/api/readiness

Use the same browser and address consistently to access browser-saved drafts. `localhost` and `127.0.0.1` have separate browser storage.

Stop each server with **Ctrl+C** in its terminal.

## Example workflow

1. In AI Writer, select Python and ask: `Read two integers on separate lines and print their sum.`
2. Generate code and choose **Open in Compiler**.
3. Confirm replacing the target draft.
4. Enter `7` and `5` on separate lines in Standard input.
5. Run the program and verify the output is `12`.
6. Give the project a name and choose **Save as New Project**.
7. Reopen it from Home, update it, or export a JSON copy.

Code generation, review, importing, and saving do not automatically execute submitted code.

## Validation

Build the frontend:

```bat
cd frontend
npm run build
```

The current build may report a chunk-size warning because Monaco remains a substantial dependency. This warning does not indicate a failed build.

Manual checks performed during development include:

- Successful execution for all four languages.
- Python and Java standard-input handling.
- C compiler-error reporting and Python infinite-loop timeout.
- AI generation, compiler transfer, and transfer cancellation.
- Python Ruff findings and AI review presentation.
- Correct and incorrect practice submissions with expected scores.
- Browser persistence across page refreshes.
- Project creation, loading, updates, and stale-version rejection.
- Project export and import with a new project identity.

These are manual validation results. Automated project-storage regression checks additionally cover content preservation, version conflicts, distinct project identities, missing projects, input validation, and SQL-like project names. Tests use a temporary database and do not modify saved user projects.

Run them from the repository root:

```bat
.venv\Scripts\python.exe -m unittest discover -s tests -v
```

The frontend loads tool screens and Monaco on demand, keeping editor assets out of the initial homepage bundle.

## Execution constraints and limitations

- Single-file programs only; standard input must be supplied before running.
- Java programs must use `public class Main` without a package declaration.
- Runtime limit: 5 seconds. Native and Java compilation limit: 15 seconds, with separate overall container deadlines.
- Container memory: 256 MB for Python and 512 MB for C/C++ and Java. Java additionally has JVM heap limits.
- Runners disable container networking, use non-root users and read-only root filesystems, drop Linux capabilities, and restrict CPU, process counts, and output files.
- Container isolation is not a complete security boundary. The current runners and shared supervisor environment require further hardening before accepting hostile public submissions.
- AI findings, severity estimates, generated code, and line references can be inaccurate. Review does not prove correctness.
- Practice scores describe the configured tests only. Hidden tests stay out of normal responses but remain readable in local backend source files.
- Practice currently runs each test in a new container and recompiles compiled languages for each test, which can be slow.
- Named projects are shared within the local backend; authentication and per-user authorization are not implemented.
- Settings supports saved appearance and editor preferences. Runtime limits and model selection remain read-only and are configured in backend source.
- Vite's API proxy is configured for the development server. A production deployment needs its own routing and serving configuration; `npm run build` alone does not deploy the backend.

## Project files and backups

```text
backend/       API, local AI, analysis, practice, and project services
frontend/      React interface and browser persistence
runner/        Docker orchestration, supervisors, and image definitions
docs/          Requirements, interface plan, and architecture notes
requirements.txt
```

Named projects live in `runtime/projects.sqlite3`, which is created automatically and excluded from Git. Browser drafts and generated results live in browser storage and are not uploaded to GitHub.

Use project JSON exports to back up individual saved projects. Export includes the latest database version, not unsaved browser edits. Clearing browser data removes browser drafts; deleting the database removes named projects. A Git push does not back up either store.

Do not commit API keys, `.env` files, virtual environments, dependency folders, or private project databases.

## Personal AI

Personal AI supports general conversation using the installed local model, with browser-saved messages and drafts, JSON export, and follow-up context. The latest complete exchanges are sent within a 12,000-character budget (up to ten prior exchanges). Conversations hold up to 50 exchanges. Replies are shown as plain text; model text cannot render HTML.

Personal AI defaults to the coding model, with a saved selector for other installed local text-generation models. Coding models may be weaker for general conversation. Optional text attachments support one UTF-8 text/source file up to 16 KB and 2,500 characters, with a preview and per-file approval before sending to local Ollama. Sent file contents become part of browser chat history and exports. Unsent attachments are kept in memory and must be reselected after refresh. PDF text extraction supports up to 1 MB and 20 pages. Office, image, and archive parsing are not supported. Browser dictation and device-voice read-aloud are available where supported. No browsing or external AI provider is connected yet. Stop waiting cancels the browser request; the local generation may still finish. This remains a local single-user application.

## Planned extensions

These are planned, not current capabilities:

- Extend Personal AI with additional document formats and dedicated offline speech models.
- Optional external AI-provider integration, subject to provider capabilities and usage limits.
- User accounts and project ownership.
- Admin-created practice tests and user attempts.
- Evaluation of public hosting options and stronger execution isolation. Free unlimited hosting or AI usage is not guaranteed.

The project is maintained as **one integrated repository**.

## Author

[Mukund-VSB](https://github.com/Mukund-VSB)

Attachment validation checks (Node 24 or later):

```bat
cd frontend
node --experimental-strip-types --test tests/chatAttachments.test.mjs
```

## Voice controls

Personal AI offers explicit-start dictation into the editable message draft. It never sends messages or executes commands automatically. Microphone consent is required each time the voice panel opens; browser microphone permission is also required. Recording stops after one utterance or 30 seconds, on Stop dictation, or when leaving Personal AI. Dictation appends up to the 3,000-character draft limit.

On-device-only recognition is the default. Browsers or language packs that do not support it show a useful error. A separate unchecked opt-in allows the browser's recognition service, which may send audio to the browser provider. This does not use Ollama for speech recognition. No recording files are stored by this application. Browser-service processing is subject to the browser provider's policies.

Read latest reply uses only speech-synthesis voices reported as local to the device. Playback starts only on a button click and stops when leaving the chat. Voice availability and language coverage depend on the browser and operating system. Voice controls are unsupported in some embedded browsers; text chat remains available.

Reference: [MDN SpeechRecognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition).

Voice lifecycle tests use a fake recognition engine without activating a microphone:

```bat
cd frontend
node --experimental-strip-types --test tests/voiceSession.test.mjs tests/chatAttachments.test.mjs
```

## PDF attachments

Selecting a PDF does not immediately upload it. Click **Extract PDF text locally** to send it to the local backend. The parser runs in a separate process with an eight-second deadline and one extraction at a time; original bytes are not written to an application file. Maximum input is 1 MB and 20 pages. Decoded stream limits reduce resource usage but do not make the parser suitable for hostile public uploads.

The preview must fit 2,500 characters, including page labels; longer documents are rejected without silent truncation. Pages without readable text are counted. Images, charts, layout, and scanned pages without text are not interpreted. OCR and passwords are not supported. Review the preview and separately approve inclusion in local Ollama chat. Approved text is stored in browser conversation history and exports; unsubmitted previews are held only in memory.

This is local-only functionality. Further upload hardening is required before a public multi-user deployment. Text extraction limitations are described in the [pypdf documentation](https://pypdf.readthedocs.io/en/stable/user/extract-text.html).

## Choosing a Personal AI model

Personal AI lists installed local Ollama models and remembers your selection in browser storage. Refresh models after installing or removing a model through Ollama. Missing saved models remain visible as unavailable; the application does not silently choose another model. New replies record which model generated them; older replies without metadata remain readable.

The backend checks installation and chat capabilities before generation and rejects remote/cloud models. This screen never downloads a model, changes the coding tools' model, or accepts a custom provider URL. If you switch models mid-conversation, the recent conversation context is still shared with the newly selected local model. Availability does not guarantee your laptop has enough memory to run every installed model.

API references: [Ollama local models](https://github.com/ollama/ollama/blob/main/docs/api.md#list-local-models) and [model metadata](https://github.com/ollama/ollama/blob/main/api/types.go).

## Saved conversations

Personal AI keeps up to 20 named conversations, each with its own messages and unsent draft. New conversation preserves the previous chat; the selector restores another chat's history and draft. Rename chats for easier navigation. A first message supplies a default title. Explicit Delete current conversation asks for confirmation; export important conversations first. Single-chat exports include the title, messages, and draft.

Earlier single-chat history and draft are migrated into Earlier conversation on first use; original storage keys are retained. Existing model metadata is preserved. Conversations stay in this browser, not in the project database or GitHub. Browser quota errors are shown without erasing the in-memory copy. Multiple browser tabs do not merge simultaneous chat edits; use one tab for chat editing until server-backed accounts are added.

Session migration and isolation checks:

```bat
cd frontend
node --experimental-strip-types --test tests/chatSessions.test.mjs tests/chatAttachments.test.mjs tests/voiceSession.test.mjs
```

## Restoring chat backups

Use Restore a conversation in Personal AI to select a JSON conversation export (maximum 1 MB). Inspect its title, exchange count, messages, and unsent draft, then choose Import as new conversation. Restores receive a fresh session ID and never replace an existing chat. Earlier exports without a format version or title remain supported. Invalid roles, incomplete exchanges, oversized fields, unknown versions, and project exports are rejected.

Importing reads and saves content only in this browser. It does not send anything to an AI model, speak content, or execute code. Sending a later follow-up includes recent imported history within the normal context budget. Review unfamiliar backups before continuing. Imports count toward the 20-chat limit and remain subject to browser storage quotas.

```bat
cd frontend
node --experimental-strip-types --test tests/chatBackup.test.mjs tests/chatSessions.test.mjs tests/chatAttachments.test.mjs tests/voiceSession.test.mjs
```

## Run and review

Reviewer keeps source-only Review code as its default. To collect execution evidence, enter all standard input, check the run permission, and click Run and review. The same restricted Python/C/C++/Java runners and limits used by Compiler perform one run. Compilation errors, runtime output, errors, exit codes, and timeout/output limits are displayed separately from AI suggestions. The AI receives bounded diagnostic excerpts and the supplied input to explain observed failures.

One successful run does not prove correctness. Compile failures do not count as program execution. If Docker is unavailable, source checks and AI analysis may still finish with a limitation; if AI fails, completed execution evidence is retained. This does not implement breakpoint debugging or automatic code fixing. Changing code, intended behavior, language, or execution input marks stored results as outdated.

## Downloadable review reports

After a completed review, download a readable text report or structured JSON. Reports include the reviewed language, intended behavior, AI summary and suggestions, automated findings, execution observations, checks, and limitations. They describe the saved submission and explicitly flag when it differs from current editor contents.

Full reviewed source and recorded standard input are excluded unless the inclusion checkbox is selected. Findings and diagnostics can still contain snippets or user data, so inspect reports before sharing. Downloads stay local; they do not publish anything. New reviews record completion time separately from export time. Earlier stored reviews keep completion time unknown rather than inventing a date.

```bat
cd frontend
node --experimental-strip-types --test tests/reviewReport.test.mjs
```

## Local practice-question builder

Open Question Builder to author a problem, constraints, supported languages, 1-3 sample tests, and 1-7 hidden tests. Preview the question and publish it to the local Practice library. New questions appear alongside built-ins; Practice refreshes its list after publication. Publishing never runs solution code or verifies the expected answers. Authors must check test accuracy themselves.

Authoring drafts, including hidden tests, stay in browser storage. Published questions and tests live in `runtime/practice.sqlite3`, excluded from Git. Solver question responses include samples only; grading outcomes do not return hidden inputs or expected answers. Hidden tests remain accessible to anyone with local database access.

This is **local authoring, not an authenticated admin console**. Anyone able to reach this local backend can publish; keep it bound to loopback. Admin authorization, question editing/versioning, and public hosting are later work. Published questions are immutable in this version. Limits: 100 custom questions, 10 tests per question, and 50,000 serialized characters per question. Repeating the same publish request is idempotent; changed contents under the same request ID are rejected rather than overwritten.

Back up `runtime/practice.sqlite3` separately from GitHub. A Git push does not contain authored questions or browser drafts.
