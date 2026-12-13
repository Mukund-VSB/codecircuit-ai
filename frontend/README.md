# CodeCircuit.AI frontend

React + TypeScript + Vite, with a locally bundled Monaco editor. Follow the repository-root README for the complete backend, Docker and Ollama setup.

```bat
npm ci
npm run dev
npm test
npm run lint
npm run build
npm audit
```

Node.js 24 is the documented runtime. The dev server binds to 127.0.0.1:5173 and proxies /api to 127.0.0.1:8000. Building produces frontend assets only; it does not deploy the backend. Monaco is loaded separately on demand and still triggers a chunk-size warning.

Browser drafts/chats are origin-specific and are not included in Git. Do not expose this development server as a public multi-user service.
