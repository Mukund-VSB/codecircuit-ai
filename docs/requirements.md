# CodeCircuit.AI 1.0 - Local portfolio scope

Version 1 is feature-frozen as a single-user local Windows application. It requires no paid AI API or hosting. Existing hardware, storage, electricity and initial internet downloads are still required.

Delivered:

- Single-file Python/C/C++/Java editing, stdin, compilation/execution and diagnostics.
- Local AI code generation, explanations and guarded transfer to Compiler.
- Source review with Ruff Python checks, optional approved execution evidence, AI explanation and downloadable reports.
- Curated and locally authored practice questions, sample/hidden test grading and per-test verdicts.
- Personal AI with local model selection, named conversations, export/restore, text/PDF previews and text-only input and optional read-aloud.
- Named SQLite projects with optimistic update protection, project JSON import/export, browser drafts, three themes and service-readiness checks.

Boundaries:

- No arbitrary package installation, multi-file project execution or breakpoint debugging.
- A run or configured test score does not prove universal correctness. AI suggestions may be wrong.
- Read-aloud availability depends on installed browser/device voices. There is no microphone input.
- PDF extraction supports text, not OCR/image understanding; input and extracted-text limits apply.
- No accounts, per-user authorization, protected admin console or public deployment.

Version 2 is separate: authenticated multi-user ownership, admin-only practice publishing, stronger isolation/rate limits, and hosting/provider decisions with verified quotas. These are not required to call the local portfolio version complete.
