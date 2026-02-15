import { defineStore } from 'pinia';
import { ref } from 'vue';
import { useAuthStore } from './auth';
import { useConfigStore } from './config';
import { generateResponse } from '../api/gemini';
import type { Message } from '../types/chat';
import {renderMarkdown} from "../utils/markdown";

export const useChatStore = defineStore('chat', () => {
    const auth = useAuthStore();
    const config = useConfigStore();

    const messages = ref<Message[]>([]);
    const isGenerating = ref(false);

    async function sendMessage(text: string) {
        if (!text.trim() || isGenerating.value) return;

        // Добавляем сообщение пользователя
        messages.value.push({
            id: crypto.randomUUID(),
            role: 'user',
            text,
            timestamp: Date.now()
        });

        await _executeAI();
    }

    async function _executeAI() {
        if (isGenerating.value) return;
        isGenerating.value = true;

        try {
            const responseText = await generateResponse(
                auth.apiKey,
                auth.baseUrl,
                messages.value,
                config.selectedModelId,
                config.systemPrompt
            );

            messages.value.push({
                id: crypto.randomUUID(),
                role: 'model',
                text: responseText,
                html: renderMarkdown(responseText),
                timestamp: Date.now()
            });
        } catch (error: any) {
            console.error("DEBUG: Raw error object:", error);

            let finalMessage = "An unexpected error occurred";

            // 1. Попытка извлечь JSON из сообщения (Google SDK часто кладет ответ сервера в error.message)
            try {
                // Ищем JSON внутри строки ошибки
                const messageString = error.message || "";
                const jsonMatch = messageString.match(/\{.*\}/);

                if (jsonMatch) {
                    const parsedError = JSON.parse(jsonMatch[0]);
                    // Проверяем структуру твоего прокси: { error: { message: "..." } }
                    if (parsedError.error?.message) {
                        finalMessage = parsedError.error.message;
                    }
                } else if (error.message) {
                    // Если это не JSON, но есть текстовое сообщение
                    finalMessage = error.message;
                }
            } catch (parseError) {
                // Если распарсить не удалось, используем текст ошибки как есть
                finalMessage = error.message || finalMessage;
            }

            // 2. Если это ошибка авторизации твоего прокси (401)
            if (finalMessage.includes("Unauthorized") || finalMessage.includes("401")) {
                finalMessage = "Proxy Auth Failed: Check your Proxy API Key in settings.";
            }

            // 3. Если нет активных воркеров (твоя ошибка 503)
            if (finalMessage.includes("No active browsers")) {
                finalMessage = "Wait a moment: No active browsers connected to the proxy bridge.";
            }

            messages.value.push({
                id: crypto.randomUUID(),
                role: 'error',
                text: `⚠️ ${finalMessage}`,
                timestamp: Date.now()
            });
        } finally {
            isGenerating.value = false;
        }
    }

    function retry(messageId: string) {
        const index = messages.value.findIndex(m => m.id === messageId);
        if (index === -1) return;

        const msg = messages.value[index];
        if (msg.role === 'user') {
            const text = msg.text;
            messages.value = messages.value.slice(0, index);
            sendMessage(text);
        } else {
            messages.value = messages.value.slice(0, index);
            _executeAI();
        }
    }

    function editMessage(messageId: string, newText: string) {
        const index = messages.value.findIndex(m => m.id === messageId);
        if (index !== -1) {
            messages.value[index].text = newText;

            // --- ДОБАВЛЯЕМ ОБНОВЛЕНИЕ HTML ПРИ РЕДАКТИРОВАНИИ ---
            if (messages.value[index].role === 'model') {
                messages.value[index].html = renderMarkdown(newText);
            }
            // ----------------------------------------------------

            messages.value = messages.value.slice(0, index + 1);
            if (messages.value[index].role === 'user') _executeAI();
        }
    }

    function deleteMessage(messageId: string) {
        messages.value = messages.value.filter(m => m.id !== messageId);
    }

    function clearChat() {
        messages.value = [];
    }

    return {
        messages, isGenerating,
        sendMessage, retry, editMessage, deleteMessage, clearChat
    };
});