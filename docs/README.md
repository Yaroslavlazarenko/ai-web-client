# Documentation Index

Architecture and developer documentation for `ai-web-client`.

| Document | What's inside |
|----------|---------------|
| [ARCHITECTURE.md](./ARCHITECTURE.md) | High-level overview: tech stack, layers, bootstrap, the send-a-message data flow, directory layout, conventions. **Start here.** |
| [FEATURES.md](./FEATURES.md) | **Feature → implementation map**: every user-facing feature and the exact files (across all layers) that implement it. The bridge from "what it does" to "where it lives". |
| [GLOSSARY.md](./GLOSSARY.md) | Domain terms & jargon (Notes session, branch, calibration, banana model, ghost session, MCP, …), each pointing at the relevant code. |
| [STATE.md](./STATE.md) | The 8 Pinia stores — responsibilities, state, actions, persistence, cross-store dependency graph. |
| [API.md](./API.md) | Provider transport (Gemini / OpenAI / GCS) and the full token estimation + retroactive calibration system. |
| [COMPOSABLES.md](./COMPOSABLES.md) | Reusable reactive logic, grouped into `chat/`, `input/`, and top-level utilities. |
| [COMPONENTS.md](./COMPONENTS.md) | App shell, views, component tree, UI primitives, responsive design. |
| [DATA-MODEL.md](./DATA-MODEL.md) | Domain model (types), IndexedDB / Drive / GCS persistence, and the `utils/` helpers. |
| [CONFIGURATION.md](./CONFIGURATION.md) | Env vars, Vite/TS config, Docker, CI/CD pipeline. |

> Every source file under `src/` also carries an in-code header docstring; the docs
> above are the map, the docstrings are the detail.

See also:

- [`../CLAUDE.md`](../CLAUDE.md) — conventions & gotchas for AI agents / new contributors.
- [`../TOKEN_ESTIMATION_FLOW.md`](../TOKEN_ESTIMATION_FLOW.md) — token algorithm narrative (Russian).
