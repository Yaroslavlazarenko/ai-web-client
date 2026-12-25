<!-- src/components/chat/window/ChatScrollButton.vue -->
<script setup lang="ts">
/**
 * ChatScrollButton — the floating "scroll to bottom" button with an unread-count badge.
 * Dynamically positions itself above the input area (or at the screen bottom in Read Mode)
 * by observing layout, and supports a rubber-band drag gesture (touch + mouse) that
 * springs back. Emits `click` only when it's a tap, not a drag.
 */
import { ref, onMounted, onUnmounted, watch, nextTick } from 'vue';
import type { ComponentPublicInstance } from 'vue';
import BaseButton from '../../ui/BaseButton.vue';
import { ArrowDown } from 'lucide-vue-next';
import { useUIStore } from '../../../stores/ui';

const props = defineProps<{
  show: boolean;             // Whether the button should be visible (when not mid-drag)
  unreadCount: number;       // Unread message count shown in the badge (0 hides it)
  isHiddenByPanels: boolean; // On mobile, hide the button while a side panel is open
}>();

const emit = defineEmits(['click']); // Fired on a genuine tap/click (drag gestures are suppressed)

const ui = useUIStore();

const buttonRef = ref<ComponentPublicInstance | null>(null);
const dynamicRightPosition = ref('1.5rem');
const dynamicBottomPosition = ref('7.5rem'); // New variable for the height
let resizeObserver: ResizeObserver | null = null;
let positionFrame = 0;

// --- RUBBER-BAND DRAG PHYSICS (TOUCH & MOUSE DRAG) ---
const touchStartX = ref(0);
const touchStartY = ref(0);
const dragX = ref(0);
const dragY = ref(0);
const isDragging = ref(false);

// Mobile dragging (Touch)
const handleTouchStart = (e: TouchEvent) => {
  touchStartX.value = e.touches[0].clientX;
  touchStartY.value = e.touches[0].clientY;
  isDragging.value = true;
};

const handleTouchMove = (e: TouchEvent) => {
  if (!isDragging.value) return;
  const deltaX = e.touches[0].clientX - touchStartX.value;
  const deltaY = e.touches[0].clientY - touchStartY.value;
  // Rubber-band resistance formula on both axes (decaying power curve)
  const dampedX = Math.sign(deltaX) * Math.min(60, Math.pow(Math.abs(deltaX), 0.75) * 1.5);
  const dampedY = Math.sign(deltaY) * Math.min(60, Math.pow(Math.abs(deltaY), 0.75) * 1.5);
  dragX.value = dampedX;
  dragY.value = dampedY;
};

const handleTouchEnd = (e: TouchEvent) => {
  isDragging.value = false;
  // Reset to 0, the spring is handled by the CSS transition
  setTimeout(() => {
    dragX.value = 0;
    dragY.value = 0;
  }, 0);
};

// Desktop dragging (Mouse)
const handleMouseDown = (e: MouseEvent) => {
  // Only respond to the left mouse button
  if (e.button !== 0) return;
  
  touchStartX.value = e.clientX;
  touchStartY.value = e.clientY;
  isDragging.value = true;
  
  window.addEventListener('mousemove', handleMouseMove);
  window.addEventListener('mouseup', handleMouseUp);
};

const handleMouseMove = (e: MouseEvent) => {
  if (!isDragging.value) return;
  const deltaX = e.clientX - touchStartX.value;
  const deltaY = e.clientY - touchStartY.value;
  // Same rubber-band resistance formula
  const dampedX = Math.sign(deltaX) * Math.min(60, Math.pow(Math.abs(deltaX), 0.75) * 1.5);
  const dampedY = Math.sign(deltaY) * Math.min(60, Math.pow(Math.abs(deltaY), 0.75) * 1.5);
  dragX.value = dampedX;
  dragY.value = dampedY;
};

const handleMouseUp = () => {
  isDragging.value = false;
  window.removeEventListener('mousemove', handleMouseMove);
  window.removeEventListener('mouseup', handleMouseUp);
  
  setTimeout(() => {
    dragX.value = 0;
    dragY.value = 0;
  }, 0);
};

// Treat the interaction as a click only if it didn't move far enough to count as a drag
const handleBtnClick = (e: Event) => {
  // If the finger/mouse displacement (hypotenuse of the offset) exceeded 8px, it's a drag gesture, not a click
  const dist = Math.hypot(dragX.value, dragY.value);
  if (dist > 8) {
    e.preventDefault();
    e.stopPropagation();
    return;
  }
  emit('click');
};

// Recompute the button's right/bottom offsets so it sits at the right edge of the chat
// content column and just above the input area (or the bottom of the screen in Read Mode).
const updatePositions = () => {
  const container = document.querySelector('.chat-container-wrapper');
  const inputArea = document.querySelector('.input-area');
  const editToolbar = document.querySelector('.edit-toolbar');

  if (container) {
    const wrapperWidth = container.clientWidth;
    const contentMaxWidth = 840;
    let newRight = 24;

    if (wrapperWidth > contentMaxWidth) {
      newRight = ((wrapperWidth - contentMaxWidth) / 2) + 24;
    }
    dynamicRightPosition.value = `${newRight}px`;
  }

  let baseBottom = 24;
  
  if (ui.isReadMode) {
    // In read mode there is no input area, so pin the button strictly to the bottom of the screen (24px)
    baseBottom = 24;
  } else {
    if (inputArea) {
      baseBottom = inputArea.clientHeight + 16;
    }
    if (editToolbar) {
      baseBottom += 46;
    }
  }

  dynamicBottomPosition.value = `${baseBottom}px`;
};

// Measuring forces a layout, so do it at most once per frame, and only when something that
// matters changes: the observed containers, read mode, or the button (dis)appearing (the
// edit toolbar is checked then). Watching every DOM mutation of the page is far too costly.
const schedulePositions = () => {
  cancelAnimationFrame(positionFrame);
  positionFrame = requestAnimationFrame(updatePositions);
};

watch([() => ui.isReadMode, () => props.show], () => nextTick(schedulePositions));

onMounted(() => {
  const container = document.querySelector('.chat-container-wrapper');
  const inputArea = document.querySelector('.input-area');

  resizeObserver = new ResizeObserver(schedulePositions);
  if (container) resizeObserver.observe(container);
  if (inputArea) resizeObserver.observe(inputArea);

  window.addEventListener('edit-toolbar-toggle', schedulePositions);
  schedulePositions();
});

onUnmounted(() => {
  window.removeEventListener('edit-toolbar-toggle', schedulePositions);
  if (resizeObserver) resizeObserver.disconnect();
  cancelAnimationFrame(positionFrame);
  window.removeEventListener('mousemove', handleMouseMove);
  window.removeEventListener('mouseup', handleMouseUp);
});
</script>

<template>
    <BaseButton
        v-if="show || isDragging"
        ref="buttonRef"
        variant="secondary"
        class="scroll-down-btn"
        :class="{ 
          'has-unread': unreadCount > 0, 
          'hidden-by-panels': isHiddenByPanels,
          'is-dragging': isDragging 
        }"
        :style="{ 
          right: dynamicRightPosition, 
          bottom: dynamicBottomPosition,
          transform: `translateX(${dragX * 0.12}px) translateY(${dragY * 0.12}px) scaleX(${1 + Math.abs(dragX) * 0.009 - Math.abs(dragY) * 0.004}) scaleY(${1 + Math.abs(dragY) * 0.009 - Math.abs(dragX) * 0.004})`
        }"
        @click="handleBtnClick"
        @mousedown="handleMouseDown"
        @touchstart="handleTouchStart"
        @touchmove="handleTouchMove"
        @touchend="handleTouchEnd"
        @touchcancel="handleTouchEnd"
        @contextmenu.prevent
        title="Scroll to bottom"
    >
    <div class="icon-wrapper">
      <ArrowDown :size="20" stroke-width="2.5" />
    </div>

    <span v-if="unreadCount > 0" class="unread-dot">
        <span class="pulse-ring"></span>
        <span class="unread-num">{{ unreadCount > 99 ? '99+' : unreadCount }}</span>
      </span>
    </BaseButton>
</template>

<style scoped lang="scss">
/* --- Entrance animation (Spring) --- */
.pop-up-enter-active { transition: all var(--transition-slow) cubic-bezier(0.34, 1.56, 0.64, 1); }
.pop-up-leave-active { transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1); }
.pop-up-enter-from, .pop-up-leave-to { opacity: 0; transform: translateY(1.25rem) scale(0.8); }

.scroll-down-btn {
  position: absolute;
  width: 2.75rem !important;
  height: 2.75rem !important;
  padding: 0 !important;
  border-radius: var(--radius-round) !important;
  z-index: var(--z-scroll-btn);
  
  /* Frosted glass effect (glassmorphism) */
  background: color-mix(in srgb, var(--color-card) 60%, transparent) !important;
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.2) !important;
  
  color: var(--color-text-secondary) !important;
  box-shadow: 0 0.25rem 0.9375rem rgba(0, 0, 0, 0.2);
  
  /* Springy bounce on the rubber-band return */
  transition: transform 0.6s cubic-bezier(0.175, 0.885, 0.32, 1.275), background-color var(--transition-normal) ease, opacity var(--transition-normal) ease, border-color var(--transition-normal) ease !important;
  
  /* Prevent text selection */
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;

  &.is-dragging {
    /* Instant tracking of the finger with no lag while dragging */
    transition: none !important;
  }

  /* Perfectly center the base button's content */
  :deep(.content) {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .icon-wrapper { display: flex; align-items: center; justify-content: center; transition: transform var(--transition-normal) ease; }

  &:hover:not(.is-dragging) {
    background: var(--color-background-mute) !important;
    color: var(--color-text-primary) !important;
    border-color: var(--color-border-hover) !important;
    transform: translateY(-0.125rem) scale(1.05);
    box-shadow: 0 0.5rem 1.25rem rgba(0, 0, 0, 0.3);
    .icon-wrapper { transform: translateY(0.125rem); }
  }

  &.has-unread {
    color: var(--accent-color) !important;
    border-color: rgba(var(--accent-rgb), 0.4) !important;
    box-shadow: 0 0.25rem 0.9375rem rgba(0, 0, 0, 0.3), 0 0 1.25rem rgba(var(--accent-rgb), 0.2);
  }

  @media (max-width: 48rem) {
    &.hidden-by-panels { opacity: 0 !important; pointer-events: none !important; transform: translateY(1.25rem) scale(0.8) !important; }
  }
}

/* --- STYLED UNREAD BADGE WITH A COUNT --- */
.unread-dot {
  position: absolute;
  top: -0.25rem;
  right: -0.25rem;
  min-width: 1.25rem;
  height: 1.25rem;
  padding: 0 0.25rem;
  background-color: var(--accent-color);
  border-radius: var(--radius-lg);
  border: 0.125rem solid var(--color-background-mute);
  box-shadow: 0 0 0.625rem var(--accent-color);
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;

  .unread-num {
    color: var(--color-text-primary);
    font-size: 0.65rem;
    font-weight: 800;
    font-family: system-ui, sans-serif;
  }

  .pulse-ring {
    position: absolute;
    inset: -0.125rem;
    border-radius: var(--radius-lg);
    border: 0.125rem solid var(--accent-color);
    animation: ping 2s cubic-bezier(0, 0, 0.2, 1) infinite;
  }
}

@keyframes ping {
  75%, 100% { transform: scale(1.6); opacity: 0; }
}
</style>