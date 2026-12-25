# AGENTS.md

Guidance for Claude Code (and other AI agents) working in this repository.

## What this project is

`ai-web-client` is a **local-first, single-page Vue 3 chat client** for AI providers
(Google Gemini as the primary, plus any OpenAI-compatible endpoint). It has no
backend of its own — it talks directly to provider APIs and a few optional helper
services (cookie/metrics proxy, MCP proxy, YouTube subtitles, Google Cloud Storage,
Google Drive). State persists locally in IndexedDB/localStorage with optional Drive
sync.

## Read the docs first

Architecture is documented under [`docs/`](./docs/). Start with
[`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md), then dive into the area you're
touching:

- [FEATURES.md](./docs/FEATURES.md) — feature → implementation map (which files
  implement each feature, across all layers). Fastest way to locate code.
- [GLOSSARY.md](./docs/GLOSSARY.md) — domain terms (Notes session, branch,
  calibration, ghost session, MCP, banana model, …).
- [STATE.md](./docs/STATE.md) — the 8 Pinia stores and how they interconnect.
- [API.md](./docs/API.md) — Gemini/OpenAI/GCS transport + the token-accounting system.
- [COMPOSABLES.md](./docs/COMPOSABLES.md) — reusable reactive logic.
- [COMPONENTS.md](./docs/COMPONENTS.md) — component tree, views, routing.
- [DATA-MODEL.md](./docs/DATA-MODEL.md) — types + IndexedDB/Drive/GCS persistence + utils.
- [CONFIGURATION.md](./docs/CONFIGURATION.md) — env vars, build, Docker, CI/CD.

There are also **per-directory `AGENTS.md` files** (each with a thin `CLAUDE.md` alias
that imports it, for Claude Code) carrying layer-specific gotchas, loaded automatically
when you work in that subtree: `src/stores/`, `src/composables/`, `src/api/`,
`src/components/`, `src/utils/`.

## Commands

```sh
npm install
npm run dev       # Vite dev server on http://localhost:9000
npm run build     # production build → dist/
npm run preview   # serve the build
```

There is currently **no test suite, linter, or formatter** configured. Verify changes
by running the app (`/run` or `npm run dev`) and exercising the affected flow.

## Releases

A release is a version in `package.json`, a section `## X.Y.Z — date` in `CHANGELOG.md` and a
git tag `vX.Y.Z`. `.github/workflows/release.yml` turns that section into the description of
the GitHub release; editing the changelog later updates it.

## Tech stack

Vue 3 (`<script setup>`, Composition API) · TypeScript (strict) · Vite 7 · Pinia 3 ·
Vue Router 5 · `@google/genai` · `openai` · markdown-it + KaTeX + highlight.js ·
Chart.js · `@tanstack/vue-virtual` · xlsx/jszip · pdf-lib.

## Conventions & gotchas

- **`@` alias → `src/`.** Prefer `@/utils/db` over deep relative paths.
- **Layering is one-directional:** views → components → composables → stores → api →
  utils/types. Don't make a lower layer import an upper one.
- **The `chat` store is a façade** — real generation/token/message logic lives in
  `composables/chat/{useChatGenerator,useTokenCounter,useMessageManager}`. Put new
  chat logic in a composable, not the store body.
- **`sessions` store uses `shallowRef` + `triggerRef`** for `sessions` and
  `currentMessages`. They are updated by re-assignment (spread). In-place nested
  mutation will **not** trigger reactivity.
- **Persistence is debounced:** session save ~1 s, cloud sync ~2 s, drafts ~500 ms; a
  `beforeunload` handler force-saves. Don't add synchronous per-keystroke writes.
- **Token counting must never throw** into the UI — `countTokens` returns 0 on error;
  keep that graceful-degradation property.
- **No extra network for token estimates while typing.** Respect the local-estimate +
  retroactive-calibration design (see [API.md](./docs/API.md#token-accounting)).
- **Custom providers** are addressed as `providerId::modelName`. **MCP** config is
  passed to the proxy as Base64-encoded JSON in `x-mcp-*` headers.
- **First screen vs. the rest:** libraries and screens the first screen does not need
  (Markdown renderer, provider SDKs, xlsx/jszip/pdf-lib, modals, stats) are loaded with a
  dynamic `import()` and fetched while idle by `utils/preload.ts`. Don't import them
  statically, and wrap a new modal in `lazyOverlay()` (its open-watchers must be `immediate`).
- **Not a PWA:** `main.ts` unregisters service workers on load; several fetches use
  `_t=${Date.now()}` cache-busters. Don't reintroduce a service worker without good
  reason.
- **Vue proxies are stripped before IndexedDB writes** (`JSON.parse(JSON.stringify)`).

## Language

- **Existing inline comments are mostly Russian.** New documentation, docstrings, and
  comments should be written in **English** (per the maintainer's request), even
  alongside the older Russian comments. Don't translate existing comments unless asked.

## Git / workflow

- Default branch is `master`; active development happens on `development`.
- Conventional-commit style is used (`feat:`, `fix(scope):`, …).
- Don't commit or push unless asked.
