# Changelog

Versions of the site, newest first.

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
