# Changelog

Versions of the site, newest first.

## 1.5.0 — 2026-12-26

Anthropic Messages API (`/v1/messages`) support across direct browser endpoints, custom proxies, and GeminiMCPRelay.

### What changed

- **Anthropic provider (`src/api/anthropic.ts`):** Added **Anthropic (Claude)** provider type with direct API access (`https://api.anthropic.com`, `anthropic-version: 2023-06-01`, `anthropic-dangerous-direct-browser-access: true`), `/v1/models` discovery, and `/v1/messages/count_tokens` token-count integration with graceful fallback.
- **Streaming, thinking & attachments:** Implemented Anthropic SSE parsing (`text_delta`, `thinking_delta`, `signature_delta`, `input_json_delta`), adaptive/budget thinking support for Claude 3.7–5.x, prompt-cache usage reporting (`cache_creation_input_tokens`, `cache_read_input_tokens`), and alternating `user`/`assistant` conversion for images, PDFs, text files, and tool histories.
- **MCP Relay & cancellation:** Wired `anthropic` into `useChatGenerator` over both HTTP/SSE and WebSocket (`/ws/generate`), supporting parallel MCP `tool_use` progress events and explicit `POST /v1/mcp/cancel` cancellation.
- **Linguist stats:** Added `.gitattributes` marking vendored `public/subwaysurf/**` assets as `linguist-vendored`.

## 1.4.1 — 2026-12-25

Compact MCP tool-call header with animated server icon queue and smooth accordion expand/collapse.

### What changed

- **Collapsed tool-call bar:** Replaced the multi-line feed and live preview box with a crisp single-line summary (`Using tools (N)` / `N tool calls`) and a depth-cascaded queue of up to 4 tool icons (`+N` overflow badge) that glide out to the right on expand and glide back in on collapse.
- **Smooth accordion:** Replaced the native `<details>` root in `ThoughtBlock` with a grid-row transition so opening and closing no longer jumps or clips.
- **Custom MCP server icons:** Added image upload (auto-downscaled to compact WebP `<= 48px`) and URL support per MCP server in `McpServerFormModal` and `McpManagementModal`, shown in both the header queue and expanded tool rows, with cached `tool -> server` mapping for instant display on load.
- **Mobile layout:** Expanded model bubble content to full width on narrow viewports so tool blocks span the card evenly.

## 1.4.0 — 2026-12-25

Large files, export and colours no longer stop the page, and long chats and lists take less work to scroll. All numbers are measured, 1.3.0 → 1.4.0.

| In short | 1.3.0 | 1.4.0 |
|---|---|---|
| Attaching a spreadsheet with 20,000 rows, longest pause (Chrome) | 507 ms | **69 ms** |
| The same on a slow CPU | 2,005 ms | **328 ms** |
| Exporting a chat with 410 messages to PDF, page blocked (Chrome) | 866 ms | **94 ms** |
| Undo in the photo editor (Chrome) | 121 ms | **4.4 ms** |
| Dragging the accent colour (Chrome) | 39 fps | **57 fps** |
| The same on a slow CPU | 7 fps | **28 fps** |
| Scrolling the chat list on a slow CPU | 42.3 fps | **57.4 fps** |
| Scrolling a long chat, CPU time (Chrome) | 1,169 ms | **940 ms** |

### What changed

#### Long chats and lists

- The browser puts the page together from layers in every frame. Avatars, code headers and buttons that can stick to the upper edge each had one, in every message. Now only the messages near that edge have them.
- The lines of the scale at the edge are pale by their colour, not by transparency, which made a layer of each of the several hundred lines.
- The chat list, the list of artifacts and the table editor no longer lay out the page once for every new row.

#### Documents

- Spreadsheets, CSV, DOCX and EPUB are read in the background, and so are the pages of a PDF, also when a large one is split. If the background process cannot start, they are read as before.
- Long texts are handed to the browser in a form that Chrome sends four times faster. This applies to every request to a model. The requests themselves are the same, byte for byte.

#### Photo editor

- Undo draws the picture and the remaining steps again. Before, a complete copy of the picture was stored after every stroke, which caused the pause after it.
- Saving no longer stops the page.

#### Export and print

- PDF: the browser only lays out the part of the document it needs before printing, and waits for pictures and fonts instead of a fixed 0.6 s.
- Markdown and text: dates are written with one prepared format instead of a new one for every message.

#### Colours, background, settings

- While a colour is dragged, it is applied as often as the computer can keep up with. Switching between light and dark still happens at once.
- The background picture is no longer set again when only its opacity or blur changes.
- Settings are stored a quarter of a second after the last change and when the page is left, not on every step of a slider.

#### Search and artifacts

- Search in a chat prepares the texts in small portions when it is opened, not on the first letter.
- The list of artifacts fills up while the history is still being read.

#### Fixed

- If the browser's storage is full, one setting that does not fit no longer keeps the others from being saved.

### Not improved

- Attaching a 12.7 MB PDF is unchanged (longest pause 86 → 83 ms in Chrome, 349 → 352 ms on a slow CPU; CPU 163 → 167 ms and 758 → 792 ms). PDFs over 10 MB already skip counting pages, and preparing the file for upload takes the same time.
- Reading a large DOCX (1.8 million characters) or EPUB (60 chapters) now runs off the main thread and uses 36–51% less CPU time, but the longest pause on a slow CPU stays similar (DOCX 315 → 322 ms, EPUB 405 → 365 ms) because storing the extracted text and checking its token count still run on the page.
- Saving in the photo editor takes about the same total time (172 → 164 ms in Chrome, 201 → 197 ms in Firefox, 284 → 276 ms on a slow CPU), although it no longer pauses the page.
- Jumping along the timeline in Firefox was measured slightly slower (57 → 66.9 ms, +17%). Reverting the timeline opacity and sticky-position changes in turn did not reverse the difference between 1.3.0 and 1.4.0 in a separate run (53.3 vs 55.8 ms as released, 44.0 vs 47.1 ms with the old opacity).
- Opening the edit form for a long message in Firefox (61.7 → 73.1 ms, +18%) and one step of the opacity slider in Firefox (32.2 → 37.4 ms, +16%) were up by less than half a frame.
- The slowest single key press in the 410-message chat was 9.3 → 11.9 ms in Chrome and 21.2 → 24 ms in Firefox (median typing dropped 4.3 → 3.4 ms, CPU −20%). Typing a single letter into chat search on a slow CPU still blocks for 186 ms (down from 214 ms).
- The longest single frame while scrolling on a slow CPU stayed around 117 → 133 ms (total CPU fell 21%).
- Opening the statistics page, switching between chats, the model list, the system prompt editor, settings and memory after opening 60 chats were measured and showed no bottleneck worth changing. Google Drive sync, voice input and real model providers were not tested.

### Measurements

Medians of 3 runs on a copy of a real history with 255 chats and 4,308 messages (645 MB), mainly in the largest chat (410 messages). Each run started from a fresh copy; 1.3.0 and 1.4.0 ran at the same time in swapped order across runs. Chrome 158 and Firefox 159 (headless, without a graphics card); “Slow CPU” is Chrome with a processor slowed down four times. Test files: `big.xlsx` (829 KB, 20,000 rows), `table-5000.csv` (442 KB, 5,000 rows), `big.docx` (258 KB, 1.8 million characters), `book.epub` (396 KB, 60 chapters) and `big.pdf` (13 MB). Runs disturbed by other processes on the machine and the whole document group (after the Blob fix) were repeated one pair at a time. “Page blocked” is time above 50 ms per long task (in Firefox, estimated from timer pauses). One frame is 16.7 ms.

#### Scrolling, in the chat with 410 messages

|  | Chrome | Firefox | Slow CPU (Chrome, 4× throttled) |
|---|---|---|---|
| Chat, frames per second | 59.5 | 52.2 → **51.2** (−2%) | 52.3 → **53.5** (+2%) |
| Chat, slowest 5% of frames, ms | 16.8 | 33.2 | 33.4 → **33.3** (−0%) |
| Chat, longest frame, ms | 50 | 50.6 → **50.4** (−0%) | 117 → **133** (+14%) |
| Chat, CPU time, ms | 1,169 → **940** (−20%) | – | 3,847 → **3,040** (−21%) |
| Chat list, frames per second | 60 | 60.3 | 42.3 → **57.4** (+36%) |
| Chat list, slowest 5% of frames, ms | 16.8 | 17.2 | 33.4 → **16.8** (−50%) |
| Chat list, CPU time, ms | 1,216 → **916** (−25%) | – | 4,766 → **3,409** (−28%) |

#### Typing and jumping in the same chat, ms

|  | Chrome | Firefox | Slow CPU (Chrome, 4× throttled) |
|---|---|---|---|
| Typing, median per key | 4.3 → **3.4** (−21%) | 2.3 | 16.8 → **12.8** (−24%) |
| Typing, slowest key | 9.3 → **11.9** (+28%) | 21.2 → **24** (+13%) | 25.9 → **22.3** (−14%) |
| Typing, CPU time | 184 → **148** (−20%) | – | 610 → **501** (−18%) |
| Jump with the scale at the edge, median | 42.5 → **42.6** (+0%) | 57 → **66.9** (+17%) | 165 → **166** (+1%) |
| Jump, CPU time | 776 → **652** (−16%) | – | 2,754 → **2,325** (−16%) |
| Open the form to edit a long message | 52.3 → **47.6** (−9%) | 61.7 → **73.1** (+18%) | 208 → **199** (−4%) |
| Typing in that form, median per key | 5.7 → **4.5** (−21%) | 4.3 → **4.4** (+2%) | 21.8 → **18.2** (−17%) |
| Save the edited message | 59.9 → **59.8** (−0%) | 74.6 → **72.7** (−3%) | 237 → **222** (−7%) |

#### Attached documents, longest pause of the page, ms

|  | Chrome | Firefox | Slow CPU (Chrome, 4× throttled) |
|---|---|---|---|
| Spreadsheet, 20,000 rows (XLSX) | 507 → **69** (−86%) | 532 → **0** (−100%) | 2,005 → **328** (−84%) |
| Table, 5,000 rows (CSV) | 94 → **0** (−100%) | 82 → **0** (−100%) | 357 → **53** (−85%) |
| Text, 1.8 million characters (DOCX) | 65 → **62** (−5%) | 0 | 315 → **322** (+2%) |
| Book, 60 chapters (EPUB) | 89 → **76** (−15%) | 0 | 405 → **365** (−10%) |
| PDF, 12.7 MB | 86 → **83** (−3%) | 0 | 349 → **352** (+1%) |

#### The same, page blocked in total, ms

|  | Chrome | Firefox | Slow CPU (Chrome, 4× throttled) |
|---|---|---|---|
| Spreadsheet, 20,000 rows (XLSX) | 514 → **19** (−96%) | 482 → **0** (−100%) | 2,310 → **278** (−88%) |
| Table, 5,000 rows (CSV) | 44 → **0** (−100%) | 32 → **0** (−100%) | 317 → **3** (−99%) |
| Text, 1.8 million characters (DOCX) | 24 → **12** (−50%) | 0 | 484 → **339** (−30%) |
| Book, 60 chapters (EPUB) | 39 → **26** (−33%) | 0 | 664 → **419** (−37%) |
| PDF, 12.7 MB | 36 → **33** (−8%) | 0 | 495 → **505** (+2%) |

#### The same, CPU time, ms

|  | Chrome | Firefox | Slow CPU (Chrome, 4× throttled) |
|---|---|---|---|
| Spreadsheet, 20,000 rows (XLSX) | 742 → **121** (−84%) | – | 2,587 → **515** (−80%) |
| Table, 5,000 rows (CSV) | 189 → **102** (−46%) | – | 693 → **296** (−57%) |
| Text, 1.8 million characters (DOCX) | 271 → **141** (−48%) | – | 1,103 → **623** (−44%) |
| Book, 60 chapters (EPUB) | 256 → **165** (−36%) | – | 1,355 → **668** (−51%) |
| PDF, 12.7 MB | 163 → **167** (+2%) | – | 758 → **792** (+4%) |

#### Table editor, 5,000 rows

|  | Chrome | Firefox | Slow CPU (Chrome, 4× throttled) |
|---|---|---|---|
| Open, ms | 38.9 → **36.1** (−7%) | 53.9 → **44** (−18%) | 208 → **156** (−25%) |
| Scroll, median frame, ms | 16.7 | 82.5 → **82.4** (−0%) | 33.3 → **16.7** (−50%) |
| Scroll, CPU time, ms | 430 → **374** (−13%) | – | 1,822 → **1,292** (−29%) |

#### Photo editor, 1440 × 1080

|  | Chrome | Firefox | Slow CPU (Chrome, 4× throttled) |
|---|---|---|---|
| Open, ms | 152 → **40.9** (−73%) | 166 → **33.9** (−80%) | 616 → **182** (−70%) |
| Pause after a stroke, ms | 90 → **0** (−100%) | 125 → **0** (−100%) | 376 → **0** (−100%) |
| Undo, ms | 121 → **4.4** (−96%) | 37.9 → **3.8** (−90%) | 480 → **16.4** (−97%) |
| Save, ms | 172 → **164** (−4%) | 201 → **197** (−2%) | 284 → **276** (−3%) |
| Save, longest pause, ms | 0 | 0 | 118 → **50** (−58%) |

#### Export of the chat with 410 messages, ms

|  | Chrome | Firefox | Slow CPU (Chrome, 4× throttled) |
|---|---|---|---|
| PDF, page blocked | 866 → **94** (−89%) | 923 → **129** (−86%) | 3,406 → **300** (−91%) |
| PDF, CPU time | 1,110 → **237** (−79%) | – | 4,025 → **526** (−87%) |
| Markdown | 39.2 → **15.2** (−61%) | 41.8 → **15.1** (−64%) | 173 → **45.9** (−73%) |
| Text | 59.7 → **41.3** (−31%) | 63.3 → **37.3** (−41%) | 272 → **91.5** (−66%) |

#### Colours and background

|  | Chrome | Firefox | Slow CPU (Chrome, 4× throttled) |
|---|---|---|---|
| Dragging the accent colour, frames per second | 39 → **57** (+46%) | 21 → **37** (+76%) | 7 → **28** (+300%) |
| Dragging the shade, frames per second | 36 → **58** (+61%) | 28 → **39** (+39%) | 8 → **21** (+162%) |
| The same drag, CPU time, ms | 2,101 → **513** (−76%) | – | 5,887 → **2,391** (−59%) |
| Accent with a background picture, frames per second | 29 → **57** (+97%) | 32 → **39** (+22%) | 6 → **31** (+417%) |
| One step of the opacity slider, ms | 39.5 → **15** (−62%) | 32.2 → **37.4** (+16%) | 162 → **14.1** (−91%) |

#### Search in the chat with 410 messages, ms

|  | Chrome | Firefox | Slow CPU (Chrome, 4× throttled) |
|---|---|---|---|
| Typing the word, longest pause | 77 → **0** (−100%) | 100 → **55** (−45%) | 240 → **115** (−52%) |
| Typing the word, page blocked | 27 → **0** (−100%) | 50 → **5** (−90%) | 274 → **65** (−76%) |
| Next match | 0.5 | 0.2 | 1.9 → **1.3** (−32%) |
| Typing a single letter, page blocked | 0 | 0 → **1** | 214 → **186** (−13%) |

### How it was checked

- 42 scripted checks (answers, stop and retry, editing, branches, attachments, dialogs, search, drafts, statistics) gave the same results as 1.3.0.
- 85 checks of the side panels in Chrome (1400, 1000 and 820 px) and 29 in Firefox (1366 px) passed.
- 22 gesture checks on an emulated phone passed.
- Sticky elements (avatars, code headers and action buttons) had identical positions across 90 scroll positions in the 410-message chat (388 elements, 109 stuck).
- Document parsing (14 cases, including broken DOCX and cp1251 CSV), the photo editor (9 states, pixel-identical), the 5,000-row table editor (4 states, pixel-identical) and exports of 3 chats (Markdown, text and PDF: 221, 77 and 76 pages) matched 1.3.0.
- Requests to both OpenAI-compatible providers and Gemini (including `countTokens` and streaming with long texts full of special characters) were identical byte for byte in Chrome and Firefox, and all valid JSON.
- Screenshots of 29 states (desktop and phone) matched 1.3.0 except for values that change per run (random category colour, storage usage, local port in share link).

### For developers

- New files: `src/composables/chat/useTopEdge.ts`, `src/utils/documents.ts`, `src/utils/documentReader.ts`, `src/workers/documents.worker.ts` and `src/utils/evenRows.ts`.
- `vite.config.js` sets `worker: { format: 'es' }` so the document worker can dynamically import `xlsx`, `jszip` and `pdf-lib`.
- Rules added to `src/components/AGENTS.md` (use `evenRows.ts` for equal-height virtual lists; stick only under `[data-at-top]`; avoid per-item `opacity` in long lists) and `src/utils/AGENTS.md` (read documents in the worker; send long texts as Blobs via `jsonBody()` / `toBody()`). `docs/FEATURES.md` updated.
- Commits: `ed08dae`, `7712434`, `fa21e73`, `6d01ebe`. 30 files, +612 −331 lines.

## 1.3.0 — 2026-12-25

Everything that moves starts sooner, stays smooth and ends earlier. All numbers are measured, 1.2.0 → 1.3.0.

| In short | 1.2.0 | 1.3.0 |
|---|---|---|
| Opening the chat list, click to first movement (Chrome) | 42 ms | **20 ms** |
| The same on a slow CPU | 223 ms | **59 ms** |
| Frames shown during it on a slow CPU | 5 of 17 | **13 of 13** |
| Work of the page for it (Chrome) | 256 ms | **43 ms** |
| Frames shown while the edge of a panel is dragged (Chrome) | 28 of 60 | **41 of 41** |
| Closing a dialog, key press to first movement (Firefox) | 41 ms | **2.6 ms** |
| Frames shown while a panel closes and the page is busy for 200 ms | 4 | **16** |

### What changed

#### Side panels

- The chat list and the settings slide on the graphics card. Before, a panel changed its width, so the whole chat was laid out and painted again on every frame.
- The movement goes on while the page is busy, for example while an answer is written.
- It can be reversed at any moment and goes on from where it is.
- The content of a panel is created when the mouse reaches its button (on a phone: in an idle moment after loading) and kept when the panel closes. The chat list stays where it was scrolled to; the search field is cleared as before.
- Dragging the edge of a panel moves the chat aside without laying it out, as long as the messages keep their full width.
- On a phone an open panel follows the finger and closes from there. Before, it stayed in place until the swipe was long enough and then jumped into its animation.

#### Menus, dialogs and sheets

- They appear in 0.18 s and close in 0.12 s (sheets on a phone: 0.26 s and 0.18 s); before, both took 0.2 to 0.3 s. Movements start fast and slow down at the end.
- Closing starts one to two frames earlier.
- Sheets on a phone that are pulled down close from under the finger instead of jumping back up first.

#### Other

- Reading mode, the message queue, the scroll button, the buttons beside a message, thoughts and switches follow the same rules.
- Switching the theme changes all colours at once. Before, every element faded on its own.
- The background picture keeps its size when a panel opens. Before, it was scaled on every frame in wide windows. With open panels it can therefore look slightly larger than in 1.2.0.

#### Fixed

- At the end of a chat, opening a panel no longer pushes the last lines out of sight: the chat stays at its end.
- The window of the Subway Surfers game opened at the left edge, over the chat list, instead of at the right beside the settings.

### Not improved

- Opening dialogs, the model list and menus starts as before, within a few milliseconds: that time goes into creating their content. They only end sooner.
- On the slow CPU three starts were measured later: reading mode on (55 → 70 ms), the model list (35 → 47 ms) and the buttons beside a message (27 → 32 ms). On the phone it was the dialog (66 → 75 ms). All of them still end sooner.
- If the settings are opened for the first time without a mouse over their button (by a shortcut, for example), the panel moves first and is filled a moment later: its content was there after 49 ms instead of 39 ms.
- In narrow windows, where the messages have to get narrower, dragging the edge of a panel still lays out the chat for every step.
- The buttons beside a message still move by `left` and `top`, because Safari has errors with the faster way.

### Measurements

Medians of 4 runs (theme: 8) on a generated history with 300 chats and 6,244 messages, in the chat with 240 messages. The versions took turns, in swapped order in the second round. Chrome 158 and Firefox 159 with real windows and a real graphics card (Intel UHD 620, 60 Hz); the button of the mouse was held for 70 ms, as by hand. “Slow CPU” and “Phone” are Chrome with a processor slowed down four times; Safari and real phones were not measured. Shown frames were counted in the compositor of Chrome, and as frames of the page in Firefox. The movements are shorter now, so fewer frames are possible.

#### From the click to the first moved frame, ms

| | Chrome | Firefox | Slow CPU (Chrome, 4× throttled) | Phone (Chrome, 4× throttled) |
|---|---|---|---|---|
| Open the chat list | 42 → **20** (−53%) | 66 → **9.8** (−85%) | 223 → **59** (−74%) | 178 → **61** (−66%) |
| Close the chat list | 30 → **21** (−30%) | 25 → **12** (−49%) | 94 → **70** (−26%) | 58 → **48** (−17%) |
| Open the settings | 46 → **17** (−63%) | 46 → **12** (−75%) | 316 → **95** (−70%) | 83 → **43** (−48%) |
| Close the settings | 31 → **6.8** (−78%) | 50 → **6** (−88%) | 170 → **32** (−81%) | 127 → **38** (−70%) |
| Drag the edge of a panel | 31 → **8.5** (−72%) | 23 → **22** (−3%) | 130 → **52** (−60%) | – |
| Reading mode on | 14 | 27 → **19** (−30%) | 55 → **70** (+26%) | – |
| Reading mode off | 38 → **25** (−34%) | 66 → **31** (−54%) | 200 → **97** (−51%) | – |
| Open a dialog | 23 → **24** (+5%) | 9 → **8.1** (−10%) | 71 → **66** (−7%) | 66 → **75** (+13%) |
| Close a dialog | 32 → **2.3** (−93%) | 41 → **2.6** (−94%) | 52 → **7.3** (−86%) | 42 → **8.4** (−80%) |
| Open the model list | 13 | 6.3 → **6.8** (+8%) | 35 → **47** (+33%) | 35 |
| Close the model list | 38 → **11** (−71%) | 39 → **2.3** (−94%) | 85 → **22** (−75%) | 59 → **33** (−44%) |
| Open the menu of a chat | 5.8 → **6.1** (+5%) | 14 → **9.8** (−28%) | 24 → **23** (−5%) | – |
| Close the menu of a chat | 46 → **13** (−72%) | 44 → **1.6** (−96%) | 50 → **15** (−70%) | – |
| Open the menu of a message | – | – | – | 34 → **29** (−15%) |
| Close the menu of a message | – | – | – | 64 → **28** (−56%) |
| Open the attachment menu | – | – | – | 23 → **24** (+4%) |
| Close the attachment menu | – | – | – | 68 → **47** (−31%) |
| Buttons beside a message | 17 → **6.6** (−61%) | 18 | 27 → **32** (+19%) | – |
| Switch the theme | 39 → **21** (−44%) | 30 → **22** (−25%) | 226 → **135** (−40%) | – |

#### Frames shown while something moves (shown of possible)

| | Chrome | Firefox | Slow CPU (Chrome, 4× throttled) | Phone (Chrome, 4× throttled) |
|---|---|---|---|---|
| Open the chat list | 17 of 18 → **13 of 13** | 17 of 17 → **14 of 14** | 5 of 17 → **13 of 13** | 19 of 22 → **14 of 15** |
| Close the chat list | 17 of 17 → **13 of 13** | 17 of 17 → **14 of 14** | 9 of 17 → **13 of 13** | 18 of 18 → **13 of 13** |
| Open the settings | 19 of 19 → **14 of 14** | 18 of 18 → **14 of 14** | 10 of 18 → **14 of 16** | 20 of 20 → **14 of 14** |
| Close the settings | 18 of 18 → **14 of 14** | 18 of 18 → **14 of 14** | 6 of 16 → **14 of 16** | 18 of 18 → **13 of 13** |
| Drag the edge of a panel | 28 of 60 → **41 of 41** | 52 of 56 → **40 of 40** | 5 of 56 → **39 of 58** | – |
| Reading mode on | 19 of 19 → **16 of 16** | 18 of 18 → **16 of 16** | 7 of 19 → **16 of 18** | – |
| Reading mode off | 19 of 19 → **15 of 15** | 19 of 19 → **15 of 15** | 20 of 20 → **14 of 15** | – |
| Open a dialog | 14 of 14 → **10 of 11** | 13 of 14 → **11 of 11** | 12 of 16 → **8 of 12** | 15 of 15 → **10 of 12** |
| Close a dialog | 12 of 12 → **7 of 7** | 12 of 12 → **8 of 8** | 12 of 12 → **8 of 8** | 12 of 12 → **7 of 8** |
| Open the model list | 16 of 16 → **12 of 12** | 14 of 14 → **11 of 11** | 16 of 16 → **12 of 12** | 14 of 16 → **10 of 14** |
| Close the model list | 12 of 12 → **9 of 9** | 12 of 12 → **7 of 7** | 11 of 11 → **8 of 10** | 13 of 13 → **14 of 14** |
| Open the menu of a chat | 14 of 14 → **10 of 11** | 14 of 14 → **11 of 11** | 13 of 16 → **10 of 12** | – |
| Close the menu of a chat | 13 of 13 → **8 of 8** | 12 of 12 → **8 of 8** | 12 of 12 → **8 of 8** | – |
| Open the menu of a message | – | – | – | 20 of 20 → **14 of 15** |
| Close the menu of a message | – | – | – | 16 of 16 → **11 of 11** |
| Open the attachment menu | – | – | – | 14 of 14 → **14 of 14** |
| Close the attachment menu | – | – | – | 13 of 13 → **10 of 12** |
| Buttons beside a message | 20 of 20 → **12 of 12** | 20 of 20 → **12 of 12** | 20 of 20 → **10 of 11** | – |

#### From the click until everything is in its place, ms

| | Chrome | Firefox | Slow CPU (Chrome, 4× throttled) | Phone (Chrome, 4× throttled) |
|---|---|---|---|---|
| Open the chat list | 316 → **220** (−30%) | 332 → **217** (−35%) | 492 → **259** (−47%) | 524 → **293** (−44%) |
| Close the chat list | 302 → **223** (−26%) | 291 → **218** (−25%) | 357 → **268** (−25%) | 349 → **250** (−28%) |
| Open the settings | 344 → **232** (−32%) | 325 → **228** (−30%) | 595 → **340** (−43%) | 399 → **249** (−38%) |
| Close the settings | 307 → **225** (−27%) | 331 → **219** (−34%) | 419 → **279** (−34%) | 413 → **247** (−40%) |
| Reading mode on | 313 → **263** (−16%) | 318 → **268** (−16%) | 365 → **353** (−3%) | – |
| Reading mode off | 346 → **256** (−26%) | 362 → **266** (−27%) | 512 → **322** (−37%) | – |
| Open a dialog | 244 → **192** (−21%) | 234 → **178** (−24%) | 334 → **241** (−28%) | 296 → **247** (−16%) |
| Close a dialog | 219 → **106** (−51%) | 232 → **119** (−49%) | 244 → **132** (−46%) | 221 → **117** (−47%) |
| Open the model list | 256 → **193** (−24%) | 213 → **170** (−20%) | 315 → **231** (−27%) | 283 → **257** (−9%) |
| Close the model list | 221 → **140** (−37%) | 222 → **110** (−51%) | 256 → **173** (−33%) | 258 → **257** |
| Open the menu of a chat | 219 → **177** (−19%) | 228 → **172** (−25%) | 269 → **218** (−19%) | – |
| Close the menu of a chat | 246 → **130** (−47%) | 231 → **116** (−50%) | 242 → **147** (−40%) | – |
| Open the menu of a message | – | – | – | 361 → **264** (−27%) |
| Close the menu of a message | – | – | – | 306 → **196** (−36%) |
| Open the attachment menu | – | – | – | 247 → **239** (−3%) |
| Close the attachment menu | – | – | – | 263 → **224** (−15%) |
| Buttons beside a message | 331 → **186** (−44%) | 335 → **202** (−40%) | 337 → **196** (−42%) | – |

#### Work of the main thread for one movement, ms

| | Chrome | Slow CPU (4× throttled) | Phone (4× throttled) |
|---|---|---|---|
| Open the chat list | 256 → **43** (−83%) | 526 → **183** (−65%) | 379 → **161** (−57%) |
| Close the chat list | 201 → **48** (−76%) | 385 → **218** (−43%) | 149 → **94** (−37%) |
| Open the settings | 265 → **42** (−84%) | 547 → **194** (−65%) | 214 → **118** (−45%) |
| Close the settings | 221 → **29** (−87%) | 455 → **126** (−72%) | 231 → **104** (−55%) |
| Drag the edge of a panel | 1059 → **226** (−79%) | 1076 → **1054** (−2%) | – |
| Reading mode on | 230 → **74** (−68%) | 397 → **301** (−24%) | – |
| Reading mode off | 294 → **69** (−76%) | 545 → **272** (−50%) | – |
| Open a dialog | 65 → **49** (−24%) | 288 → **207** (−28%) | 129 → **108** (−16%) |
| Close a dialog | 25 → **19** (−26%) | 110 → **65** (−41%) | 74 → **51** (−32%) |
| Open the model list | 63 → **44** (−30%) | 211 → **194** (−8%) | 136 → **125** (−9%) |
| Close the model list | 77 → **44** (−43%) | 263 → **178** (−32%) | 144 → **122** (−16%) |
| Open the menu of a chat | 66 → **50** (−24%) | 264 → **223** (−15%) | – |
| Close the menu of a chat | 29 → **18** (−38%) | 138 → **107** (−22%) | – |
| Open the menu of a message | – | – | 110 → **89** (−19%) |
| Close the menu of a message | – | – | 99 → **72** (−27%) |
| Open the attachment menu | – | – | 120 → **110** (−8%) |
| Close the attachment menu | – | – | 145 → **120** (−18%) |
| Buttons beside a message | 82 → **54** (−34%) | 354 → **209** (−41%) | – |
| Switch the theme | 69 → **53** (−24%) | 260 → **160** (−39%) | – |

#### Longest pause between two frames, ms

| | Chrome | Slow CPU (4× throttled) | Phone (4× throttled) |
|---|---|---|---|
| Open the chat list | 38 → **18** (−53%) | 91 → **17** (−81%) | 41 → **23** (−44%) |
| Close the chat list | 30 → **17** (−44%) | 84 → **17** (−80%) | 17 → **25** (+46%) |
| Open the settings | 20 → **17** (−15%) | 38 → **17** (−55%) | 30 → **17** (−44%) |
| Close the settings | 26 → **17** (−33%) | 76 → **17** (−78%) | 18 → **17** (−3%) |
| Drag the edge of a panel | 51 → **20** (−61%) | 200 → **37** (−81%) | – |
| Reading mode on | 27 → **17** (−37%) | 78 → **20** (−74%) | – |
| Reading mode off | 27 → **32** (+20%) | 28 → **20** (−29%) | – |
| Open a dialog | 37 → **23** (−38%) | 49 → **17** (−65%) | 26 → **19** (−27%) |
| Close a dialog | 18 | 20 → **19** (−4%) | 17 → **18** (+4%) |
| Open the model list | 24 → **23** (−4%) | 31 → **26** (−14%) | 25 → **21** (−16%) |
| Close the model list | 17 → **21** (+25%) | 24 → **20** (−15%) | 23 → **30** (+31%) |
| Open the menu of a chat | 32 → **17** (−46%) | 47 → **18** (−63%) | – |
| Close the menu of a chat | 17 | 17 | – |
| Open the menu of a message | – | – | 24 → **38** (+57%) |
| Close the menu of a message | – | – | 17 |
| Open the attachment menu | – | – | 17 |
| Close the attachment menu | – | – | 17 → **26** (+53%) |
| Buttons beside a message | 28 → **20** (−31%) | 22 | – |
| Switch the theme | 0 | 0 | – |

#### Layouts of the page during one movement

| | Chrome | Slow CPU (4× throttled) | Phone (4× throttled) |
|---|---|---|---|
| Open the chat list | 135 → **4** (−97%) | 71 → **4** (−94%) | 56 → **3.5** (−94%) |
| Close the chat list | 22 → **3** (−86%) | 8.5 → **3** (−65%) | 3 → **2** (−33%) |
| Open the settings | 27 → **5** (−81%) | 10 → **5.5** (−45%) | 4 → **2.5** (−38%) |
| Close the settings | 22 → **4** (−81%) | 9 → **4** (−56%) | 3 → **2** (−33%) |
| Drag the edge of a panel | 55 → **73** (+33%) | 25 → **56** (+124%) | – |
| Reading mode on | 23 → **7** (−70%) | 10 → **7** (−30%) | – |
| Reading mode off | 128 → **9** (−93%) | 74 → **9** (−88%) | – |
| Open a dialog | 16 → **12** (−22%) | 16 → **13** (−19%) | 2 |
| Close a dialog | 1 | 1 | 1 |
| Open the model list | 1 | 1 | 1 → **2** (+100%) |
| Close the model list | 16 → **12** (−30%) | 14 → **10** (−22%) | 2 |
| Open the menu of a chat | 16 → **12** (−19%) | 12 | – |
| Close the menu of a chat | 2 | 2 → **3** (+50%) | – |
| Open the menu of a message | – | – | 2 |
| Close the menu of a message | – | – | 1 → **2** (+100%) |
| Open the attachment menu | – | – | 1 |
| Close the attachment menu | – | – | 2 |
| Buttons beside a message | 22 → **12** (−44%) | 21 → **10** (−52%) | – |
| Switch the theme | 2 | 2.5 → **1** (−60%) | – |

Firefox has no such counters, so the last three tables are for Chrome only.

#### Frames shown while the page is busy for 200 ms

| | 1.2.0 | 1.3.0 |
|---|---|---|
| Close the chat list (first 275 ms) | 4 | **16** |
| Open the chat list (first 275 ms) | 3 | **14** |

#### Everything else (should not change)

| | Chrome |
|---|---|
| Startup: page ready, ms | 162 → **160** |
| Startup: messages shown, ms | 196 → **200** (+2%) |
| Open a chat with 240 messages, ms | 101 → **96** (−5%) |
| Open a chat with 40 messages, ms | 84 → **50** (−40%) |
| Open a chat with photos, ms | 75 → **68** (−10%) |
| Typing, median ms per key | 9.3 → **9.4** (+1%) |
| Open the settings: content shown, ms | 39 → **49** (+26%) |
| New chat, ms | 23 → **25** (+10%) |
| Search in all chats, ms | 178 → **173** (−3%) |
| Scrolling, frames per second | 60 |
| Answer being written, frames per second | 60 |
| Typing while an answer is written, median ms per key | 14 |
| Memory (JavaScript), MB | 60 |

Means of two runs without a graphics card, so differences of a few milliseconds are noise.

### How it was checked

- 42 scripted checks (answers, stop and retry, editing, branches, attachments, dialogs, search, drafts, statistics) gave the same results as 1.2.0.
- 85 checks of the panels in windows of 1400, 1000 and 820 pixels: every combination of open panels, reading mode, dragged edges and movements reversed five times end where 1.2.0 puts them, without a jump at the end. 57 of them were repeated in Firefox.
- 22 checks of gestures on an emulated phone.
- Screenshots of 29 states (panels, menus, dialogs, light theme, reading mode; desktop and phone) were compared with 1.2.0. They differ only where the chat now stays at its end, and in the colour of a new folder, which is random.

### For developers

- New files: `src/composables/usePanelMotion.ts` (the panels) and `src/assets/motion.css` (durations, curves and shared animations). The rules are in `src/components/AGENTS.md` and `docs/COMPOSABLES.md`.
- `transition: all` is gone from all components (97 places); use `var(--transition-ui)`.
- An element placed beside the messages needs `data-slide`, otherwise it jumps when a panel opens.

## 1.2.0 — 2026-12-25

Photos, long answers and backups no longer hold up the page. All numbers are measured, 1.1.0 → 1.2.0.

| In short | 1.1.0 | 1.2.0 |
|---|---|---|
| Page blocked while 5 photos are attached (Firefox) | 930 ms | **67 ms** |
| Page blocked while typing with 5 photos attached (Firefox) | 1,389 ms | **0 ms** |
| Leaving a chat with 5 photos in the draft (Firefox) | 698 ms | **123 ms** |
| Smoothness while a long list with formulas is written (Chrome) | 41 fps | **58 fps** |
| Backup of 255 chats, 355 MB (Chrome) | 69.7 s | **9.8 s** |
| Memory of the page during that backup | 1,963 MB | **150 MB** |

### What changed

#### Photos and files

- Photos are decoded and compressed off the main thread, in the way that is free in each browser: what does not block Chrome blocks Firefox for 90 ms per photo, and the reverse.
- The files of a draft are stored apart from the chat and written only when they change. Before, every pause in typing wrote all attached photos to the database again, and so did leaving the chat.
- Data is copied without writing the photos out as text and reading them back.
- Requests with photos are sent in parts instead of as one text of up to tens of megabytes. This applies to OpenAI-compatible providers, Gemini, Hermes and Google Drive. What the providers receive is the same. If the browser has no room for that, the request goes out as text, as before.
- Firefox stores photos about ten times faster, because they are now kept with one byte per character instead of two.
- Branching a chat reads one message of the original chat instead of all of them.

#### Answers of the model

- Lists and tables are updated item by item, and code 30 lines at a time. Before, a long list, table or code block was rendered again as a whole on every frame.
- Colours of code that is being written follow with a short delay when the block is long; highlighting takes no more than a tenth of the time.
- The copy button works on code that is still being written, and copies what is there so far.

#### Backup and restore

- Chats are compressed by the browser itself, in up to four background workers, one chat at a time each. The archive has the same files and content as before.
- Restoring reads and stores one chat at a time. Before, all chats were unpacked into memory first, which could be too much for a phone.
- Every chat in an archive is still checked before “replace” clears the existing ones.

#### Fixed

- The first “copy to notes” no longer leaves the current chat.
- CSV files with letters outside ASCII (Cyrillic, for example) reached the model as garbage such as “Ð¸Ð¼Ñ”, unless the file began with a byte order mark. UTF-8, UTF-16 and Windows files are now read correctly.
- Dates and numbers in CSV files are left as written. Before, `2026-01-05` became `1/5/26`.
- “Add Row” in the table editor did nothing, because empty rows were dropped at once.
- The table editor no longer writes out and parses the whole file every time a cell loses focus.
- An emoji at an unlucky position in a long chat was written to the backup as invalid UTF-8.

### Not improved

- Editing an attached text file of 1 MB: the editor opens in 0.45 s and each key takes about 0.1 s, as before.
- With Gemini, counting the tokens after an edit still uploads the whole chat with its photos. It no longer blocks the page, but the traffic is the same.
- Changing a message with many large photos still takes 0.1 to 0.2 s, most of it for writing the photos to the database.

### Measurements

Medians of 3 runs on a copy of a real history with 255 chats and 4,308 messages; the backup of 1.1.0, restoring, and answers on the slow CPU were run once. Both versions ran at the same time on the same computer, with Chrome 158 and Firefox 159 and without a graphics card. “Longest freeze” counts from 50 ms; in Firefox it is estimated from pauses of a timer.

#### Five photos (4 to 4.7 MB each) in a draft

| | Chrome | Firefox |
|---|---|---|
| Attach, until all previews are shown, ms | 1,043 → **631** (−40%) | 978 → **491** (−50%) |
| — longest freeze, ms | 187 → **68** (−64%) | 555 → **117** (−79%) |
| — main thread blocked, ms | 633 → **28** (−96%) | 930 → **67** (−93%) |
| Typing with the photos attached, median ms per key | 2.9 → **3** (+3%) | 2.4 → 2.4 |
| — longest freeze, ms | 223 → **0** (−100%) | 392 → **0** (−100%) |
| — main thread blocked, ms | 619 → **0** (−100%) | 1,389 → **0** (−100%) |
| Open another chat, ms | 453 → **138** (−69%) | 698 → **123** (−82%) |
| — longest freeze, ms | 322 → **75** (−77%) | 585 → **73** (−88%) |
| Come back to the draft, ms | 84.6 → **47.6** (−44%) | 633 → **60.6** (−90%) |
| — longest freeze, ms | 220 → **0** (−100%) | 423 → **64** (−85%) |
| Send: message shown, ms | 257 → **101** (−61%) | 361 → **50** (−86%) |
| Send: first text of the answer, ms | 946 → **381** (−60%) | 1,068 → **482** (−55%) |
| — main thread blocked, ms | 555 → **67** (−88%) | 603 → **10** (−98%) |

#### In a chat with 55 MB of photos

| | Chrome | Firefox |
|---|---|---|
| Save an edited message, ms | 458 → **209** (−54%) | 722 → **246** (−66%) |
| — longest freeze, ms | 386 → **114** (−70%) | 526 → **0** (−100%) |
| Branch from a message, ms | 627 → **278** (−56%) | 1,071 → **382** (−64%) |
| — longest freeze, ms | 411 → **137** (−67%) | 556 → **74** (−87%) |
| Copy a message to the notes, ms | 574 → **232** (−60%) | 723 → **244** (−66%) |
| — longest freeze, ms | 460 → **130** (−72%) | 517 → **51** (−90%) |
| Send a text: message shown, ms | 8 → 8 | 21 → **17** (−19%) |
| Send a text: first text of the answer, ms | 250 → **138** (−45%) | 132 → **145** (+10%) |
| Delete a message, ms | 20.6 → 20.5 | 37.3 → **36.1** (−3%) |
| Files of the chat, ms | 55.7 → **58.5** (+5%) | 85.4 → **96.8** (+13%) |
| Open a photo, ms | 97.4 → 97.8 | 166 → **170** (+2%) |

#### Long answers (24,000 characters)

| | Chrome | Firefox | Slow CPU (Chrome, 4× throttled) |
|---|---|---|---|
| Long code: frames per second | 50 → **58** (+16%) | 28 → **29** (+4%) | 19 → **34** (+79%) |
| — 95% of frames within, ms | 33.4 → **16.8** (−50%) | 67.4 → **83.4** (+24%) | 167 → **83.3** (−50%) |
| — main thread blocked, ms | 194 → **15** (−92%) | 51 → **48** (−6%) | 4,922 → **1,754** (−64%) |
| Long table: frames per second | 56 → **59** (+5%) | 30 → 30 | 23 → **30** (+30%) |
| — 95% of frames within, ms | 16.8 → 16.8 | 67.3 → 67.3 | 100 → **66.7** (−33%) |
| — main thread blocked, ms | 86 → **21** (−76%) | 21 → **10** (−52%) | 3,518 → **1,324** (−62%) |
| Long list with formulas: frames per second | 41 → **58** (+41%) | 23 → **30** (+30%) | 11 → **30** (+173%) |
| — 95% of frames within, ms | 50 → **16.8** (−66%) | 83.4 → **67.3** (−19%) | 317 → **83.3** (−74%) |
| — main thread blocked, ms | 523 → **134** (−74%) | 1,244 → **104** (−92%) | 9,001 → **2,512** (−72%) |
| Long thoughts: frames per second | 58 → **59** (+2%) | 32 → **33** (+3%) | 45 → **50** (+11%) |
| — 95% of frames within, ms | 16.8 → 16.8 | 66.4 → 66.4 | 33.4 → 33.4 |
| — main thread blocked, ms | 80 → **0** (−100%) | 16 → **19** (+19%) | 788 → **542** (−31%) |

#### Backup and restore (255 chats)

| | Chrome | Firefox |
|---|---|---|
| Create the archive (355 MB), s | 69.7 → **9.8** (−86%) | 114 → **10.1** (−91%) |
| — longest freeze, ms | 290 → **66** (−77%) | 299 → **147** (−51%) |
| — main thread blocked, ms | 514 → **16** (−97%) | 895 → **97** (−89%) |
| — peak memory of the page, MB | 1,963 → **150** (−92%) | not measurable |
| Open the archive, s | 15.9 → **2.6** (−84%) | 20.2 → **2.9** (−86%) |
| — longest freeze, ms | 352 → **0** (−100%) | 338 → **0** (−100%) |
| — main thread blocked, ms | 389 → **0** (−100%) | 552 → **0** (−100%) |
| Restore all chats, s | 10.4 → **6.1** (−41%) | 15.2 → **9.4** (−38%) |
| — longest freeze, ms | 486 → **0** (−100%) | 635 → **0** (−100%) |
| — main thread blocked, ms | 3,136 → **0** (−100%) | 4,154 → **0** (−100%) |
| — peak memory of the page, MB | 1,890 → **12** (−99%) | not measurable |

#### Everything else (should not change)

| | Chrome | Firefox | Slow CPU (Chrome, 4× throttled) |
|---|---|---|---|
| Startup: page ready, ms | 131 → **139** (+6%) | 178 → **189** (+6%) | 531 → **513** (−3%) |
| Startup: messages shown, ms | 250 → **255** (+2%) | 276 → **287** (+4%) | 898 → **856** (−5%) |
| Open a chat with 410 messages, ms | 108 → **120** (+11%) | 101 → **116** (+15%) | 450 → **401** (−11%) |
| Open a chat with 55 MB of photos, ms | 148 → **156** (+5%) | 374 → 376 | 921 → **882** (−4%) |
| Open a chat with formulas, ms | 85 → **86.7** (+2%) | 114 → 116 | 500 → **469** (−6%) |
| Typing, median ms per key | 8.4 → **8.7** (+4%) | 3.3 → **2.6** (−21%) | 19.8 → **22** (+11%) |
| Open the settings, ms | 34.6 → **38.5** (+11%) | 73.1 → **71.6** (−2%) | 188 → **194** (+3%) |
| Open the model list, ms | 19.5 → 19.9 | 31.9 → **32.9** (+3%) | 38.2 → **48.2** (+26%) |
| New chat, ms | 23.1 → 22.8 | 23.9 → **28.2** (+18%) | 49.4 → **46.3** (−6%) |
| Open the statistics, ms | 97.9 → **116** (+18%) | 142 → **80.8** (−43%) | 372 → **382** (+3%) |
| Search in all chats, ms | 194 → **185** (−5%) | 178 → 178 | 296 → **235** (−21%) |
| Scrolling, frames per second | 59.7 → 60 | 19.5 → **22** (+13%) | 27.9 → 28.1 |
| Answer with ordinary text, frames per second | 58.4 → **59.6** (+2%) | 51.3 → 51.3 | 37 → **40.1** (+8%) |

One run per browser, so differences of a few milliseconds are noise. The two that matter most were repeated with the versions taking turns: startup 89 → 87 ms (Chrome), and opening the chat with 410 messages 113 → 116 ms (Chrome) and 102 → 101 ms (Firefox).

### How it was checked

- 42 scripted checks (answers, stop and retry, editing, branches, attachments, dialogs, search, drafts, statistics) gave the same results as 1.1.0.
- Requests to OpenAI-compatible providers, Gemini and Hermes were compared with those of 1.1.0 and are the same apart from tiny differences in the compressed photos. The Drive upload was checked without a real account; real model providers were not tested.
- A full backup was compared with one made by 1.1.0: 259 files, the same content apart from the export time, a random client id and the repaired emoji. It was restored into an empty profile in both browsers, and the database had the same checksum as after a restore with 1.1.0.
- Backups were made with 1.9 GB, 269 MB and 69 MB of free disk space; archives from other programs (ZIP64, uncompressed, with comments, damaged) were restored.
- Rendering in pieces was compared with full rendering on 8,534 texts without a difference.

### For developers

- New files: `src/utils/plainCopy.ts`, `jsonBlob.ts`, `base64.ts`, `decodeImage.ts`, `compressImage.ts`, `zip.ts` and `src/workers/backup.worker.ts`. The rules for using them are in `src/utils/AGENTS.md`.
- The files of a draft are in `keyval` under `draftfiles_<built-in function id>`. Records of 1.1.0 are read as they are. After going back to 1.1.0, files attached to drafts since the update do not show up; chats are not affected.

## 1.1.0 — 2026-12-25

A release about speed: the same features, far less waiting. All numbers below are measured, old version → new version.

| In short | Before | After |
|---|---|---|
| First visit on a phone (4G), ready to type | 2.5 s | **1.0 s** |
| Downloaded before the page is usable | 1,263 KB | **206 KB** |
| Search in all chats (Firefox) | 4.3 s | **0.19 s** |
| Opening a chat with 55 MB of photos (Chrome) | 0.93 s | **0.23 s** |
| Smoothness while the model answers (Chrome) | 29 fps | **58 fps** |

### What changed

#### Loading

- Dialogs, the settings panel, the statistics page, provider SDKs (`openai`, `@google/genai`), the Markdown renderer and file libraries (`xlsx`, `jszip`, `pdf-lib`) are loaded on first use and fetched in the background while the browser is idle. Before, all of it was downloaded and run before the first screen.
- The page shell appears without waiting for the messages; the chat list, folders and messages are read from the database in parallel.
- Assets are compressed once at build time (brotli and gzip) instead of on every request.
- The colour theme is applied before the first paint, and a loading indicator is part of the HTML.
- Model lists are refreshed from the providers only after the first screen is up; until then the saved lists are shown.

#### Opening and scrolling chats

- Row heights come from the browser's resize observer. Before, every message forced its own page layout: 470 forced layouts at startup in the test profile.
- Attachment previews are real thumbnails, made in the background and remembered. Before, a 32-pixel icon received the original picture of 3 to 5 MB.
- A chat starts loading when the pointer rests on it, before the click.
- Fewer elements are kept on the page, and hidden per-message menus and permanent compositing layers are gone.

#### Answers of the model

- Only the paragraph, table or code block that is being written is rendered again; finished ones stay untouched. Before, the whole answer was rendered and replaced on every frame. Rendering 24,000 characters in 500 steps takes 275 ms instead of 3,312 ms.
- The scroll buttons no longer re-measure the page on every change of the text.
- Common highlighting languages come with the page; the rare ones are downloaded when an answer uses them.

#### Search

- Search in all chats runs in a worker with a text index in memory. Before, every search read the whole history with its attachments (645 MB in the test) on the page itself.
- The first search shows results while older chats are still being read, newest chats first. Long result lists are rendered as they are scrolled.
- The index follows new, edited and deleted messages, also from other tabs.
- Search inside a chat extracts the text of a message once and waits for a pause in typing.
- The artifact gallery uses the same index.

#### Fixed

- Firefox: the app no longer hangs on the loading screen until the storage permission prompt is answered.
- Returning to a chat restores the same message; before, the position could drift.
- No white flash before the dark theme is applied.
- A `<details>` block opened while the answer is being written stays open.
- A tab left open during an update says that a reload is needed instead of failing silently.

#### Security

- The built-in MCP relay key is gone from the public bundle. Whoever relied on it has to enter a key in the settings.

### Before and after

#### Loading the live site

Milliseconds unless noted. Mobile 4G: 9 Mbit/s, 60 ms delay, CPU 4× slower. Slow 4G: 1.6 Mbit/s, 150 ms delay, CPU 4× slower.

| First visit | Desktop | Mobile 4G | Slow 4G |
|---|---|---|---|
| Server response, ms | 130 → **140** (+8%) | 161 → **158** (−2%) | 249 → **251** (+1%) |
| First paint, ms | 828 → **276** (−67%) | 1,972 → **368** (−81%) | 7,488 → **916** (−88%) |
| Largest paint, ms | 1,124 → **548** (−51%) | 2,532 → **1,024** (−60%) | 8,104 → **2,012** (−75%) |
| **Ready to type, ms** | 1,087 → **522** (−52%) | 2,499 → **1,018** (−59%) | 8,065 → **2,000** (−75%) |
| Load event, ms | 811 → **336** (−59%) | 1,952 → **564** (−71%) | 7,468 → **1,531** (−79%) |
| Main thread blocked, ms | 255 → **121** (−53%) | 901 → **546** (−39%) | 1,014 → **569** (−44%) |
| Downloaded until ready, KB | 1,263 → **206** (−84%) | 1,263 → **206** (−84%) | 1,263 → **206** (−84%) |
| Downloaded in total, KB | 1,265 → **502** (−60%) | 1,265 → **502** (−60%) | 1,265 → **396** (−69%) |
| Requests | 13 → **46** (+254%) | 13 → **46** (+254%) | 13 → **21** (+62%) |

| Repeat visit | Desktop | Mobile 4G | Slow 4G |
|---|---|---|---|
| Server response, ms | 32 → **31** (−3%) | 62 → 62 | 152 → **151** (−1%) |
| First paint, ms | 224 → **56** (−75%) | 696 → **288** (−59%) | 864 → **388** (−55%) |
| Largest paint, ms | 400 → **208** (−48%) | 1,300 → **652** (−50%) | 1,520 → **756** (−50%) |
| **Ready to type, ms** | 348 → **178** (−49%) | 1,259 → **642** (−49%) | 1,478 → **739** (−50%) |
| Load event, ms | 212 → **89** (−58%) | 680 → **271** (−60%) | 845 → **371** (−56%) |
| Main thread blocked, ms | 102 → **19** (−81%) | 864 → **431** (−50%) | 977 → **432** (−56%) |
| Downloaded in total, KB | 1 → 1 | 1 → 1 | 1 → **33** (+3200%) |
| Requests | 12 → **45** (+275%) | 12 → **45** (+275%) | 12 → **39** (+225%) |

The remaining code is downloaded in the background after the page is usable, in more but smaller files; that is why the number of requests grew. On slow 4G this was not finished when the first visit ended, so the repeat visit fetched the last 33 KB.

#### Size of the first screen

| | Before | After |
|---|---|---|
| JavaScript, unpacked | 3,715 KB | **560 KB** (−85%) |
| CSS, unpacked | 337 KB | **208 KB** (−38%) |
| Both, as transferred | 1,243 KB (gzip) | **182 KB** (brotli, −85%) |

#### Startup with a real history

Opens on the largest chat, 410 messages. Milliseconds.

| | Chrome | Firefox | Slow CPU (Chrome, 4× throttled) |
|---|---|---|---|
| Page shell visible | 121 → **119** (−1%) | 291 → **161** (−44%) | 821 → **426** (−48%) |
| Messages visible | 248 → **182** (−27%) | 446 → **252** (−44%) | 1,269 → **785** (−38%) |
| Main thread blocked | 386 → **2** (−99%) | 774 → **93** (−88%) | 618 → **327** (−47%) |

#### Opening a chat

From the click until the messages are visible, and until nothing moves any more. Milliseconds.

| | Chrome | Firefox | Slow CPU (Chrome, 4× throttled) |
|---|---|---|---|
| 410 messages, visible | 114 → **109** (−4%) | 133 → **106** (−20%) | 713 → **412** (−42%) |
| 410 messages, settled | 212 → **109** (−48%) | 304 → **106** (−65%) | 713 → **412** (−42%) |
| 172 messages with formulas, visible | 162 → **100** (−38%) | 257 → **101** (−61%) | 746 → **450** (−40%) |
| 172 messages with formulas, settled | 162 → **100** (−38%) | 257 → **101** (−61%) | 746 → **450** (−40%) |
| 140 messages, visible | 85.7 → **73.5** (−14%) | 138 → **93.6** (−32%) | 835 → **371** (−56%) |
| 140 messages, settled | 174 → **73.5** (−58%) | 319 → **93.6** (−71%) | 871 → **371** (−57%) |
| 90 messages, 55 MB of photos, visible | 926 → **228** (−75%) | 908 → **371** (−59%) | 3,660 → **760** (−79%) |
| 90 messages, 55 MB of photos, settled | 958 → **228** (−76%) | 1,122 → **371** (−67%) | 3,845 → **760** (−80%) |
| 6 messages, visible | 38.1 → **44.6** (+17%) | 57.2 → **44.6** (−22%) | 185 → **191** (+3%) |
| 6 messages, settled | 55.4 → **44.6** (−19%) | 74.4 → **44.6** (−40%) | 185 → **191** (+3%) |

#### While the model answers

An answer of 24,000 characters that arrives within 10 seconds, in the chat with 140 messages. Milliseconds unless noted.

| | Chrome | Firefox | Slow CPU (Chrome, 4× throttled) |
|---|---|---|---|
| Frames per second | 29 → **58** (+100%) | 23.5 → **52.5** (+123%) | 6.6 → **41** (+521%) |
| Slowest 5% of frames | 66.8 → **16.8** (−75%) | 67.4 → **33.2** (−51%) | 283 → **33.4** (−88%) |
| Longest frame | 233 → **267** (+14%) | 334 → **83.5** (−75%) | 1,250 → **933** (−25%) |
| Until the first text | 348 → **383** (+10%) | 236 → **179** (−24%) | 1,708 → **1,353** (−21%) |
| Until the whole answer is shown | 11,891 → **10,656** (−10%) | 11,698 → **10,565** (−10%) | 18,129 → **11,535** (−36%) |
| Key press to screen, median | 63.3 → **12.7** (−80%) | 52 → **7.7** (−85%) | 409 → **26.4** (−94%) |
| Key press to screen, slowest 5% | 107 → **23.1** (−78%) | 105 → **31.6** (−70%) | 1,157 → **75.1** (−94%) |
| Main thread blocked | 1,046 → **52** (−95%) | 1,763 → **71** (−96%) | 11,271 → **862** (−92%) |
| CPU time | 11,490 → **3,736** (−67%) | — | 17,934 → **10,670** (−41%) |

#### Search

Median of three searches until the first results. Milliseconds.

| | Chrome | Firefox | Slow CPU (Chrome, 4× throttled) |
|---|---|---|---|
| All chats, first results | 2,557 → **195** (−92%) | 4,265 → **186** (−96%) | 7,738 → **261** (−97%) |
| All chats, longest freeze | 87 → **0** (−100%) | 218 → **0** (−100%) | 360 → **119** (−67%) |
| Inside a chat, slowest key press | 262 → **36.8** (−86%) | 168 → **87.5** (−48%) | 1,635 → **125** (−92%) |

The very first search after opening the site builds the index. In a separate run, milliseconds:

| | Chrome before | Chrome after | Firefox before | Firefox after |
|---|---|---|---|---|
| First search, first results | 2,431 | **355** | 3,562 | **309** |
| First search, complete | 2,431 | **1,910** | 3,562 | **2,567** |
| Second search, complete | 2,411 | **177** | 3,527 | **163** |
| Third search, complete | 2,449 | **181** | 3,544 | **170** |

#### Scrolling

The same distance of 37,800 pixels through the chat with 410 messages. Milliseconds unless noted.

| | Chrome | Firefox | Slow CPU (Chrome, 4× throttled) |
|---|---|---|---|
| Frames per second | 59.8 → **60** (+0%) | 24 → **25.4** (+6%) | 26 → **34** (+31%) |
| Slowest 5% of frames | 16.8 → 16.8 | 67.4 → **66.5** (−1%) | 83.4 → **66.7** (−20%) |
| Longest frame | 33.5 → **16.8** (−50%) | 83.5 → **83.4** (−0%) | 125 → **133** (+7%) |
| CPU time | 3,110 → **2,499** (−20%) | — | 9,192 → **7,335** (−20%) |
| Memory afterwards, MB | 25.8 → **20.1** (−22%) | — | 25.4 → **20.2** (−20%) |
| Page nodes afterwards | 8,293 → **3,725** (−55%) | — | 7,328 → **4,096** (−44%) |

#### Panels, pages and typing

Milliseconds.

| | Chrome | Firefox | Slow CPU (Chrome, 4× throttled) |
|---|---|---|---|
| Settings panel | 45.5 → **37.7** (−17%) | 51.1 → **47** (−8%) | 200 → **140** (−30%) |
| Chat files | 36.1 → **27.2** (−25%) | 37.7 → **38.1** (+1%) | 83.1 → **65.4** (−21%) |
| Model list | 20.9 → **21.2** (+1%) | 17.1 → **32.4** (+89%) | 39.7 → **39** (−2%) |
| New chat | 21.5 → **23** (+7%) | 24.5 → **25.4** (+4%) | 59.6 → **45.7** (−23%) |
| Statistics, first time | 87 → **121** (+39%) | 67.7 → **65.7** (−3%) | 407 → **424** (+4%) |
| Statistics, again | 31.1 → **38.4** (+23%) | 84.4 → **34.7** (−59%) | 150 → **126** (−16%) |
| Back from statistics to the chat | 101 → **71.5** (−29%) | 172 → **120** (−30%) | 497 → **360** (−28%) |
| Typing, median | 8.5 → **8.1** (−5%) | 2.4 → **2.1** (−12%) | 18.5 → **18.6** (+1%) |
| Typing, slowest 5% | 17.7 → **17.2** (−3%) | 27.6 → **11** (−60%) | 29.1 → **26.2** (−10%) |
| Typing 67 characters, CPU time | 469 → **389** (−17%) | — | 1,947 → **1,564** (−20%) |

### Not faster

- Typing without a running answer and opening small chats: they were fast before.
- The statistics page opens slower the first time in Chrome, and the model list one frame later in Firefox.
- Sending a message in a chat with many photos still pauses for about a quarter of a second, while the browser prepares a request of several megabytes.
- The first text of an answer came 35 ms later in Chrome and 57 ms earlier in Firefox, one run each. With a real provider its own response time decides.
- The longest single frame of an answer in Chrome (267 ms) and of scrolling on a slow CPU (133 ms) did not get shorter.

### How it was measured

- **Data:** a copy of a real history with 255 chats and 4,308 messages, 645 MB. Every run started from a fresh copy; both versions ran at the same time on the same computer.
- **Browsers:** Chrome 158 and Firefox 159, without a graphics card, so scrolling in Firefox is slower here than on a normal computer.
- **Values:** medians of 5 runs for loading the live site (slow 4G: 3), of 3 for startup and search in all chats, of 4 for opening chats and panels. Typing, search inside a chat, the first opening of the statistics and answers were run once per browser, scrolling once (slow CPU: average of two runs). One frame is 17 ms, so smaller differences say little.
- **Main thread blocked:** time above 50 ms per long task; Firefox does not report those, so there it is estimated from pauses of a timer. The three Firefox values were first published far too low (7 → 0, 111 → 1 and 0 → 0) because of a mistake in that timer; they were measured again for 1.2.0.
- **Checks:** 42 scripted checks on both versions (answers, stop and retry, editing, branches, attachments, dialogs, search, drafts, statistics). 41 gave identical results; the other one is the fixed scroll position. Block-by-block rendering was compared with full rendering on 4,769 texts without a difference. Google Drive sync and real model providers were not tested.

### For developers

- New files: `deploy/nginx.conf`, `scripts/precompress.mjs`, `src/workers/textIndex.worker.ts`, `src/utils/textIndex.ts`, `src/utils/dbChanges.ts`, `src/utils/lazyOverlay.ts`, `src/utils/preload.ts`, `src/utils/markdownLoader.ts`, `src/utils/imageThumbnail.ts`, `src/components/chat/message/StreamingMarkdown.vue`.
- `AGENTS.md` has the rules for loading on demand and for reading across chats.
- Commits: 4d9e36f (relay key), e358539 (search), 09bc4e1 (thumbnails), 1798c59 (chat), bcfcd3d and bf5f88a (loading), 3d33109 (compression), f68b285 (docs). 75 files, +1,551 −425 lines.

## 1.0.0

Everything before the changelog was started (up to commit `7c3f4a3`).
