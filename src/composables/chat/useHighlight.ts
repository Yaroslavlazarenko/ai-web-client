import { ref, watch, nextTick, type Ref, onUnmounted } from 'vue';
import { useSearchStore } from '../../stores/search';

export function useHighlight(rootRef: Ref<HTMLElement | null>, messageId: string | undefined) {
    const searchStore = useSearchStore();

    // Remove existing highlights and restore text nodes
    const removeHighlights = (root: HTMLElement) => {
        const marks = root.querySelectorAll('mark.search-highlight');
        marks.forEach(mark => {
            const parent = mark.parentNode;
            if (parent) {
                parent.replaceChild(document.createTextNode(mark.textContent || ''), mark);
                parent.normalize();
            }
        });
    };

    const applyHighlights = (root: HTMLElement) => {
        removeHighlights(root);

        if (!searchStore.isActive || !searchStore.query || !messageId) return;

        // Ensure this message has matches
        const hasMatches = searchStore.matches.some(m => m.messageId === messageId);
        if (!hasMatches) return;

        const query = searchStore.query;
        const lowerQuery = query.toLowerCase();
        
        const treeWalker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
        const textNodes: Text[] = [];
        let currentNode: Node | null;
        while (currentNode = treeWalker.nextNode()) {
            if (currentNode.parentElement) {
                const tag = currentNode.parentElement.tagName;
                if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') continue;
                // Also skip math tags
                if (currentNode.parentElement.closest('.katex') || currentNode.parentElement.closest('.math')) continue;
            }
            textNodes.push(currentNode as Text);
        }

        let localMatchIndex = 0;
        const isActiveMessage = searchStore.activeMessageId === messageId;
        const activeLocalIndex = searchStore.localActiveMatchIndexInMessage;

        for (const node of textNodes) {
            const text = node.nodeValue;
            if (!text) continue;
            
            let lowerText = text.toLowerCase();
            let startIndex = lowerText.indexOf(lowerQuery);
            
            if (startIndex === -1) continue;

            const parent = node.parentNode;
            if (!parent) continue;

            let remainingText = text;
            let currentTextNode = node;

            while (startIndex !== -1) {
                const beforeMatch = remainingText.slice(0, startIndex);
                const matchText = remainingText.slice(startIndex, startIndex + query.length);
                remainingText = remainingText.slice(startIndex + query.length);

                if (beforeMatch) {
                    const beforeNode = document.createTextNode(beforeMatch);
                    parent.insertBefore(beforeNode, currentTextNode);
                }

                const mark = document.createElement('mark');
                mark.className = 'search-highlight';
                
                if (isActiveMessage && localMatchIndex === activeLocalIndex) {
                    mark.classList.add('active');
                    // auto scroll to active mark
                    mark.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
                
                mark.textContent = matchText;
                parent.insertBefore(mark, currentTextNode);

                localMatchIndex++;
                lowerText = remainingText.toLowerCase();
                startIndex = lowerText.indexOf(lowerQuery);
                
                if (startIndex === -1 && remainingText) {
                    currentTextNode.nodeValue = remainingText;
                } else {
                    currentTextNode.nodeValue = ''; 
                }
            }
            if (currentTextNode.nodeValue === '') {
                parent.removeChild(currentTextNode);
            }
        }
    };

    watch(
        [
            () => searchStore.query, 
            () => searchStore.isActive, 
            () => searchStore.activeMatchIndex,
            () => searchStore.totalMatches // when matches array updates
        ], 
        () => {
            if (rootRef.value) {
                nextTick(() => {
                    if (rootRef.value) applyHighlights(rootRef.value);
                });
            }
        },
        { immediate: true, flush: 'post' }
    );

    onUnmounted(() => {
        if (rootRef.value) {
            removeHighlights(rootRef.value);
        }
    });

    return { applyHighlights, removeHighlights };
}