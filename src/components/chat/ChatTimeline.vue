<script setup lang="ts">
import { ref, computed } from 'vue';
import { useChatStore } from '../../stores/chat';

const props = defineProps<{
  activeIndex: number;
}>();

const emit = defineEmits<{
  (e: 'scrollTo', index: number): void;
  (e: 'preview', index: number): void;    // <--- НОВОЕ СОБЫТИЕ
  (e: 'previewEnd'): void;                // <--- НОВОЕ СОБЫТИЕ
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

        let preview = msg.text || '';
        if (!preview && msg.attachments?.length) preview = `📎 [${msg.attachments.length} attachment(s)]`;
        if (preview.length > 100) preview = preview.substring(0, 100) + '...';

        return { id: msg.id, index, role: msg.role, height: h, preview };
      });
});

// --- ЛОГИКА ТУЛТИПА И ПРЕДПРОСМОТРА ---
const tlTooltip = ref<{ text: string, top: number } | null>(null);

const handleSegmentEnter = (e: MouseEvent, seg: any) => {
  const target = (e.currentTarget || e.target) as HTMLElement;
  const rect = target.getBoundingClientRect();
  const wrapperRect = target.closest('.timeline-wrapper')?.getBoundingClientRect();

  if (wrapperRect) {
    tlTooltip.value = {
      text: seg.preview,
      top: rect.top - wrapperRect.top + (rect.height / 2)
    };
  }
  // Передаем сигнал для предпросмотра
  emit('preview', seg.index);
};

// При наведении на стрелочки скрываем тултип и сбрасываем предпросмотр
const handleArrowEnter = () => {
  tlTooltip.value = null;
  emit('previewEnd');
};

// Когда мышка полностью уходит со шкалы
const handleTimelineLeave = () => {
  tlTooltip.value = null;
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
            @mouseenter="e => handleSegmentEnter(e, seg)"
            @click="emit('scrollTo', seg.index)"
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

    <Transition name="fade-fast">
      <div v-if="tlTooltip" class="tl-tooltip" :style="{ top: tlTooltip.top + 'px' }">
        {{ tlTooltip.text }}
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.timeline-wrapper {
  position: relative;
  display: flex;
  height: 100%;
  flex-shrink: 0;
  z-index: 20;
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
}

.tl-arrow:hover {
  color: #aaa;
  background: rgba(255, 255, 255, 0.05);
  opacity: 1;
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
}
.tl-track::-webkit-scrollbar { display: none; }

.tl-hitbox {
  width: 100%;
  display: flex;
  justify-content: center;
  align-items: center;
  cursor: pointer;
  flex-shrink: 0;
}

.tl-line {
  width: 2px;
  height: 100%;
  border-radius: 2px;
  transition: all 0.2s ease-out;
  opacity: 0.3;
}

.tl-line.user { background-color: #ff4d4f; }
.tl-line.model { background-color: var(--accent-color); }

.tl-hitbox:hover .tl-line {
  width: 6px;
  opacity: 0.8;
}

.tl-line.is-active {
  width: 4px;
  opacity: 0.9;
}

.tl-tooltip {
  position: absolute;
  left: 32px;
  transform: translateY(-50%);
  background: #252525;
  color: #d1d1d1;
  padding: 8px 12px;
  border-radius: 6px;
  font-size: 0.75rem;
  max-width: 300px;
  white-space: pre-wrap;
  word-wrap: break-word;
  word-break: normal;
  display: -webkit-box;
  -webkit-line-clamp: 5;
  -webkit-box-orient: vertical;
  overflow: hidden;
  box-shadow: 0 4px 15px rgba(0,0,0,0.3);
  border: 1px solid #333;
  z-index: 100;
  pointer-events: none;
}

.tl-tooltip::before {
  content: '';
  position: absolute;
  left: -4px;
  top: 50%;
  transform: translateY(-50%);
  border-top: 4px solid transparent;
  border-bottom: 4px solid transparent;
  border-right: 4px solid #333;
}

.fade-fast-enter-active, .fade-fast-leave-active { transition: opacity 0.15s; }
.fade-fast-enter-from, .fade-fast-leave-to { opacity: 0; }

@media (max-width: 600px) {
  .timeline-wrapper { display: none; }
}
</style>