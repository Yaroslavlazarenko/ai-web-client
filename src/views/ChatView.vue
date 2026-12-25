<!-- src/views/ChatView.vue -->
<script setup lang="ts">
// ChatView — the main chat route. Hosts the chat column (ChatInterface) and the
// right-hand settings sidebar (SidebarRight), and owns the right sidebar's
// drag-resize (250-600px) plus the mobile dismiss backdrop.
import { computed, defineAsyncComponent } from 'vue';
import { useUIStore } from '../stores/ui';
import ChatInterface from '../components/layout/ChatInterface.vue';
import { useResizable } from '../composables/useResizable';
import { usePanelMotion } from '../composables/usePanelMotion';

const ui = useUIStore();
const SidebarRight = defineAsyncComponent(() => import('../components/layout/sidebar-right/SidebarRight.vue'));

// --- RIGHT PANEL RESIZE LOGIC ---
const { isDragging: isDraggingRight, startDrag: startDragRight } = useResizable(
    'right',
    (newWidth) => { ui.rightSidebarWidth = newWidth; },
    250, // Minimum width
    600  // Maximum width
);

const isRightPanelOpen = computed(() => !ui.isReadMode && ui.isRightSidebarOpen);
const { el: rightPanel, backdrop: rightBackdrop, hasContent: hasRightContent } = usePanelMotion('right', () => isRightPanelOpen.value);
</script>

<template>
  <div class="chat-layout">

    <ChatInterface class="chat-main-area" />

    <div
        ref="rightBackdrop"
        class="panel-backdrop"
        :class="{ 'is-visible': isRightPanelOpen }"
        @click="ui.suppressNextClick(); ui.closeAll()"
        @touchstart.passive="ui.suppressNextClick(); ui.closeAll()"
    ></div>

    <div
        ref="rightPanel"
        class="side-panel sidebar-right-wrapper"
        data-side="right"
        :style="{ width: ui.rightSidebarWidth + 'px' }"
    >
      <SidebarRight v-if="hasRightContent" />
    </div>

    <!-- RESIZE HANDLE OUTSIDE THE SIDEBAR -->
    <div 
        v-if="isRightPanelOpen"
        class="sidebar-resizer"
        @mousedown="startDragRight"
        :style="{ right: `calc(${ui.rightSidebarWidth}px - var(--sidebar-resizer-width) / 2)` }"
        :class="{ 'is-dragging': isDraggingRight }"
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

// --- RESIZE HANDLE ---
.sidebar-resizer {
  position: absolute;
  top: 0;
  bottom: 0;
  width: var(--sidebar-resizer-width);
  cursor: col-resize;
  z-index: var(--z-sidebar-resizer);
  background: transparent;
  transition: background-color var(--transition-normal) ease-out;

  &:hover,
  &.is-dragging {
    background: var(--accent-color);
    opacity: 0.5;
  }

  @media (max-width: 48rem) {
    display: none;
  }
}

</style>