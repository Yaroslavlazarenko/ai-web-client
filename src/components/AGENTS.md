# AGENTS.md — `src/components/` (UI layer)

Vue 3 SFCs (`<script setup lang="ts">`). Full reference:
[`../../docs/COMPONENTS.md`](../../docs/COMPONENTS.md). Each component has an in-code
header docstring describing its purpose, props, and emits.

## Layout

- `chat/` — timeline, window, message rendering, composer input.
- `layout/` — header, left sidebar (sessions), right sidebar (`Panel*` settings),
  `ChatInterface`, Subway Surfers overlay.
- `modals/`, `settings/`, `shared/`, `ui/` (design-system primitives).

## Conventions

- **Reuse the `ui/` primitives** (`BaseButton`, `BaseModal`, `BaseInput`, `BaseDropdown`,
  `BaseSwitch`, …) instead of ad-hoc markup. Note: `ui/BaseIcon.vue` is an **empty,
  unused** file.
- **Modals are opened through the `ui` store**, not ad-hoc local state — use
  `openFileEditor` / `openImageEditor` / `viewMedia` / `openLinkModal` and their
  `on*Save` / `onLinkAttach` callbacks.
- **Big lists are virtualized** with `@tanstack/vue-virtual` (`ChatWindow`,
  `SidebarSessions`). Preserve virtualization; don't render full lists. For rows of about the
  same height take the options from `utils/evenRows.ts`: by default each new row is measured
  on its own, and every measurement lays out the page.
- **Layers cost time in every frame.** `position: sticky`, `opacity`, `transform` and
  `will-change` on something that exists many times (a message, a code block, a timeline line)
  slow down typing and scrolling. Inside messages, stick only under `[data-at-top]` (see
  `useTopEdge.ts`); for a paler colour use `color-mix(… transparent)`, not `opacity`.
- Use the `@` alias (`@/stores/...`), scoped SCSS, and theme **CSS variables**
  (`assets/themes/{light,dark}.css`) — don't hard-code colors.
- The app UI is **English**. But two bits of Cyrillic in code are **functional and
  must stay**: the `e.key === 'а'` Ctrl+F check in `ChatWindow.vue` (RU keyboard
  layout) and `/[а-яА-Я]/` content checks in `ChatFilesModal.vue`.

## Motion

Rules and shared keyframes are in `assets/motion.css`.

- Animate only `transform` and `opacity`. Width, height, padding, `top`, `box-shadow` are laid
  out or painted again on every frame.
- `transition: var(--transition-ui)` for hover, press and state. **Never `transition: all`.**
- Vue transitions: `animation: motion-…-in var(--motion-in) var(--ease-out) var(--motion-lead) both`
  in `-enter-active`, `motion-…-out var(--motion-out) ease-out var(--motion-lead) both` in `-leave-active`, nothing in
  `-enter-from` / `-leave-to`. A CSS transition would start two frames later.
- Side panels are moved by `composables/usePanelMotion.ts`. Elements placed beside the messages
  need `data-slide`.

## Gotchas

- `ChatMessage` provides `messageContext` + `attachmentContext` to its descendant
  parts via `provide` — read those before adding props through the tree.
- Scroll behavior lives in `composables/chat/useChatScroll.ts`; the timeline in
  `useTimeline.ts`. Don't reimplement scrolling inside components.
