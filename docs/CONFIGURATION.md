# Configuration, Build & Deployment

## Environment variables

All build-time config is provided as Vite `VITE_*` env vars (see `.env.example`).
Because Vite inlines these at build time, in production they are passed as Docker
**build args** (see below), not runtime env.

| Variable | Purpose | Default / example |
|----------|---------|-------------------|
| `VITE_GEMINI_API_BASE_URL` | Gemini API base (or a proxy) | `https://generativelanguage.googleapis.com` |
| `VITE_PROXY_API_BASE_URL` | Cookie/account proxy backend | `https://api.example.com` |
| `VITE_YT_API_BASE_URL` | YouTube subtitle service | `http://localhost:8000` |
| `VITE_GOOGLE_CLIENT_ID` | OAuth 2.0 client id (Drive login) | — |
| `VITE_GOOGLE_API_KEY` | Public API key for public Drive reads | — |
| `VITE_GROQ_API_KEY` | Optional Groq provider key | — |
| `VITE_METRICS_API_BASE_URL` | InfluxDB metrics query endpoint | `https://metrics.example.com/api/metrics/query/` |
| `VITE_MCP_PROXY_URL` | MCP proxy base URL | — |

Most of these have sensible in-code fallbacks; the app runs with only an API key
entered at runtime (stored in localStorage) for basic Gemini chat. The external
backends (proxy, metrics, YouTube, MCP) are optional and only power the matching
features.

---

## Local development

```sh
npm install
npm run dev      # Vite dev server on http://localhost:9000
```

`vite.config.js` notable settings:

- **`@` alias** → `src/`.
- Dev server on **port 9000**, `strictPort`, `host: 0.0.0.0`, **polling watch**
  (`usePolling: true`) and `hmr.clientPort: 9000` — tuned for running inside Docker.
- **Manual chunking** to keep bundles cache-friendly:
  `vendor-excel` (xlsx/jszip), `vendor-highlight` (highlight.js), `vendor-katex`
  (katex), `vendor-core` (vue/pinia/router), `vendor-libs` (everything else).
  Chunk-size warning bumped to 800 kB.

`tsconfig.json`: ESNext target, `bundler` module resolution, strict mode, no emit
(Vite transpiles; tsc only type-checks).

Other scripts: `npm run build` (production build to `dist/`), `npm run preview`
(serve the built output).

Node engines: `^20.19.0 || >=22.12.0`.

---

## Docker

### Production (`Dockerfile`)

Two stages:

1. **build-stage** (`node:20-alpine`) — `npm install`, accept all `VITE_*` values as
   `ARG`s, promote them to `ENV` so Vite inlines them, then `npm run build`.
2. **runtime** (`nginx:stable-alpine`) — serves `/dist` on **port 9000** with an
   inline nginx config that:
   - caches hashed assets under `/assets/` for **1 year** (`immutable`),
   - sets `no-store` on `index.html`,
   - caches everything else 1 day,
   - SPA-routes via `try_files $uri $uri/ /index.html`.

### Development (`Dockerfile.dev`)

`node:20-alpine` running `npm run dev -- --host` on port 9000, intended for a
mounted-volume dev workflow.

---

## CI/CD (`.github/workflows/deploy-production.yml`)

Triggered on push to `master` (or manual `workflow_dispatch`). A commit message
containing `[skip-deploy]` skips the whole pipeline. `concurrency` cancels superseded
runs. Three jobs:

1. **build-and-push** — Docker Buildx build with GHA cache; injects the `VITE_*`
   secrets as build args; pushes `…/gemini-cluster:frontend-prod` to Docker Hub.
2. **deploy-to-server** — SSH to the VPS, `docker pull`, and if the `frontend-chat`
   container is running, recreate it via `docker-compose.prod.yml` and restart nginx;
   prune dangling images.
3. **notify** — Telegram success/failure message (actor + commit + run link).

Required GitHub secrets: `DOCKERHUB_USERNAME`, `DOCKERHUB_TOKEN`, all `VITE_*`
values, `VPS_HOST`/`VPS_USERNAME`/`VPS_SSH_KEY`, `TELEGRAM_CHAT_IDS`,
`TELEGRAM_BOT_TOKEN`.

---

## Service worker note

The app is **not** a PWA anymore. `main.ts` actively unregisters any existing service
workers on every load to prevent stale cached bundles (a past PWA build cached
since-removed batch-request logic). Several network helpers also append
`_t=${Date.now()}` cache-busters for the same reason.
