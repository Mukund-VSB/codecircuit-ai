# LocalCodeAI — Version 1 Requirements

## Goal
A local coding workspace using free tools and a downloadable AI model.
No paid APIs or hosting required.

## Supported languages
C, C++, Java, Python.

## Tools
1. Compiler: edit code, provide input, run, stop, and view output/errors.
2. AI Writer: generate code from English and transfer it to the editor.
3. Reviewer: identify issues, suggest fixes, and explain program flow.
4. Practice: solve curated questions and receive test results and feedback.

## Shared features
Consistent navigation, shared editor, draft saving, and readiness indicators.

## Execution requirements
Isolated containers, disabled networking, resource limits,
execution timeouts, output limits, and cleanup after each run.

## AI requirements
Use local Ollama.
Separate AI suggestions from findings confirmed by tools or tests.
Never execute generated code automatically.

## Version 1 limits
Single-file programs and standard input/output.
No arbitrary package installation, GitHub integration, or breakpoint debugger.
Practice scores represent tests passed, not universal correctness.