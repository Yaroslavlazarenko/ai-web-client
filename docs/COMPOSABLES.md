# Composables (Logic Layer)

Composables under `src/composables/` hold the app's reusable reactive logic — the
"verbs" to the stores' "nouns". They read stores directly (`useChatStore()`, …) and
return refs/functions for components to bind to. Three groups:

- `chat/` — chat-specific logic (generation, scroll, tokens, export, …)
- `input/` — message composer logic (attachments, audio, drafts)
- top-level — generic UI utilities (clipboard, confirm, zoom/pan, …)

---

## chat/

### useChatGenerator
The core of message generation. Public API: `sendMessage(text, attachments?, useAltModel?)`,
`stopGeneration()`, `retry(messageId)`, `retryLastMessage()`; reactive
`isGenerating`, `generatingMessageId`, `generationStartTime`; and the queue API
(`pendingQueue`, `startEditQueuedItem`, `cancelEditQueuedItem`, `saveEditQueuedItem`,
`deleteQueuedItem`, `checkAndProcessQueue`).

Depends on: `auth`, `config`, `sessions`, `mcp`, `ui` stores; the Gemini/OpenAI APIs;
GCS upload. Key behaviors:

- **Sequential queue.** Sending while busy enqueues the request; the queue drains one
  item at a time after each generation completes. Queued items can be edited/deleted.
- **Typewriter animation.** A `requestAnimationFrame` loop reveals roughly a quarter
  of the not-yet-shown buffer each frame (`Math.max(1, ceil(remaining / 4))`, so it
  catches up faster when far behind, at least 1 char). It only updates `text`; the view
  (`StreamingMarkdown.vue`) renders it block by block. Pauses while text is selected or on a `pause-typewriter`
  event. Emits haptic feedback.
- **Provider resolution.** Splits `providerId::modelName`, parses custom headers JSON,
  picks Gemini vs OpenAI.
- **Attachments.** Awaits upload promises; recovers missing GCS files; compresses and
  re-uploads model-generated images.
- **Finalization.** Converts the reactive message to a plain object (avoids race
  conditions), persists to DB, updates token counts + cost, triggers calibration.

Full send sequence: [ARCHITECTURE.md](./ARCHITECTURE.md#data-flow-sending-one-message).

### useTokenCounter
Session/prompt token counting and calibration. See
[API.md](./API.md#usetokencounter-api) for the full algorithm. Public API:
`updateSessionTokens(force?)`, `updatePromptTokens(text, attachments, force?)`,
`calibrateSessionTokens(exactPromptTokens)`, plus reactive `totalSessionTokens`,
`promptTokens`, `isCountingTokens`.

### useMessageManager
CRUD over messages and attachments. `editMessage(id, newText, newAttachments?)`
(re-renders Markdown for model messages), `deleteMessage(id)`,
`deleteAttachment(messageId, attachmentId)`, `updateAttachment(...)`,
`branchChat(messageId)`. Branching deep-clones history up to a message into a new
session and records bidirectional links (`branchedFrom` / `branchedTo`). All
mutations recreate arrays/objects to trigger Vue reactivity and `touch` the session.

### useChatScroll
Smart scroll for the virtualized timeline. Returns `isAutoScrolling`,
`showScrollDownBtn`, `isPinningAvatar`, plus `handleScroll()`, `scrollToBottom()`,
`restoreScrollPosition()` (by message anchor), `teleportToIndex()`. Sticks to the bottom only within a
30 px threshold; stops auto-scroll once a new response fills the screen so the user
can read from the top while text streams; ignores scrolling inside nested scrollable
elements (code blocks, tables); persists scroll position per session (debounced
200 ms); guards against macOS/iOS overscroll bounce.

### useTimeline
Tracks the message currently in view for the timeline mini-map.
`activeMessageIndex`, `previewIndex`, `updateActiveMessageIndex()`,
`handleTimelineScroll(idx)`, `handleScrollToPrev/Next()`. Bottom-sticks within 10 px;
handles the actively-generating message specially via its DOM marker.

### useHighlight
Search-result highlighting in rendered messages. `applyHighlights()` /
`removeHighlights()` (driven by watchers on the `search` store). Case-insensitive;
skips `<script>`/`<style>`/KaTeX regions; smooth-scrolls to the active match.

### useChatExport
`handleExport('md' | 'txt' | 'pdf')` — formats and downloads the transcript. Strips
`<think>` blocks, sanitizes filenames against path traversal, and converts Markdown
to plaintext for TXT. Uses `printService` for PDF.

### useChatShare
`handleGetShareLink('reader' | 'writer')` — ensures the session exists on Drive,
sets permissions, generates a link and copies it. Refreshes expired tokens; caches
the granted role to avoid re-sharing; falls back to a manual prompt if the clipboard
is unavailable.

---

## input/

### useAttachmentManager
Multi-format upload pipeline. Returns `attachments` and `addFiles(files)`,
`addTextAsFile(text, forceName?)`, `addLinkAsAttachment(url, mimeType)`,
`removeAttachment`, `updateAttachmentContent`, `clearAttachments`, and
`registerContext(textRef?, textareaRef?)` for child-component injection. Behaviors:

- **PDF splitting:** PDFs > 15 MB are split into < 14.5 MB chunks (model size limit).
- **Images:** resized to max 1920×1080, JPEG-converted, EXIF-stripped; both
  compressed and original base64 retained.
- **DOCX/XLSX/EPUB:** extracted to plain text (Excel → CSV per sheet).
- **Binary (audio/video/archives):** kept as base64, uploaded to GCS if enabled.
- **Token counting:** small text files use the fast heuristic; large/binary files are
  counted by a background API call.
- **GCS** is used for non-text files only; text stays local. Supports custom providers.
- Updates a reactive placeholder item in place during async upload to avoid array
  desync.

### useAudioRecorder
Real-time speech-to-text over a WebSocket. Returns `isRecording`, `isTranscribing`,
`error`, `partialText`, `volume`, plus `startRecording()`/`stopRecording()`.
Resamples any input rate to 16 kHz mono via an AudioWorklet PCM processor; volume is
RMS of the Int16 samples; buffers ~50 ms before sending; auto-commits partial text on
disconnect; handles webkit prefixes.

### useAttachmentActions
Thin router to UI modals: `handleEdit(file, onSave)` (image vs text editor) and
`handleView(file)`. Delegates to the `ui` store.

### useDraftSystem
Per-session draft autosave. Returns reactive `text` and `clearDraft()`. Saves the
current draft when switching sessions, debounces autosave (~500 ms), deep-clones
draft attachments on load, and refreshes prompt tokens.

---

## Top-level utilities

| Composable | Purpose / API | Notes |
|------------|---------------|-------|
| `useClipboard` | `copy(text, id?)` → boolean; `isCopied`, `copiedId` | per-item id for lists; ~2 s reset |
| `useConfirm` | `trigger(id, cb)` — two-tap confirm | id-keyed; ~3 s timeout |
| `useEscapeKey` | `useEscapeKey(onEscape, condition?)` | global **stack** — only the top handler fires; capture-phase; auto-unregisters |
| `useFileHandlers` | `isDragging`, `handlePaste` | drag-counter prevents false leave; paste prefers files, then long text (> 1000 chars) |
| `useResizable` | `isDragging`, `startDrag()` | disabled < 768 px; clamps to min/max and ≤ 50 % viewport; at most one step per frame |
| `usePanelMotion` | `usePanelMotion(side, isOpen)` → `el`, `backdrop`, `hasContent`; `warmPanel`, `readyPanels`, `dragPanel`, `releasePanel`, `startResize`, `resizePanel`, `endResize`, `shiftMessages`, `onPanelLayout` | opens, closes, drags and resizes the side panels with transforms only; see below |
| `useZoomPan` | `scale`, `translateX/Y`, `transformStyle`, wheel/drag/touch handlers | zoom toward cursor/pinch center; pan only when scaled; snaps to 1.0 |
| `useImageEditor` | canvas draw/crop/undo; `getBase64Data(mime)` | 8 crop handles + move; history as data-URL snapshots |
| `useStorageStats` | `useStorageStats(isShown?)` → `lsUsage`, `dbUsage`, `formatBytes()` | localStorage summed as `(k+v)*2` bytes (UTF-16); IndexedDB via Storage Estimate; polls 5 s while shown |
| `useCookieManager` | proxy Google-account CRUD | endpoint from `VITE_PROXY_API_BASE_URL`; optimistic updates with rollback |
| `useInfluxMetrics` | `fetchMetrics`, `fetchErrorDetails`, `fetchTimeSeries` | parses CSV; `'reset'` range = last 24 h from Pacific midnight; zero-pads buckets |
| `useYoutubeApi` | `fetchLanguages`, `getSubtitlesText`, `updateServerLib`, `checkMimeType` | filename from `Content-Disposition`; `VITE_UTILS_API_BASE_URL` |

### `usePanelMotion` — side panels

A panel used to change its width while it opened, so the whole chat was laid out and painted
again on every frame. Now the layout changes **once** per movement and everything in between
is a `transform`, which the browser runs apart from the main thread:

- The wrapper is always there, its state is in `data-state`: `closed` (`content-visibility:
  hidden`, out of the layout), `moving` (on top of the chat), `open` (part of the layout; on
  phones it stays on top). `assets/motion.css` has the styles.
- Parts of the chat that make room carry `data-slide="start | center | end"`. The controller
  measures where they are, switches the layout, and lets them glide from the old place to the
  new one, so a movement can be reversed halfway.
- Parts whose text wraps carry `data-slide-fit`; they get their final width at the start of the
  movement instead of wrapping again at its end.
- The content of a panel is created on first use and then kept. It must not rely on being
  mounted when the panel opens: watch `ui.isLeftSidebarOpen` / `isRightSidebarOpen`.

**When you add an element beside the messages** (absolutely placed in the chat column), give it
`data-slide`, otherwise it jumps when a panel opens.

Each composable registers its own global listeners (where applicable) and cleans them
up on unmount — follow that pattern when adding new ones.
