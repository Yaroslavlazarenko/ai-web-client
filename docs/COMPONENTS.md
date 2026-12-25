# UI Layer: Components, Views & Routing

The UI is built from page-level **views**, container/presentational **components**,
and a small **design-system** of `ui/` primitives. This document maps the tree;
individual leaf components are described where they carry non-obvious behavior.

---

## App shell

`App.vue` is the persistent root that wraps the router outlet. On mount it loads the
session DB and initializes the `auth`/`config` stores, then owns these app-wide
concerns:

- **Keyboard shortcuts:** Esc (stop generation), Ctrl+S (sync to Drive), Ctrl+P
  (print), Ctrl+Alt+N (new chat), Alt+W/S/R (session nav).
- **Mobile swipe gestures** to open/close sidebars, with iOS back-swipe interception. An
  open panel follows the finger and goes on from there when it is released.
- **KaTeX-aware clipboard** so copied math keeps its LaTeX source and newlines.
- **Print mode** (hides sidebars/modals) and **shared-chat import** from a URL param.

Layout it renders:

```
.app-container (fixed flexbox)
├── BaseModal (global error messages)
├── ApiKeyModal
├── RenameSessionModal
├── mobile backdrop (tap to close sidebar)
├── .side-panel[data-side=left]  (resizable 230–450 px)  → SidebarLeft
├── main.main-content                              → <RouterView/>
└── SubwaySurfersOverlay (easter egg)
```

---

## Views (`src/views/`)

### ChatView
The main page. Hosts `ChatInterface` (the chat column) plus the right-hand
`SidebarRight` (settings panels), and manages the right sidebar's resize (250–600 px)
and mobile backdrop.

### StatsView
API cost dashboard. Summary cards (total saved, input/cache cost, output cost,
requests); time tabs (7/30/all days); a dual-axis Chart.js trend (daily cost vs
successful requests); a per-day, per-model breakdown table with pagination; and a
**custom pricing manager** (add/edit/delete per-model rates → triggers
`stats.recalculateAllStats()`).

### MetricsView
Proxy health & telemetry from InfluxDB (via `useInfluxMetrics`). Time-range filters
(1 h / 24 h / 7 d / since-reset); status & error-type filters; a success-vs-error
line chart; a sortable per-account table; an email-masking toggle; and a per-account
error-log modal.

### CookiesView
Manages proxy Google accounts (`CookieManager`). Gated behind an API key; shows an
info alert explaining how cookies feed the proxy.

---

## Layout components (`src/components/layout/`)

### ChatInterface
The chat column composition:

```
<section.chat-interface>
├── optional custom background (image + opacity/blur)
├── ChatHeader
├── .messages-viewport → ChatWindow (virtualized list)
└── footer.input-area
    ├── pending-queue container (queued messages, editable)
    ├── ChatInput
    └── modals: MessageMediaViewer, FileEditorModal, ImageEditorModal, …
```

### Header (`layout/header/`)
- `ChatHeader` — title, token counter, export menu, right-sidebar toggle.
- `HeaderTitle` — session title + active model.
- `HeaderTokenCounter` — live token usage.
- `HeaderExportMenu` — export as Markdown / PDF / JSON.
- `ThemeSettings` — theme mode + customization.

### Left sidebar (`layout/sidebar-left/`)
Session navigation:

```
SidebarLeft
├── SidebarHeader      (New Chat, settings)
├── search box
├── Recent | Favorites tabs
├── SidebarSearch      (when a query is active — searches titles + messages)
│   or SidebarSessions (the chat list)
└── SidebarStorage     (IndexedDB quota indicator)
```

### Right sidebar (`layout/sidebar-right/`)
Configuration, split across **Main** and **Extra** tabs. Panels:
`PanelTitleModel`, `PanelSystemPrompt`, `PanelChatFiles`, `PanelCloudSync`,
`PanelReasoning`, `PanelMcpServers`, `PanelCustomProviders`,
`PanelDocumentHandling`, `PanelBucketUpload`, `PanelSubwaySurfers`.

### SubwaySurfersOverlay (easter egg)
A draggable floating window with an iframe game, a FAB for the minimized state, and a
fullscreen mode on mobile. Can auto-pause when the chat is generating (per the
`subwaySurfersVisibility` setting) and takes a speed control via `postMessage`. Game
assets live in `public/subwaysurf/`.

---

## Chat components (`src/components/chat/`)

### ChatWindow
The virtualized message list (`@tanstack/vue-virtual`; rows in normal flow, heights
estimated from content by `utils/messageHeights.ts` until measured, ¾ screen rendered on
each side). Integrates search highlighting and timeline navigation. Children:
`ChatTimeline`, `ChatMessage`, `ChatEmptyState`, `ChatLoadingBar`, `ChatLocalSearch`,
`ChatScrollButton`, `SearchPreviewOverlay`.

### ChatMessage (`chat/message/`)
Renders one user/model/error message and orchestrates its sub-parts:

- `MarkdownContent` — Markdown + KaTeX + highlighted code + tables.
- `ThoughtBlock` — collapsible reasoning/thinking section.
- `MessageActions` / `MobileMessageMenu` — copy / edit / delete / branch.
- `MessageAvatar`, `MessageEditForm`.
- `parts/`: `MessageHeader`, `MessageEditToolbar`, `MessageAttachments`,
  `MessageBranches` (conversation-tree selector), `MessageSources` (citations).

### ChatInput (`chat/input/`)
The composer: an auto-growing textarea with `ChatAttachmentGrid` (attachment
previews) and `ChatInputActions` (send / attach / record). Enter sends,
Shift+Enter inserts a newline. Drives `chat.sendMessage`.

### Window chrome (`chat/window/`)
`ChatEmptyState`, `ChatLoadingBar`, `ChatLocalSearch`, `ChatScrollButton`,
`SearchPreviewOverlay`.

---

## Modals (`src/components/modals/`)

Top-level dialogs: `ApiKeyModal`, `RenameSessionModal`, `ChatFilesModal`,
`MessageMediaViewer`, `FileEditorModal`, `ImageEditorModal`, `AttachLinkModal`,
`McpManagementModal`. Editors and viewers are split into sub-folders:

- `file-editor/`: `TextEditor`, `TableEditor`.
- `image-editor/`: `ImageEditorCanvas`, `ImageEditorToolbar`.
- `media-viewer/`: `TextViewer`, `ImageLightbox`, `TableViewer`.

Modals use the `BaseModal` primitive (teleported to `<body>`) and are opened via the
`ui` store's modal slots + callbacks (`onFileSave`, `onImageSave`, `onLinkAttach`).

---

## Settings (`src/components/settings/`)

`CookieManager` plus `cookie-manager/CookieAddForm` and `cookie-manager/CookieList` —
the proxy-account UI used by `CookiesView` and `useCookieManager`.

---

## Shared (`src/components/shared/`)

- `ModelSelector` — model picker with pricing/usage info (the largest shared
  component).
- `FilePreview` — type-aware preview (code, image, spreadsheet, …).
- `BaseSpreadsheet` — inline spreadsheet view used by table viewers/editors.

---

## UI primitives (`src/components/ui/`)

The design system. Prefer these over ad-hoc markup.

**Form controls:** `BaseButton` (variants primary/secondary/ghost/danger; sizes
sm/md/lg/icon), `BaseInput`, `BaseTextarea` (auto-grow), `BaseCheckbox`, `BaseRadio`,
`BaseSwitch`, `BaseRange`, `BaseDropdown`, `BaseDropdownWithCustomContent`.

**Display:** `BaseModal` (teleported overlay with header/body/footer slots),
`BaseBadge`, `BaseSpinner`, `BaseProgress`, `BaseIcon`, `ConfirmButton`
(destructive-action confirm).

---

## Responsive design

- **Desktop (> 768 px):** fixed, resizable sidebars (left 230–450 px, right
  250–600 px); flex-grow main content; blurred backdrops.
- **Mobile (≤ 768 px):** sidebars become slide-in overlays with a dimming backdrop;
  swipe-to-close; no resizers; FAB-based floating controls.

## CSS architecture

CSS variables drive a light/dark theme system (`assets/themes/{light,dark}.css`,
`variables.css`, `motion.css`, `base.css`, `main.css`). Modals/sidebars use backdrop blur; dragging
and resizing use `translate3d` for GPU acceleration; print styles hide chrome and
expose content. Component styles are scoped SCSS.
