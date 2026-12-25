# AGENTS.md — `src/composables/` (logic layer)

Reusable reactive logic — the "verbs" to the stores' "nouns". Composables read
stores directly via `useXStore()`. Full reference:
[`../../docs/COMPOSABLES.md`](../../docs/COMPOSABLES.md).

## Where chat logic lives

The `chat` store is a façade over three composables here — put new chat logic in the
right one, not in the store body:
- `chat/useChatGenerator.ts` — generation, streaming, the sequential queue.
- `chat/useTokenCounter.ts` — token counting + calibration.
- `chat/useMessageManager.ts` — message/attachment CRUD, branching.

## Must-know invariants

- **`useChatGenerator` concurrency:** generation is tracked **per session** in
  `activeGenerations` (keyed by `sessionId`). Each run has a `runId`; every async step
  re-checks it's still the active run and bails otherwise — this is how stop/retry/
  new-send abort cleanly. Don't remove these guards.
- **Typewriter buffer split:** `targetText`/`targetThought` = everything received;
  `newMsg.text`/`newMsg.thought` = what's displayed. The rAF loop closes the gap.
  Keep them distinct.
- **Token counting must never throw into the UI** — degrade to a local estimate
  (`useTokenCounter`). And **no network while typing**: `updatePromptTokens` is
  local-only; OpenAI providers skip the count API entirely.
- **Mutating `currentMessages`** (from `useMessageManager`) must rebuild the array /
  message objects so the `sessions` store's `shallowRef` reactivity fires.
- **`useChatScroll` programmatic moves** are gated by `isTeleporting` / `isRestoring`
  so they aren't misread as the user scrolling away, and scroll is driven through
  **both** the virtualizer and raw `scrollTop`, re-applied across animation frames
  (the virtualizer re-measures async). Don't bypass the gates or collapse the
  re-applies, or auto-stick and position-restore will break.

- **`usePanelMotion`:** layout changes once per movement, everything else is a transform. Read
  positions before `setState`, never per frame, and keep `settle()` the only place where a
  movement ends.

## Conventions

- Register global listeners where needed, but **clean them up on unmount**
  (`onBeforeUnmount` / `onUnmounted`) — follow the existing pattern.
- Functional Cyrillic is intentional and must stay: `/[а-яА-Я]/` (Cyrillic detection
  for token heuristics) in `useTokenCounter`/`useAttachmentManager`, and the
  `.includes('2 ГБ')` backend-error match in `useAttachmentManager`.
- Custom providers are split on `::` (`providerId::modelName`); MCP adds `x-mcp-*`
  headers — both handled in `useChatGenerator`.
