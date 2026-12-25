<!-- src/components/chat/ChatTimeline.vue -->
<script setup lang="ts">
/**
 * ChatTimeline — vertical "minimap" scrollbar rendered alongside the chat window.
 * Draws one weighted line per message (height scaled by text/attachment size),
 * highlights the active one, and lets the user hover to preview or click to jump.
 * Reads messages from the chat store; emits navigation/preview events to ChatWindow.
 */
import { ref, shallowRef, watch, nextTick } from 'vue';
import { useChatStore } from '../../stores/chat';
import { useUIStore } from '../../stores/ui';

const ui = useUIStore();

// --- BASE COMPONENTS AND ICONS ---
import BaseButton from '../ui/BaseButton.vue';
import { ChevronUp, ChevronDown } from 'lucide-vue-next';

const props = defineProps<{
  activeIndex: number; // Index of the currently centered/active message (drives highlight + auto-centering)
}>();

// Preview events
const emit = defineEmits<{
  (e: 'scrollTo', index: number): void;   // Fired on segment click: teleport the chat to that message
  (e: 'preview', index: number): void;    // Fired after hover-intent delay: show the preview overlay for that message
  (e: 'preview-end'): void;               // Fired when the cursor leaves the timeline/segment: close the preview
  (e: 'prev'): void;                      // Up arrow: jump to the previous user message
  (e: 'next'): void;                      // Down arrow: jump to the next user message
}>();

const chat = useChatStore();

// Reference to the timeline scroll container
const trackRef = ref<HTMLElement | null>(null);

// --- SEGMENT COMPUTATION WITH CACHING ---
// Avoid recomputing all 100 messages 60 times per second during generation
interface TimelineSegment { id: string; index: number; role: string; height: number; weight: number; }
const cachedSegments = shallowRef<TimelineSegment[]>([]);

watch(() => chat.messages, (newMsgs) => {
    const validMsgs = newMsgs.filter(m => m.role !== 'error');
    
    // If the array shrank (chat cleared or message deleted), rebuild it
    if (validMsgs.length < cachedSegments.value.length) {
        cachedSegments.value = [];
    }

    const newSegments: TimelineSegment[] = [...cachedSegments.value];
    let changed = false;

    for (let index = 0; index < validMsgs.length; index++) {
        const msg = validMsgs[index];
        const textLen = msg.text?.length || 0;
        const attLen = (msg.attachments?.length || 0) * 300;
        const weight = textLen + attLen;

        const existing = newSegments[index];

        if (!existing || existing.id !== msg.id || existing.weight !== weight) {
            const minH = 16;
            const maxH = 60;
            let h = minH + (weight / 2000) * (maxH - minH);
            if (h > maxH) h = maxH;
            if (h < minH) h = minH;

            newSegments[index] = { id: msg.id, index, role: msg.role, height: h, weight };
            changed = true;
        }
    }

    if (changed) {
        cachedSegments.value = newSegments;
    }
}, { immediate: true, deep: false }); // deep: false, because we get notified when an object in the array is replaced

// --- CENTERING THE ACTIVE MESSAGE IN THE TIMELINE ---
// Fires only when you actually scroll the chat or click an element
watch(() => props.activeIndex, async (newIdx) => {
  await nextTick();
  if (!trackRef.value) return;

  const track = trackRef.value;
  const activeHitbox = track.querySelector(`[data-index="${newIdx}"]`) as HTMLElement;

  if (activeHitbox) {
    // Compute the position so the active element is always centered on the scale
    const targetScrollTop = activeHitbox.offsetTop - (track.clientHeight / 2) + (activeHitbox.clientHeight / 2);
    track.scrollTo({ top: targetScrollTop, behavior: 'smooth' });
  }
});

// --- INTENT DELAY TIMER ---
// Debounce hover so brushing across segments doesn't spam preview events
let hoverTimer: ReturnType<typeof setTimeout> | null = null;
const HOVER_DELAY = 150;

const handleSegmentEnter = (index: number) => {
  if (hoverTimer) clearTimeout(hoverTimer);
  hoverTimer = setTimeout(() => {
    // Show the preview (overlay) instead of jumping!
    emit('preview', index);
  }, HOVER_DELAY);
};

const handleSegmentLeave = () => {
  if (hoverTimer) clearTimeout(hoverTimer);
};

const handleSegmentClick = (index: number) => {
  if (hoverTimer) clearTimeout(hoverTimer);
  emit('preview-end'); // Remove the preview
  emit('scrollTo', index); // Teleport to the message
};

const handleArrowEnter = () => {
  if (hoverTimer) clearTimeout(hoverTimer);
  emit('preview-end');
};

const handleTimelineLeave = () => {
  if (hoverTimer) clearTimeout(hoverTimer);
  emit('preview-end');
};
</script>

<template>
  <div class="timeline-wrapper" :class="{ 'is-read-mode': ui.isReadMode }" @mouseleave="handleTimelineLeave">
    <div class="timeline-sidebar">

      <!-- UP button -->
      <BaseButton
          variant="ghost"
          size="icon"
          class="tl-arrow"
          @click="emit('prev')"
          @mouseenter="handleArrowEnter"
          title="Previous user message"
      >
        <ChevronUp :size="18" />
      </BaseButton>

      <!-- SCALE -->
      <div class="tl-track" ref="trackRef">
        <div
            v-for="seg in cachedSegments"
            :key="seg.id"
            class="tl-hitbox"
            :data-index="seg.index"
            :style="{ height: (seg.height / 16) + 'rem' }"
            @mouseenter="handleSegmentEnter(seg.index)"
            @mouseleave="handleSegmentLeave"
            @click="handleSegmentClick(seg.index)"
        >
          <div
              class="tl-line"
              :class="[seg.role, { 'is-active': seg.index === activeIndex }]"
          ></div>
        </div>
      </div>

      <!-- DOWN button -->
      <BaseButton
          variant="ghost"
          size="icon"
          class="tl-arrow"
          @click="emit('next')"
          @mouseenter="handleArrowEnter"
          title="Next user message"
      >
        <ChevronDown :size="18" />
      </BaseButton>

    </div>
  </div>
</template>

<style scoped lang="scss">
.timeline-wrapper {
  position: relative;
  display: flex;
  height: 100%;
  flex-shrink: 0;
  z-index: 20;

  @media (max-width: 37.5rem) {
    display: none;
  }
}

.timeline-sidebar {
  width: 1.5rem;
  background: transparent;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: calc(var(--header-height) + 0.75rem) 0 0.75rem 0;
  height: 100%;
}

.timeline-wrapper.is-read-mode .timeline-sidebar {
  padding: 0.75rem 0; /* No header height offset in Read Mode! */
}

.tl-arrow {
  opacity: 0.5;
  width: 1.5rem !important;
  height: 1.5rem !important;
  padding: 0 !important;

  &:hover {
    opacity: 1;
  }
}

.tl-track {
  flex: 1;
  width: 100%;
  overflow-y: auto;
  scrollbar-width: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.375rem;
  padding: 0.5rem 0;

  &::-webkit-scrollbar {
    display: none;
  }
}

.tl-hitbox {
  width: 100%;
  display: flex;
  justify-content: center;
  align-items: center;
  cursor: pointer;
  flex-shrink: 0;

  &:hover {
    .tl-line {
      transform: scaleX(3);
      --strength: 80%;
    }
  }
}

.tl-line {
  width: 0.125rem;
  height: 100%;
  border-radius: 0.125rem;
  transition: transform var(--transition-normal) ease-out, background-color var(--transition-normal) ease-out;
  /* Not `opacity`: a chat has hundreds of these lines, and the browser would treat each one
     as a layer of its own in every frame */
  --strength: 30%;
  background-color: color-mix(in srgb, var(--line-color) var(--strength), transparent);

  &.user {
    --line-color: var(--color-error);
  }

  &.model {
    --line-color: var(--accent-color);
  }

  &.is-active {
    transform: scaleX(2);
    --strength: 90%;
  }
}
</style>