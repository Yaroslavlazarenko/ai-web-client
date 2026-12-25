# Changelog

Versions of the site, newest first. Timings are medians on a real history of 255 chats and
4,308 messages (645 MB), old and new version measured side by side.

## 1.1.0 — 2026-12-25

A release about speed: the same features, far less waiting.

### Faster

- **First load:** the first screen needs 206 KB instead of 1,263 KB. Dialogs, provider SDKs,
  the Markdown renderer and file libraries are fetched in the background or on first use.
- **Search in all chats** runs outside the page: 195 ms instead of 2.6 s in Chrome, 186 ms
  instead of 4.3 s in Firefox. The first search shows results while it is still reading
  older chats.
- **Streaming answers** re-render only the part that changed: 58 instead of 29 frames per
  second, and typing during an answer reacts in 13 ms instead of 63 ms.
- **Opening a chat** no longer lays the page out once per message. A chat with 55 MB of photos
  opens in 0.23 s instead of 0.93 s, because previews are real thumbnails now.
- **Startup:** the last chat appears in 182 ms instead of 249 ms (Chrome), 252 ms instead of
  447 ms (Firefox).
- **Search inside a chat** reacts in 37 ms instead of 262 ms.
- Assets are compressed once at build time (brotli and gzip).

### Fixed

- Firefox: the app no longer hangs on the loading screen until the storage permission prompt
  is answered.
- Returning to a chat restores the same message; before, the position could drift.
- No white flash before the dark theme is applied.
- A tab left open during an update now says that a reload is needed instead of failing silently.

### Security

- The built-in MCP relay key is gone from the public bundle.

### For developers

- New: `deploy/nginx.conf`, `scripts/precompress.mjs`, `src/workers/textIndex.worker.ts`.
  See `AGENTS.md` for the rules on on-demand loading and reading across chats.

## 1.0.0

Everything before the changelog was started (up to commit `7c3f4a3`).
