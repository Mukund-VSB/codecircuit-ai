# CodeCircuit.AI 1.0.0 - Local portfolio release

Validation recorded on 13 December 2026. This release closes the local single-user scope; it does not include version 2 accounts or public deployment.

## Completed release checks

| Check | Result |
| --- | --- |
| Backend regression suite | 30 tests passed; temporary databases used for storage tests. |
| Frontend regression suite | 20 tests passed. |
| TypeScript/Vite production build | Passed; known separate Monaco chunk-size warning remains. |
| ESLint | Passed. |
| npm dependency audit after compatible fixes | Zero known vulnerabilities reported at check time. |
| Python dependency compatibility | pip check passed. This is not a Python security audit. |
| Live non-destructive installation check | 13 checks passed after the backend settled from auto-reload. |
| Live local AI generation and chat | Both returned non-empty structured responses. Generated code was not executed. |
| Final browser check after dependency updates | Version 1.0 shown; Monaco loads, navigation works, readiness reports all services ready, no captured browser errors in the final navigation check. |

The live installation check covers health/readiness, stdin and execution in Python/C/C++/Java, compiler/runtime error reporting, a five-second timeout, accepted and rejected practice solutions, PDF text extraction, and installed model discovery. The initial pass was interrupted by an automatic backend reload; the full 13 non-AI checks were rerun successfully. AI checks had passed in the earlier pass.

Earlier end-to-end browser verification covered project save/version conflicts, export/import, guarded code transfer, saved drafts, run-and-review traceback evidence, report downloads, question publishing and real grading, text/PDF preview approval, model labels, named chat switching, and chat backup restoration. Automated speech tests use a fake engine and never activate the microphone. Read-aloud start/stop controls were exercised in the browser; actual audio output and real microphone transcription need device-level user confirmation.

## Fixed while closing the release

- Updated the DOMPurify override to 3.5.1, then applied compatible npm audit fixes without a forced breaking Monaco upgrade.
- Aligned frontend, API and visible version labels with 1.0.0.
- Replaced outdated documents that incorrectly described SQLite storage of reviews/submissions, four-tool-only navigation, and unimplemented controls.
- Added a repeatable, non-destructive local installation checker and an interview demo guide.

## Known non-blocking limits

- Voice support/language packs depend on browser and device; no claim of universal offline dictation.
- Monaco's separately loaded editor remains a large asset.
- Runtime databases and browser data need separate backups; they are not in GitHub.
- No fresh-machine clone/install was performed as part of this check. Setup commands and lockfiles are supplied for reproduction.
- This release is not a public security certification. Dependency audits are point-in-time reports, AI answers can be wrong, and one successful program run is not proof of correctness.

## Your remaining checks

1. Open the app and try text chat and approved attachments. No microphone setup is required.
2. Optional: record a short demonstration using [DEMO.md](DEMO.md), then add your repository link to your profile or resume. Review any recordings/reports for private data before sharing.

No more feature development is required for the local portfolio scope. Version 2 is a separate future project phase: user accounts/ownership, protected admin practice publishing, hardened public workers/uploads, and a hosting plan with verified limits.

## Text-input change after 1.0.0

Voice dictation and microphone permissions were removed at the user's request. Personal AI input is now text-only, with approved attachments still available. Optional reply read-aloud remains. No microphone setup or testing is required. Five dictation-only regression tests were removed with the deleted feature; the remaining frontend tests cover the retained functionality.
