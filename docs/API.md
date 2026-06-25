# Provider APIs & Token Accounting

The `src/api/` layer is the only place that talks to external AI/storage services.
Three files:

- `gemini.ts` — Google Gemini (full feature set) via `@google/genai`.
- `openai.ts` — any OpenAI-compatible endpoint via the `openai` SDK.
- `gcs.ts` — Google Cloud Storage uploads via a backend that mints presigned URLs.

Token accounting is split between `gemini.ts` (exact counts via the API) and
`composables/chat/useTokenCounter.ts` (local estimation + calibration). Both are
documented here because they are one logical system. The narrative companion is
[`../TOKEN_ESTIMATION_FLOW.md`](../TOKEN_ESTIMATION_FLOW.md) (Russian).

---

## gemini.ts

Primary interface to the Gemini API. A module-level **client cache** (`getClient`)
reuses one `GoogleGenAI` instance per `(apiKey, baseUrl, customHeaders)` triple; it
re-creates the client when any of those change (headers compared via
`JSON.stringify`). Custom `baseUrl` enables proxying; custom headers carry MCP
config to the proxy.

### `countTokens(apiKey, baseUrl, modelName, history, currentUserText?, currentUserAttachments?, signal?, customHeaders?) → Promise<number>`

Returns the **exact** token count for the full history plus the current draft.
Reconstructs each message into Gemini `Content` parts:

- **quote** attachments → prefixed `> ` blockquote text.
- **sandbox-link / text-file** → embedded inline as `[Attached File: name]` text.
- **GCS-hosted files** (`gcsUri`) → `fileData` parts.
- **inline base64** → `inlineData` parts with MIME type.
- **web URLs** → `fileData` parts.

It filters out `rawParts` that contain only text/thought, to avoid double-counting
content the user has since edited. On any error it **returns 0** (graceful
degradation — token counting must never break the UI).

### `generateResponseStream(...) → AsyncGenerator<chunk>`

The streaming workhorse. Wraps `generateContentStream` in an infinite loop (to allow
multi-turn tool use) and yields objects shaped like:

```ts
{ text?, thought?, thoughtSignature?, usage?, sources?, attachments?, rawParts? }
```

Behaviors worth knowing:

- **Text coalescing.** Consecutive text parts are merged into a single chunk so the
  consumer doesn't receive thousands of single-character objects.
- **Thinking config.** Capability is detected via `getModelCapabilities(modelName)`
  (see [DATA-MODEL.md](./DATA-MODEL.md#utilities-srcutils)). Older models take a
  `thinkingLevel` (sent UPPERCASE); newer ones take a `thinkingBudget` in tokens.
  `-pro` variants are forced up to `high`. `thinkingConfig` is only attached when it
  actually has properties.
- **Tool calls.** `functionCall` / `functionResponse` parts are wrapped in
  collapsible HTML `<details>` blocks with formatted JSON and surfaced as `thought`
  output, so tool activity is visible but folded away.
- **Image generation.** Model-produced `inlineData` parts are converted into
  `Attachment` objects (`image/png`) with generated ids/timestamps.
- **Usage metadata.** Extracts `promptTokenCount`, `candidatesTokenCount`,
  `toolUsePromptTokenCount`, `thoughtsTokenCount`, `cachedContentTokenCount` and maps
  them to the internal `usage` shape (`historyPrompt`, `historyResponse`,
  `toolTokens`, `thoughtTokens`, `cachedPromptTokens`).
- **`thoughtSignature`** is preserved and yielded separately (a dedup key for
  Extended Thinking).

Errors are logged and re-thrown for higher-level handling; aborts come through the
`AbortSignal`.

### `fetchAvailableModels(apiKey, baseUrl, customHeaders?) → Promise<GeminiModel[]>`

Lists models via the SDK pager. Throws on error (caller handles).

---

## openai.ts

Adapter for OpenAI and OpenAI-compatible endpoints (local models, alt providers).
Deliberately minimal compared to Gemini.

### `fetchOpenAIModels(apiKey, baseUrl, customHeaders?) → Promise<string[]>`

Returns model ids. Client is created with `dangerouslyAllowBrowser: true` plus
optional `baseURL` / `defaultHeaders`.

### `generateOpenAIResponseStream(...) → AsyncGenerator<{ text?, usage? }>`

Streams chat completions (`stream: true`, `stream_options.include_usage = true`).
Message conversion:

- roles: `model → assistant`, `user → user`, `error` messages skipped;
- content: text plus image attachments as image-URL data URLs;
- only `image` and `quote` attachment types are processed.

Usage maps `prompt_tokens → historyPrompt`, `completion_tokens → historyResponse`,
`prompt_tokens_details.cached_tokens → cachedPromptTokens`; `toolTokens` and
`thoughtTokens` are always 0.

**Limitations vs Gemini:** no thinking, no tool use, no file URIs, images-only
attachments, and **no token-counting endpoint** — OpenAI providers always use local
estimation (`useTokenCounter` skips the network for them).

---

## gcs.ts

File storage for attachments. The browser never holds GCS credentials — a backend
mints presigned URLs and the browser PUTs directly to the bucket.

- `generateUploadUrl(apiKey, baseUrl, filename, fileSize, contentType)` — POST
  `/gcs/generate-upload-url`; returns `{ upload_url, external_url, filename }`. The
  API key is sent in the `X-API-Key` header.
- `uploadFileToGCS(file, uploadUrl)` — PUT the binary to the (single-use,
  time-limited) presigned URL with the file's `Content-Type`. No key needed here.
- `checkFilesExist(apiKey, baseUrl, fileUrls)` — POST `/gcs/check-files`; returns the
  list of **missing** URLs. Returns `[]` early for empty input.

The recovery pipeline that re-uploads missing bucket files lives in
`utils/gcsUtils.ts` (`ensureGcsFilesExist`) — see [DATA-MODEL.md](./DATA-MODEL.md).

---

## Token accounting

The goal is **accurate token counts with zero extra network requests**. Exact data
is only taken when the server provides it for free (i.e. inside a real generation
response). Everything else is estimated locally.

### Exact media costs (documented Google metrics)

| Media | Cost |
|-------|------|
| Image (Gemini 1.5 / 2.x) | 258 tokens |
| Image (Gemini 3.x+) | 1075 tokens |
| PDF page (Gemini 1.5 / 2.x) | 258 × pages |
| PDF page (Gemini 3.x+) | 560 × pages |
| Video | 263 tokens per second |
| Audio | 32 tokens per second |

Page counts come from `pdf-lib` at upload time; durations from
`HTMLVideoElement`/`HTMLAudioElement`. Image/PDF per-token rates are selected by
`getImageTokens()` / `getPdfTokensPerPage()` in `utils/modelUtils.ts`.

### Text heuristic (`charsPerToken`)

`tokens = ceil(chars / charsPerToken)`. The divisor depends on content and on whether
the text contains Cyrillic (sampled from the first 1000 chars via `/[а-яА-Я]/`):

| Content | chars/token |
|---------|-------------|
| English prose / Markdown | 4.0 |
| Russian connected prose | 4.85 |
| Model thinking (always technical English) | 4.6 |
| Code / tables (ASCII) | 3.2 |
| Code / tables (with Cyrillic) | 2.95 |

### Retroactive calibration (the clever bit)

Every real generation returns the **exact** prompt token count
(`usage.historyPrompt`). `calibrateSessionTokens(exactPromptTokens)` uses it to
back-fit a per-session ratio:

1. Sum all **known** tokens (any attachment that already has a `tokenCount` — media
   counted by formula, plus large text files already counted by the API).
2. Sum all **unknown** characters (system prompt + message text + model thoughts +
   the content of small text-file attachments).
3. Compute the "gold ratio":
   `charsPerToken = unknownChars / max(1, exactPromptTokens − knownTokens)`.
4. Store it on `session.charsPerToken` and retroactively update small text-file
   attachment counts; persist to IndexedDB.

The next time the user types or edits, local estimates use this calibrated ratio
instead of the table defaults — so estimates get more accurate the longer a session
runs, still with **no extra API calls**.

### `useTokenCounter` API

- `updateSessionTokens(force?)` — whole-history count. For Gemini: debounced ~1 s API
  call (cancelling any in-flight one), falling back to local estimation on failure.
  For OpenAI providers: local estimation only.
- `updatePromptTokens(text, attachments, force?)` — the draft counter. **Never hits
  the network while typing**: text via fast estimate, media via known formulas, large
  files (> ~10 k tokens) refreshed by a background API call that updates
  `attachment.tokenCount`.
- `calibrateSessionTokens(exactPromptTokens)` — described above.
- Reactive outputs: `totalSessionTokens`, `promptTokens`, `isCountingTokens`.

---

## Custom providers & MCP

- **Custom provider model-id convention:** `providerId::modelName`. The generator
  splits on `::`, looks the provider up in `config.customProviders`, and uses its
  `apiKey` / `baseUrl` / `customHeaders` / `type` (Gemini or OpenAI). Falls back to
  the default Gemini provider when no match.
- **MCP:** when any MCP server is enabled, requests go through `mcp.proxyUrl` with
  `x-mcp-servers` (Base64 config) and `x-mcp-excluded-tools` headers; the proxy
  injects the tools server-side.

See [`composables/chat/useChatGenerator.ts`](./COMPOSABLES.md#usechatgenerator) for
how all of this is orchestrated during a send.
