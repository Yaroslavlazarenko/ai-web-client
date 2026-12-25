# AGENTS.md — `src/utils/` (helpers)

The bottom layer: pure-ish helpers. **Don't import stores or components** here. Full
reference: [`../../docs/DATA-MODEL.md`](../../docs/DATA-MODEL.md).

## Must-know gotchas

- **`db.ts` strips Vue proxies** (`JSON.parse(JSON.stringify(...))`) before every
  IndexedDB write — keep that, or structured-clone will throw on reactive objects.
  Two object stores: `keyval` (sessions/config) and `messages` (indexed by
  `sessionId`); messages are sorted by timestamp client-side.
- **Every message write goes through `db.ts`**, which announces it (`dbChanges.ts`). The
  text index worker, prefetched chats and other tabs rely on that to stay current.
- **Never read all messages on the main thread:** they carry their attachments, hundreds of
  MB for a long-time user. Use `textIndex.ts` (worker) for anything across chats.
- **`imageThumbnail.ts`** — previews never get the full base64 picture as `src`.
- **`drive.ts` conventions:** `_t=${Date.now()}` cache-busters on every URL (defeats
  stale PWA/CDN caches), and errors normalized to the `401_UNAUTHORIZED` /
  `FILE_INACCESSIBLE` sentinels the `sessions` store branches on. Distinguish rate
  limits (429 / "rate" 403) from access errors so a transient throttle doesn't unlink.
- **`modelUtils.ts` + `pricing.ts` are the source of truth** for per-model token
  costs (image 1075/258, PDF page 560/258), thinking type (`level` vs `budget`), and
  USD pricing tiers. Update here, not at call sites.
- **`markdown.ts`** is heavy: load it through `markdownLoader.ts`. `createBlockRenderer()`
  must produce exactly what `renderMarkdown()` does for the whole text.
- **`markdown.ts`** anchors code-block animation delays to a global `Date.now()/1000`
  clock so they stay in sync across `v-html` re-renders — don't switch to per-render
  timing.
- **`textUtils.stripMarkdown`** protects `$$`/`$` math with placeholders before
  stripping and restores it after — preserve that ordering.
