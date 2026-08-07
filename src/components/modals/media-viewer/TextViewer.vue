<!-- src/components/modals/media-viewer/TextViewer.vue -->
<script setup lang="ts">
/**
 * TextViewer — read-only viewer for large text/code files used by MessageMediaViewer.
 * Splits the content into ~20 KB blocks and virtualizes them (@tanstack/vue-virtual) so
 * even 50+ MB files render smoothly; text is sliced out of memory only at render time.
 */
import { ref, computed } from 'vue';
import { useVirtualizer } from '@tanstack/vue-virtual';

const props = defineProps<{
  content: string; // Full raw text content to display.
}>();

// Quickly compute the boundaries of large blocks (~20 KB each) instead of a heavy split('\n') over the whole file.
// This is instant even for 50+ MB files because indexOf runs at the C++ level in the V8 engine.
const chunks = computed(() => {
    if (!props.content) return [];
    
    const result = [];
    const TARGET_CHUNK_SIZE = 20000; // Target block size in characters (about 20 KB)
    let currentIndex = 0;
    const len = props.content.length;

    while (currentIndex < len) {
        let nextIndex = currentIndex + TARGET_CHUNK_SIZE;
        
        if (nextIndex < len) {
            // Find the nearest newline after the block boundary so words aren't split
            const nextNewline = props.content.indexOf('\n', nextIndex);
            if (nextNewline !== -1 && nextNewline - nextIndex < 5000) {
                nextIndex = nextNewline + 1; // Include the newline in this block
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

// Set up virtual scrolling for the large blocks
const virtualizerOptions = computed(() => ({
    count: chunks.value.length,
    getScrollElement: () => containerRef.value,
    estimateSize: () => 500, // Approximate height of one 20 KB block (auto-corrected while scrolling)
    overscan: 2, // Render only a couple of blocks before and after
}));

const virtualizer = useVirtualizer(virtualizerOptions);
const virtualItems = computed(() => virtualizer.value.getVirtualItems());
const totalSize = computed(() => virtualizer.value.getTotalSize());

// Report a rendered row's real height back to the virtualizer for accurate positioning.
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
             <!-- Text is sliced out of memory only at render time -->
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
    padding-right: 1.5rem; /* Compensate for the container padding */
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