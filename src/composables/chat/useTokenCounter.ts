import { ref } from 'vue';
import { useAuthStore } from '../../stores/auth';
import { useConfigStore } from '../../stores/config';
import { useSessionStore } from '../../stores/sessions';
import { countTokens } from '../../api/gemini';
import type { Attachment } from '../../types/chat';

export function useTokenCounter() {
    const auth = useAuthStore();
    const config = useConfigStore();
    const sessionStore = useSessionStore();

    const totalSessionTokens = ref(0);
    const promptTokens = ref(0);
    const isCountingTokens = ref(false);

    async function updateSessionTokens(force = false) {
        // Если нет сессии или ключа — сбрасываем
        if (!sessionStore.currentSession || !auth.apiKey || !config.selectedModelId) {
            totalSessionTokens.value = 0;
            return;
        }

        // Если сообщений 0
        if (sessionStore.currentMessages.length === 0) {
            totalSessionTokens.value = 0;
            sessionStore.updateSessionTokenCount(sessionStore.currentSession.id, 0);
            return;
        }

        isCountingTokens.value = true;
        try {
            const tokens = await countTokens(
                auth.apiKey,
                auth.baseUrl,
                config.selectedModelId,
                sessionStore.currentMessages
            );
            totalSessionTokens.value = tokens;
            sessionStore.updateSessionTokenCount(sessionStore.currentSession.id, tokens);
        } catch (e) {
            console.warn('Token count failed', e);
        } finally {
            isCountingTokens.value = false;
        }
    }

    function updatePromptTokens(text: string, attachments: Attachment[]) {
        if (!auth.apiKey || !config.selectedModelId) {
            promptTokens.value = 0;
            return 0; // <--- ДОБАВИТЬ ВОЗВРАТ
        }
        if (!text.trim() && attachments.length === 0) {
            promptTokens.value = 0;
            return 0; // <--- ДОБАВИТЬ ВОЗВРАТ
        }

        let charsCount = text.length;
        let imageTokens = 0;

        attachments.forEach(att => {
            if (att.type === 'text-file') {
                charsCount += att.content.length;
            } else if (att.type === 'image') {
                imageTokens += 258;
            }
        });

        const calculated = Math.ceil(charsCount / 4) + imageTokens;
        promptTokens.value = calculated;

        return calculated; // <--- ВОЗВРАЩАЕМ РЕЗУЛЬТАТ
    }

    return {
        totalSessionTokens,
        promptTokens,
        isCountingTokens,
        updateSessionTokens,
        updatePromptTokens
    };
}