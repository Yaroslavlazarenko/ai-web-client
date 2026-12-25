# AGENTS.md — `src/stores/` (Pinia stores)

Guidance for working in the global-state layer. Full reference:
[`../../docs/STATE.md`](../../docs/STATE.md).

## Must-know gotchas

- **`chat.ts` is a façade.** It owns almost no state — it composes
  `useTokenCounter` / `useMessageManager` / `useChatGenerator` and re-exports them.
  Put new generation / token / message logic in those composables, **not** here.
- **`sessions.ts` uses `shallowRef` + `triggerRef`** for `sessions` and
  `currentMessages`. Update them by **re-assignment** (spread into a new array). The
  repeated `sessions.value[i] = {...s}; sessions.value = [...sessions.value];
  triggerRef(sessions)` dance is intentional — **do not** "simplify" it to in-place
  nested mutation, which will **not** re-render `v-for` lists.
- **Persistence is debounced** — use `triggerSave` (~1 s → IndexedDB) and
  `triggerCloudSync` (~2 s → Drive). Never add synchronous per-keystroke writes; a
  `beforeunload` handler force-saves the current session.
- **Drive errors are sentinels.** `401_UNAUTHORIZED` → log out; `FILE_INACCESSIBLE`
  → unlink the session. Preserve that mapping when touching sync code.

## Conventions

- New persisted fields need a `watch` that writes to a `gemini_*` (or `gemini_ui_*`)
  localStorage key — follow the existing pattern in each store.
- Dependency direction: `auth` is the root; `config`/`sessions` sit above it; `chat`
  orchestrates; `stats` is a leaf; `ui`/`mcp`/`search` are independent. Don't
  introduce import cycles.
- The **Notes** session (`isNotes`) ignores config auto-sync — keep that exception
  when editing the config→session mirroring watchers in `chat.ts`.
- Vue proxies are stripped before IndexedDB writes (handled in `utils/db.ts`); don't copy
  the data before `db.set`/`db.putMessage`, they take a snapshot at once.
