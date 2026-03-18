import { ref, computed, reactive, watch, nextTick } from 'vue';
import { useAuthStore } from '../../stores/auth';
import { useConfigStore } from '../../stores/config';
import { useSessionStore } from '../../stores/sessions';
import { generateResponseStream, countTokens } from '../../api/gemini'; // <--- Добавили countToken
import { renderMarkdown } from '../../utils/markdown';
import * as db from '../../utils/db';
import type { Message, Attachment } from '../../types/chat';

// Глобальная переменная для паузы рендера (для кнопок Copy)
let pauseUntil = 0;
if (typeof window !== 'undefined') {
    window.addEventListener('pause-typewriter', (e: Event) => {
        const customEvent = e as CustomEvent;
        pauseUntil = Date.now() + (customEvent.detail || 1500);
    });
}

interface GenerationState {
    runId: string;
    startTime: number;
    generatingMessage: Message;
    abortController: AbortController;
}

export function useChatGenerator(
    callbacks: {
        onTokensUpdate: (sessionId: string, historyTokens: number, billedInput: number, billedOutput: number, newUserTokens: number) => void;
        onPromptReset: () => void;
        onTokensRefresh: () => void;
        // --- НОВАЯ СИНХРОННАЯ ФУНКЦИЯ ОЦЕНКИ ---
        estimateMessageTokens: (text: string, attachments?: Attachment[]) => number;
    }
) {
    const auth = useAuthStore();
    const config = useConfigStore();
    const sessionStore = useSessionStore();

    const activeGenerations = ref<Record<string, GenerationState>>({});

    // Восстановление сообщения при навигации
    watch(() => sessionStore.currentMessages, (newMsgs) => {
        const currentId = sessionStore.currentSessionId;
        if (!currentId) return;

        const genState = activeGenerations.value[currentId];
        if (genState) {
            const hasMsg = newMsgs.some(m => m.id === genState.generatingMessage.id);
            if (!hasMsg) {
                // Если генерация активна, но сообщения нет в списке (например, после смены чата)
                // Возвращаем его обратно, ТОЛЬКО если оно не пустое
                const msg = genState.generatingMessage;
                if (msg.text.trim() || msg.thought?.trim()) {
                    sessionStore.currentMessages = [...newMsgs, msg];
                }
            }
        }
    });

    const isGenerating = computed(() => {
        if (!sessionStore.currentSessionId) return false;
        return !!activeGenerations.value[sessionStore.currentSessionId];
    });

    const generationStartTime = computed(() => {
        if (!sessionStore.currentSessionId) return 0;
        return activeGenerations.value[sessionStore.currentSessionId]?.startTime || 0;
    });

    function isSessionGenerating(sessionId: string): boolean {
        return !!activeGenerations.value[sessionId];
    }

    // --- МГНОВЕННАЯ ОСТАНОВКА И ОЧИСТКА ---
    function stopGeneration() {
        const targetId = sessionStore.currentSessionId;
        if (!targetId) return;

        const genState = activeGenerations.value[targetId];
        if (genState) {
            // 1. УБИВАЕМ СЕТЕВОЙ ЗАПРОС НЕМЕДЛЕННО
            genState.abortController.abort();

            // Проверяем, успела ли нейронка написать хоть слово или прикрепить файл
            const msg = genState.generatingMessage;
            const isEmpty = !msg.text.trim() && (!msg.thought || !msg.thought.trim()) && (!msg.attachments || msg.attachments.length === 0);

            // Если сообщение пустое — УДАЛЯЕМ ЕГО НЕМЕДЛЕННО из интерфейса и БД
            if (isEmpty) {
                sessionStore.currentMessages = sessionStore.currentMessages.filter(m => m.id !== msg.id);
                // ИСПРАВЛЕНИЕ: Удаляем "пустышку" из локальной БД
                db.deleteMessage(msg.id).catch(console.error);
            }

            // Удаляем статус генерации
            delete activeGenerations.value[targetId];
        }
    }

    // Сигнатура должна быть такой:
    async function _executeAI(targetSessionId: string, newUserTokens: number = 0) {
        const session = sessionStore.sessions.find(s => s.id === targetSessionId);
        if (!session) return;

        // --- УДАЛИТЕ БЛОК с newUserTokensPromise и newlyAddedMessage ОТСЮДА ---

        const currentRunId = crypto.randomUUID();
        const startTime = Date.now();
        const abortController = new AbortController();

        // Создаем реактивное сообщение
        const newMsg = reactive<Message>({
            id: crypto.randomUUID(),
            sessionId: targetSessionId,
            role: 'model',
            text: '',
            thought: '',
            thoughtSignature: '',
            html: '',
            thoughtHtml: '',
            timestamp: startTime,
            generationTime: 0,
            attachments:[]
        });

        activeGenerations.value[targetSessionId] = {
            runId: currentRunId,
            startTime: startTime,
            generatingMessage: newMsg,
            abortController: abortController
        };

        const messagesForGeneration = sessionStore.currentSessionId === targetSessionId
            ?[...sessionStore.currentMessages]
            : await db.getMessagesBySession(targetSessionId);

        await new Promise(resolve => setTimeout(resolve, 10));

        // Добавляем пустой пузырь в чат
        if (sessionStore.currentSessionId === targetSessionId) {
            sessionStore.currentMessages =[...sessionStore.currentMessages, newMsg as Message];
        } else {
            sessionStore.incrementUnreadCount(targetSessionId);
        }

        // --- НОВОЕ: СОХРАНЯЕМ ПУСТОЙ БЛОК ОТВЕТА СРАЗУ В БД ---
        // Если юзер перезагрузит страницу прямо сейчас, блок не исчезнет,
        // а просто останется пустым, и его можно будет регенерировать.
        await db.putMessage(newMsg);
        // Заставляем сработать BroadcastChannel, чтобы другие вкладки увидели, что начался ответ
        sessionStore.touchSession(targetSessionId);

        let targetText = '';
        let targetThought = '';
        let isAnimating = false;
        let animationFrameId: number = 0;
        let finalUsage: any = undefined;
        let hasError = false;

        const typewriterLoop = () => {
            // Если генерацию отменили, останавливаем анимацию
            if (activeGenerations.value[targetSessionId]?.runId !== currentRunId) {
                return;
            }

            const selection = window.getSelection();
            const hasSelection = selection && selection.toString().trim().length > 0;
            const isForcedPause = Date.now() < pauseUntil;

            if (hasSelection || isForcedPause) {
                animationFrameId = requestAnimationFrame(typewriterLoop);
                return;
            }

            if (newMsg.text.length < targetText.length) {
                const diff = targetText.length - newMsg.text.length;
                const charsToAdd = Math.max(1, Math.ceil(diff / 4));
                newMsg.text += targetText.substring(newMsg.text.length, newMsg.text.length + charsToAdd);

                // ЗАЩИТА: Если Markdown временно сломан (незакрытый тег), не убиваем цикл
                try { newMsg.html = renderMarkdown(newMsg.text); } catch (e) {}
            }

            const currentThoughtLen = newMsg.thought?.length || 0;
            if (currentThoughtLen < targetThought.length) {
                const diff = targetThought.length - currentThoughtLen;
                const charsToAdd = Math.max(1, Math.ceil(diff / 4));
                newMsg.thought = (newMsg.thought || '') + targetThought.substring(currentThoughtLen, currentThoughtLen + charsToAdd);

                // ЗАЩИТА: Аналогично для мыслей
                try { newMsg.thoughtHtml = renderMarkdown(newMsg.thought); } catch (e) {}
            }

            if (newMsg.text.length < targetText.length || currentThoughtLen < targetThought.length) {
                animationFrameId = requestAnimationFrame(typewriterLoop);
            } else {
                isAnimating = false;
            }
        };

        try {
            const stream = generateResponseStream(
                auth.apiKey,
                auth.baseUrl,
                messagesForGeneration,
                session.model || config.selectedModelId,
                session.systemInstruction || '',
                session.useGoogleSearch ?? config.useGoogleSearch,
                session.thinkingLevel ?? config.thinkingLevel,
                session.thinkingBudget ?? config.thinkingBudget,
                abortController.signal
            );

            for await (const chunk of stream) {
                if (activeGenerations.value[targetSessionId]?.runId !== currentRunId) {
                    break;
                }

                if (chunk.text) targetText += chunk.text;
                if (chunk.thought) targetThought += chunk.thought;
                if (chunk.thoughtSignature) newMsg.thoughtSignature = chunk.thoughtSignature;
                if (chunk.usage) finalUsage = chunk.usage;

                if (chunk.sources && chunk.sources.length > 0) {
                    newMsg.sources = chunk.sources;
                }

                // === НОВЫЙ БЛОК: ДОБАВЛЯЕМ КАРТИНКИ В СООБЩЕНИЕ ===
                if (chunk.attachments && chunk.attachments.length > 0) {
                    if (!newMsg.attachments) newMsg.attachments = [];
                    newMsg.attachments.push(...chunk.attachments);
                }

                if (!isAnimating) {
                    isAnimating = true;
                    typewriterLoop();
                }
            }

            // Дожидаемся окончания анимации печати
            let safetyTimeout = 0;
            while (isAnimating && activeGenerations.value[targetSessionId]?.runId === currentRunId) {
                await new Promise(resolve => setTimeout(resolve, 50));
                safetyTimeout += 50;

                // ПРЕДОХРАНИТЕЛЬ: Если сеть всё скачала, а UI не может допечатать текст
                // уже больше 3 секунд (например, юзер зажал выделение текста и ушел пить чай),
                // форсируем завершение, чтобы сохранить данные в БД!
                if (safetyTimeout > 3000) {
                    isAnimating = false;
                    break;
                }
            }

        } catch (error: any) {
            cancelAnimationFrame(animationFrameId);

            if (error.name === 'AbortError' || error.message?.includes('aborted')) {
                console.log('Stream aborted by user');
                return; // Просто выходим, не показывая красную ошибку в чате
            }

            // Показываем ошибку, только если это не ручная остановка
            if (activeGenerations.value[targetSessionId]?.runId === currentRunId) {
                hasError = true;
                const errMsg: Message = {
                    id: crypto.randomUUID(),
                    sessionId: targetSessionId,
                    role: 'error',
                    text: `⚠️ Error: ${error.message}`,
                    timestamp: Date.now()
                };

                if (sessionStore.currentSessionId === targetSessionId) {
                    sessionStore.currentMessages = [...sessionStore.currentMessages, errMsg];
                }

                await db.putMessage(errMsg);
                sessionStore.touchSession(targetSessionId);
            }
        } finally {
            cancelAnimationFrame(animationFrameId);

            // Проверяем статус: была ли отмена?
            const isAborted = activeGenerations.value[targetSessionId]?.runId !== currentRunId;
            // ИСПРАВЛЕНИЕ: учитываем вложения (картинки) при проверке на пустоту
            const isEmpty = !targetText.trim() && !targetThought.trim() && (!newMsg.attachments || newMsg.attachments.length === 0);

            // Применяем финальный текст
            newMsg.text = targetText;
            newMsg.html = renderMarkdown(targetText);
            if (targetThought) {
                newMsg.thought = targetThought;
                newMsg.thoughtHtml = renderMarkdown(targetThought);
            }

            // ЛОГИКА СОХРАНЕНИЯ:
            if (isEmpty && (isAborted || hasError)) {
                if (sessionStore.currentSessionId === targetSessionId) {
                    sessionStore.currentMessages = sessionStore.currentMessages.filter(m => m.id !== newMsg.id);
                }
                // ИСПРАВЛЕНИЕ: Обязательно удаляем из БД, иначе шаг №4 (ниже) вернет его обратно
                await db.deleteMessage(newMsg.id);
            } else {
                newMsg.generationTime = Date.now() - startTime;

                await db.putMessage(newMsg);
                sessionStore.touchSession(targetSessionId);

                if (!isAborted && !hasError) {
                    if (finalUsage) {
                        const historyTokens = finalUsage.historyPrompt + finalUsage.historyResponse;
                        const billedInput = finalUsage.historyPrompt + finalUsage.toolTokens;
                        const billedOutput = finalUsage.historyResponse + finalUsage.thoughtTokens;

                        // Просто прокидываем newUserTokens, которые пришли аргументом в функцию _executeAI
                        callbacks.onTokensUpdate(targetSessionId, historyTokens, billedInput, billedOutput, newUserTokens);
                    } else {
                        if (sessionStore.currentSessionId === targetSessionId) {
                            callbacks.onTokensRefresh();
                        }
                    }
                }
            }

            // 2. СНИМАЕМ ФЛАГ ГЕНЕРАЦИИ
            // Это заставит UI убрать отдельный блок "печатающего" сообщения
            if (activeGenerations.value[targetSessionId]?.runId === currentRunId) {
                delete activeGenerations.value[targetSessionId];
            }

            // 3. Ждем одну микрозадачу, чтобы DOM успел удалить старый узел
            await nextTick();

            // 4. ЖЕЛЕЗОБЕТОННОЕ ОБНОВЛЕНИЕ ИНТЕРФЕЙСА
            if (sessionStore.currentSessionId === targetSessionId) {
                const freshMessages = await db.getMessagesBySession(targetSessionId);
                sessionStore.currentMessages = freshMessages || [];
            }
        }
    }

    async function sendMessage(text: string, attachments?: Attachment[]) {
        let targetSessionId = sessionStore.currentSessionId;

        if (targetSessionId && activeGenerations.value[targetSessionId]) return;
        if ((!text.trim() && (!attachments || attachments.length === 0))) return;

        if (!targetSessionId) {
            targetSessionId = sessionStore.createSession(config.selectedModelId, config.systemPrompt);
        }

        const session = sessionStore.sessions.find(s => s.id === targetSessionId);
        if (!session) return;

        if (sessionStore.currentMessages.length === 0) {
            const titleText = text || (attachments ? attachments[0].name : 'New Chat');
            session.title = titleText.length > 30 ? titleText.substring(0, 30) + '...' : titleText;
        }

        const cleanAttachments = attachments ? JSON.parse(JSON.stringify(attachments)) : undefined;

        const newUserInputTokens = callbacks.estimateMessageTokens(text, cleanAttachments);

        const newMsg: Message = {
            id: crypto.randomUUID(),
            sessionId: session.id,
            role: 'user',
            text,
            attachments: cleanAttachments,
            timestamp: Date.now()
        };

        sessionStore.currentMessages = [...sessionStore.currentMessages, newMsg];
        await db.putMessage(newMsg);

        config.recordModelUsage(session.model || config.selectedModelId);
        sessionStore.touchSession(session.id);

        callbacks.onPromptReset();

        if (session.isNotes) {
            return; // <--- ВЫХОДИМ, НЕ ЗАПУСКАЯ ГЕНЕРАЦИЮ!
        }

        // --- ИЗМЕНЕНО: Передаем посчитанное число напрямую ---
        _executeAI(session.id, newUserInputTokens);
    }

    async function retry(messageId: string) {
        if (!sessionStore.currentSession || activeGenerations.value[sessionStore.currentSession.id]) return;
        if (sessionStore.currentSession.isNotes) return;

        const idx = sessionStore.currentMessages.findIndex(m => m.id === messageId);
        if (idx === -1) return;

        const message = sessionStore.currentMessages[idx];
        const messagesToDelete = sessionStore.currentMessages.slice(message.role === 'user' ? idx + 1 : idx);

        const newMsgs = [...sessionStore.currentMessages];
        newMsgs.splice(message.role === 'user' ? idx + 1 : idx);
        sessionStore.currentMessages = newMsgs;

        const idsToDelete = messagesToDelete.map(m => m.id);
        await db.deleteMessagesBulk(idsToDelete);

        config.recordModelUsage(sessionStore.currentSession.model || config.selectedModelId);
        sessionStore.touchSession(sessionStore.currentSession.id);

        _executeAI(sessionStore.currentSession.id);
    }

    function retryLastMessage() {
        if (!sessionStore.currentSession || isGenerating.value || sessionStore.currentMessages.length === 0) return;
        const lastMsg = sessionStore.currentMessages[sessionStore.currentMessages.length - 1];
        retry(lastMsg.id);
    }

    return {
        isGenerating,
        generationStartTime,
        isSessionGenerating,
        sendMessage,
        retry,
        retryLastMessage,
        stopGeneration
    };
}