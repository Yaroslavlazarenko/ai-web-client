<!-- src/components/chat/ChatTimeline.vue -->
<script setup lang="ts">
import { computed } from 'vue';
import { useChatStore } from '../../stores/chat';

// --- БАЗОВЫЕ КОМПОНЕНТЫ И ИКОНКИ ---
import BaseButton from '../ui/BaseButton.vue';
import { ChevronUp, ChevronDown } from 'lucide-vue-next';

const props = defineProps<{
  activeIndex: number;
}>();

const emit = defineEmits<{
  (e: 'scrollTo', index: number): void;
  (e: 'preview', index: number): void;
  (e: 'previewEnd'): void;
  (e: 'prev'): void;
  (e: 'next'): void;
}>();

const chat = useChatStore();

// --- ВЫЧИСЛЕНИЕ СЕГМЕНТОВ ---
const timelineSegments = computed(() => {
  return chat.messages
      .filter(m => m.role !== 'error')
      .map((msg, index) => {
        const textLen = msg.text?.length || 0;
        const attLen = (msg.attachments?.length || 0) * 300;
        const weight = textLen + attLen;

        const minH = 16;
        const maxH = 60;
        let h = minH + (weight / 2000) * (maxH - minH);
        if (h > maxH) h = maxH;
        if (h < minH) h = minH;

        return { id: msg.id, index, role: msg.role, height: h };
      });
});

// --- ТАЙМЕР ЗАДЕРЖКИ (INTENT DELAY) ---
let hoverTimer: ReturnType<typeof setTimeout> | null = null;
const HOVER_DELAY = 150;

const handleSegmentEnter = (index: number) => {
  if (hoverTimer) clearTimeout(hoverTimer);
  hoverTimer = setTimeout(() => {
    emit('preview', index);
  }, HOVER_DELAY);
};

const handleSegmentLeave = () => {
  if (hoverTimer) clearTimeout(hoverTimer);
};

const handleSegmentClick = (index: number) => {
  if (hoverTimer) clearTimeout(hoverTimer);
  emit('scrollTo', index);
};

const handleArrowEnter = () => {
  if (hoverTimer) clearTimeout(hoverTimer);
  emit('previewEnd');
};

const handleTimelineLeave = () => {
  if (hoverTimer) clearTimeout(hoverTimer);
  emit('previewEnd');
};
</script>

<template>
  <div class="timeline-wrapper" @mouseleave="handleTimelineLeave">
    <div class="timeline-sidebar">

      <!-- Кнопка ВВЕРХ -->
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

      <!-- ШКАЛА -->
      <div class="tl-track">
        <div
            v-for="seg in timelineSegments"
            :key="seg.id"
            class="tl-hitbox"
            :style="{ height: seg.height + 'px' }"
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

      <!-- Кнопка ВНИЗ -->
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

  @media (max-width: 600px) {
    display: none;
  }
}

.timeline-sidebar {
  width: 24px;
  background: transparent;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 12px 0;
  height: 100%;
}

.tl-arrow {
  opacity: 0.5;
  width: 24px !important;
  height: 24px !important;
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
  gap: 6px;
  padding: 8px 0;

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
      width: 6px;
      opacity: 0.8;
    }
  }
}

.tl-line {
  width: 2px;
  height: 100%;
  border-radius: 2px;
  transition: all 0.2s ease-out;
  opacity: 0.3;

  &.user {
    background-color: #ff4d4f;
  }

  &.model {
    background-color: var(--accent-color);
  }

  &.is-active {
    width: 4px;
    opacity: 0.9;
  }
}
</style>