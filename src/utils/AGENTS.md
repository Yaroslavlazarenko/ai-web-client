# AGENTS.md — `src/utils/` (helpers)

The bottom layer: pure-ish helpers. **Don't import stores or components** here. Full
reference: [`../../docs/DATA-MODEL.md`](../../docs/DATA-MODEL.md).

## Must-know gotchas

- **`db.ts` strips Vue proxies** (`plainCopy.ts`) before every IndexedDB write — keep
  that, or structured-clone will throw on reactive objects. Copy plain data with
  `plainCopy()`, never with `JSON.parse(JSON.stringify())`: the result is the same, but
  strings (base64 photos) are shared instead of written out and parsed again.
- **Draft files** are stored under `draftfiles_{id}`, apart from the `session_{id}` record,
  which is saved all the time. `db.ts` splits and joins them; nothing else should know.
  Two object stores: `keyval` (sessions/config) and `messages` (indexed by
  `sessionId`); messages are sorted by timestamp client-side.
- **Every message write goes through `db.ts`**, which announces it (`dbChanges.ts`). The
  text index worker, prefetched chats and other tabs rely on that to stay current.
- **Never read all messages on the main thread:** they carry their attachments, hundreds of
  MB for a long-time user. Use `textIndex.ts` (worker) for anything across chats.
- **`imageThumbnail.ts`** — previews never get the full base64 picture as `src`.
- **Files and photos must not hold up the page:** decode with `decodeImage.ts` (the way that
  is free in Chrome blocks Firefox, and the reverse), read files with `blobToBase64()`
  (`base64.ts`; `FileReader` strings are slow to store in Firefox), and send request bodies
  that may contain photos or long texts through `jsonBody()` / `toBody()` (`jsonBlob.ts`).
- **Documents** (`documents.ts`) are read in a worker through `documentReader.ts`. Don't call
  xlsx or pdf-lib on the main thread: a large spreadsheet blocks it for a second.
- **Backups** (`backup.ts`, `zip.ts`, `workers/backup.worker.ts`): one chat at a time per
  worker. Never collect all chats in memory; a full history is hundreds of MB. Don't pass
  chats through Blobs or `Response.blob()` either: the browser's store for them is limited,
  and with little free disk space a backup made that way never ends.
- **`drive.ts` conventions:** `_t=${Date.now()}` cache-busters on every URL (defeats
  stale PWA/CDN caches), and errors normalized to the `401_UNAUTHORIZED` /
  `FILE_INACCESSIBLE` sentinels the `sessions` store branches on. Distinguish rate
  limits (429 / "rate" 403) from access errors so a transient throttle doesn't unlink.
- **`modelUtils.ts` + `pricing.ts` are the source of truth** for per-model token
  costs (image 1075/258, PDF page 560/258), thinking type (`level` vs `budget`), and
  USD pricing tiers. Update here, not at call sites.
- **`markdown.ts`** is heavy: load it through `markdownLoader.ts`. `createBlockRenderer()`
  must produce exactly what `renderMarkdown()` does for the whole text. For lists, tables
  and open code it also returns `pieces`, which `StreamingMarkdown.vue` updates one by one.
- **`markdown.ts`** anchors code-block animation delays to a global `Date.now()/1000`
  clock so they stay in sync across `v-html` re-renders — don't switch to per-render
  timing.
- **`textUtils.stripMarkdown`** protects `$$`/`$` math with placeholders before
  stripping and restores it after — preserve that ordering.
