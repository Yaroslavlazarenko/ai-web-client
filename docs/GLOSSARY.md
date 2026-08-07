# Glossary

Domain terms and jargon used throughout the codebase and docs. Most map to a
concrete file — see [FEATURES.md](./FEATURES.md) for the file-level map.

### Alt model
A second, separately-configured model + thinking settings used for one-off "send with
the alternate model" actions, kept alongside the primary selection in `config`
(`altModelId`, `altThinkingLevel`, `altThinkingBudget`). UI: `PanelTitleModel.vue`.

### Banana model
Internal nickname for an **image-generation** model — `config.isBanana` is true when
the selected model id contains `-image`. Switches the UI into image-output mode.

### Branch
A fork of a conversation at a specific message into a new session. Recorded
bidirectionally: `branchedFrom` on the new session and `branchedTo` on the source
message. Created by `useMessageManager.branchChat`.

### Calibration (retroactive)
Using the **exact** prompt token count returned by a real generation to back-fit a
per-session `charsPerToken` ratio, so future local token estimates get more accurate
without extra API calls. See [API.md](./API.md#retroactive-calibration-the-clever-bit).

### charsPerToken
The divisor in the local text-token estimate (`tokens = ceil(chars / charsPerToken)`).
Starts from language/content-aware defaults and is refined per session by calibration.

### Custom provider
A user-defined API endpoint (Gemini- or OpenAI-compatible) configured at runtime.
Addressed in model ids as `providerId::modelName`. Stored in `config.customProviders`.

### Drive file id
The Google Drive file backing a cloud-synced session (`session.driveFileId`). Absent =
local-only. See also **Ghost session**, **driveModifiedTime**.

### driveModifiedTime
The exact timestamp of a session's last Drive sync — the **conflict-resolution key**:
a remote file newer than this wins on the next pull.

### Ghost session
A local session whose Drive file was deleted by another client. Detected and unlinked
during `syncAllFromDrive` so it doesn't keep trying to sync to a missing file.

### Glassmorphism
The translucent blurred-panel UI style, toggled by `ui.isGlassmorphismEnabled` (adds/
removes the `opaque-interface` class on `<html>`).

### GCS (Google Cloud Storage) bucket
Optional object storage for large attachment binaries. The browser uploads via
**presigned URLs** minted by a backend (it never holds GCS credentials). Missing files
are re-uploaded from local content by `ensureGcsFilesExist` before each generation.

### Known vs unknown tokens
In calibration: **known** = tokens that already have an exact/formula count (media,
already-counted attachments); **unknown** = characters whose token cost is being
inferred (message text, thoughts, small text files, system prompt).

### MCP (Model Context Protocol)
A protocol for exposing external tools to the model. The app talks to MCP servers
through a proxy; server config and excluded-tool lists are passed as **Base64-encoded
JSON** in `x-mcp-servers` / `x-mcp-excluded-tools` headers. Store: `mcp.ts`.

### Notes session
A special read-only `isNotes` session used as a scratchpad. It ignores config
auto-sync (model/prompt/thinking don't override it). Messages are copied into it via
`chat.copyToNotes`.

### Optimistic UI
Inserting the user message and an empty model message into the timeline *before*
network work completes, so the UI feels instant. Empty messages are removed if the
generation produced nothing.

### Pending queue
The sequential queue of messages submitted while the model is busy. They run one at a
time (not merged) and can be edited/deleted while waiting. In `useChatGenerator`.

### Raw document mode
Sends PDFs as raw files via GCS rather than extracting text. Requires the GCS bucket
to be enabled (`config.rawDocumentMode`, gated on `config.useGcsBucket`).

### Read mode
A distraction-free fullscreen reading mode that hides both sidebars (saving and
restoring their prior state). `ui.isReadMode`.

### shallowRef + triggerRef
The performance pattern in the `sessions` store: large arrays (`sessions`,
`currentMessages`) are shallow refs updated by **re-assignment** (spread), with
reactivity forced via `triggerRef`. In-place nested mutation will **not** re-render.

### Thought / thoughtSignature
**Thought** is the model's reasoning text (Gemini extended thinking), rendered in the
collapsible `ThoughtBlock`. **thoughtSignature** is a dedup digest echoed back on
later turns.

### Thinking level vs budget
Two ways to control extended thinking, selected by model version
(`getModelCapabilities`): newer models take a `thinkingLevel`
(`minimal`/`low`/`medium`/`high`), older ones a numeric `thinkingBudget` (`-1` =
dynamic/unlimited).

### Typewriter
The streaming reveal animation: a `requestAnimationFrame` loop that shows ~¼ of the
not-yet-displayed buffer each frame (at least 1 char), re-rendering Markdown live.

### Token (estimation) heuristic
The local, network-free estimate of text tokens using documented media costs +
language-aware `charsPerToken`. Full table in [API.md](./API.md#token-accounting).
