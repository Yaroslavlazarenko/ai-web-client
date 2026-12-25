<!-- src/components/layout/sidebar-left/SidebarArtifacts.vue -->
<script setup lang="ts">
/**
 * SidebarArtifacts — virtualized list of artifacts found across all sessions.
 * Hover shows an iframe preview, click navigates to the artifact's source message,
 * and a pin button bookmarks artifacts.
 */
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useVirtualizer } from '@tanstack/vue-virtual';
import { useRouter, useRoute } from 'vue-router';
import { useArtifactStore, type ArtifactEntry } from '../../../stores/artifacts';
import { useChatStore } from '../../../stores/chat';
import { useUIStore } from '../../../stores/ui';
import { evenRows } from '../../../utils/evenRows';
import { Pin, PinOff, ExternalLink, Box } from 'lucide-vue-next';
import BaseSpinner from '../../ui/BaseSpinner.vue';

const artifactStore = useArtifactStore();
const chat = useChatStore();
const ui = useUIStore();
const router = useRouter();
const route = useRoute();

onMounted(() => {
    if (!artifactStore.isLoaded) {
        artifactStore.scanAllArtifacts();
    }
});

const handleArtifactClick = (artifact: ArtifactEntry) => {
    chat.switchSession(artifact.sessionId);
    if (route.name !== 'chat') router.push({ name: 'chat' });
    setTimeout(() => {
        chat.triggerScrollToMessage(artifact.messageId);
    }, 300);
    if (window.innerWidth < 768) ui.closeAll();
};

const handlePinToggle = (e: Event, artifactId: string) => {
    e.stopPropagation();
    artifactStore.togglePin(artifactId);
};

// Hover preview
const hoveredArtifact = ref<ArtifactEntry | null>(null);
const tooltipPos = ref({ top: 0, left: 0 });
let hoverTimer: ReturnType<typeof setTimeout> | null = null;

const handleMouseEnter = (e: MouseEvent, artifact: ArtifactEntry) => {
    if (hoverTimer) clearTimeout(hoverTimer);
    const target = e.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    let top = rect.top;
    const left = rect.right + 12;
    if (top + 320 > window.innerHeight) top = Math.max(10, window.innerHeight - 320);

    hoverTimer = setTimeout(() => {
        tooltipPos.value = { top, left };
        hoveredArtifact.value = artifact;
    }, 400);
};

const handleMouseLeave = () => {
    if (hoverTimer) clearTimeout(hoverTimer);
    hoveredArtifact.value = null;
};

const handleScroll = () => {
    if (hoveredArtifact.value || hoverTimer) handleMouseLeave();
};

const previewSrcDoc = computed(() => {
    if (!hoveredArtifact.value) return '';
    return hoveredArtifact.value.code;
});

// Virtualizer
const containerRef = ref<HTMLDivElement | null>(null);

const rows = evenRows(56);
const virtualizerOptions = computed(() => ({
    ...rows,
    count: artifactStore.sortedArtifacts.length,
    getItemKey: (index: number) => artifactStore.sortedArtifacts[index]?.id ?? index,
    getScrollElement: () => containerRef.value,
    overscan: 10,
}));

const virtualizer = useVirtualizer(virtualizerOptions);
const virtualItems = computed(() => virtualizer.value.getVirtualItems());
const totalSize = computed(() => virtualizer.value.getTotalSize());

const measureElement = (el: Element | unknown | null) => {
    virtualizer.value.measureElement(el as Element | null);
};

const formatDate = (ts: number) => {
    const d = new Date(ts);
    const now = new Date();
    if (d.toDateString() === now.toDateString()) {
        return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
};
</script>

<template>
    <nav class="artifacts-nav">
        <div class="artifacts-header-banner">
            <div class="banner-title">
                <Box :size="14" class="banner-icon" />
                <span>Artifacts</span>
                <span class="banner-count">({{ artifactStore.artifactCount }})</span>
                <BaseSpinner v-if="artifactStore.isLoading && artifactStore.artifactCount > 0" size="sm" />
            </div>
        </div>

        <div ref="containerRef" class="artifacts-scroll-area" @scroll.passive="handleScroll">
            <div v-if="artifactStore.isLoading && artifactStore.artifactCount === 0" class="empty-nav">
                <BaseSpinner size="sm" />
                <span>Scanning artifacts...</span>
            </div>

            <div v-else-if="artifactStore.sortedArtifacts.length === 0" class="empty-nav">
                No artifacts found yet
            </div>

            <div v-else class="virtual-list-inner" :style="{ height: `${totalSize}px`, position: 'relative', width: '100%' }">
                <div
                    v-for="virtualRow in virtualItems"
                    :key="artifactStore.sortedArtifacts[virtualRow.index].id"
                    :data-index="virtualRow.index"
                    :ref="measureElement"
                    class="virtual-row-item"
                    :style="{
                        position: 'absolute',
                        top: `${virtualRow.start}px`,
                        left: 0,
                        width: '100%'
                    }"
                >
                    <div
                        class="artifact-item"
                        :class="{ 'is-pinned': artifactStore.sortedArtifacts[virtualRow.index].isPinned }"
                        @click="handleArtifactClick(artifactStore.sortedArtifacts[virtualRow.index])"
                        @mouseenter="handleMouseEnter($event, artifactStore.sortedArtifacts[virtualRow.index])"
                        @mouseleave="handleMouseLeave"
                    >
                        <div class="artifact-icon-col">
                            <Box :size="16" class="artifact-box-icon" />
                        </div>
                        <div class="artifact-info">
                            <div class="title-row">
                                <span class="artifact-title">{{ artifactStore.sortedArtifacts[virtualRow.index].title }}</span>
                            </div>
                            <span class="artifact-meta">
                                {{ artifactStore.sortedArtifacts[virtualRow.index].sessionTitle }} · {{ formatDate(artifactStore.sortedArtifacts[virtualRow.index].timestamp) }}
                            </span>
                        </div>
                        <div class="artifact-actions">
                            <button
                                class="pin-btn"
                                :class="{ pinned: artifactStore.sortedArtifacts[virtualRow.index].isPinned }"
                                @click="handlePinToggle($event, artifactStore.sortedArtifacts[virtualRow.index].id)"
                                :title="artifactStore.sortedArtifacts[virtualRow.index].isPinned ? 'Unpin' : 'Pin'"
                            >
                                <PinOff v-if="artifactStore.sortedArtifacts[virtualRow.index].isPinned" :size="13" />
                                <Pin v-else :size="13" />
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <!-- HOVER PREVIEW TOOLTIP -->
        <Teleport to="body">
            <Transition name="tooltip-fade">
                <div
                    v-if="hoveredArtifact"
                    class="artifact-preview-tooltip"
                    :style="{ top: tooltipPos.top + 'px', left: tooltipPos.left + 'px' }"
                >
                    <div class="preview-header">
                        <h4>{{ hoveredArtifact.title }}</h4>
                    </div>
                    <div class="preview-frame-wrapper">
                        <iframe
                            :srcdoc="previewSrcDoc"
                            sandbox="allow-scripts"
                            class="preview-iframe"
                        />
                    </div>
                    <div class="preview-footer">
                        <span class="preview-session">{{ hoveredArtifact.sessionTitle }}</span>
                        <span class="preview-date">{{ new Date(hoveredArtifact.timestamp).toLocaleString() }}</span>
                    </div>
                </div>
            </Transition>
        </Teleport>
    </nav>
</template>

<style scoped lang="scss">
.artifacts-nav {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;

    .artifacts-header-banner {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0.375rem 0.75rem;
        margin: 0 0.625rem 0.5rem;
        background: color-mix(in srgb, var(--color-background-soft) 80%, transparent);
        border-left: 0.1875rem solid var(--accent-color);
        border-radius: var(--radius-sm);

        .banner-title {
            display: flex;
            align-items: center;
            gap: 0.375rem;
            font-size: 0.75rem;
            font-weight: 600;
            color: var(--color-text-primary);

            .banner-icon {
                color: var(--accent-color);
            }

            .banner-count {
                font-size: 0.7rem;
                color: var(--color-text-muted);
                font-family: 'Fira Code', monospace;
            }
        }
    }

    .artifacts-scroll-area {
        flex: 1;
        overflow-y: auto;
        padding: 0 0.625rem;
        scrollbar-width: thin;
        scrollbar-color: var(--color-border) transparent;
        &::-webkit-scrollbar { width: 0.25rem; }
        &::-webkit-scrollbar-thumb { background: var(--color-border); border-radius: var(--radius-lg); &:hover { background: var(--color-border-hover); } }

        .empty-nav {
            padding: 1.5rem 1rem;
            text-align: center;
            color: var(--color-text-muted);
            font-size: 0.85rem;
            font-style: italic;
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 0.5rem;
        }
    }

    .artifact-item {
        position: relative;
        display: flex;
        align-items: flex-start;
        gap: 0.75rem;
        padding: 0.625rem 0.75rem;
        border-radius: var(--radius-lg);
        cursor: pointer;
        margin-bottom: 0.125rem;
        transition: background var(--transition-normal);
        border: 0.0625rem solid transparent;
        user-select: none;

        &.is-pinned {
            border-color: color-mix(in srgb, var(--accent-color) 30%, transparent);
        }

        .artifact-icon-col {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: flex-start;
            flex-shrink: 0;
            width: 1.5rem;

            .artifact-box-icon {
                color: var(--accent-color);
                margin-top: 0.125rem;
            }
        }

        .artifact-info {
            flex: 1;
            min-width: 0;
            display: flex;
            flex-direction: column;
            margin-top: 0.125rem;

            .title-row {
                display: flex;
                align-items: center;
                gap: 0.375rem;
                min-width: 0;
            }

            .artifact-title {
                font-size: 0.85rem;
                color: var(--color-text-primary);
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
                font-weight: 500;
                flex: 1;
            }

            .artifact-meta {
                font-size: 0.7rem;
                color: var(--color-text-muted);
                font-family: 'Fira Code', monospace;
                margin-top: 0.125rem;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
            }
        }

        .artifact-actions {
            display: flex;
            align-items: center;
            gap: 0.25rem;
            flex-shrink: 0;
            margin-top: 0.125rem;

            .pin-btn {
                opacity: 0;
                background: none;
                border: none;
                padding: 0.25rem;
                color: var(--color-text-muted);
                cursor: pointer;
                border-radius: var(--radius-sm);
                display: flex;
                align-items: center;
                justify-content: center;
                transition: var(--transition-ui);
                pointer-events: none;

                &.pinned {
                    opacity: 1;
                    pointer-events: auto;
                    color: var(--accent-color);
                }

                &:hover {
                    color: var(--accent-color);
                    background: rgba(var(--accent-rgb), 0.1);
                }
            }
        }

        @media (hover: hover) {
            &:hover {
                background: var(--color-background);

                .pin-btn {
                    opacity: 1;
                    pointer-events: auto;
                }
            }
        }

        @media (max-width: 48rem), (hover: none) {
            .pin-btn {
                opacity: 1 !important;
                pointer-events: auto !important;
            }
        }
    }
}

/* HOVER PREVIEW */
.tooltip-fade-enter-active { animation: motion-fade-in var(--motion-in) var(--ease-out) var(--motion-lead) both; }
.tooltip-fade-leave-active { animation: motion-fade-out var(--motion-out) ease-out var(--motion-lead) both; }

.artifact-preview-tooltip {
    position: fixed;
    z-index: 999999;
    width: 22rem;
    background: var(--color-background-mute);
    backdrop-filter: blur(0.75rem);
    border: 0.0625rem solid var(--color-border);
    border-radius: var(--radius-lg);
    box-shadow: 0 0.625rem 2.5rem rgba(0, 0, 0, 0.7);
    pointer-events: none;
    display: flex;
    flex-direction: column;
    overflow: hidden;

    &::before {
        content: '';
        position: absolute;
        left: -0.375rem;
        top: 1.125rem;
        width: 0.625rem;
        height: 0.625rem;
        background: var(--color-background-mute);
        border-left: 0.0625rem solid var(--color-border-hover);
        border-bottom: 0.0625rem solid var(--color-border-hover);
        transform: rotate(45deg);
    }

    .preview-header {
        padding: 0.625rem 0.875rem;
        border-bottom: 0.0625rem solid var(--color-border);

        h4 {
            margin: 0;
            font-size: 0.85rem;
            color: var(--color-text-primary);
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
    }

    .preview-frame-wrapper {
        width: 100%;
        height: 14rem;
        background: #1a1a1a;
        overflow: hidden;

        .preview-iframe {
            width: 200%;
            height: 200%;
            border: none;
            transform: scale(0.5);
            transform-origin: top left;
            pointer-events: none;
        }
    }

    .preview-footer {
        padding: 0.5rem 0.875rem;
        border-top: 0.0625rem solid var(--color-border);
        display: flex;
        justify-content: space-between;
        gap: 0.5rem;

        .preview-session, .preview-date {
            font-size: 0.7rem;
            color: var(--color-text-muted);
            font-family: 'Fira Code', monospace;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }

        .preview-session {
            flex: 1;
            min-width: 0;
        }
    }
}
</style>
