<script setup lang="ts">
import { computed } from 'vue';
import { useChatStore } from '../../stores/chat';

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
const HOVER_DELAY = 150; // 150 мс нужно подержать мышку, чтобы сработал предпросмотр

const handleSegmentEnter = (index: number) => {
  if (hoverTimer) clearTimeout(hoverTimer);

  // Запускаем таймер. Если мышка не уйдет через 150мс - показываем
  hoverTimer = setTimeout(() => {
    emit('preview', index);
  }, HOVER_DELAY);
};

const handleSegmentLeave = () => {
  // Если мышка ушла с сегмента быстрее, чем сработал таймер — отменяем показ
  if (hoverTimer) clearTimeout(hoverTimer);
};

const handleSegmentClick = (index: number) => {
  // При реальном клике отменяем предпросмотр и сразу скроллим насовсем
  if (hoverTimer) clearTimeout(hoverTimer);
  emit('scrollTo', index);
};

// При наведении на стрелочки сбрасываем предпросмотр
const handleArrowEnter = () => {
  if (hoverTimer) clearTimeout(hoverTimer);
  emit('previewEnd');
};

// Когда мышка полностью уходит со шкалы в чат
const handleTimelineLeave = () => {
  if (hoverTimer) clearTimeout(hoverTimer);
  emit('previewEnd');
};
</script>

<template>
  <!-- Отслеживаем уход со всего блока -->
  <div class="timeline-wrapper" @mouseleave="handleTimelineLeave">
    <div class="timeline-sidebar">

      <!-- Кнопка ВВЕРХ -->
      <button class="tl-arrow" @click="emit('prev')" @mouseenter="handleArrowEnter" title="Previous user message">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="18 15 12 9 6 15"/></svg>
      </button>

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
      <button class="tl-arrow" @click="emit('next')" @mouseenter="handleArrowEnter" title="Next user message">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="6 9 12 15 18 9"/></svg>
      </button>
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
  background: transparent;
  border: none;
  color: #555;
  cursor: pointer;
  padding: 4px;
  border-radius: 4px;
  transition: all 0.2s;
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0.5;

  &:hover {
    color: #aaa;
    background: rgba(255, 255, 255, 0.05);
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