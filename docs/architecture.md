# CodeCircuit.AI 1.0 - Actual architecture

The React/TypeScript frontend uses lazy-loaded tool screens and a locally bundled Monaco editor. Vite's development server binds to 127.0.0.1:5173 and proxies /api to FastAPI on 127.0.0.1:8000. This is a local development/demo installation, not a deployed public service.

FastAPI validates requests and coordinates three independent resources:

- Ollama on 127.0.0.1:11434 for code generation, review and Personal AI. A shared lock prevents overlapping application AI requests. Chat selects installed local models; code tools retain qwen2.5-coder:7b.
- Restricted temporary Docker containers for Python/C/C++/Java. Execution and practice share a lock. Networking is disabled; CPU, memory, process, output and time limits apply. Native/Java compilation occurs inside the execution container. Containers are removed after execution.
- SQLite: runtime/projects.sqlite3 for named projects and optimistic update versions; runtime/practice.sqlite3 for immutable authored questions and private test definitions. Both are local and excluded from Git.

Browser storage, not SQLite, holds editor drafts, AI results, review snapshots, chat sessions, question-authoring drafts and preferences. Browser data is separate for each origin. Named project saves are explicit. Reviews and practice results describe snapshots; they are not re-executed on refresh. Chats are not synchronized between tabs or users.

PDF bytes are explicitly sent to the local backend for extraction in a short-lived subprocess with a deadline. Original files are not saved by the application. Previewed text reaches Ollama only after separate approval. Text-file reading happens in the browser. Browser speech recognition is separate from Ollama; on-device-only recognition is the default, with a distinct opt-in for browser-provider processing. Read-aloud uses voices reported as local.

No authentication, ownership enforcement, protected administrator role or public hosting exists in 1.0. Local question authoring is not an admin security boundary. Docker restrictions and PDF parser limits are useful defenses but are insufficient for hostile public submissions. Public multi-user operation requires a separate security and deployment design.
