# CLAUDE.md — `src/api/` (provider transport)

The **only** layer that talks to external AI/storage services. Keep transport here;
do not import stores or components. Full reference:
[`../../docs/API.md`](../../docs/API.md).

## Files

- `gemini.ts` — Google Gemini via `@google/genai` (streaming, token count, models).
- `openai.ts` — any OpenAI-compatible endpoint. Intentionally **minimal**: text
  streaming + image inputs only — no thinking, tools, file URIs, or token-count API.
- `gcs.ts` — Google Cloud Storage uploads via backend-minted presigned URLs.

## Must-know gotchas

- **`countTokens` must return `0` on error — never throw.** Token counting feeds the
  UI and must degrade gracefully (callers fall back to local estimation).
- **Client caching:** `getClient()` reuses the `GoogleGenAI` instance per
  `(apiKey, baseUrl, customHeaders)` triple. A custom `baseUrl` points at a proxy;
  `customHeaders` carry MCP config to that proxy.
- **Attachment → parts mapping is duplicated** between `countTokens` and
  `generateResponseStream` (quote / sandbox-link / GCS `fileData` / inline base64 /
  web URL). If you change one, change the other to keep counts and requests aligned.
- **Streaming details:** text chunks are coalesced; tool calls/responses are wrapped
  in collapsible `<details>` and surfaced via `thought`; usage is mapped to the
  internal `{ historyPrompt, historyResponse, toolTokens, thoughtTokens,
  cachedPromptTokens }` shape; `rawParts` is yielded for retroactive calibration.
- **Thinking config quirks** (in `generateResponseStream`): `thinkingLevel` is sent
  **UPPERCASE**; `-pro` models force `minimal`/`medium` up to `high`; the config is
  only attached when it actually has properties (avoid sending an empty `tools`/
  `thinkingConfig`, which can override what the MCP proxy injected).
- The browser never holds GCS credentials — it PUTs to single-use presigned URLs; the
  API key authenticates to the backend (`X-API-Key`), not to GCS.
