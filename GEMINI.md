# Gemini Context: AI Web Client

`ai-web-client` is a **local-first, single-page Vue 3 chat client** for AI providers —
primarily Google **Gemini** (via `@google/genai`), plus any **OpenAI-compatible**
endpoint. It has no backend of its own: it talks directly to provider APIs and a few
optional helper services (cookie/metrics proxy, MCP proxy, YouTube subtitles, Google
Cloud Storage, Google Drive). State persists locally in IndexedDB/localStorage with
optional Drive sync.

> This file mirrors [`CLAUDE.md`](./CLAUDE.md); the conventions below are shared. The
> authoritative architecture docs are under [`docs/`](./docs/).

## Read the docs first

- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — overview, layers, data flow. **Start here.**
- [`docs/FEATURES.md`](./docs/FEATURES.md) — feature → implementation map (locate code fast).
- [`docs/GLOSSARY.md`](./docs/GLOSSARY.md) — domain terms.
- [`docs/STATE.md`](./docs/STATE.md) · [`docs/API.md`](./docs/API.md) ·
  [`docs/COMPOSABLES.md`](./docs/COMPOSABLES.md) · [`docs/COMPONENTS.md`](./docs/COMPONENTS.md) ·
  [`docs/DATA-MODEL.md`](./docs/DATA-MODEL.md) · [`docs/CONFIGURATION.md`](./docs/CONFIGURATION.md)

Every source file under `src/` carries an in-code header docstring, and several
directories have their own `GEMINI.md` / `CLAUDE.md` with layer-specific gotchas
(`src/stores`, `src/composables`, `src/api`, `src/components`, `src/utils`).

## Tech stack

Vue 3 (`<script setup>`, Composition API) · TypeScript (strict) · Vite 7 · Pinia 3 ·
Vue Router 5 · `@google/genai` · `openai` · markdown-it + KaTeX + highlight.js ·
Chart.js · `@tanstack/vue-virtual` · xlsx/jszip · pdf-lib · `lucide-vue-next`.

## Codebase structure (`src/`)

- **`api/`** — provider transport: `gemini.ts`, `openai.ts`, `gcs.ts` (the only layer
  that talks to external services).
- **`stores/`** — 8 Pinia stores: `auth`, `config`, `chat`, `sessions`, `stats`,
  `mcp`, `search`, `ui`.
- **`composables/`** — reusable logic: `chat/` (generation, tokens, scroll, …),
  `input/` (attachments, audio, drafts), and top-level utilities.
- **`components/`** — `chat/`, `layout/`, `modals/`, `settings/`, `shared/`, `ui/`.
- **`utils/`** — `db`, `drive`, `gcsUtils`, `markdown`, `modelUtils`, `pricing`, …
- **`views/`** — routed pages (`ChatView`, `StatsView`, `MetricsView`, `CookiesView`).
- **`types/`** — the domain model (`chat.ts`).

## Commands

```bash
npm install
npm run dev       # Vite dev server on http://localhost:9000
npm run build     # production build → dist/
npm run preview   # serve the build
```

There is **no test suite, linter, or formatter** configured. Verify changes by running
the app and exercising the affected flow.

## Conventions & gotchas (shared with CLAUDE.md)

@./CLAUDE.md
