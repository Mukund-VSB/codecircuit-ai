# CodeCircuit.AI 1.0 - Implemented interface

The application has Home, Compiler, AI Writer, Reviewer, Practice, Personal AI, Question Builder and Settings navigation. Home provides tool cards, local project management and service readiness.

Compiler provides language selection, a shared editor, stdin, Run, diagnostics and explicit project save/update. There is no interactive terminal or breakpoint debugger. Execution ends on its resource/time limits.

Reviewer provides source-only Review code by default and a separately approved Run and review action. Observed diagnostics and tool findings are displayed separately from AI suggestions. Report exports use the saved submission, not later edits.

Practice loads curated and custom questions. Sample tests are visible; hidden test values are excluded from solver responses. Question Builder is local authoring, not a protected administrator UI.

Personal AI includes saved model choice, named conversations, draft persistence, export/restore, explicit file preview/approval and optional reply read-aloud. Message input is text-only; microphone access is not requested. File content is not sent automatically. Chat model replies are untrusted plain text.

Settings provides Midnight, Forest and Daylight themes plus shared editor preferences. Runtime configuration is read-only. Draft storage is distinct from named database projects and Git backups.
