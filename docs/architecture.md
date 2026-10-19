# LocalCodeAI — Architecture

## Frontend
React and TypeScript with a shared code editor.
Displays the four tools, settings, progress, and results.
Sends requests to the backend.

## Backend
Python and FastAPI.
Validates requests and coordinates execution, analysis, AI, and storage.
Returns consistent results and readable errors.

## Local AI
Ollama running qwen2.5-coder:7b.
Handles code generation, review suggestions, and explanations.
Accessed through the backend.
Cannot directly execute commands or modify project files.

## Code runner
A separate worker coordinated by the backend.
Runs submitted programs in temporary restricted Docker containers.
Supports Python, C, C++, and Java.
Enforces time, memory, CPU, process, and output limits.
Disables container networking and cleans up after each job.
Submitted programs cannot access Docker controls or personal folders.

## Storage
SQLite stores projects, code versions, reviews, and submissions.
Every result references the code version that produced it.
Generated databases and temporary files stay outside Git.

## Request flow
Frontend → Backend → Runner / Analysis tools / Ollama
Results → Storage → Frontend

## Initial deployment
Personal use on one Windows laptop.
Application services listen on localhost.
No paid hosting or cloud AI.