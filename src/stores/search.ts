// src/stores/search.ts
//
// In-message find/replace-style search over the *current* chat. Matches are
// recomputed reactively whenever the query, the messages, or the active flag change.
// Two index spaces are tracked: a flat global match index (for next/prev with
// wrap-around) and per-message match ranges, so the UI can resolve "global match N"
// to a specific message and the Nth occurrence within it.
import { defineStore } from 'pinia';
import { ref, computed, watch } from 'vue';
import { useChatStore } from './chat';

export const useSearchStore = defineStore('search', () => {
    const chatStore = useChatStore();

    const isActive = ref(false);
    const query = ref('');
    /** Flat index across all matches in all messages (wraps via next/prev). */
    const activeMatchIndex = ref(0);

    interface SearchMatch {
        messageId: string;
        messageIndex: number;
        matchesInMessage: number;
        startIndexGlobal: number; // global index of the first match in this message
    }

    const matches = ref<SearchMatch[]>([]);
    const totalMatches = ref(0);

    // Plain text per message, extracted from its rendered HTML once. Inert <template>, so
    // images and scripts of the message are not loaded a second time.
    const scratch = document.createElement('template');
    const plainTexts = new WeakMap<object, { source: string; text: string }>();
    const searchableText = (msg: { html?: string; text?: string }): string => {
        const source = msg.html || msg.text || '';
        const known = plainTexts.get(msg);
        if (known?.source === source) return known.text;
        let text = source;
        if (msg.html) {
            scratch.innerHTML = msg.html;
            text = scratch.content.textContent || '';
            scratch.innerHTML = '';
        }
        text = text.toLowerCase();
        plainTexts.set(msg, { source, text });
        return text;
    };

    /** Read the messages ahead, in portions that do not hold up typing the first letter. */
    const readMessages = async () => {
        const PORTION = 8; // ms
        let start = performance.now();
        for (const msg of chatStore.messages) {
            searchableText(msg);
            if (performance.now() - start < PORTION) continue;
            await new Promise(resolve => setTimeout(resolve));
            if (!isActive.value) return;
            start = performance.now();
        }
    };

    /** Recompute all matches: scan each message's plain text (extracted from HTML
     *  when available), count case-insensitive occurrences of the query, and record
     *  per-message ranges. Clamps the active index into the new match range. */
    const computeMatches = () => {
        if (!query.value.trim() || !isActive.value) {
            matches.value = [];
            totalMatches.value = 0;
            activeMatchIndex.value = 0;
            return;
        }

        const lowerQuery = query.value.toLowerCase();
        let globalCount = 0;
        const newMatches: SearchMatch[] = [];

        chatStore.messages.forEach((msg, index) => {
            const plainText = searchableText(msg);
            if (!plainText) return;

            let count = 0;
            let idx = plainText.indexOf(lowerQuery);
            while (idx !== -1) {
                count++;
                idx = plainText.indexOf(lowerQuery, idx + lowerQuery.length);
            }

            if (count > 0) {
                newMatches.push({
                    messageId: msg.id,
                    messageIndex: index,
                    matchesInMessage: count,
                    startIndexGlobal: globalCount
                });
                globalCount += count;
            }
        });

        matches.value = newMatches;
        totalMatches.value = globalCount;
        
        if (globalCount > 0) {
            if (activeMatchIndex.value >= globalCount || activeMatchIndex.value < 0) {
                activeMatchIndex.value = 0;
            }
        } else {
            activeMatchIndex.value = 0;
        }
    };

    // Highlighting follows the matches, so do both once typing pauses. A message being
    // written is counted when it is finished.
    let timer: ReturnType<typeof setTimeout> | undefined;
    watch([query, () => chatStore.messages, isActive, () => chatStore.isGenerating], ([newQuery], [oldQuery]) => {
        clearTimeout(timer);
        if (newQuery && newQuery !== oldQuery) timer = setTimeout(computeMatches, 120);
        else computeMatches();
    });

    /** Index (in `chatStore.messages`) of the message holding the active match, or -1. */
    const activeMessageIndex = computed(() => {
        if (totalMatches.value === 0 || matches.value.length === 0) return -1;
        const currentGlobal = activeMatchIndex.value;
        const match = matches.value.find(m => 
            currentGlobal >= m.startIndexGlobal && 
            currentGlobal < m.startIndexGlobal + m.matchesInMessage
        );
        return match ? match.messageIndex : -1;
    });

    const activeMessageId = computed(() => {
        if (totalMatches.value === 0 || matches.value.length === 0) return null;
        const currentGlobal = activeMatchIndex.value;
        const match = matches.value.find(m => 
            currentGlobal >= m.startIndexGlobal && 
            currentGlobal < m.startIndexGlobal + m.matchesInMessage
        );
        return match ? match.messageId : null;
    });

    /** 0-based position of the active match *within* its message, or -1. */
    const localActiveMatchIndexInMessage = computed(() => {
        if (totalMatches.value === 0 || matches.value.length === 0) return -1;
        const currentGlobal = activeMatchIndex.value;
        const match = matches.value.find(m => 
            currentGlobal >= m.startIndexGlobal && 
            currentGlobal < m.startIndexGlobal + m.matchesInMessage
        );
        return match ? currentGlobal - match.startIndexGlobal : -1;
    });

    const nextMatch = () => {
        if (totalMatches.value === 0) return;
        activeMatchIndex.value = (activeMatchIndex.value + 1) % totalMatches.value;
    };

    const prevMatch = () => {
        if (totalMatches.value === 0) return;
        activeMatchIndex.value = (activeMatchIndex.value - 1 + totalMatches.value) % totalMatches.value;
    };

    const closeSearch = () => {
        isActive.value = false;
        query.value = '';
    };

    const openSearch = () => {
        isActive.value = true;
        setTimeout(readMessages, 50); // after the search bar is on the screen
    };

    return {
        isActive,
        query,
        activeMatchIndex,
        matches,
        totalMatches,
        activeMessageIndex,
        activeMessageId,
        localActiveMatchIndexInMessage,
        nextMatch,
        prevMatch,
        closeSearch,
        openSearch,
        computeMatches
    };
});
