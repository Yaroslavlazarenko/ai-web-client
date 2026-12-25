# ai-web-client

A **local-first, single-page web client** for AI chat providers — primarily **Google
Gemini**, plus any **OpenAI-compatible** endpoint. It runs entirely in the browser with
no application server of its own: it talks directly to the provider APIs, stores every
conversation locally in IndexedDB, and optionally syncs to Google Drive.

> Vue 3 · TypeScript (strict) · Vite 7 · Pinia · `@google/genai` · `openai` ·
> markdown-it + KaTeX + highlight.js · Chart.js · `@tanstack/vue-virtual`

---

## Highlights

### 💬 Chat & generation
- **Multi-provider** — Google Gemini with the full feature set (streaming, extended
  thinking, tool calls, grounding sources, image generation, file URIs) and any
  **OpenAI-compatible** endpoint (text streaming + image inputs).
- **Custom providers** — add your own API endpoints at runtime, addressed as
  `providerId::modelName`.
- **Alternate model** — keep a second model + reasoning preset for one-off sends
  (long-press the send button on mobile).
- **Smooth streaming** — a `requestAnimationFrame` typewriter renders Markdown live as
  the response arrives, with optional haptic feedback.
- **Sequential queue** — send again while the model is still answering; messages queue
  up (and stay editable) and run one at a time.

### 📝 Rich messages
- Markdown with **KaTeX** math (copyable formulas), syntax-highlighted code (one-click
  copy), and tables you can copy as TSV for Excel/Sheets.
- Collapsible **reasoning / thinking** blocks with a live tool-call feed.
- **Grounding sources / citations**, message editing, deletion, and **branching** the
  conversation into a new session at any point.

### 📎 Attachments & files
- Images, PDFs, Office docs (DOCX/XLSX/PPTX), EPUB, audio/video, archives, web links,
  and quotes.
- Client-side **image compression** (1920×1080 JPEG, EXIF stripped) and **PDF
  splitting** for oversized files; DOCX/XLSX/EPUB extracted to text/CSV.
- Optional **Google Cloud Storage** backing for large binaries, with automatic
  recovery of missing files before each generation.
- Built-in **text/table editor** and **image editor** (draw, crop, undo), plus a media
  viewer with zoom/pan.

### 🎙 Voice input
- Real-time **speech-to-text** over a WebSocket, with a live recording waveform.

### 🗂 Conversation management
- Sessions with **favorites**, **drafts** (autosaved per session), a read-only
  **Notes** scratchpad, in-chat find, and cross-session search.
- **Export** any chat to Markdown, plain text, or PDF.

### ☁️ Cloud sync & sharing
- Bidirectional **Google Drive sync** with timestamp conflict resolution and
  ghost-session cleanup.
- Generate **shareable read/write links** to a conversation.

### 📊 Cost & token tracking
- Accurate **local token estimation** with **retroactive calibration** — no
  heavyweight tokenizer bundled, and no extra network requests while you type.
- A **cost dashboard** (per-day, per-model) with configurable **custom pricing**.

### 🔌 MCP (Model Context Protocol)
- Connect MCP tool servers through a proxy; enable/disable individual tools.

### 🎨 Theming & extras
- Light / dark / system themes, custom accent + colors, background images,
  glassmorphism, read mode, and a **Subway Surfers** easter-egg overlay that plays
  while the model thinks.

---

## Quick start

```sh
npm install
npm run dev       # Vite dev server on http://localhost:9000
```

Open the app and enter a Gemini API key (stored in your browser's `localStorage`) —
that's all you need for basic chat. The optional helper backends (account proxy,
metrics, YouTube subtitles, MCP) are configured via environment variables.

```sh
npm run build     # production build → dist/
npm run preview   # serve the production build
```

Requires Node `^20.19.0 || >=22.12.0`.

> **Not a PWA** — `main.ts` actively unregisters any existing service workers to avoid
> serving stale cached bundles.

---

## Configuration

Copy `.env.example` to `.env` and fill in what you need. All config is build-time
`VITE_*` (see [docs/CONFIGURATION.md](./docs/CONFIGURATION.md) for the full reference,
including how these become Docker build args in production).

| Variable | Powers | Required for |
|----------|--------|--------------|
| `VITE_GEMINI_API_BASE_URL` | Gemini API base (or a proxy) | Core chat (has a default) |
| `VITE_GOOGLE_API_KEY` | Google Drive public reads | Cloud sync & sharing |
| `VITE_PROXY_API_BASE_URL` | Account/cookie backend | Cookies page |
| `VITE_UTILS_API_BASE_URL` | Utils backend (YouTube, GCS, audio, Drive OAuth) | Subtitles, uploads, transcription |
| `VITE_METRICS_API_BASE_URL` | InfluxDB metrics endpoint | Metrics dashboard |

Everything except an API key is optional — the matching feature simply stays inert if
its backend isn't configured.

---

## Pages

| Route | Page | Purpose |
|-------|------|---------|
| `/` | Chat | The main chat interface |
| `/stats` | Stats | API cost dashboard (per-day, per-model, custom pricing) |
| `/metrics` | Metrics | Proxy health & error telemetry |
| `/cookies` | Cookies | Manage proxy Google accounts |

## Keyboard shortcuts

`Esc` stop generation · `Ctrl/Cmd+F` in-chat search · `Ctrl+S` sync to Drive ·
`Ctrl+P` print · `Ctrl+Alt+N` new chat · `Alt+W` / `Alt+S` previous/next session ·
`Alt+R` retry last response.

---

## Project structure

```
src/
├── main.ts / App.vue       Bootstrap + root shell (shortcuts, gestures, layout)
├── router/                 Vue Router (chat · stats · metrics · cookies)
├── views/                  Page-level route targets
├── components/             chat · layout · modals · settings · shared · ui
├── composables/            Reusable logic — chat/ · input/ · top-level utilities
├── stores/                 Pinia: auth · config · chat · sessions · stats · mcp · search · ui
├── api/                    Provider transport: gemini.ts · openai.ts · gcs.ts
├── utils/                  db · drive · gcsUtils · markdown · modelUtils · pricing · …
├── workers/                textIndex (search over all chats) · backup (export and restore)
├── types/                  Domain model (chat.ts)
└── directives/             vResize.ts (shared ResizeObserver)
```

Layering is one-directional: **views → components → composables → stores → api →
utils/types**.

---

## Documentation

What changed between versions of the site: [CHANGELOG.md](./CHANGELOG.md).

The codebase is documented at two levels: the [`docs/`](./docs/README.md) set is the
**map**, and every source file carries an **in-code header docstring** for the detail.

- [Architecture overview](./docs/ARCHITECTURE.md) — **start here**
- [Features → implementation map](./docs/FEATURES.md) — find the files behind any feature
- [Glossary](./docs/GLOSSARY.md) — domain terms (Notes session, calibration, ghost session, …)
- [State management](./docs/STATE.md) · [APIs & tokens](./docs/API.md) ·
  [Composables](./docs/COMPOSABLES.md) · [Components](./docs/COMPONENTS.md) ·
  [Data model](./docs/DATA-MODEL.md) · [Configuration](./docs/CONFIGURATION.md)

Contributing with an AI agent? See [AGENTS.md](./AGENTS.md) for conventions & gotchas
(the cross-tool standard; `CLAUDE.md` is a thin alias that imports it for Claude Code).

---

## Deployment

A multi-stage [`Dockerfile`](./Dockerfile) builds the app and serves the static output
with nginx (SPA routing, hashed-asset caching). Pushing to `master` triggers the
GitHub Actions pipeline (`.github/workflows/deploy-production.yml`): build → push to
Docker Hub → SSH deploy to the VPS → Telegram notification. A `[skip-deploy]` tag in
the commit message skips it. Details in [docs/CONFIGURATION.md](./docs/CONFIGURATION.md).

---

## Recommended IDE setup

[VS Code](https://code.visualstudio.com/) + the
[Vue (Official)](https://marketplace.visualstudio.com/items?itemName=Vue.volar)
extension (disable Vetur). WebStorm works out of the box.
