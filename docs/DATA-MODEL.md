# Domain Model, Persistence & Utilities

This document covers the TypeScript domain model (`src/types/chat.ts`), how data is
persisted (IndexedDB, Google Drive, GCS), and the supporting `src/utils/` helpers.

---

## Domain model (`types/chat.ts`)

### Enums

```ts
type Role = 'user' | 'model' | 'error';
type AttachmentType = 'text-file' | 'image' | 'pdf' | 'link' | 'quote' | 'sandbox-link';
```

### `Attachment`

| Field | Meaning |
|-------|---------|
| `id`, `name` | identity |
| `content` | base64 (or extracted text) — the **local** copy |
| `originalContent?` | original, pre-compression copy (images keep both) |
| `type` | `AttachmentType` |
| `mimeType?`, `url?`, `gcsUri?` | MIME type; web URL; **cloud** copy in GCS |
| `uploadStatus?` | `'uploading' \| 'ready' \| 'error'` |
| `uploadPromise?` | settled before a message is sent |
| `sizeBytes?`, `durationSeconds?`, `pageCount?` | media metadata used for token math |
| `tokenCount?` | cached token estimate/exact count |

**Duality:** an attachment can live locally (`content`) and/or in the cloud
(`gcsUri`). Text stays local; images/PDF/binaries go to GCS when the bucket is on.

### `Message`

| Field | Meaning |
|-------|---------|
| `id`, `sessionId`, `role`, `text`, `timestamp` | core |
| `thought?`, `thoughtHtml?`, `thoughtSignature?` | reasoning: raw, rendered, dedup digest |
| `html?` | pre-rendered Markdown for model messages |
| `attachments?` | `Attachment[]` |
| `branchedTo?` | session ids forked from this message |
| `generationTime?` | wall-clock generation duration |
| `sources?` | grounding citations (`Source[]`) |
| `rawParts?` | unprocessed API parts (used by token calibration / debugging) |

### `ChatSession`

Notable fields beyond the obvious `id`/`title`/`model`/timestamps:

- **Model config:** `systemInstruction?`, `thinkingLevel?`, `thinkingBudget?`.
- **Flags:** `isFavorite?`, `isNotes?` (the special read-only Notes session).
- **Cloud sync:** `driveFileId?`, `isCloudSynced?`, `cloudSync?`, `driveOwnerEmail?`,
  `driveModifiedTime?` (exact last-sync time — the conflict-resolution key).
- **Drafts:** `draftText?`, `draftAttachments?` (stored in a record of their own, see
  [IndexedDB](#indexeddb-utilsdbts)).
- **Lineage:** `branchedFrom?` = `{ sessionId, messageId }`.
- **Metrics/cost:** `tokenCount?`, `lastPromptTokens?`, `messageCount?`, `sizeBytes?`,
  `unreadCount?`, `savedCostUSD?` / `savedCostInputUSD?` / `savedCostOutputUSD?`.
- **`charsPerToken?`** — the per-session calibrated ratio (see
  [API.md](./API.md#retroactive-calibration-the-clever-bit)).

### `GeminiModel`

`{ name, displayName, description, supportedActions? }` — metadata for the picker.

---

## Persistence

Three tiers, fastest to slowest:

1. **localStorage** — config + UI prefs (synchronous, small).
2. **IndexedDB** — sessions + messages (the source of truth for chat data).
3. **Google Drive** — optional backup/sync.

GCS is a parallel store for large attachment binaries (not chat data).

### IndexedDB (`utils/db.ts`)

Two object stores in a v2 schema:

- **`keyval`** — generic key-value (session metadata under `session_{id}`, the files of its
  draft under `draftfiles_{id}`, misc config). API: `set`, `setMany`, `get<T>`, `remove`,
  `getAllSessions<T>` (with their draft files).
- **`messages`** — messages, **indexed by `sessionId`**. API: `putMessage`,
  `getMessage`, `getMessagesBySession`, `deleteMessage`, `deleteMessagesBySession`,
  `prefetchMessages`, `restoreChat`, `searchMessages` (fallback without worker), and bulk `putMessagesBulk` / `deleteMessagesBulk` (single
  transaction).

Nuances:

- `onupgradeneeded` migrates v1 → v2. The code alerts the user if another tab blocks
  the upgrade, and closes its connection if a neighbor tab upgrades.
- IndexedDB doesn't guarantee order, so messages are sorted by `timestamp`
  client-side.
- Vue reactivity proxies are stripped before writing (`plainCopy()`).
- The session record is saved on every keystroke pause, so the draft's files are kept apart
  and only written when they change. The record then has their number in `draftFiles`.
  Records from before 1.2.0, with the files inside, are still read.
- `putMessagesBulk` hands over large chats in portions, within one transaction.
- `requestPersistentStorage()` asks the browser not to evict the DB.

### Google Drive (`utils/drive.ts`)

Each cloud-synced session is one JSON file in a "Gemini AI Chats" app folder.

- `getOrCreateAppFolder()` — creates the folder, picking the **oldest** by
  `createdTime` if duplicates exist.
- `saveChatToDrive()` — multipart POST/PATCH (custom boundary: metadata + JSON body).
- `downloadChatsBatch()` — chunked (10 files/chunk), null-filtering per-file failures.
- `loadChatFromDrive()` — tries the auth-protected endpoint first, then falls back to
  public access via the public `VITE_GOOGLE_API_KEY`; detects ownership.
- `shareDriveFile()` — sets public read/write permissions.
- `deleteDriveFile()` — trashes the file.

Nuances: **cache-busting** `_t=${Date.now()}` on every URL (defeats stale PWA/CDN
caches); rate-limit errors are distinguished from access errors (401/403/404).
Conflict resolution and ghost-session cleanup live in the `sessions` store
([STATE.md](./STATE.md#sessions-store-sessionsts)).

### GCS recovery (`utils/gcsUtils.ts`)

- `base64ToBlob()`, `compressImageBase64()` (max 1920×1080, JPEG q≈0.85).
- `ensureGcsFilesExist()` — the recovery pipeline: collect non-text attachments with
  a `gcsUri`, ask the backend which are missing (`checkFilesExist`), re-upload the
  missing ones from local `content`, update `gcsUri`, persist. Returns `false` (and
  warns) if any upload fails. Recovered files get a `${Date.now()}_recovered_` prefix.

---

## Utilities (`src/utils/`)

| File | Responsibility | Notes |
|------|----------------|-------|
| `constants.ts` | Allowed upload MIME types | `ALLOWED_FILE_TYPES` vs `DOCUMENT_FILE_TYPES` (mobile uses `text/*`,`application/*` wildcards so iOS doesn't open the camera) |
| `db.ts` | IndexedDB layer | see above |
| `backup.ts` + `zip.ts` + `workers/backup.worker.ts` | Export and restore as a ZIP archive | up to 4 workers, one chat at a time each; the browser's own compression (`CompressionStream`), JSZip only for archives it cannot read (ZIP64, old browsers). Chats are checked before a restore clears anything |
| `jsonBlob.ts` | JSON with photos in parts | keeps base64 out of the JSON string; requests and Drive uploads go out as a `Blob`, or as text if the browser has no room for one |
| `base64.ts`, `decodeImage.ts`, `compressImage.ts` | Reading, decoding and shrinking files | off the main thread as far as each browser allows |
| `plainCopy.ts` | Deep copy of plain data | same result as a JSON round trip, without copying strings |
| `drive.ts` | Google Drive API | see above |
| `gcsUtils.ts` | GCS recovery / image compression | see above |
| `markdown.ts` (via `markdownLoader.ts`) | `renderMarkdown(text, env)`, `createBlockRenderer()` for growing text | highlight.js (vue→xml fallback), KaTeX `$$`/`$` with copy buttons, code blocks with "Copy code" + typing animation, tables wrapped with "Copy as TSV"; links forced `target=_blank rel=noopener`. Animation delays use a global `Date.now()/1000` clock so they stay in sync across `v-html` re-renders |
| `modelUtils.ts` | Model capability inference | `getModelCapabilities` (thinking type: `level`/`budget`/`none`), `getAllowedThinkingLevels`, `getPdfTokensPerPage` (560 for 3.x+, else 258), `getImageTokens` (1075 vs 258). Parses `gemini-MAJOR(.MINOR)` via regex; blacklists image/vision/embedding/aqa/audio variants |
| `pricing.ts` | Cost calculation | `calculateCost(modelId, billedInput, output, cached)` → `CostBreakdown`; separate input/output/cache rates, volume tier > 200 k input tokens, user overrides via localStorage `gemini_custom_model_pricing`; unknown model → `total: 0` but counts preserved |
| `printService.ts` | Print/PDF export | hidden full-viewport iframe (opacity 0), 800 ms wait for KaTeX CSS then `print()`, 2 s before cleanup; forces exact colors; hides think/tool blocks |
| `tableUtils.ts` | CSV/Excel parse & serialize | `parseCsv` (handles `""` escapes), `extractSheets` (`--- Sheet: Name ---` markers), `serializeTable`, `getColumnLetter` (A…Z, AA…); pads rows to max width |
| `textUtils.ts` | `stripMarkdown(text)` | protects `$$`/`$` math with placeholders, strips Markdown, restores math — used for search/export |

---

## Custom directive

`directives/vResize.ts` — a single shared `ResizeObserver` whose callbacks are stored
in a `WeakMap<Element, () => void>` (auto-cleanup on GC). Registered globally as
`v-resize` in `main.ts`. Usage: `v-resize="onResize"`.
