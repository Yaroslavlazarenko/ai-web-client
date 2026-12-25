# Features → Implementation Map

This is the capstone reference: every user-facing feature mapped to the files that
implement it, across the layer stack (view → component → composable → store → api →
util). Pair it with the in-code docstrings — each file named here carries a
header docstring describing it in detail. For the architectural big picture start
with [ARCHITECTURE.md](./ARCHITECTURE.md); for jargon see [GLOSSARY.md](./GLOSSARY.md).

Layer legend: **V** view · **C** component · **X** composable · **S** store ·
**A** api · **U** util.

---

## 1. Sending & generating messages

The spine of the app. See the end-to-end sequence in
[ARCHITECTURE.md](./ARCHITECTURE.md#data-flow-sending-one-message).

| Piece | File | Layer |
|-------|------|-------|
| Composer input, Enter-to-send | `components/chat/input/ChatInput.vue`, `ChatInputActions.vue` | C |
| Public `sendMessage`/`stopGeneration`/`retry` | `stores/chat.ts` (façade) | S |
| Generation engine, streaming, typewriter, queue | `composables/chat/useChatGenerator.ts` | X |
| Gemini streaming transport | `api/gemini.ts` → `generateResponseStream` | A |
| OpenAI-compatible streaming | `api/openai.ts` → `generateOpenAIResponseStream` | A |
| Live Markdown render during stream | `chat/message/StreamingMarkdown.vue` + `utils/markdown.ts` → `createBlockRenderer` | C/U |

**Nuances:** sends while busy are **queued** (sequential, editable — not merged); the
typewriter reveals ~¼ of the remaining buffer per frame via `requestAnimationFrame`;
empty aborted/errored model messages are deleted to keep state clean; haptics fire
per character when enabled.

---

## 2. Token accounting & cost

Accurate counts with **no extra network while typing**, plus retroactive calibration.
Full algorithm: [API.md](./API.md#token-accounting).

| Piece | File | Layer |
|-------|------|-------|
| Session/prompt counting + calibration | `composables/chat/useTokenCounter.ts` | X |
| Exact API token count (Gemini) | `api/gemini.ts` → `countTokens` | A |
| Per-model token costs (image/PDF rates, thinking type) | `utils/modelUtils.ts` | U |
| USD pricing (tiers, cache rate, custom pricing) | `utils/pricing.ts` | U |
| Cost aggregation (daily / per-model) | `stores/stats.ts` | S |
| Live token counter UI | `components/layout/header/HeaderTokenCounter.vue` | C |
| Cost dashboard + custom pricing manager | `views/StatsView.vue` | V |

**Nuances:** OpenAI providers skip the count API (local-only); calibration back-fits
`session.charsPerToken` from each real prompt count; Cyrillic compresses better, so
the heuristic divisor is language-aware.

---

## 3. Sessions, persistence & navigation

Local-first IndexedDB storage with debounced saves.

| Piece | File | Layer |
|-------|------|-------|
| Session CRUD, message load/save, debounced persistence | `stores/sessions.ts` | S |
| IndexedDB layer (keyval + messages stores, migrations) | `utils/db.ts` | U |
| Session list (virtualized), favorites, action menu | `components/layout/sidebar-left/SidebarSessions.vue` | C |
| New chat / switch / next-prev | `stores/chat.ts` → `createNewChat`, `switchSession`, … | S |
| Drafts (per-session autosave) | `composables/input/useDraftSystem.ts` | X |
| Storage usage indicator | `components/layout/sidebar-left/SidebarStorage.vue` + `composables/useStorageStats.ts` | C/X |

**Nuances:** `sessions`/`currentMessages` are `shallowRef`s updated by re-assignment
(+`triggerRef`); saves debounce ~1 s, a `beforeunload` handler force-saves; legacy
PDFs get their page count back-filled on load (skipped > 5 MB to avoid OOM).

---

## 4. Cloud sync & sharing (Google Drive)

| Piece | File | Layer |
|-------|------|-------|
| Bidirectional sync, conflict resolution, ghost cleanup | `stores/sessions.ts` → `forceSyncToDrive`, `syncAllFromDrive`, … | S |
| Drive REST helpers (folder, multipart upload, batch download) | `utils/drive.ts` | U |
| Share link + permissions | `composables/chat/useChatShare.ts` | X |
| Cloud-sync settings panel | `components/layout/sidebar-right/PanelCloudSync.vue` | C |
| OAuth token (popup + backend polling) | `stores/auth.ts` → `loginWithGoogle`, `ensureValidToken` | S |
| Shared-chat import (`?chat=<id>`) | `App.vue` + `stores/sessions.ts` → `importSharedChat` | C/S |

**Nuances:** conflicts resolved by `driveModifiedTime`; `401`→logout,
`FILE_INACCESSIBLE`→unlink; cache-busting `_t=` on every Drive URL; can't-edit shares
import as read-only "(Shared)" copies.

---

## 5. Attachments & files

| Piece | File | Layer |
|-------|------|-------|
| Upload pipeline (images/PDF/DOCX/XLSX/EPUB/binary), token counting | `composables/input/useAttachmentManager.ts` | X |
| Reading documents off the main thread | `utils/documentReader.ts` + `workers/documents.worker.ts` + `utils/documents.ts` | U |
| Attachment previews in composer | `components/chat/input/ChatAttachmentGrid.vue`, `components/shared/FilePreview.vue` | C |
| Attachment grid in messages | `components/chat/message/parts/MessageAttachments.vue` | C |
| GCS presigned upload / existence check | `api/gcs.ts` | A |
| GCS recovery + image compression | `utils/gcsUtils.ts` → `ensureGcsFilesExist`, `compressImageBase64` | U |
| Bucket settings | `components/layout/sidebar-right/PanelBucketUpload.vue` | C |
| Per-chat file manager | `components/layout/sidebar-right/PanelChatFiles.vue`, `components/modals/ChatFilesModal.vue` | C |
| Attach YouTube subtitles | `components/modals/AttachLinkModal.vue` + `composables/useYoutubeApi.ts` | C/X |

**Nuances:** images → 1920×1080 JPEG (EXIF stripped, original kept); PDFs > 15 MB split
into < 14.5 MB chunks; non-text → GCS when enabled, text stays local; missing bucket
files are re-uploaded from local content before each generation.

---

## 6. Voice input

| Piece | File | Layer |
|-------|------|-------|
| Real-time speech-to-text (WebSocket, 16 kHz resample, waveform) | `composables/input/useAudioRecorder.ts` | X |
| Record button + waveform UI | `components/chat/input/ChatInputActions.vue` | C |

---

## 7. Message rendering

| Piece | File | Layer |
|-------|------|-------|
| Message container (avatar, header, actions, edit, branches) | `components/chat/message/ChatMessage.vue` | C |
| Markdown + KaTeX + highlighted code + tables | `components/chat/message/MarkdownContent.vue` + `utils/markdown.ts` | C/U |
| Reasoning / tool-call panel | `components/chat/message/ThoughtBlock.vue` | C |
| Actions (copy/edit/delete/branch), mobile menu | `MessageActions.vue`, `MobileMessageMenu.vue` | C |
| Sources / citations | `components/chat/message/parts/MessageSources.vue` | C |
| Branch navigation | `components/chat/message/parts/MessageBranches.vue` | C |
| Edit / delete / branch logic | `composables/chat/useMessageManager.ts` | X |

**Nuances:** model messages cache pre-rendered `html`; thoughts/tool blocks are
collapsible and excluded from exports; KaTeX copy preserves LaTeX source.

---

## 8. Search

| Piece | File | Layer |
|-------|------|-------|
| In-chat find (next/prev, match counts) | `stores/search.ts` | S |
| Highlight matches in a message | `composables/chat/useHighlight.ts` | X |
| In-chat search bar | `components/chat/window/ChatLocalSearch.vue` | C |
| Cross-session search (titles + messages) | `components/layout/sidebar-left/SidebarSearch.vue` + `utils/textIndex.ts` + `workers/textIndex.worker.ts` | C/U |
| Search-result preview overlay | `components/chat/window/SearchPreviewOverlay.vue` | C |

---

## 9. Scrolling & timeline

| Piece | File | Layer |
|-------|------|-------|
| Virtualized message list | `components/chat/ChatWindow.vue` (`@tanstack/vue-virtual`) | C |
| Smart auto-scroll, position persistence, idle button | `composables/chat/useChatScroll.ts` | X |
| Timeline mini-map + jump nav | `components/chat/ChatTimeline.vue` + `composables/chat/useTimeline.ts` | C/X |
| Scroll-to-bottom button | `components/chat/window/ChatScrollButton.vue` | C |

---

## 10. Models, providers & MCP

| Piece | File | Layer |
|-------|------|-------|
| Model list (24 h cache), selection, usage sort | `stores/config.ts` | S |
| Model picker UI | `components/shared/ModelSelector.vue` | C |
| Model + alt-model + thinking panels | `components/layout/sidebar-right/PanelTitleModel.vue`, `PanelReasoning.vue` | C |
| Custom providers (`id::model`) | `stores/config.ts` + `components/layout/sidebar-right/PanelCustomProviders.vue` | S/C |
| System prompt + time injection | `components/layout/sidebar-right/PanelSystemPrompt.vue` | C |
| MCP servers, tool discovery, Base64 headers | `stores/mcp.ts` + `PanelMcpServers.vue` + `components/modals/McpManagementModal.vue` | S/C |

---

## 11. Theming, layout & accessibility

| Piece | File | Layer |
|-------|------|-------|
| Theme system, sidebars, modals, read mode, haptics | `stores/ui.ts` | S |
| Theme settings UI | `components/layout/header/ThemeSettings.vue` | C |
| Sidebar resize | `composables/useResizable.ts` | X |
| Global Escape stack | `composables/useEscapeKey.ts` | X |
| Drag-drop / paste | `composables/useFileHandlers.ts` | X |
| Theme variables / CSS | `assets/variables.css`, `assets/themes/{light,dark}.css` | — |

**Nuances:** theme applied synchronously at store creation (no flash); read mode saves
and restores sidebar state; background-image dominant color drives text contrast.

---

## 12. Editors & viewers (modals)

| Piece | File | Layer |
|-------|------|-------|
| Modal slots + callbacks dispatch | `stores/ui.ts` → `openFileEditor`, `openImageEditor`, `viewMedia`, … | S |
| Text/table editor | `components/modals/FileEditorModal.vue` + `file-editor/{TextEditor,TableEditor}.vue` | C |
| Image editor (draw/crop/undo) | `components/modals/ImageEditorModal.vue` + `image-editor/*` + `composables/useImageEditor.ts` | C/X |
| Media viewer (image lightbox, table, text) | `components/modals/MessageMediaViewer.vue` + `media-viewer/*` | C |
| Zoom/pan for viewers | `composables/useZoomPan.ts` | X |
| Spreadsheet parsing/serialization | `utils/tableUtils.ts` | U |

---

## 13. Export & print

| Piece | File | Layer |
|-------|------|-------|
| Export MD / TXT / PDF | `composables/chat/useChatExport.ts` | X |
| Export menu | `components/layout/header/HeaderExportMenu.vue` | C |
| Print/PDF rendering (hidden iframe) | `utils/printService.ts` | U |
| Markdown→plaintext (math-preserving) | `utils/textUtils.ts` | U |

---

## 14. Proxy operations (cookies & metrics)

These power the optional helper backends, not the core chat.

| Piece | File | Layer |
|-------|------|-------|
| Cookie/account manager page | `views/CookiesView.vue` + `components/settings/CookieManager.vue` + `composables/useCookieManager.ts` | V/C/X |
| Metrics/telemetry dashboard | `views/MetricsView.vue` + `composables/useInfluxMetrics.ts` | V/X |

---

## 15. Easter egg

| Piece | File | Layer |
|-------|------|-------|
| Subway Surfers floating game overlay | `components/layout/SubwaySurfersOverlay.vue` + `PanelSubwaySurfers.vue` | C |
| Game assets | `public/subwaysurf/` | — |

**Nuances:** auto-pauses while the model generates (per the visibility setting),
controlled via `postMessage`; draggable window + minimized FAB.

---

## Bootstrap & cross-cutting

| Piece | File |
|-------|------|
| App bootstrap (SW unregister, Pinia/router, `v-resize`) | `main.ts` |
| Root shell (shortcuts, gestures, layout, shared import) | `App.vue` |
| Routing | `router/index.ts` |
| Shared ResizeObserver directive | `directives/vResize.ts` |
| Domain model (types) | `types/chat.ts` |
