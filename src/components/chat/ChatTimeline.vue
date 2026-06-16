<!-- src/components/chat/ChatTimeline.vue -->
<script setup lang="ts">
import { computed, ref, watch, nextTick } from 'vue';
import { useChatStore } from '../../stores/chat';
import { useUIStore } from '../../stores/ui';

const ui = useUIStore();

// --- БАЗОВЫЕ КОМПОНЕНТЫ И ИКОНКИ ---
import BaseButton from '../ui/BaseButton.vue';
import { ChevronUp, ChevronDown } from 'lucide-vue-next';

const props = defineProps<{
  activeIndex: number;
}>();

// ВОЗВРАЩАЕМ СОБЫТИЯ PREVIEW
const emit = defineEmits<{
  (e: 'scrollTo', index: number): void;
  (e: 'preview', index: number): void;
  (e: 'preview-end'): void;
  (e: 'prev'): void;
  (e: 'next'): void;
}>();

const chat = useChatStore();

// Ссылка на скролл-контейнер таймлайна
const trackRef = ref<HTMLElement | null>(null);

// --- ВЫЧИСЛЕНИЕ СЕГМЕНТОВ С КЕШИРОВАНИЕМ ---
// Чтобы не пересчитывать все 100 сообщений 60 раз в секунду во время генерации
interface TimelineSegment { id: string; index: number; role: string; height: number; weight: number; }
const cachedSegments = ref<TimelineSegment[]>([]);

watch(() => chat.messages, (newMsgs) => {
    const validMsgs = newMsgs.filter(m => m.role !== 'error');
    
    // Если массив уменьшился (очистка чата или удаление сообщения), пересобираем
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
}, { immediate: true, deep: false }); // deep: false, т.к. нас уведомят о замене объекта в массиве

// --- ЦЕНТРИРОВАНИЕ АКТИВНОГО СООБЩЕНИЯ В ТАЙМЛАЙНЕ ---
// Срабатывает только когда вы реально скроллите чат или кликаете на элемент
watch(() => props.activeIndex, async (newIdx) => {
  await nextTick();
  if (!trackRef.value) return;

  const track = trackRef.value;
  const activeHitbox = track.querySelector(`[data-index="${newIdx}"]`) as HTMLElement;

  if (activeHitbox) {
    // Вычисляем позицию так, чтобы активный элемент всегда был по центру шкалы
    const targetScrollTop = activeHitbox.offsetTop - (track.clientHeight / 2) + (activeHitbox.clientHeight / 2);
    track.scrollTo({ top: targetScrollTop, behavior: 'smooth' });
  }
});

// --- ТАЙМЕР ЗАДЕРЖКИ (INTENT DELAY) ---
let hoverTimer: ReturnType<typeof setTimeout> | null = null;
const HOVER_DELAY = 150;

const handleSegmentEnter = (index: number) => {
  if (hoverTimer) clearTimeout(hoverTimer);
  hoverTimer = setTimeout(() => {
    // ПОКАЗЫВАЕМ ПРЕВЬЮ (Оверлей), а не прыгаем!
    emit('preview', index);
  }, HOVER_DELAY);
};

const handleSegmentLeave = () => {
  if (hoverTimer) clearTimeout(hoverTimer);
};

const handleSegmentClick = (index: number) => {
  if (hoverTimer) clearTimeout(hoverTimer);
  emit('preview-end'); // Убираем превью
  emit('scrollTo', index); // Телепортируемся к сообщению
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
  transition: padding-top 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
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
      width: 0.375rem;
      opacity: 0.8;
    }
  }
}

.tl-line {
  width: 0.125rem;
  height: 100%;
  border-radius: 0.125rem;
  transition: all var(--transition-normal) ease-out;
  opacity: 0.3;

  &.user {
    background-color: var(--color-error);
  }

  &.model {
    background-color: var(--accent-color);
  }

  &.is-active {
    width: 0.25rem;
    opacity: 0.9;
  }
}
</style>