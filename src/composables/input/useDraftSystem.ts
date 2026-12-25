// useDraftSystem — per-session autosave of the composer's text and attachments. Saves
// the outgoing session's draft when the session changes, debounces autosave (~500ms) on
// edits, deep-clones draft attachments on load to avoid shared mutation, and keeps the
// prompt token estimate in sync.
import { ref, watch, nextTick, onUnmounted, type Ref } from 'vue';
import { useChatStore } from '../../stores/chat';
import { useUIStore } from '../../stores/ui';
import type { Attachment } from '../../types/chat';
import { plainCopy } from '../../utils/plainCopy';

export function useDraftSystem(
    attachmentsRef: Ref<Attachment[]>,
    onDraftLoaded?: () => void
) {
    const chat = useChatStore();
    const ui = useUIStore();
    const text = ref('');
    const lastLoadedDraftId = ref<string | null>(null);
    const debounceTimer = ref<ReturnType<typeof setTimeout> | null>(null);

    // 1. Load the draft when the session changes
    watch(() => chat.currentSession, (session) => {
        if (!session) {
            text.value = '';
            attachmentsRef.value = [];
            lastLoadedDraftId.value = null;
            return;
        }

        // If the session ID has changed
        if (lastLoadedDraftId.value !== session.id) {
            // First save the previous draft, if there was one
            if (lastLoadedDraftId.value) {
                chat.saveDraft(lastLoadedDraftId.value, text.value, attachmentsRef.value);
            }

            // Load the new draft
            text.value = session.draftText || '';
            const draftAtts: Attachment[] = session.draftAttachments
                ? plainCopy(session.draftAttachments)
                : [];
            // Clean up any stale uploading status from persisted drafts
            draftAtts.forEach((a: Attachment) => {
                if (a.uploadStatus === 'uploading') {
                    if (a.content || a.url) {
                        a.uploadStatus = 'ready';
                    } else {
                        a.uploadStatus = 'error';
                    }
                }
            });
            attachmentsRef.value = draftAtts;

            lastLoadedDraftId.value = session.id;

            // Update token counts and the UI
            chat.updatePromptTokens(text.value, attachmentsRef.value);
            if (onDraftLoaded) nextTick(onDraftLoaded);
        }
    }, { immediate: true });

    // Live (non-debounced) flag used to decide whether the current chat is still empty
    watch([text, attachmentsRef], () => {
        ui.composerHasContent = text.value.trim().length > 0 || attachmentsRef.value.length > 0;
    }, { deep: true, immediate: true });
    // Without a mounted composer (e.g. on the Stats page) nothing is being typed
    onUnmounted(() => { ui.composerHasContent = false; });

    // 2. Auto-save (debounced)
    watch([text, attachmentsRef], () => {
        if (onDraftLoaded) nextTick(onDraftLoaded); // Recalculate the textarea height

        if (debounceTimer.value) clearTimeout(debounceTimer.value);

        debounceTimer.value = setTimeout(() => {
            if (chat.currentSessionId && lastLoadedDraftId.value === chat.currentSessionId) {
                chat.saveDraft(chat.currentSessionId, text.value, attachmentsRef.value);
                chat.updatePromptTokens(text.value, attachmentsRef.value);
            }
        }, 500);
    }, { deep: true });

    const clearDraft = () => {
        text.value = '';
        attachmentsRef.value = [];
        // Force-save an empty draft
        if (chat.currentSessionId) {
            chat.saveDraft(chat.currentSessionId, '', []);
        }
    };

    return {
        text,
        clearDraft
    };
}