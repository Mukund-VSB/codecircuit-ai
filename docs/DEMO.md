# CodeCircuit.AI - Five-minute portfolio demonstration

Prepare before the interview: start Docker, Ollama and the two application servers; open 127.0.0.1:5173 and confirm readiness. Use a demo browser profile and sample files with no private data. Keep the locally generated model warm if possible; AI latency varies. Do not wait until the interview to download models or images.

## Suggested flow

1. **Home (30 seconds):** explain the single integrated workspace and show service readiness. State that this is the local single-user release.
2. **Compiler (45 seconds):** run Python `a=int(input()); b=int(input()); print(a+b)` with inputs 7 and 5 on separate lines. Output is 12. Show the four language options and named project saving. Explain that project updates use an expected version to prevent stale overwrites.
3. **AI Writer (45 seconds):** request a short sum program. Explain that generated code is a draft, then transfer it to Compiler only after confirming. Do not imply AI-generated code is guaranteed correct.
4. **Reviewer (60 seconds):** use `print(missing_name)`. Source-only analysis shows Ruff F821. Approved Run and review additionally shows the real NameError. Distinguish deterministic observations from AI suggestions; show report download. AI may take longer than this segment, so a clearly labeled previous saved review is acceptable.
5. **Practice (45 seconds):** Sum Two Integers with a correct solution passes 5/5 tests. `print(12)` passes only the matching sample (1/5). Explain that hidden-test values are not returned in solver responses. Question Builder authors local exercises; admin access is future work.
6. **Personal AI (45 seconds):** show a saved conversation, its model label, and export/restore. Use the provided harmless text/PDF fixture to show preview and approval. Show the voice controls; do not claim microphone testing if you have not tried it on your device.
7. **Settings and close (30 seconds):** switch theme, point out shared editor settings, then state version 2 boundaries: accounts, protected admin workflows and public deployment.

Do not demonstrate every feature in one sitting. Prefer a coherent code -> run -> review -> practice story over rapidly clicking every page.

## Explanation to prepare

- React/TypeScript renders the tools; FastAPI validates and coordinates work.
- Docker runs code with resource limits and disabled networking. This is defense in depth, not a public-hosting security guarantee.
- Ollama serves local models. Personal AI chooses installed local text models; code tools use the coding model.
- SQLite stores named projects and authored questions. Drafts, chat history and selected results are browser-local.
- Tests cover stale updates, private-test separation, execution evidence, upload bounds, model routing and voice lifecycle. Actual speech capture is browser/device-dependent.

## Common interview questions

- Why are tool findings separate from AI suggestions? Tools and observed execution provide different evidence from probabilistic model interpretation.
- How do you prevent lost project updates? The client submits its expected version; a stale version gets a conflict instead of overwriting newer code.
- Does 100% mean correct for every input? No: it means all configured tests passed.
- Why keep code execution out of the main backend process? Isolation and enforceable resource boundaries; the backend orchestrates containers.
- Where is user data saved? Explain the two SQLite databases versus browser storage and why Git is not their backup.
- Is Question Builder admin-only? No. It is explicitly local authoring until authentication and authorization are implemented.
- What is next? Multi-user identity/ownership, admin authorization, hardened workers and deployment decisions, separately from this completed local version.

## Profile wording

Built CodeCircuit.AI, a local coding workspace using React, TypeScript, FastAPI, Docker, SQLite and Ollama, integrating four-language execution, AI-assisted review, hidden-test practice evaluation, and persistent AI chat.

Use this only if you can explain and demonstrate the components. Do not claim production deployment, autonomous debugging or multi-user security in the current version.
