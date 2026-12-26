<div align="center">

# Gem AI (`ai-web-client`)

A fast, **local-first single-page web client** for **Google Gemini** and **OpenAI-compatible** AI providers — with streaming Markdown, KaTeX math, extended thinking, interactive editors, MCP tools, and optional Google Drive sync.

![Version](https://img.shields.io/badge/version-1.4.1-e11d48?style=flat-square)
![Vue 3](https://img.shields.io/badge/Vue-3.5-42b883?style=flat-square&logo=vuedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?style=flat-square&logo=typescript&logoColor=white)
![Vite 7](https://img.shields.io/badge/Vite-7-646cff?style=flat-square&logo=vite&logoColor=white)
![Pinia 3](https://img.shields.io/badge/Pinia-3-ffd859?style=flat-square)
![Node](https://img.shields.io/badge/Node-%5E20.19%20%7C%7C%20%3E%3D22.12-339933?style=flat-square&logo=nodedotjs&logoColor=white)

<br />

<img src="docs/screenshots/hero-dark.png" alt="Gem AI dark theme chat interface with collapsed reasoning block and rendered KaTeX display math" width="100%" />

</div>

---

## Why Gem AI?

`ai-web-client` runs entirely in your browser with **no application backend of its own**. Conversations, attachments metadata, and drafts stay in **IndexedDB** on your device; settings live in `localStorage`. You talk directly to provider APIs (or your own gateway/proxy) and opt into helper services only for features you actually want — MCP relay, Google Drive sync, cloud uploads, YouTube subtitles, speech-to-text, or proxy metrics.

---

## Screenshots

### Reasoning, Tables, Code & Light Theme

| Expanded Reasoning Block (`ThoughtBlock`) | Formatted Tables & Code |
|:---:|:---:|
| ![Expanded Reasoning Process block](docs/screenshots/reasoning-dark.png) | ![Markdown comparison table with copy-as-image and copy-as-text actions](docs/screenshots/table-code-dark.png) |

| Syntax-Highlighted Code Block | Light Theme |
|:---:|:---:|
| ![Python code block with syntax highlighting](docs/screenshots/code-table-dark.png) | ![Gem AI in light theme](docs/screenshots/light-theme.png) |

### Configuration, MCP Tools, Cost Dashboard & Mobile

| Settings Sidebar & MCP Servers | MCP Management Modal |
|:---:|:---:|
| ![Right settings sidebar with system instructions, timestamps, and MCP toggles](docs/screenshots/settings-sidebar-dark.png) | ![MCP Management modal showing relay config and HTTP/SSE servers](docs/screenshots/mcp-modal-dark.png) |

| API Savings & Token Dashboard (`/stats`) | Mobile View (`390×844`) |
|:---:|:---:|
| ![API Savings Dashboard with Chart.js trend and daily breakdown](docs/screenshots/stats-dark.png) | <img src="docs/screenshots/mobile-dark.png" alt="Gem AI mobile chat view" width="260" /> |

> *All screenshots were captured against a live running build with real model responses from `gemini-3.8-flash` (MCP modal uses placeholder `example.com` endpoints).*

---

## Key Features

### 💬 Chat, Multi-Provider & Streaming
- **Google Gemini (native)** — full feature set via `@google/genai`: streaming responses, extended thinking / reasoning blocks, thought signatures, tool calls, Google Search grounding citations, image generation, TTS voice selection, and file URIs.
- **OpenAI-compatible & Custom Providers** — add any OpenAI-compatible (or Hermes) endpoint at runtime; models are addressed cleanly as `providerId::modelName`.
- **Alternate Model** — keep a secondary model + reasoning preset ready for one-off sends (or long-press the send button on mobile for a radial `ALT` gesture).
- **Smooth Streaming & Typewriter** — a `requestAnimationFrame` typewriter loop reveals buffered chunks smoothly while `StreamingMarkdown` updates changed blocks live, with optional haptic feedback.
- **Sequential Queue & Steering** — send follow-ups while the model is still responding; steer at the next safe boundary or queue messages sequentially without losing edits.
- **Btw Side Chat** — highlight any text to open a floating, in-memory side chat (`BtwChatWindow`) seeded with the current conversation history and selected quote. Draggable/resizable on desktop, bottom sheet on mobile.

### 🧠 Rich Messages & Artifacts
- **Markdown + KaTeX + highlight.js** — copyable LaTeX formulas (preserving LaTeX source on copy), syntax-highlighted code blocks with one-click copy, and tables with copy-as-image / copy-as-text actions.
- **Collapsible `ThoughtBlock`** — smooth grid-row accordion (no `<details>` jumping) for model reasoning and MCP tool calls.
- **Branching, Editing & Timeline** — edit/delete messages, branch into a new session from any turn, navigate via the virtualized timeline mini-map, and view grounding sources/citations.
- **Artifacts Gallery** — browse generated HTML/rich artifacts from a dedicated sidebar gallery, backed by the built-in `Rich HTML & Artifacts` skill.

### 🔌 MCP (Model Context Protocol)
- **Streamable HTTP & SSE via Relay** — connect multiple MCP servers through an optional relay proxy; server configs and excluded-tool lists are forwarded as Base64-encoded JSON in `x-mcp-*` headers.
- **Standard MCP `icons` & Auto-Named Servers** — supports MCP `icons` (theme-aware SVG/size selection with local custom image uploads auto-downscaled to compact WebP `<= 48px` or URLs) and automatically displays server names from `serverInfo` with local override support.
- **Compact Tool-Call Queue Header** — collapsed single-line summary (`Using tools (N)` / `N tool calls`) with a depth-cascaded icon queue (`+N` overflow) and cached `tool → server` mapping for instant display on reload.
- **Explicit Cancellation** — hitting Stop fires an explicit `POST /v1/mcp/cancel` request to the relay so in-flight tool loops terminate immediately (while transient disconnects stay resilient).
- **Per-Server & Per-Tool Control** — enable/disable individual servers or exclude specific tools directly from the MCP Management modal.

### 📎 Attachments, Off-Thread Processing & Editors
- **Broad Format Support** — images, PDFs, Office documents (`DOCX`, `XLSX`, `PPTX`), `EPUB`, `CSV`, audio/video, archives, web links, quotes, and YouTube subtitles (via optional utils backend).
- **Web Worker Document Parsing** — `XLSX`, `CSV`, `DOCX`, `EPUB`, and PDF page inspection/splitting run off the main thread in `workers/documents.worker.ts` (see [CHANGELOG.md](./CHANGELOG.md) for measured 1.4.0 benchmarks).
- **Client-Side Media Optimization** — images compress to JPEG (`1920×1080`, EXIF stripped); PDFs larger than 15 MB split into `< 14.5 MB` chunks automatically.
- **Built-in Editors & Viewers** — text/CSV/spreadsheet **table editor** (`FileEditorModal`), **image editor** with draw/crop/replayable undo (`ImageEditorModal`), and zoom/pan media lightbox (`MessageMediaViewer`).
- **Optional GCS Backing** — upload large binaries to Google Cloud Storage with automatic recovery of missing bucket files before each generation.

### 🎙 Voice, Search & Conversation Management
- **Real-Time Speech-to-Text** — WebSocket audio dictation with 16 kHz resampling and a live high-DPI recording waveform.
- **Fast Search** — instant in-chat find (`Ctrl/Cmd+F`, with match highlighting and jump navigation) and Web Worker cross-session search across all chat titles and messages.
- **Local-First Organization** — virtualized session list (`@tanstack/vue-virtual`), favorites, custom folders/categories, temporary (unsaved) chats, read-only **Notes** scratchpad, per-session autosaved **drafts**, and full `.zip` backup & restore (separate chat DB and config archives).
- **Export & Print** — export any conversation to Markdown, plain text, or PDF via a hidden print iframe (thoughts/tool blocks excluded).

### ☁️ Cloud Sync, Sharing & Token Tracking
- **Google Drive Sync** — bidirectional sync with timestamp-based conflict resolution and ghost-session cleanup, plus shareable read/write chat links (`?chat=<id>`).
- **Hybrid Token & Cost Accounting** — zero-network local estimates while typing using language-aware heuristics, retroactively calibrated per session from real provider `promptTokenCount` values.
- **Cost Dashboard (`/stats`)** — per-day and per-model breakdowns with Chart.js trend lines and configurable custom pricing.

### 🎨 Theming, Performance & Extras
- **Themes & Glassmorphism** — light / dark / system themes (applied before first paint to prevent flash), custom accent colors, background images with opacity/blur controls, read mode, and resizable side panels.
- **Performance-First Architecture** — lazy-loaded modals and heavy libraries (`markdown-it`, provider SDKs, `xlsx`, `jszip`, `pdf-lib`) prefetched while idle; Blob request bodies for long prompts; debounced persistence (~1 s DB, ~2 s cloud sync, ~500 ms drafts).
- **Subway Surfers Easter Egg** — optional draggable floating game overlay (auto-pauses per visibility setting).

---

## Architecture & Tech Stack

| Layer | Technology |
|---|---|
| **Framework** | Vue 3.5 (`<script setup>`, Composition API) + TypeScript (strict) |
| **Build** | Vite 7 + `scripts/precompress.mjs` (`.br` / `.gz` precompression) |
| **State & Routing** | Pinia 3 · Vue Router 5 |
| **AI SDKs** | `@google/genai` · `openai` (+ Hermes & MCP Relay helpers) |
| **Rendering** | `markdown-it` + `markdown-it-texmath` · KaTeX · `highlight.js` · `marked` |
| **Data & Files** | IndexedDB · `xlsx` · `jszip` · `pdf-lib` · Web Workers |
| **UI & Charts** | `lucide-vue-next` · `@tanstack/vue-virtual` · `chart.js` / `vue-chartjs` |

Layering is strictly one-directional:

```text
views/ → components/ → composables/ → stores/ → api/ → utils/ & types/
```

```text
src/
├── main.ts / App.vue       Bootstrap (SW unregister guard) + root shell, shortcuts, gestures
├── router/                 Routes: / (Chat) · /stats · /metrics · /cookies
├── views/                  ChatView · StatsView · MetricsView · CookiesView
├── components/             chat · layout · modals · settings · shared · ui
├── composables/            chat/ (generation, tokens, scroll, btw, export) · input/ · utilities
├── stores/                 auth · config · chat · sessions · stats · mcp · search · artifacts · ui
├── api/                    gemini.ts · openai.ts · hermes.ts · mcpRelay.ts · gcs.ts
├── utils/                  db · drive · documents · markdown · iconUtils · pricing · preload · …
├── workers/                documents.worker · textIndex.worker · backup.worker
├── skills/                 Built-in system-prompt skills (e.g. artifacts.md)
└── types/                  Domain model (chat.ts)
```

---

## Quick Start

### Local Development

Requires **Node `^20.19.0 || >=22.12.0`**.

```sh
git clone https://github.com/Yaroslavlazarenko/ai-web-client.git
cd ai-web-client
npm install
npm run dev       # Vite dev server on http://localhost:9000
```

Open `http://localhost:9000` and configure an API key (and optional custom base URL) in the modal — credentials are stored locally in your browser's `localStorage`.

### Production Build

```sh
npm run build     # Builds dist/ and precompresses .br/.gz assets
npm run preview   # Serves the production build locally
```

### Docker

A two-stage [`Dockerfile`](./Dockerfile) builds the static bundle with `node:20-alpine` and serves it on port `9000` via `nginx:stable-alpine` (with `deploy/nginx.conf` for SPA fallback, immutable hashed assets, and precompressed `.br`/`.gz` serving).

```sh
docker build \
  --build-arg VITE_GEMINI_API_BASE_URL=https://generativelanguage.googleapis.com \
  -t ai-web-client .

docker run -d --name ai_web_client -p 9000:9000 ai-web-client
```

> **Note:** `ai-web-client` is intentionally **not a PWA**. `src/main.ts` unregisters any existing service workers on load to prevent stale cached bundles.

---

## Configuration

Copy `.env.example` to `.env` for local builds. All variables are **build-time `VITE_*` values** (pass them as Docker `--build-arg`s in production). Every variable except a working API key at runtime is optional.

| Variable | Purpose | Required For |
|---|---|---|
| `VITE_GEMINI_API_BASE_URL` | Gemini API base URL (or compatible gateway/proxy) | Core chat (defaults to configured fallback) |
| `VITE_MCP_RELAY_URL` | Default MCP Relay base URL for tool discovery & forwarding | MCP tools |
| `VITE_MCP_RELAY_API_KEY` | Default API key for the configured MCP Relay | Authenticated MCP Relay |
| `VITE_UTILS_API_BASE_URL` | Utils backend (YouTube subtitles, GCS uploads, audio STT, Drive OAuth) | Subtitles, GCS, voice STT, Drive login |
| `VITE_GOOGLE_API_KEY` | Public read-only API key for shared Google Drive files | Public shared-chat reads |
| `VITE_PROXY_API_BASE_URL` | Account/cookie management backend | `/cookies` page |
| `VITE_METRICS_API_BASE_URL` | InfluxDB metrics query endpoint | `/metrics` dashboard |

See [docs/CONFIGURATION.md](./docs/CONFIGURATION.md) for the full build, nginx, and CI/CD reference.

---

## MCP Setup

1. Open the **Settings** sidebar (top-right arrow button) and click **Manage MCP** (pencil icon in the *MCP Servers* section).
2. *(Optional)* Set your **MCP Relay Base URL** and **Relay API Key** (or rely on build-time `VITE_MCP_RELAY_*` defaults).
3. Click **Add Server**, choose `HTTP` (Streamable HTTP) or `SSE`, enter the server URL, and optionally configure auth headers or a custom icon (URL or uploaded image).
4. Leave the name blank to automatically use the server's advertised `serverInfo` name/title, or enter a custom override.
5. Click **Refresh Tools** to discover tools and toggle individual servers or tools on/off.

During chat generation, active server configs and excluded tool lists are sent via Base64-encoded JSON in `x-mcp-*` headers, and pressing **Stop** sends `POST /v1/mcp/cancel` to abort active relay tool execution cleanly.

---

## Pages & Keyboard Shortcuts

| Route | View | Description |
|---|---|---|
| `/` | `ChatView` | Main chat interface, sidebars, artifacts, Btw window |
| `/stats` | `StatsView` | Token & API cost savings dashboard + custom pricing manager |
| `/metrics` | `MetricsView` | Optional proxy health & telemetry dashboard |
| `/cookies` | `CookiesView` | Optional proxy Google account/cookie manager |

| Shortcut | Action |
|---|---|
| `Ctrl/Cmd + Enter` | Send message (`+Shift` for alternate model) |
| `Esc` | Stop generation / close topmost modal or overlay |
| `Ctrl/Cmd + F` | In-chat search |
| `Ctrl + S` | Force sync to Google Drive |
| `Ctrl + P` | Print / export PDF |
| `Ctrl + Alt + N` | New chat (`+Shift` for temporary unsaved chat) |
| `Alt + W` / `Alt + S` | Previous / next session |
| `Alt + R` | Retry last response (`+Shift` in Btw for alt model) |
| `↑` *(empty input)* | Edit last message |

---

## Documentation

- [CHANGELOG.md](./CHANGELOG.md) — release notes & measured 1.4.0 performance benchmarks
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — high-level system design & data flow
- [docs/FEATURES.md](./docs/FEATURES.md) — feature → source file map across all layers
- [docs/STATE.md](./docs/STATE.md) — Pinia stores & reactivity invariants
- [docs/API.md](./docs/API.md) — Gemini/OpenAI/GCS transports & token calibration algorithm
- [docs/COMPOSABLES.md](./docs/COMPOSABLES.md) — reusable reactive logic
- [docs/COMPONENTS.md](./docs/COMPONENTS.md) — component tree, views & routing
- [docs/DATA-MODEL.md](./docs/DATA-MODEL.md) — TypeScript types & IndexedDB/Drive persistence
- [docs/CONFIGURATION.md](./docs/CONFIGURATION.md) — env vars, Vite config, Docker & CI/CD
- [docs/GLOSSARY.md](./docs/GLOSSARY.md) — domain terminology
- [AGENTS.md](./AGENTS.md) — conventions & gotchas for AI coding agents (`CLAUDE.md` imports it)

---

## Deployment

Pushing to `master` triggers `.github/workflows/deploy-production.yml` (Docker Buildx build → Docker Hub push → SSH deploy → Telegram notification). Add `[skip-deploy]` to a commit message to skip deployment.

## License & Notes

This repository is currently private (`"private": true` in `package.json`). No automated test suite or linter is configured yet; verify changes by running `npm run dev` or `npm run build` and testing affected flows in a real browser.
