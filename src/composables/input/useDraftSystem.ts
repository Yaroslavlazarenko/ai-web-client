import { ref, watch, nextTick, type Ref } from 'vue';
import { useChatStore } from '../../stores/chat';
import type { Attachment } from '../../types/chat';

export function useDraftSystem(
    attachmentsRef: Ref<Attachment[]>,
    onDraftLoaded?: () => void
) {
    const chat = useChatStore();
    const text = ref('');
    const lastLoadedDraftId = ref<string | null>(null);
    const debounceTimer = ref<ReturnType<typeof setTimeout> | null>(null);

    // 1. Загрузка черновика при смене сессии
    watch(() => chat.currentSession, (session) => {
        if (!session) {
            text.value = '';
            attachmentsRef.value = [];
            lastLoadedDraftId.value = null;
            return;
        }

        // Если сменился ID сессии
        if (lastLoadedDraftId.value !== session.id) {
            // Сначала сохраняем предыдущий черновик, если он был
            if (lastLoadedDraftId.value) {
                chat.saveDraft(lastLoadedDraftId.value, text.value, attachmentsRef.value);
            }

            // Загружаем новый
            text.value = session.draftText || '';
            attachmentsRef.value = session.draftAttachments
                ? JSON.parse(JSON.stringify(session.draftAttachments))
                : [];

            lastLoadedDraftId.value = session.id;

            // Обновляем токены и UI
            chat.updatePromptTokens(text.value, attachmentsRef.value);
            if (onDraftLoaded) nextTick(onDraftLoaded);
        }
    }, { immediate: true });

    // 2. Автосохранение (Debounce)
    watch([text, attachmentsRef], () => {
        if (onDraftLoaded) nextTick(onDraftLoaded); // Обновляем высоту textarea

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
        // Принудительно сохраняем пустой черновик
        if (chat.currentSessionId) {
            chat.saveDraft(chat.currentSessionId, '', []);
        }
    };

    return {
        text,
        clearDraft
    };
}