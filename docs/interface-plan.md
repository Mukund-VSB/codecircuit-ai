# LocalCodeAI — Interface Plan

## Shared layout
- Left sidebar: Home, Compiler, AI Writer, Reviewer, Practice, Settings.
- Main area: the selected tool.
- Consistent typography, spacing, buttons, and feedback.
- Keyboard-accessible controls and readable contrast.

## Homepage
- Title: LocalCodeAI
- Subtitle: Write, run, review, and practice code locally.
- Four tool cards, each with a description and Open button:
  1. Compiler — Run C, C++, Java, and Python.
  2. AI Writer — Turn English instructions into code.
  3. Reviewer — Find issues and understand program flow.
  4. Practice — Solve questions and check test results.
- Recent projects, with a helpful empty state.
- Readiness indicators for backend, Ollama, model, and Docker.
- Show unavailable services clearly with setup guidance.

## Compiler workspace
- Language selector and shared code editor.
- Standard input panel.
- Run and Stop buttons.
- Output and errors panel.
- Compilation status and execution time.

## Visual direction
- Clean dark interface with one blue accent color.
- Clear labels, restrained decoration, and generous spacing.
- Loading, empty, success, and error states.
## AI Writer workspace
- English prompt field and language selector.
- Generate and Cancel buttons.
- Generated code and explanation in separate panels.
- Open in Compiler and Send to Reviewer actions.
- Confirm before replacing an existing draft.
- Clear feedback if the local model is unavailable.

## Reviewer workspace
- Code editor, language selector, and optional intended behavior.
- Review button; execution requires a separate user action.
- Findings grouped by severity, with line references and evidence.
- Distinguish confirmed issues from AI suggestions.
- Program flow explanation and suggested fixes.
- Preview proposed changes before applying them.
- Mark results as outdated when the code changes.

## Practice workspace
- Curated question list with difficulty and topic filters.
- Problem statement, constraints, and examples.
- Code editor and language selector.
- Run Samples and Submit buttons.
- Verdict and number of tests passed.
- Hints and AI feedback on request.
- Hidden test inputs remain out of the interface.

## Settings
- Local model selection and connection status.
- Language runtime readiness.
- Execution limits.
- Clear history action with confirmation.