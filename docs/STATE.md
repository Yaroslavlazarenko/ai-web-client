# State Management (Pinia Stores)

All global state lives in Pinia stores under `src/stores/`. There are eight stores.
This document describes each one's responsibility, key state, key actions,
persistence, and the non-obvious behaviors worth knowing before you touch them.

## Dependency graph

```
                    ┌──────────┐
                    │   auth   │  API key, Google Drive OAuth, client id
                    └────┬─────┘
            ┌────────────┼─────────────┐
            ▼            ▼             ▼
       ┌────────┐   ┌──────────┐  (used by chat/sessions for Drive)
       │ config │   │ sessions │   models, sessions CRUD, IndexedDB,
       │        │   │          │   Google Drive sync
       └───┬────┘   └────┬─────┘
           │             │
           └──────┬──────┘
                  ▼
            ┌──────────┐         ┌──────────┐
            │   chat   │────────►│  stats   │  cost / token aggregation
            │ (façade) │         └──────────┘
            └──────────┘
                  ▲
                  │ (read-only)
            ┌──────────┐
            │  search  │  full-text search over chat.messages
            └──────────┘

   Independent:  ┌──────┐  ┌──────┐
                 │  ui  │  │ mcp  │
                 └──────┘  └──────┘
```

`auth` is the root. `chat` is a façade that delegates almost everything to
composables and to `sessions`. `ui`, `mcp` and `search` have no upward dependencies.

---

## auth store (`auth.ts`)

**Responsibility:** API credentials, Google Drive OAuth, and a stable per-browser
client identity for sync.

**Key state**

| Field | Meaning |
|-------|---------|
| `apiKey` | Gemini API key (localStorage `gemini_api_key`) |
| `baseUrl` | API base URL; defaults to `VITE_GEMINI_API_BASE_URL` |
| `showAuthModal` | Whether to show the API-key modal (auto-hidden once a key is set) |
| `googleToken` / `googleEmail` / `tokenExpiry` | Google Drive OAuth access token, account, expiry |
| `clientId` | Stable browser id (`crypto.randomUUID`, persisted) used in Drive sync endpoints |
| `isGoogleSyncing` | Active-sync flag |

**Key actions**

- `setCredentials(key, url)` — store credentials, persist, hide the auth modal.
- `getBackendUrl()` — resolve the proxy/backend URL, repairing `localhost`/`0.0.0.0`.
- `loginWithGoogle()` — open an OAuth popup and **poll the backend every 3 s** (up to
  60 attempts / ~3 min) for the resulting token. Polling is silent and tolerant of
  network errors; it also watches `popup.closed` as an iOS-PWA fallback.
- `ensureValidToken(forceRefresh?)` — refresh the Drive token if it expires within
  5 minutes (or when forced). The 5-minute buffer avoids mid-request expiry.
- `logoutGoogle(notifyBackend?)` / `logout()` — clear tokens; full `logout()` also
  wipes the API key/localStorage and reloads the page.

**Persistence:** localStorage — `gemini_api_key`, `gemini_base_url`,
`google_drive_token`, `google_user_email`, `google_token_expiry`,
`gemini_client_id`. Watchers keep these in sync.

**Gotchas:** the persistent `clientId` is what lets multiple tabs/sessions present
the same identity to the Drive backend; do not regenerate it casually.

---

## config store (`config.ts`)

**Responsibility:** model selection, system prompt, thinking settings, custom
providers, and a handful of global toggles.

**Key state**

| Field | Meaning |
|-------|---------|
| `selectedModelId` | Active model (auto-selected from `sortedModels` if empty) |
| `models` | Available `GeminiModel[]`, fetched from the API and cached 24 h |
| `systemPrompt` | Custom system instruction |
| `thinkingLevel` / `thinkingBudget` | Extended-thinking controls (`-1` budget = unlimited) |
| `titleModelId` | Cheaper model used to auto-generate chat titles (defaults to Flash) |
| `altModelId` / `altThinkingLevel` / `altThinkingBudget` | "Alternate" model for one-off sends |
| `customProviders` | Non-Gemini providers (OpenAI-compatible). `models` is a comma-separated string; `customHeaders` is a JSON string — both need parsing |
| `modelUsageStats` | `modelName → count`, drives `sortedModels` ordering |
| `cloudSyncMode` | `'auto'` or `'manual'` Drive sync strategy |
| `includeCurrentTime` / `includeMessageTime` | Inject time into prompts |
| `useGcsBucket` / `rawDocumentMode` | GCS file storage; raw-PDF mode (gated on GCS) |

**Key getters/actions**

- `sortedModels` — models ordered by usage count, then alphabetically.
- `isBanana` — true when the selected model id contains `-image` (image-gen model).
- `refreshModels(force?)` — fetch the model list; cached 24 h unless forced.
- `recordModelUsage(modelId)` — bump usage count (called when a message is sent).

**Persistence:** ~14 localStorage keys (`gemini_*`). Deep watchers; 24 h model cache.

**Gotchas:** `rawDocumentMode` is force-disabled if `useGcsBucket` is off. The
`chat` store watches `selectedModelId`/`systemPrompt`/`thinkingLevel`/`thinkingBudget`
and writes them onto the current session — **except** the special Notes session,
which ignores these overrides.

---

## chat store (`chat.ts`)

**Responsibility:** the messaging façade. It owns little state directly; instead it
instantiates and re-exports three composables and coordinates session navigation.

**Composables it wraps**

- `useTokenCounter` → `totalSessionTokens`, `promptTokens`, `isCountingTokens`,
  `updateSessionTokens()`, `updatePromptTokens()`, `calibrateSessionTokens()`.
- `useMessageManager` → `editMessage()`, `deleteMessage()`, `updateAttachment()`,
  `deleteAttachment()`, `clearChat()`, `branchChat()`.
- `useChatGenerator` → `isGenerating`, `sendMessage()`, `stopGeneration()`,
  `retry()`, `retryLastMessage()`, `pendingQueue`, and the queued-edit methods.

**Own state / actions**

- Re-exposes `sessions`, `currentSessionId`, `currentSession`, `messages` from the
  `sessions` store via computed refs.
- `createNewChat()` — creates a session, falling back to a Flash-like model if the
  current selection is empty or the Notes pseudo-model.
- `switchSession()`, `deleteSession()`, `nextSession()`, `prevSession()`.
- `generateChatTitle(sessionId)` — LLM-titles a chat using only the **first 3 + last
  3** messages (with an ellipsis) to avoid spending tokens on long histories.
- `copyToNotes(message)` / `openNotes()` — the special read-only **Notes** session.
- `triggerScrollToMessage(id)` — flags a message to scroll to (auto-cleared after 1 s).
- `setPreviewContext(sessionId, messageId)` — context for the search-preview overlay.

**Persistence:** none directly — delegates to `sessions` and `useMessageManager`.

**Gotchas:** the `onTokensUpdate` callback (passed into `useChatGenerator`) receives
`(sessionId, historyTokens, billedInput, billedOutput, newUserTokens, cachedTokens)`
and is the single point where post-generation session metadata + `stats` are updated.

---

## sessions store (`sessions.ts`)

**Responsibility:** the heart of persistence — session CRUD, message load/save to
IndexedDB, and bidirectional Google Drive sync. This is the largest store.

**Key state**

| Field | Meaning |
|-------|---------|
| `sessions` | `shallowRef<ChatSession[]>` |
| `currentSessionId` | Active session (localStorage `gemini_current_session_id`) |
| `currentMessages` | `shallowRef<Message[]>` for the active session |
| `isLoaded` | DB init complete |
| `isCloudSyncing` | Global Drive pull in progress |
| `savingSessions` / `pullingSessions` | Per-session save/pull flags (Maps) |
| `pendingSyncs` | Sessions with a queued (debounced) cloud sync |

**Key actions**

- *Sessions:* `createSession(...)`, `switchSession(id)`, `deleteSession(id, localOnly?)`,
  `touchSession(id, skipCloudSync?)`, `nextSession()`/`prevSession()`,
  `toggleFavorite(id)`, `getOrCreateNotesSession()`.
- *Cloud sync:* `forceSyncToDrive(id)`, `syncAllFromDrive()`, `pullSessionFromDrive(id)`,
  `unlinkFromDrive(id)`, `clearDriveFileId(id)`, `importSharedChat(fileId)`.
- *Messages:* `loadMessagesForSession(id)` (also runs PDF page-count migration),
  `saveDraft(id, text, attachments)`, `saveSessionScroll(id, scrollTop)`.
- *Metadata:* `updateSessionTokenCount`, `updateSessionMeta`, `clearUnreadCount`,
  `incrementUnreadCount`, `addSessionCost`.
- *Persistence internals:* `triggerSave(id)` (debounced ~1 s), `triggerCloudSync(id)`
  (debounced ~2 s), `forceSaveCurrentSession()` (immediate, used on `beforeunload`).

**Persistence:** IndexedDB (`session_{id}` keys + a dedicated `messages` object store
indexed by `sessionId`); localStorage for the current session id; Google Drive for
backup. See [DATA-MODEL.md](./DATA-MODEL.md#persistence).

**Gotchas**

- `sessions`/`currentMessages` are `shallowRef`s mutated by re-assignment; reactivity
  is forced with `triggerRef`. Mutating nested fields in place will not re-render.
- **Conflict resolution** is timestamp-based: a Drive file newer than the local
  `driveModifiedTime` wins and overwrites local.
- `syncAllFromDrive()` also performs **ghost cleanup**: it removes local sessions
  whose Drive file was deleted by another client.
- **Shared-chat import**: if the user can edit the file, the session links to the
  original; otherwise it is copied locally with a "(Shared)" suffix and treated as
  read-only.
- **PDF migration on load**: legacy sessions get their attachment `pageCount`
  back-filled by parsing the base64 PDF — skipped for files > 5 MB to avoid OOM.
- Error handling: a `FILE_INACCESSIBLE` error unlinks the session from Drive; a
  `401` logs the user out.

---

## stats store (`stats.ts`)

**Responsibility:** aggregate API spend and token counts, by day and by model.

**Key state**

- `totalSaved` — cumulative `CostBreakdown` (USD totals + token/request counts).
- `dailyStats` — `Map<YYYY-MM-DD, DailyStat>`, each day holding an aggregate plus a
  per-model `CostBreakdown` sub-map.

**Key actions**

- `addCost(modelId, cost)` — add to the global total, today's bucket, and the
  per-model bucket; increment the request counter.
- `recalculateAllStats()` — recompute every entry from stored token counts using the
  **current** pricing table (used after the user edits custom pricing). Legacy
  entries that have a USD cost but no token counts are preserved as-is.
- `deleteModelStats(modelId)` — drop all entries for a model and recompute totals.

**Persistence:** localStorage `gemini_global_cost_stats` (single JSON blob), deep
watched. The daily bucket key uses the **local** timezone date.

---

## mcp store (`mcp.ts`)

**Responsibility:** Model Context Protocol server configuration and tool discovery.
The app talks to MCP servers through a backend proxy.

**Key state:** `servers` (`McpServerConfig[]`), `proxyUrl` (default
`VITE_MCP_PROXY_URL`), `availableTools`, `excludedTools`, `isFetchingTools`,
`toolsError`.

**Key getters (header encoders):**

- `mcpHeaderValue` — Base64(JSON) of **enabled** servers + headers.
- `mcpAllServersHeaderValue` — Base64(JSON) of **all** servers (for tool discovery).
- `mcpExcludedToolsHeaderValue` — Base64(JSON) of excluded tool names.

**Key actions:** `fetchTools()` (GET `/v1/mcp/tools` with the `X-MCP-Servers` header;
keeps the old list on network error), `addServer`, `removeServer`, `updateServer`,
`toggleServer`, `toggleToolExclusion(toolName, serverName)`.

**Persistence:** localStorage `gemini_mcp_servers`, `gemini_mcp_proxy_url`,
`gemini_mcp_excluded_tools`.

**Gotchas:** if **all** of a server's tools are excluded the server auto-disables;
re-enabling it un-excludes them. Stale excluded-tool entries (tools that no longer
exist) are pruned on each fetch.

---

## search store (`search.ts`)

**Responsibility:** in-memory full-text search over the *current* chat's messages,
with paginated next/prev navigation through matches.

**Key state:** `isActive`, `query`, `activeMatchIndex` (global), `matches`
(`SearchMatch[]`), `totalMatches`.

**Key getters/actions:** `activeMessageIndex`, `activeMessageId`,
`localActiveMatchIndexInMessage`, `nextMatch()`/`prevMatch()` (both wrap around),
`openSearch()`/`closeSearch()`, `computeMatches()`.

**Persistence:** none — recomputed reactively whenever `chat.messages` or the query
changes.

**Gotchas:** plaintext is extracted from rendered HTML via a temporary DOM div
(falling back to `.text`). Matching is case-insensitive and counts overlapping
occurrences. Both global and per-message match counts are tracked so the UI can map
a global index to "match N of message M".

---

## ui store (`ui.ts`)

**Responsibility:** everything visual — sidebars, theme system, modals, read mode,
accessibility toggles, and the Subway Surfers easter-egg settings.

**Key state (grouped)**

- *Sidebars:* `isLeftSidebarOpen`/`isRightSidebarOpen`, widths, dragging flags.
- *Theme:* `themeMode` (`light`/`dark`/`system`), `isSystemDark`, `isDark` (computed),
  `lightSettings`/`darkSettings` (per-theme accent + custom colors + bg image),
  `customThemes`, `currentSettings`, `currentBgAverageColor`, `isBackgroundLight`.
- *Accessibility:* `isReadMode`, `isGlassmorphismEnabled`, `isHapticFeedbackEnabled`.
- *Easter egg:* `isSubwaySurfersMode`, `subwaySurfersVisibility`, `subwaySurfersSpeed`.
- *Modals/dialogs:* `viewingFile`, `fullScreenImage`, `editingFile`,
  `editingImageFile`, `isLinkModalOpen`, `isChatFilesModalOpen`, `renamingSessionId`,
  `isPrinting`, `errorMessage`, and the `onFileSave`/`onImageSave`/`onLinkAttach`
  callback slots.

**Key actions:** `applyFullTheme()`, `applyAccentColor()`, `updateCustomColor()`,
`resetToDefaults()`, `saveCurrentAsTheme()`, `applyCustomTheme()`, `deleteTheme()`,
`updateBgAverageColor(src)` (samples a 1×1 canvas pixel for the dominant background
color, used to pick readable text contrast); `toggleLeft()`/`toggleRight()`/`closeAll()`,
`showError(msg)`, `viewMedia(file)` (routes by type: Word→Google Docs viewer,
PDF→new tab/modal, image→lightbox, else→text editor), `openFileEditor`,
`openImageEditor`, `openLinkModal`.

**Persistence:** ~12+ localStorage keys (`gemini_ui_*`, `ai_client_haptic_feedback`).

**Gotchas:** `applyFullTheme()` runs synchronously at store-creation time (not in
`onMounted`) to avoid a flash of the wrong theme. Read mode saves and restores the
previous sidebar state rather than hard-toggling. A `matchMedia` listener keeps
`isSystemDark` live.

---

## Persistence cheat-sheet

| Store | Backing store | Sync strategy |
|-------|---------------|---------------|
| auth | localStorage (6 keys) | immediate watch |
| config | localStorage (~14 keys) | immediate watch; 24 h model cache |
| chat | — (delegates) | — |
| sessions | IndexedDB + localStorage (current id) + Drive | debounced: save 1 s, cloud 2 s |
| stats | localStorage (1 JSON blob) | deep watch |
| mcp | localStorage (3 keys) | immediate watch |
| search | in-memory | recomputed reactively |
| ui | localStorage (~12 keys) | immediate watch |
