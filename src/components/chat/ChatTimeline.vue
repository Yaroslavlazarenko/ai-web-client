<script setup lang="ts">
import { ref, computed } from 'vue';
import { useChatStore } from '../../stores/chat';

const props = defineProps<{
  activeIndex: number; // <--- НОВЫЙ ПРОП
}>();

const emit = defineEmits<{
  (e: 'scrollTo', index: number): void;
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

        const minH = 6;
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

// --- ЛОГИКА ТУЛТИПА ---
const tlTooltip = ref<{ text: string, top: number } | null>(null);

const showTooltip = (e: MouseEvent, text: string) => {
  const target = e.target as HTMLElement;
  const rect = target.getBoundingClientRect();
  const wrapperRect = target.closest('.timeline-wrapper')?.getBoundingClientRect();

  if (wrapperRect) {
    tlTooltip.value = {
      text,
      top: rect.top - wrapperRect.top + (rect.height / 2)
    };
  }
};

const hideTooltip = () => {
  tlTooltip.value = null;
};
</script>

<template>
  <div class="timeline-wrapper">
    <div class="timeline-sidebar">
      <!-- Кнопка ВВЕРХ -->
      <button class="tl-arrow" @click="emit('prev')" title="Previous user message">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="18 15 12 9 6 15"/></svg>
      </button>

      <!-- ШКАЛА -->
      <div class="tl-track">
        <div
            v-for="seg in timelineSegments"
            :key="seg.id"
            class="tl-segment"
            :class="[seg.role, { 'is-active': seg.index === activeIndex }]"
            :style="{ height: seg.height + 'px' }"
            @mouseenter="e => showTooltip(e, seg.preview)"
            @mouseleave="hideTooltip"
            @click="emit('scrollTo', seg.index)"
        ></div>
      </div>

      <!-- Кнопка ВНИЗ -->
      <button class="tl-arrow" @click="emit('next')" title="Next user message">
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
  width: 32px;
  background: #1a1a1a;
  border-right: 1px solid #2a2a2a;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 8px 0;
  height: 100%;
}

.tl-arrow {
  background: transparent;
  border: none;
  color: #555;
  cursor: pointer;
  padding: 6px;
  border-radius: 4px;
  transition: all 0.2s;
  display: flex;
  align-items: center;
  justify-content: center;
}

.tl-arrow:hover {
  color: #fff;
  background: rgba(255,255,255,0.1);
}

.tl-track {
  flex: 1;
  width: 100%;
  overflow-y: auto;
  scrollbar-width: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 8px 0;
}
.tl-track::-webkit-scrollbar { display: none; }

.tl-segment {
  width: 6px;
  border-radius: 3px;
  cursor: pointer;
  transition: transform 0.2s, background-color 0.2s, filter 0.2s, box-shadow 0.2s;
  flex-shrink: 0;
}

.tl-segment.user {
  background-color: #ff4d4f;
  opacity: 0.85;
}

.tl-segment.model {
  background-color: var(--accent-color);
  opacity: 0.6;
}

.tl-segment:hover {
  transform: scaleX(2.5);
  opacity: 1;
  filter: brightness(1.2);
}

/* --- СТИЛЬ АКТИВНОГО (ТЕКУЩЕГО) ЭЛЕМЕНТА --- */
.tl-segment.is-active {
  transform: scaleX(2.5);
  opacity: 1;
  filter: brightness(1.4);
  box-shadow: 0 0 10px rgba(255, 255, 255, 0.4);
  border: 1px solid rgba(255, 255, 255, 0.8);
}

.tl-tooltip {
  position: absolute;
  left: 42px;
  transform: translateY(-50%);
  background: #2f2f2f;
  color: #ececec;
  padding: 8px 12px;
  border-radius: 8px;
  font-size: 0.8rem;
  max-width: 350px;
  white-space: pre-wrap;
  word-wrap: break-word;
  word-break: normal;
  display: -webkit-box;
  -webkit-line-clamp: 5;
  -webkit-box-orient: vertical;
  overflow: hidden;
  box-shadow: 0 4px 15px rgba(0,0,0,0.5);
  border: 1px solid #444;
  z-index: 100;
  pointer-events: none;
}

.tl-tooltip::before {
  content: '';
  position: absolute;
  left: -5px;
  top: 50%;
  transform: translateY(-50%);
  border-top: 5px solid transparent;
  border-bottom: 5px solid transparent;
  border-right: 5px solid #444;
}

.fade-fast-enter-active, .fade-fast-leave-active { transition: opacity 0.15s; }
.fade-fast-enter-from, .fade-fast-leave-to { opacity: 0; }

@media (max-width: 600px) {
  .timeline-wrapper {
    display: none;
  }
}
</style>