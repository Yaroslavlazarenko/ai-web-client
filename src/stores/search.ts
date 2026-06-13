import { defineStore } from 'pinia';
import { ref, computed, watch } from 'vue';
import { useChatStore } from './chat';

export const useSearchStore = defineStore('search', () => {
    const chatStore = useChatStore();

    const isActive = ref(false);
    const query = ref('');
    const activeMatchIndex = ref(0);

    interface SearchMatch {
        messageId: string;
        messageIndex: number;
        matchesInMessage: number;
        startIndexGlobal: number; // global index of the first match in this message
    }

    const matches = ref<SearchMatch[]>([]);
    const totalMatches = ref(0);

    const tempDiv = document.createElement('div');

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
            let plainText = '';
            
            if (msg.html) {
                tempDiv.innerHTML = msg.html;
                plainText = tempDiv.textContent || '';
            } else if (msg.text) {
                plainText = msg.text;
            }

            if (!plainText) return;

            let count = 0;
            let idx = plainText.toLowerCase().indexOf(lowerQuery);
            while (idx !== -1) {
                count++;
                idx = plainText.toLowerCase().indexOf(lowerQuery, idx + lowerQuery.length);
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

    watch([query, () => chatStore.messages, isActive], () => {
        computeMatches();
    }, { deep: true });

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
