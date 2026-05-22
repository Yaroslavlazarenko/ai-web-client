<!-- src/components/modals/media-viewer/TextViewer.vue -->
<script setup lang="ts">
import { ref, computed } from 'vue';
import { useVirtualizer } from '@tanstack/vue-virtual';

const props = defineProps<{ content: string }>();

// Быстро вычисляем границы крупных блоков (по ~20 КБ), вместо тяжелого split('\n') всего файла.
// Это выполняется мгновенно даже для файлов на 50+ МБ, так как indexOf работает на уровне C++ в движке V8.
const chunks = computed(() => {
    if (!props.content) return [];
    
    const result = [];
    const TARGET_CHUNK_SIZE = 20000; // Целевой размер блока в символах (около 20 КБ)
    let currentIndex = 0;
    const len = props.content.length;

    while (currentIndex < len) {
        let nextIndex = currentIndex + TARGET_CHUNK_SIZE;
        
        if (nextIndex < len) {
            // Ищем ближайший перенос строки после границы блока, чтобы не разрывать слова
            const nextNewline = props.content.indexOf('\n', nextIndex);
            if (nextNewline !== -1 && nextNewline - nextIndex < 5000) {
                nextIndex = nextNewline + 1; // Включаем перенос строки в этот блок
            }
        } else {
            nextIndex = len;
        }
        
        result.push({ start: currentIndex, end: nextIndex });
        currentIndex = nextIndex;
    }
    
    return result;
});

const containerRef = ref<HTMLElement | null>(null);

// Настраиваем виртуальный скролл для крупных блоков
const virtualizerOptions = computed(() => ({
    count: chunks.value.length,
    getScrollElement: () => containerRef.value,
    estimateSize: () => 500, // Примерная высота одного блока в 20 КБ (автоматически корректируется при скролле)
    overscan: 2, // Подгружать всего пару блоков до и после
}));

const virtualizer = useVirtualizer(virtualizerOptions);
const virtualItems = computed(() => virtualizer.value.getVirtualItems());
const totalSize = computed(() => virtualizer.value.getTotalSize());

const measureElement = (el: Element | unknown | null) => {
    if (el) {
        virtualizer.value.measureElement(el as Element);
    }
};
</script>

<template>
  <div class="text-viewer-container" ref="containerRef">
     <div 
         class="virtual-list-inner" 
         :style="{ height: `${totalSize}px`, width: '100%', position: 'relative' }"
     >
         <div
             v-for="virtualRow in virtualItems"
             :key="virtualRow.index"
             :data-index="virtualRow.index"
             :ref="measureElement"
             class="virtual-row"
             :style="{
                 position: 'absolute',
                 top: 0,
                 left: 0,
                 width: '100%',
                 transform: `translateY(${virtualRow.start}px)`
             }"
         >
             <!-- Текст извлекается из памяти только в момент рендера (slice) -->
             <span class="raw-text-chunk">{{ content.slice(chunks[virtualRow.index].start, chunks[virtualRow.index].end) }}</span>
         </div>
     </div>
  </div>
</template>

<style scoped>
.text-viewer-container {
    height: 100%;
    width: 100%;
    overflow-y: auto;
    overflow-x: hidden;
    padding: 1.5rem;
    background: var(--color-sidebar);
}
.virtual-list-inner {
    min-height: 100%;
}
.virtual-row {
    display: flex;
    padding-right: 1.5rem; /* Компенсация паддинга контейнера */
}
.raw-text-chunk {
    margin: 0; 
    color: var(--color-text-primary); 
    font-family: 'Fira Code', monospace; 
    font-size: 0.95rem; 
    line-height: 1.5; 
    white-space: pre-wrap; 
    word-break: break-word; 
    width: 100%;
}
</style>