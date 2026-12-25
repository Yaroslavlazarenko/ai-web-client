<!-- src/views/ChatView.vue -->
<script setup lang="ts">
// ChatView — the main chat route. Hosts the chat column (ChatInterface) and the
// right-hand settings sidebar (SidebarRight), and owns the right sidebar's
// drag-resize (250-600px) plus the mobile dismiss backdrop.
import { defineAsyncComponent, watch } from 'vue';
import { useUIStore } from '../stores/ui';
import ChatInterface from '../components/layout/ChatInterface.vue';
import { useResizable } from '../composables/useResizable';

const ui = useUIStore();
const SidebarRight = defineAsyncComponent(() => import('../components/layout/sidebar-right/SidebarRight.vue'));

// --- RIGHT PANEL RESIZE LOGIC ---
const { isDragging: isDraggingRight, startDrag: startDragRight } = useResizable(
    'right',
    (newWidth) => { ui.rightSidebarWidth = newWidth; },
    250, // Minimum width
    600  // Maximum width
);

watch(isDraggingRight, (val) => {
  ui.isDraggingRight = val;
});
</script>

<template>
  <div class="chat-layout" :style="{ '--sidebar-right-width': ui.isRightSidebarOpen ? ui.rightSidebarWidth + 'px' : '0px', '--right-width': ui.rightSidebarWidth + 'px' }">

    <ChatInterface class="chat-main-area" />

    <div
        class="mobile-backdrop-right"
        :class="{ 'is-visible': ui.isRightSidebarOpen }"
        @click="ui.suppressNextClick(); ui.closeAll()"
        @touchstart.passive="ui.suppressNextClick(); ui.closeAll()"
    ></div>

    <Transition name="slide-right-panel">
      <div
          class="sidebar-right-wrapper"
          v-if="!ui.isReadMode && ui.isRightSidebarOpen"
          :inert="!ui.isRightSidebarOpen"
          :class="{ 'no-transition': isDraggingRight }"
      >
        <SidebarRight />
      </div>
    </Transition>

    <!-- RESIZE HANDLE OUTSIDE THE SIDEBAR -->
    <div 
        v-if="!ui.isReadMode && ui.isRightSidebarOpen"
        class="sidebar-resizer" 
        @mousedown="startDragRight"
        :style="{ right: `calc(${ui.rightSidebarWidth}px - var(--sidebar-resizer-width) / 2)` }"
        :class="{ 'no-transition': isDraggingRight }"
    ></div>

  </div>
</template>

<style lang="scss" scoped>
// --- MAIN LAYOUT CONTAINER ---
.chat-layout {
  display: flex;
  flex-direction: row;
  height: 100%;
  width: 100%;
  overflow: hidden;
  position: relative;

  @media print {
    display: block !important;
    height: auto !important;
    overflow: visible !important;
    position: static !important;
  }
}

// --- CENTRAL CHAT AREA ---
.chat-main-area {
  flex: 1;
  min-width: 0;

  @media print {
    display: block !important;
    width: 100% !important;
  }
}

// --- RIGHT SIDEBAR ---
.sidebar-right-wrapper {
  position: relative; /* Changed to relative positioning for perfect flex alignment on desktop */
  width: var(--right-width);
  height: 100%;
  flex-shrink: 0; /* Prevent the sidebar from shrinking */
  border-left: 0.0625rem solid var(--color-border);
  background: color-mix(in srgb, var(--color-sidebar) 80%, transparent);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  transition: width 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
  will-change: width, transform;
  -webkit-transform: translate3d(0, 0, 0);
  transform: translate3d(0, 0, 0);
  -webkit-backface-visibility: hidden;
  backface-visibility: hidden;
  z-index: var(--z-sidebar);
  box-shadow: -0.25rem 0 1.5rem rgba(0, 0, 0, 0.15);
  overflow: hidden; /* Perfect clipping of the content on every frame */

  // Disable smooth transition while dragging
  &.no-transition {
    transition: none !important;
  }

  // State: Collapsed
  &.collapsed {
    width: 0 !important;
    border-left: none;
    box-shadow: none;
  }

  // Hide the content when collapsed to zero so it doesn't spill out
  :deep(.sidebar-right) {
    width: var(--right-width);

    @media (max-width: 48rem) {
      width: 100% !important; // Scrollbar fix
    }
  }

  // Mobile sidebar view
  @media (max-width: 48rem) {
    position: absolute !important; /* On mobile restore absolute overlay positioning */
    right: 0 !important;
    top: 0 !important;
    width: 18.75rem !important; /* Fixed width on mobile */
    transition: transform 0.3s cubic-bezier(0.25, 0.8, 0.25, 1) !important;
    transform: translateX(0);
    box-shadow: -0.3125rem 0 0.9375rem rgba(0, 0, 0, 0.5);

    &.collapsed {
      transform: translateX(100%) !important;
      width: 18.75rem !important;
      border-left: 0.0625rem solid var(--color-border);
    }
  }
}

// --- RESIZE HANDLE ---
.sidebar-resizer {
  position: absolute;
  top: 0;
  bottom: 0;
  width: var(--sidebar-resizer-width);
  cursor: col-resize;
  z-index: var(--z-sidebar-resizer);
  background: transparent;
  transition: right 0.3s cubic-bezier(0.25, 0.8, 0.25, 1), background var(--transition-normal) ease;

  &.no-transition {
    transition: none !important;
  }

  &:hover,
  &.no-transition {
    background: var(--accent-color);
    opacity: 0.5;
  }

  @media (max-width: 48rem) {
    display: none;
  }
}

// --- MOBILE BACKDROP (OVERLAY) ---
.mobile-backdrop-right {
  display: none;
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.6);
  z-index: var(--z-backdrop);
  opacity: 0;
  transition: opacity 0.3s;
  pointer-events: none;

  @media (max-width: 48rem) {
    display: block;

    &.is-visible {
      opacity: 1;
      pointer-events: auto;
    }
  }
}
</style>