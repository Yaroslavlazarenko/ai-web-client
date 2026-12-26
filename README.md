<div align="center">

# Gem AI (`ai-web-client`)

A fast, **local-first single-page web client** for **Google Gemini**, **OpenAI-compatible**, and **Hermes Agent** providers — featuring streaming Markdown, KaTeX math, extended thinking, compact MCP tool-call queues, live HTML artifacts, voice dictation, and optional Google Drive sync.

![Version](https://img.shields.io/badge/version-1.4.1-e11d48?style=flat-square)
![Vue 3](https://img.shields.io/badge/Vue-3.5-42b883?style=flat-square&logo=vuedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?style=flat-square&logo=typescript&logoColor=white)
![Vite 7](https://img.shields.io/badge/Vite-7-646cff?style=flat-square&logo=vite&logoColor=white)
![Pinia 3](https://img.shields.io/badge/Pinia-3-ffd859?style=flat-square)
![Node](https://img.shields.io/badge/Node-%5E20.19%20%7C%7C%20%3E%3D22.12-339933?style=flat-square&logo=nodedotjs&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-f59e0b?style=flat-square)](./LICENSE)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-0ea5e9?style=flat-square&logo=githubpages&logoColor=white)](https://yaroslavlazarenko.github.io/ai-web-client/)

<br />

**[Live Demo → yaroslavlazarenko.github.io/ai-web-client](https://yaroslavlazarenko.github.io/ai-web-client/)**  
Runs entirely client-side in your browser — enter your own Google Gemini or OpenAI-compatible API key in Settings to start chatting (no backend required to explore the UI).

<br />

<img src="docs/screenshots/hero-dark.png" alt="Gem AI dark theme desktop interface with folders, favorites, collapsed reasoning block, and rendered KaTeX display math" width="100%" />

</div>

---

## Table of Contents

- [Why Gem AI?](#why-gem-ai)
- [Screenshots (Desktop & Mobile)](#screenshots-desktop--mobile)
  - [Themes & Core Chat](#themes--core-chat)
  - [Reasoning & MCP Tool Calls](#reasoning--mcp-tool-calls)
  - [Markdown Tables & Code](#markdown-tables--code)
  - [Interactive HTML Artifacts & Gallery](#interactive-html-artifacts--gallery)
  - [Side Chat (`Btw`) & Navigation](#side-chat-btw--navigation)
  - [Configuration, Providers, Skills & Themes](#configuration-providers-skills--themes)
  - [MCP Management & Cost Dashboard](#mcp-management--cost-dashboard)
- [Key Features](#key-features)
- [Architecture & Tech Stack](#architecture--tech-stack)
- [Quick Start](#quick-start)
- [Configuration](#configuration)
- [MCP Setup](#mcp-setup)
- [Routes & Keyboard Shortcuts](#routes--keyboard-shortcuts)
- [Documentation](#documentation)
- [Deployment](#deployment)
- [License & Notes](#license--notes)

---

## Why Gem AI?

`ai-web-client` runs entirely in your browser with **no application backend of its own**. Conversations, message history, attachment contents, folders, and unsent drafts stay in **IndexedDB** (`gemini-db`) on your device; settings, providers, MCP configs, custom pricing, and themes live in `localStorage`. You talk directly to provider APIs (or your own gateway/proxy) and opt into helper services only for features you actually want — MCP relay ([GeminiMCPRelay](https://github.com/Kirillka999/GeminiMCPRelay)), Google Drive sync, YouTube subtitles, or real-time speech-to-text.

---

## Screenshots (Desktop & Mobile)

> *All screenshots were captured in headless Chromium against the live Vue 3 app (`v1.4.1`) with synthetic demo chats, placeholder `example.com` endpoints, and mock MCP tool discovery.*

### Themes & Core Chat

<table>
  <tr>
    <th width="68%">Desktop — Dark Theme (<code>1280×800</code>)</th>
    <th width="32%">Mobile — Dark Theme (<code>390×844</code>)</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/hero-dark.png" alt="Gem AI dark theme desktop chat interface with color-coded folders, KaTeX math, and collapsed reasoning" width="100%" /></td>
    <td align="center"><img src="docs/screenshots/mobile-dark.png" alt="Gem AI dark theme mobile chat view with KaTeX math and composer" width="240" /></td>
  </tr>
  <tr>
    <th width="68%">Desktop — Light Theme (<code>1280×800</code>)</th>
    <th width="32%">Mobile — Light Theme (<code>390×844</code>)</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/light-theme.png" alt="Gem AI light theme desktop interface" width="100%" /></td>
    <td align="center"><img src="docs/screenshots/light-mobile.png" alt="Gem AI light theme mobile chat view" width="240" /></td>
  </tr>
</table>

### Reasoning & MCP Tool Calls

Expanded reasoning (`ThoughtBlock`), the `1.4.1` single-line **compact tool-call queue** with custom SVG server icons and `+N` overflow badge, and full-width mobile layout.

<table>
  <tr>
    <th width="50%">Expanded Reasoning Block (Desktop)</th>
    <th width="50%">Compact MCP Tool Queue — Collapsed (Desktop)</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/reasoning-dark.png" alt="Expanded Reasoning Process block with inline LaTeX math" width="100%" /></td>
    <td align="center"><img src="docs/screenshots/mcp-tools-collapsed-dark.png" alt="Compact single-line MCP tool-call queue showing 5 tool calls, custom server icons, and +1 overflow" width="100%" /></td>
  </tr>
  <tr>
    <th width="68%">Expanded MCP Tool-Call Rows (Desktop)</th>
    <th width="32%">MCP Tool Queue (Mobile)</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/mcp-tools-expanded-dark.png" alt="Expanded ThoughtBlock listing completed MCP tool calls with icons" width="100%" /></td>
    <td align="center"><img src="docs/screenshots/mcp-tools-mobile.png" alt="Mobile MCP tool-call queue spanning card width evenly" width="240" /></td>
  </tr>
</table>

### Markdown Tables & Code

<table>
  <tr>
    <th width="68%">Comparison Table &amp; Highlighted Code (Desktop)</th>
    <th width="32%">Table &amp; Code (Mobile)</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/markdown-code-dark.png" alt="Markdown comparison table with copy-as-image/text buttons and Python asyncio code block" width="100%" /></td>
    <td align="center"><img src="docs/screenshots/markdown-code-mobile.png" alt="Mobile comparison table and highlighted Python code block" width="240" /></td>
  </tr>
</table>

### Interactive HTML Artifacts & Gallery

Fenced `html:artifact` blocks render live inside a sandboxed `iframe` (`ArtifactViewer`) with preview/code toggle, reload, fullscreen, and auto-resizing. The left sidebar switches into a virtualized **Artifacts Gallery** with hover previews and pinning.

<table>
  <tr>
    <th width="68%">Artifacts Gallery &amp; Live Sandbox (Desktop)</th>
    <th width="32%">Inline Artifact (Mobile)</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/artifacts-dark.png" alt="Left sidebar Artifacts Gallery alongside an interactive Damped Harmonic Oscillator HTML artifact" width="100%" /></td>
    <td align="center"><img src="docs/screenshots/artifacts-mobile.png" alt="Interactive HTML artifact rendered inline on mobile" width="240" /></td>
  </tr>
</table>

### Side Chat (`Btw`) & Navigation

Highlight text in any message to open an in-memory **Btw** side chat seeded with the full conversation history and selected quote — draggable/resizable on desktop and a bottom sheet on phones.

<table>
  <tr>
    <th width="68%">Floating Btw Side Chat (Desktop)</th>
    <th width="32%">Btw Bottom Sheet (Mobile)</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/btw-chat-dark.png" alt="Floating draggable Btw side chat seeded with a quoted snippet" width="100%" /></td>
    <td align="center"><img src="docs/screenshots/btw-chat-mobile.png" alt="Btw side chat rendered as a mobile bottom sheet" width="240" /></td>
  </tr>
  <tr>
    <th width="68%">Header Action / Export Menu (Desktop)</th>
    <th width="32%">Slide-In Chats &amp; Folders Drawer (Mobile)</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/header-menu-dark.png" alt="Header action menu with pin, folder, Google Drive, share link, and export options" width="100%" /></td>
    <td align="center"><img src="docs/screenshots/left-sidebar-mobile.png" alt="Mobile left drawer with search, All/Favorites/Folders bubbles, chat list, and storage meters" width="240" /></td>
  </tr>
</table>

### Configuration, Providers, Skills & Themes

<table>
  <tr>
    <th width="50%">Settings Sidebar — Main Tab (Desktop)</th>
    <th width="50%">Settings Sidebar — Extra Tab (Desktop)</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/settings-sidebar-dark.png" alt="Right Configuration sidebar Main tab with System Instructions, timestamps, Chat Files, and MCP Server toggles" width="100%" /></td>
    <td align="center"><img src="docs/screenshots/settings-extra-dark.png" alt="Right Configuration sidebar Extra tab with Appearance, Snow toggle, Custom Providers, Skills, and Reasoning budget" width="100%" /></td>
  </tr>
  <tr>
    <th width="68%">Theme Customization &amp; Model Picker (Desktop)</th>
    <th width="32%">Configuration Drawer (Mobile)</th>
  </tr>
  <tr>
    <td align="center">
      <img src="docs/screenshots/theme-settings-dark.png" alt="Theme Settings floating modal with mode, transparency, haptics, saved themes, accent color, and chat background" width="49%" />
      <img src="docs/screenshots/model-selector-dark.png" alt="Searchable ModelSelector dropdown with provider tabs" width="49%" />
    </td>
    <td align="center"><img src="docs/screenshots/settings-mobile.png" alt="Mobile slide-in Configuration drawer showing MCP servers" width="240" /></td>
  </tr>
</table>

### MCP Management & Cost Dashboard

<table>
  <tr>
    <th width="68%">MCP Management Modal — Expanded Tools (Desktop)</th>
    <th width="32%">MCP Modal (Mobile)</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/mcp-modal-dark.png" alt="MCP Management modal with relay settings, custom SVG server icons, auto-discovered names, and expanded GitHub tools with schema inspection" width="100%" /></td>
    <td align="center"><img src="docs/screenshots/mcp-modal-mobile.png" alt="Mobile MCP Management modal with expanded tool definitions" width="240" /></td>
  </tr>
  <tr>
    <th width="68%">API Savings &amp; Token Dashboard — <code>/stats</code> (Desktop)</th>
    <th width="32%"><code>/stats</code> Dashboard (Mobile)</th>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/stats-dark.png" alt="API Savings Dashboard with KPI cards and dual-axis Chart.js cost and request trend" width="100%" /></td>
    <td align="center"><img src="docs/screenshots/stats-mobile.png" alt="Mobile responsive API Savings Dashboard" width="240" /></td>
  </tr>
</table>

<details>
<summary><strong>Additional Modal Screenshot — Full Backup &amp; Restore Archive (<code>.zip</code>)</strong></summary>
<br />
<img src="docs/screenshots/backup-modal-dark.png" alt="Backup and Restore modal with Full, Chats Only, and Local Store config ZIP archive export options" width="100%" />
</details>

---

## Key Features

### 💬 Chat, Multi-Provider & Streaming
- **Google Gemini (native)** — via `@google/genai`: streaming responses, extended thinking / reasoning blocks, thought signatures, tool calls, Google Search grounding citations, image generation, TTS voice selection, and file URIs.
- **OpenAI-compatible & Hermes Agent Providers** — add custom OpenAI-, Gemini-, or Hermes-compatible endpoints at runtime with custom headers and automatic model discovery (`providerId::modelName`).
- **Alternate Model & Quick Switch** — keep a secondary model + reasoning preset ready for one-off sends (`Ctrl/Cmd+Shift+Enter`, `Alt+Shift+R`, or long-press send on mobile).
- **Smooth Streaming & Typewriter** — a `requestAnimationFrame` typewriter loop reveals buffered chunks smoothly while `StreamingMarkdown` updates changed blocks live, with optional haptic feedback.
- **Sequential Queue** — send follow-ups while the model is still responding; queued prompts stay editable and execute sequentially.
- **Btw Side Chat** — highlight text to launch an ephemeral floating side chat (`BtwChatWindow`) seeded with the active conversation history and quote (draggable/resizable on desktop, bottom sheet on mobile).
- **Temporary (Incognito) Chats** — in-memory sessions (`utils/temporaryChats.ts`) that never touch IndexedDB or Google Drive and vanish on reload.

### 🧠 Rich Rendering, Thinking & Artifacts
- **Markdown + KaTeX + highlight.js** — copyable LaTeX formulas (preserving raw LaTeX source on copy), syntax-highlighted code blocks with one-click copy, and resizable tables with **copy-as-image** and **copy-as-text** actions.
- **Collapsible `ThoughtBlock`** — smooth grid-row accordion (no native `<details>` jumping) for model reasoning and merged tool-call/tool-result panels.
- **Interactive HTML Artifacts (`ArtifactViewer`)** — fenced `html:artifact` blocks execute in a sandboxed iframe with preview/code toggle, reload, fullscreen, auto-height via `ResizeObserver`, and two-way `window.sendState()` feedback back to the model.
- **Artifacts Gallery** — switch the left sidebar to browse, hover-preview, pin, and jump straight to artifacts across every conversation (`SidebarArtifacts`).
- **Built-in & Custom Skills (`PanelSkills`)** — markdown instruction sets injected into the system prompt, with enable/disable toggles, inline editing, `.md`/`.txt` file import, and the built-in `Rich HTML & Artifacts` skill.
- **Branching, Editing, Quote Jump & Timeline** — edit/delete messages, branch into a new session from any turn, jump back to quoted passages (`useQuoteJump`), inspect grounding sources/citations, and navigate long threads via the virtualized timeline mini-map.

### 🔌 MCP (Model Context Protocol)
- **Streamable HTTP & SSE via Relay** — connect multiple MCP servers through an optional relay proxy such as [GeminiMCPRelay](https://github.com/Kirillka999/GeminiMCPRelay); active server configs and excluded-tool lists travel as Base64-encoded JSON in `x-mcp-*` headers.
- **Standard MCP `icons` & Auto-Named Servers** — supports MCP `icons` (theme-aware SVG/size selection plus custom local image uploads auto-downscaled to compact WebP `<= 48px` or external URLs) and automatically displays server names/titles from `serverInfo` with local override support.
- **Compact Tool-Call Queue Header** — collapsed single-line summary (`Using tools (N)` / `N tool calls`) with a depth-cascaded queue of up to 4 server icons (`+N` overflow) and cached `tool → server` mapping for instant rendering on reload.
- **Schema Inspection & Per-Tool Control** — refresh discovered tools, inspect full JSON input schemas, toggle entire servers on/off, or exclude individual tools.
- **Explicit Cancellation** — hitting Stop fires `POST /v1/mcp/cancel` to the relay so active tool loops terminate promptly.

### 📎 Attachments, Off-Thread Processing & Built-In Editors
- **Broad Format Support** — images, PDFs, Office documents (`DOCX`, `XLSX`, `PPTX`), `EPUB`, `CSV`, audio/video, archives, web links, quotes, **YouTube subtitles** (via optional utils backend), and **in-app camera capture** (`CameraModal`).
- **Web Worker Document Parsing** — `XLSX`, `CSV`, `DOCX`, `EPUB`, and PDF page inspection/splitting run off the main thread in `workers/documents.worker.ts` (in `1.4.0`: 20k-row XLSX pause dropped `507 ms → 69 ms`, 410-message PDF export blocked time dropped `866 ms → 94 ms`; see [CHANGELOG.md](./CHANGELOG.md)).
- **Client-Side Media Optimization** — images compress to JPEG (`1920×1080`, EXIF stripped, original preserved); PDFs larger than 15 MB split automatically into `< 14.5 MB` chunks.
- **Built-In Editors & Viewers** — text/CSV/spreadsheet **table editor** (`FileEditorModal`), **image editor** with draw/crop/replayable undo (`ImageEditorModal`), zoom/pan **media lightbox** (`MessageMediaViewer`), and per-chat **file manager** (`ChatFilesModal`).

### 🎙 Voice, Search & Local-First Organization
- **Real-Time Speech-to-Text** — WebSocket audio dictation with 16 kHz resampling and a live high-DPI waveform (`useAudioRecorder`).
- **Fast Search** — instant in-chat find (`Ctrl/Cmd+F` with highlight & jump navigation) and off-thread cross-session search across titles and messages (`workers/textIndex.worker.ts`).
- **Color-Coded Folders & Virtualized Lists** — create folders (`CategoryModal`), drag/assign chats, pin favorites, browse a virtualized session list (`@tanstack/vue-virtual`), autosave per-session drafts (~500 ms), and monitor IndexedDB / `localStorage` usage.
- **Backup, Config Share & Export** — export/import **Full**, **Chats Only**, or **Local Store (Config)** `.zip` archives off-thread (`BackupModal` + `workers/backup.worker.ts`); share/transfer providers and MCP configs (`ConfigShareModal`); export individual chats as Markdown, plain text, or PDF via a hidden print iframe (thoughts/tool blocks excluded).

### ☁️ Cloud Sync, Sharing & Token Tracking
- **Google Drive Sync & Share Links** — bidirectional sync with timestamp-based conflict resolution, ghost-session cleanup, auto/manual modes, and shareable links (`/c/:token` and `?chat=<id>`).
- **Hybrid Token & Cost Accounting** — zero-network local estimates while typing using language-aware heuristics, retroactively calibrated per session from real provider `promptTokenCount` values.
- **API Savings Dashboard (`/stats`)** — 7-day / 30-day / all-time KPI cards, dual-axis Chart.js trend lines, daily per-model breakdown with pagination, and custom USD per-1M-token pricing (with `> 200k` tier & cache rates) that retroactively recalculates totals.

### 🎨 Theming, Performance & Extras
- **Deep Customization (`ThemeSettings`)** — Light / Dark / Auto modes (applied before first paint to prevent flash), Transparent (glassmorphism) vs. Opaque styles, Haptic Feedback toggle, save/apply/delete custom themes, HSV accent & CSS-variable color picker, per-mode background image/GIF with opacity/blur/size controls, Read Mode, and resizable side panels.
- **Performance-First Architecture** — lazy-loaded modals and heavy libraries (`markdown-it`, provider SDKs, `xlsx`, `jszip`, `pdf-lib`) prefetched while idle (`utils/preload.ts`); Blob request bodies for large prompts; debounced persistence (~1 s DB, ~2 s cloud sync, ~500 ms drafts).
- **Responsive Mobile Shell** — slide-in left/right drawers with dimming backdrops, touch swipe-to-open/close gestures (with iOS back-swipe interception), bottom-sheet `Btw` chat, and adaptive toolbar controls.
- **Playful Extras** — optional seasonal **Snow overlay** (`SnowOverlay` / `PanelSnow`) and draggable **Subway Surfers** mini-game overlay (`SubwaySurfersOverlay`, auto-pauses per visibility setting).

---

## Architecture & Tech Stack

| Layer | Technology |
|---|---|
| **Framework** | Vue 3.5 (`<script setup>`, Composition API) + TypeScript (strict) |
| **Build** | Vite 7 + `scripts/precompress.mjs` (`.br` / `.gz` precompression) |
| **State & Routing** | Pinia 3 · Vue Router 5 |
| **AI SDKs** | `@google/genai` · `openai` (+ Hermes & MCP Relay helpers) |
| **Rendering** | `markdown-it` + `markdown-it-texmath` · KaTeX · `highlight.js` · `marked` |
| **Data & Workers** | IndexedDB · `xlsx` · `jszip` · `pdf-lib` · 3 dedicated Web Workers |
| **UI & Charts** | `lucide-vue-next` · `@tanstack/vue-virtual` · `chart.js` / `vue-chartjs` |

Layering is strictly one-directional:

```text
views/ → components/ → composables/ → stores/ → api/ → utils/ & types/
```

```text
src/
├── main.ts / App.vue       Bootstrap (SW unregister guard) + root shell, shortcuts, gestures
├── router/                 Routes: / · /c/:token · /invite · /join · /stats
├── views/                  ChatView · StatsView
├── components/
│   ├── chat/               ChatWindow · ChatTimeline · BtwChatWindow · input/ · message/ · window/
│   ├── layout/             ChatInterface · header/ · sidebar-left/ · sidebar-right/ · Snow/Subway overlays
│   ├── modals/             ApiKey · Backup · Camera · Category · ChatFiles · ConfigShare · Editors · MCP · Viewer
│   ├── shared/             ModelSelector · FilePreview · BaseSpreadsheet · McpToolIcon · AttachmentThumbnail
│   └── ui/                 Design-system primitives (BaseButton, BaseModal, BaseInput, BaseSwitch, …)
├── composables/            chat/ (generation, tokens, scroll, btw, export, quote jump) · input/ · utilities
├── stores/                 auth · config · chat · sessions · stats · mcp · search · artifacts · ui
├── services/               syncEngine.ts (Google Drive background sync)
├── api/                    gemini.ts · openai.ts · hermes.ts · mcpRelay.ts
├── utils/                  db · drive · documents · markdown · iconUtils · pricing · backup · preload · …
├── workers/                documents.worker · textIndex.worker · backup.worker
├── skills/                 Built-in system-prompt skills (artifacts.md)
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

Open `http://localhost:9000` and enter your API key (plus optional custom base URL) in the modal — credentials remain locally in your browser's `localStorage`.

### Production Build

```sh
npm run build     # Builds dist/ and precompresses .br/.gz assets
npm run preview   # Serves the production build locally
```

### Docker

The two-stage [`Dockerfile`](./Dockerfile) builds the static bundle with `node:20-alpine` and serves it on port `9000` via `nginx:stable-alpine` (`deploy/nginx.conf` handles SPA fallback, immutable hashed assets, and precompressed `.br`/`.gz` files).

```sh
docker build \
  --build-arg VITE_GEMINI_API_BASE_URL=https://generativelanguage.googleapis.com \
  -t ai-web-client .

docker run -d --name ai_web_client -p 9000:9000 ai-web-client
```

> **Note:** `ai-web-client` is intentionally **not a PWA**. `src/main.ts` unregisters any existing service workers on load to prevent stale cached bundles.

---

## Configuration

Copy `.env.example` to `.env` for local builds. All `VITE_*` variables are **inlined at build time** (pass them as Docker `--build-arg`s in production). Every variable except a working API key at runtime is optional.

| Variable | Purpose | Required For |
|---|---|---|
| `VITE_GEMINI_API_BASE_URL` | Gemini API base URL (or compatible gateway/proxy) | Core chat (falls back to built-in default) |
| `VITE_MCP_RELAY_URL` | Default MCP Relay base URL ([GeminiMCPRelay](https://github.com/Kirillka999/GeminiMCPRelay)) for tool discovery & forwarding | MCP tools |
| `VITE_MCP_RELAY_API_KEY` | Default API key for the configured MCP Relay | Authenticated MCP Relay |
| `VITE_UTILS_API_BASE_URL` | Utils backend (YouTube subtitles, audio STT, Drive OAuth) | Subtitles, voice STT, Drive login |
| `VITE_GOOGLE_API_KEY` | Public read-only API key for shared Google Drive files | Public shared-chat reads |

*(Note: `.env.example` and `Dockerfile` also declare `VITE_PROXY_API_BASE_URL` and `VITE_METRICS_API_BASE_URL` as optional legacy build args.)*

See [docs/CONFIGURATION.md](./docs/CONFIGURATION.md) for the full build, nginx, and CI/CD reference.

---

## MCP Setup

To use MCP servers from the browser, run an MCP relay such as [**GeminiMCPRelay**](https://github.com/Kirillka999/GeminiMCPRelay) (Python SDK wrapper & standalone proxy for the Google GenAI SDK), then connect it here:

1. Open the **Configuration** sidebar (top-right arrow button) and click **Manage MCP** (pencil icon under *MCP Servers*).
2. *(Optional)* Configure your **MCP Relay Base URL** and **Relay API Key** (or rely on build-time `VITE_MCP_RELAY_*` defaults).
3. Click **+ Add Server**, select `HTTP` (Streamable HTTP) or `SSE`, enter the server URL, and optionally add auth headers or a custom icon (URL or uploaded image).
4. Leave the name blank to automatically display the server's advertised `serverInfo` name/title, or enter a custom override.
5. Click **Refresh Tools** to discover tools, inspect JSON schemas, and toggle individual servers or tools on/off.

During chat generation, active server configs and excluded tool lists are sent via Base64-encoded JSON in `x-mcp-*` headers, and pressing **Stop** sends `POST /v1/mcp/cancel` to abort active relay tool execution cleanly.

---

## Routes & Keyboard Shortcuts

| Route | View | Description |
|---|---|---|
| `/` | `ChatView` | Main chat interface, folders, sidebars, artifacts, Btw window |
| `/c/:token` | `ChatView` | Shared cloud chat viewer/importer |
| `/invite` · `/join` | `ChatView` | Shared configuration/invite entry routes |
| `/stats` | `StatsView` | Token & API savings dashboard + custom pricing manager |

| Shortcut | Action |
|---|---|
| `Ctrl/Cmd + Enter` | Send message (`+Shift` for alternate model) |
| `Esc` | Stop generation / close topmost modal or overlay |
| `Ctrl/Cmd + F` | In-chat search |
| `Ctrl/Cmd + S` | Force sync active chat to Google Drive |
| `Ctrl/Cmd + P` | Print / export active chat to PDF |
| `Ctrl/Cmd + Alt + N` | New chat (`+Shift` for temporary unsaved chat) |
| `Alt + W` / `Alt + S` | Previous / next session |
| `Alt + R` | Retry last response (`+Shift` for alternate model) |
| `↑` *(empty input)* | Edit last message |

*(The floating `Btw` window supports the same send, `Esc`, `Alt+R`, `Alt+Shift+R`, and `↑` shortcuts while focused.)*

---

## Documentation

- [CHANGELOG.md](./CHANGELOG.md) — release notes & measured `1.4.0` performance benchmarks
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — high-level system design & data flow
- [docs/FEATURES.md](./docs/FEATURES.md) — feature → source file map across all layers
- [docs/STATE.md](./docs/STATE.md) — Pinia stores & reactivity invariants
- [docs/API.md](./docs/API.md) — Gemini/OpenAI transports & token calibration algorithm
- [docs/COMPOSABLES.md](./docs/COMPOSABLES.md) — reusable reactive logic
- [docs/COMPONENTS.md](./docs/COMPONENTS.md) — component tree, views & routing
- [docs/DATA-MODEL.md](./docs/DATA-MODEL.md) — TypeScript types & IndexedDB/Drive persistence
- [docs/CONFIGURATION.md](./docs/CONFIGURATION.md) — env vars, Vite config, Docker & CI/CD
- [docs/GLOSSARY.md](./docs/GLOSSARY.md) — domain terminology
- [AGENTS.md](./AGENTS.md) — conventions & gotchas for AI coding agents (`CLAUDE.md` imports it)

---

## Deployment

Build and run the Docker image directly (see [docs/CONFIGURATION.md](./docs/CONFIGURATION.md#docker)), passing the `VITE_*` variables from `.env` as `--build-arg` values.

## License & Notes

Licensed under the [MIT License](./LICENSE).

`"private": true` in `package.json` is kept solely to prevent accidental `npm publish`. No automated test suite or linter is configured yet; verify changes with `npm run dev` or `npm run build` and test affected flows in a real browser.
