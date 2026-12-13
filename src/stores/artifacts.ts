// src/stores/artifacts.ts
//
// Artifacts store — indexes all artifacts (html:artifact fenced blocks and inline HTML
// with <script> tags) across sessions, supports pinning/bookmarking, and provides
// navigation to the source message.
import { defineStore } from 'pinia';
import { ref, computed, watch } from 'vue';
import { getAllMessages, getMessagesBySession } from '../utils/db';
import { useChatStore } from './chat';
import { useSessionStore } from './sessions';

const LS_PINNED = 'gemini_pinned_artifacts';

export interface ArtifactEntry {
    id: string;
    title: string;
    code: string;
    sessionId: string;
    sessionTitle: string;
    messageId: string;
    timestamp: number;
    isPinned: boolean;
}

function extractArtifactsFromText(text: string): Array<{ title: string; code: string }> {
    const artifacts: Array<{ title: string; code: string }> = [];
    const regex = /```html:artifact\s+title="([^"]+)"\s*\n([\s\S]*?)```/g;
    let match;
    while ((match = regex.exec(text)) !== null) {
        artifacts.push({ title: match[1], code: match[2].trim() });
    }
    return artifacts;
}

export const useArtifactStore = defineStore('artifacts', () => {
    const artifacts = ref<ArtifactEntry[]>([]);
    const isLoading = ref(false);
    const isLoaded = ref(false);
    const pinnedIds = ref<Set<string>>(new Set(
        JSON.parse(localStorage.getItem(LS_PINNED) || '[]')
    ));

    watch(pinnedIds, (val) => {
        localStorage.setItem(LS_PINNED, JSON.stringify([...val]));
    }, { deep: true });

    const pinnedArtifacts = computed(() =>
        artifacts.value.filter(a => a.isPinned)
    );

    const sortedArtifacts = computed(() =>
        [...artifacts.value].sort((a, b) => {
            if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
            return b.timestamp - a.timestamp;
        })
    );

    const artifactCount = computed(() => artifacts.value.length);

    async function scanAllArtifacts() {
        if (isLoading.value) return;
        isLoading.value = true;
        try {
            const sessionStore = useSessionStore();
            const allMessages = await getAllMessages();
            const sessionMap = new Map<string, string>();
            for (const s of sessionStore.sessions) {
                sessionMap.set(s.id, s.title);
            }

            const found: ArtifactEntry[] = [];
            for (const msg of allMessages) {
                if (msg.role !== 'model' || !msg.text) continue;
                const extracted = extractArtifactsFromText(msg.text);
                for (const art of extracted) {
                    const id = `${msg.id}::${art.title}`;
                    found.push({
                        id,
                        title: art.title,
                        code: art.code,
                        sessionId: msg.sessionId,
                        sessionTitle: sessionMap.get(msg.sessionId) || 'Unknown',
                        messageId: msg.id,
                        timestamp: msg.timestamp,
                        isPinned: pinnedIds.value.has(id),
                    });
                }
            }
            artifacts.value = found;
            isLoaded.value = true;
        } catch (err) {
            console.error('[ArtifactStore] Failed to scan artifacts:', err);
        } finally {
            isLoading.value = false;
        }
    }

    function togglePin(artifactId: string) {
        const isPinned = pinnedIds.value.has(artifactId);
        if (isPinned) {
            pinnedIds.value.delete(artifactId);
        } else {
            pinnedIds.value.add(artifactId);
        }
        pinnedIds.value = new Set(pinnedIds.value);

        const art = artifacts.value.find(a => a.id === artifactId);
        if (art) {
            art.isPinned = !isPinned;
            artifacts.value = [...artifacts.value];
        }
    }

    function addArtifactFromMessage(msg: any, sessionTitle: string) {
        if (msg.role !== 'model' || !msg.text) return;
        const extracted = extractArtifactsFromText(msg.text);
        let changed = false;
        for (const art of extracted) {
            const id = `${msg.id}::${art.title}`;
            if (!artifacts.value.some(a => a.id === id)) {
                artifacts.value.push({
                    id,
                    title: art.title,
                    code: art.code,
                    sessionId: msg.sessionId,
                    sessionTitle,
                    messageId: msg.id,
                    timestamp: msg.timestamp,
                    isPinned: pinnedIds.value.has(id),
                });
                changed = true;
            }
        }
        if (changed) artifacts.value = [...artifacts.value];
    }

    function removeArtifactsForSession(sessionId: string) {
        const before = artifacts.value.length;
        artifacts.value = artifacts.value.filter(a => a.sessionId !== sessionId);
        if (artifacts.value.length !== before) {
            artifacts.value = [...artifacts.value];
        }
    }

    /** Flush pinned artifact IDs to localStorage before export. */
    function syncToLocalStorage() {
        if (pinnedIds.value.size > 0) {
            localStorage.setItem(LS_PINNED, JSON.stringify([...pinnedIds.value]));
        }
    }

    /** Re-read pinned artifact IDs from localStorage and sync flags on loaded entries. */
    function reloadFromLocalStorage() {
        try {
            const raw = localStorage.getItem(LS_PINNED);
            const parsed = raw ? JSON.parse(raw) : [];
            pinnedIds.value = new Set(Array.isArray(parsed) ? parsed : []);
        } catch {
            pinnedIds.value = new Set();
        }
        if (artifacts.value.length > 0) {
            artifacts.value = artifacts.value.map(a => ({
                ...a,
                isPinned: pinnedIds.value.has(a.id)
            }));
        }
    }

    return {
        artifacts,
        sortedArtifacts,
        pinnedArtifacts,
        artifactCount,
        isLoading,
        isLoaded,
        scanAllArtifacts,
        togglePin,
        addArtifactFromMessage,
        removeArtifactsForSession,
        syncToLocalStorage,
        reloadFromLocalStorage,
    };
});
