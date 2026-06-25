# Architecture Overview

`ai-web-client` is a **local-first, single-page web application** that acts as a rich
front-end for multiple AI chat providers (primarily Google Gemini, plus any
OpenAI-compatible endpoint). It runs entirely in the browser: there is no
application server of its own — it talks directly to provider APIs and to a small
set of optional helper backends (a cookie/metrics proxy, an MCP proxy, a YouTube
subtitle service, and Google Cloud Storage / Google Drive).

This document is the map. Each subsystem has its own deep-dive doc:

| Area | Document |
|------|----------|
| Global state (Pinia) | [STATE.md](./STATE.md) |
| Provider APIs & token accounting | [API.md](./API.md) |
| Logic layer (composables) | [COMPOSABLES.md](./COMPOSABLES.md) |
| UI layer (components, views, routing) | [COMPONENTS.md](./COMPONENTS.md) |
| Domain model & persistence | [DATA-MODEL.md](./DATA-MODEL.md) |
| Env vars, build & deployment | [CONFIGURATION.md](./CONFIGURATION.md) |

---

## Tech stack

| Concern | Choice |
|---------|--------|
| Framework | Vue 3 (Composition API, `<script setup>`) |
| Language | TypeScript (strict mode) |
| Build tool | Vite 7 |
| State management | Pinia 3 |
| Routing | Vue Router 5 |
| Gemini SDK | `@google/genai` |
| OpenAI SDK | `openai` |
| Markdown | `markdown-it` + `markdown-it-texmath` (also `marked` in places) |
| Math | KaTeX |
| Syntax highlight | highlight.js |
| Charts | Chart.js via `vue-chartjs` |
| Virtual list | `@tanstack/vue-virtual` |
| Spreadsheets | `xlsx`, `jszip` |
| PDF | `pdf-lib` |

---

## Layered architecture

The codebase is organized into clear, one-directional layers. Higher layers depend
on lower layers, never the reverse.

```
┌──────────────────────────────────────────────────────────────┐
│  views/            Page-level route targets                   │
│  ChatView · StatsView · MetricsView · CookiesView             │
├──────────────────────────────────────────────────────────────┤
│  components/        Presentational + container components      │
│  layout · chat · modals · settings · shared · ui              │
├──────────────────────────────────────────────────────────────┤
│  composables/       Reusable reactive logic (the "verbs")     │
│  chat/ · input/ · top-level utilities                         │
├──────────────────────────────────────────────────────────────┤
│  stores/            Global reactive state (Pinia, the "nouns") │
│  auth · config · chat · sessions · stats · mcp · search · ui  │
├──────────────────────────────────────────────────────────────┤
│  api/               Provider transport (Gemini / OpenAI / GCS)│
├──────────────────────────────────────────────────────────────┤
│  utils/             Pure helpers (db, markdown, pricing, …)   │
│  types/             TypeScript domain model                   │
└──────────────────────────────────────────────────────────────┘
```

A few cross-cutting notes about how the layers actually interact:

- **The `chat` store is a façade.** It owns very little state itself. Instead it
  instantiates three composables (`useTokenCounter`, `useMessageManager`,
  `useChatGenerator`) and re-exports their refs/methods. This keeps the heavy
  generation/tokenization logic testable and out of the store body. See
  [STATE.md](./STATE.md#chat-store-chatts) and [COMPOSABLES.md](./COMPOSABLES.md).
- **Stores may depend on other stores**, but the dependency graph is acyclic in
  spirit: `auth` is the root, `config`/`sessions` sit above it, `chat` orchestrates
  on top, and `stats` is a leaf. `ui`, `mcp` and `search` are largely independent.
- **Composables read stores directly** (`useChatStore()`, `useConfigStore()`, …)
  rather than receiving them as arguments. This is idiomatic Pinia.

---

## The big picture: what the app does

At its core this is a chat client, but with an unusually rich feature set built
around three ideas:

1. **Local-first storage.** Every session and message lives in **IndexedDB** first
   (see [DATA-MODEL.md](./DATA-MODEL.md)). Cloud sync to **Google Drive** is an
   optional backup/sync layer on top, with timestamp-based conflict resolution.
   Config and UI preferences live in **localStorage**.

2. **Cheap, accurate token accounting.** Rather than bundle a 3-5 MB tokenizer, the
   app uses a hybrid strategy: documented exact costs for media (images, PDF pages,
   audio/video seconds), language-aware heuristics for text, and **retroactive
   calibration** — every real API response reveals the exact prompt token count,
   which is used to back-fit a per-session `charsPerToken` ratio for future local
   estimates. Full algorithm in [API.md](./API.md#token-accounting) and the
   companion [`../TOKEN_ESTIMATION_FLOW.md`](../TOKEN_ESTIMATION_FLOW.md).

3. **Provider abstraction.** The same chat UI drives Gemini (full feature set:
   streaming, thinking, tool calls, grounding sources, image generation, file URIs)
   and any OpenAI-compatible endpoint (text streaming + image inputs). Custom
   providers are configured at runtime and addressed by a `providerId::modelName`
   model-id convention.

---

## Application bootstrap

`src/main.ts` is intentionally tiny:

```ts
// 1. Kill any zombie Service Workers — the app used to be a PWA, and stale SW
//    caches would serve old code (e.g. removed batch-request logic). This is a
//    permanent un-registration guard, not a feature.
// 2. Import global CSS (app styles + KaTeX + highlight.js theme).
// 3. Create the Vue app, install Pinia and the router.
// 4. Register the global `v-resize` directive (ResizeObserver wrapper).
// 5. Mount to #app.
```

Heavier initialization happens in **`App.vue`** (the root component), which on mount:

- loads the IndexedDB session database and initializes the `auth`/`config` stores,
- wires up **global keyboard shortcuts** (Esc = stop generation, Ctrl+S = sync to
  Drive, Ctrl+P = print, Ctrl+Alt+N = new chat, Alt+W/S/R = session navigation),
- installs **mobile swipe gestures** for opening/closing sidebars (with iOS
  back-swipe interception),
- installs custom **clipboard handling for KaTeX math** (so copied formulas keep
  their LaTeX source and newlines),
- detects a **shared-chat import** URL parameter and pulls the shared Drive file.

See [COMPONENTS.md](./COMPONENTS.md#app-shell) for the full `App.vue` responsibilities
and the layout it renders.

---

## Routing

Four routes, all client-side (`createWebHistory`). See `src/router/index.ts`.

| Path | Name | View | Purpose |
|------|------|------|---------|
| `/` | `chat` | `ChatView` | The main chat interface |
| `/cookies` | `cookies` | `CookiesView` | Manage proxy Google accounts / cookies |
| `/stats` | `stats` | `StatsView` | API cost dashboard (per-day, per-model) |
| `/metrics` | `metrics` | `MetricsView` | Proxy health & error telemetry (InfluxDB) |

---

## Data flow: sending one message

This is the spine of the app. The full sequence, end to end:

```
User types ──► useDraftSystem (autosave draft, debounced)
            └► useTokenCounter.updatePromptTokens()  [LOCAL estimate, no network]

User hits send ──► chat.sendMessage(text, attachments)
   │
   ├─ if AI is busy ──► push to pendingQueue, return (processed sequentially later)
   │
   ├─ create session if none exists
   ├─ add user Message to UI immediately (optimistic)
   ├─ await all attachment upload promises (GCS)
   └─ _executeAI()
        │
        ├─ ensureGcsFilesExist()  — re-upload any missing bucket files
        ├─ inject current time / per-message timestamps (if configured)
        ├─ resolve provider (Gemini vs OpenAI; custom provider via "id::model")
        ├─ build MCP headers (if any MCP server enabled)
        │
        ├─ stream  ──►  api/gemini.generateResponseStream()   (or openai.*)
        │     for each chunk: accumulate text / thought / usage / sources / images
        │
        ├─ typewriter loop (requestAnimationFrame) reveals text char-by-char,
        │     re-rendering markdown live; haptic feedback; pauses on text-selection
        │
        └─ on completion:
              ├─ persist final Message to IndexedDB
              ├─ stats.addCost(model, calculateCost(usage))
              ├─ sessions: update token count + accumulated cost
              ├─ useTokenCounter.calibrateSessionTokens(exactPromptTokens)
              │     └► back-fit session.charsPerToken for future local estimates
              └─ process next item in pendingQueue
```

Two details that matter for understanding the system:

- **Optimistic UI.** The user message and an empty model message are inserted into
  the timeline *before* network work completes, so the UI feels instant. If
  generation is aborted or errors out and produced nothing, the empty model message
  is deleted again to keep state clean.
- **Sequential queue.** If the user sends while the model is still generating, the
  new request is **queued** (and can be edited/deleted while waiting) rather than
  merged — see commit `1dc559c`. The queue is drained one item at a time.

---

## Directory layout

```
src/
├── main.ts                 App bootstrap
├── App.vue                 Root shell: global shortcuts, gestures, layout
├── router/                 Vue Router config
├── views/                  Page-level route targets
├── components/
│   ├── chat/               Timeline, window, message rendering, input
│   ├── layout/             Header, left/right sidebars, ChatInterface, easter egg
│   ├── modals/             Dialogs: API key, file/image editors, media viewers, MCP
│   ├── settings/           Cookie manager
│   ├── shared/             ModelSelector, FilePreview, BaseSpreadsheet
│   └── ui/                 Design-system primitives (BaseButton, BaseModal, …)
├── composables/
│   ├── chat/               Generation, scroll, tokens, export, share, timeline, …
│   ├── input/              Attachments, audio recorder, drafts
│   └── *.ts                Generic utilities (clipboard, confirm, zoom/pan, …)
├── stores/                 Pinia: auth, config, chat, sessions, stats, mcp, search, ui
├── api/                    Provider transport: gemini.ts, openai.ts, gcs.ts
├── utils/                  db, drive, gcsUtils, markdown, modelUtils, pricing, …
├── types/                  chat.ts (domain model) + ambient .d.ts
├── directives/             vResize.ts (shared ResizeObserver)
└── assets/                 CSS: base, variables, themes/{light,dark}, main
```

---

## Cross-cutting conventions

- **`@` alias** maps to `src/` (configured in both `vite.config.js` and
  `tsconfig.json`). Prefer `@/utils/db` over deep relative paths.
- **`shallowRef` + `triggerRef`** is used in the `sessions` store for the large
  `sessions`/`currentMessages` arrays — they are mutated by re-assignment (spread)
  and reactivity is forced manually for performance. Don't deeply `.value` mutate
  them and expect reactivity.
- **Debounced persistence.** Session saves to IndexedDB are debounced ~1 s; cloud
  syncs ~2 s; drafts ~500 ms. A `beforeunload` handler force-saves the current
  session immediately.
- **Base64-encoded headers.** MCP server config and excluded-tool lists are passed
  to the proxy as Base64-encoded JSON in custom request headers (`x-mcp-*`).
- **Comments in source are currently mostly Russian.** New documentation and
  docstrings are written in English (see [CLAUDE.md](../CLAUDE.md)).
