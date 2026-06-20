// src/composables/chat/useChatGenerator.ts
import { ref, computed, reactive, watch, nextTick } from 'vue';
import { useAuthStore } from '../../stores/auth';
import { useConfigStore } from '../../stores/config';
import { useSessionStore } from '../../stores/sessions';
import { useMcpStore } from '../../stores/mcp';
import { useUIStore } from '../../stores/ui';
import { generateResponseStream } from '../../api/gemini';
import { generateOpenAIResponseStream } from '../../api/openai';
import { renderMarkdown } from '../../utils/markdown';
import * as db from '../../utils/db';
import type { Message, Attachment } from '../../types/chat';
import { ensureGcsFilesExist, base64ToBlob, compressImageBase64 } from '../../utils/gcsUtils';
import { generateUploadUrl, uploadFileToGCS } from '../../api/gcs';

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

export interface QueuedItem {
    id: string;
    text: string;
    attachments?: Attachment[];
    useAltModel: boolean;
    isEditing?: boolean;
}

export function useChatGenerator(
    callbacks: {
        onTokensUpdate: (
            sessionId: string, 
            historyTokens: number, 
            billedInput: number, 
            billedOutput: number, 
            newUserTokens: number,
            cachedTokens?: number
        ) => void;
        onPromptReset: () => void;
        onTokensRefresh: () => void;
        estimateMessageTokens: (text: string, attachments?: Attachment[]) => number;
    }
) {
    const auth = useAuthStore();
    const config = useConfigStore();
    const sessionStore = useSessionStore();
    const ui = useUIStore();

    const activeGenerations = ref<Record<string, GenerationState>>({});
    const pendingQueue = ref<Array<QueuedItem>>([]);

    watch(() => sessionStore.currentMessages, (newMsgs) => {
        const currentId = sessionStore.currentSessionId;
        if (!currentId) return;

        const genState = activeGenerations.value[currentId];
        if (genState) {
            const hasMsg = newMsgs.some(m => m.id === genState.generatingMessage.id);
            if (!hasMsg) {
                // Восстанавливаем сообщение в UI безусловно, даже если оно пустое (чтобы было видно лоадер)
                sessionStore.currentMessages = [...newMsgs, genState.generatingMessage];
            }
        }
    });

    const isGenerating = computed(() => {
        if (!sessionStore.currentSessionId) return false;
        return !!activeGenerations.value[sessionStore.currentSessionId];
    });

    const generatingMessageId = computed(() => {
        if (!sessionStore.currentSessionId) return null;
        return activeGenerations.value[sessionStore.currentSessionId]?.generatingMessage?.id || null;
    });

    const generationStartTime = computed(() => {
        if (!sessionStore.currentSessionId) return 0;
        return activeGenerations.value[sessionStore.currentSessionId]?.startTime || 0;
    });

    function isSessionGenerating(sessionId: string): boolean {
        return !!activeGenerations.value[sessionId];
    }

    function stopGeneration() {
        const targetId = sessionStore.currentSessionId;
        if (!targetId) return;

        const genState = activeGenerations.value[targetId];
        if (genState) {
            genState.abortController.abort();

            const msg = genState.generatingMessage;
            const isEmpty = !msg.text.trim() && (!msg.thought || !msg.thought.trim()) && (!msg.attachments || msg.attachments.length === 0);

            if (isEmpty) {
                sessionStore.currentMessages = sessionStore.currentMessages.filter(m => m.id !== msg.id);
                db.deleteMessage(msg.id).catch(console.error);
            }

            delete activeGenerations.value[targetId];
        }

        // Очищаем очередь отложенных сообщений при ручной остановке генерации
        pendingQueue.value = [];
    }

    function checkAndProcessQueue() {
        if (isGenerating.value) return; // ИИ все еще генерирует, ждем окончания
        if (pendingQueue.value.length === 0) return; // Очередь пуста
        if (pendingQueue.value.some(item => item.isEditing)) return; // Кто-то редактирует, ждем

        // Запускаем слияние и отправку очереди!
        const queuedItems = [...pendingQueue.value];
        pendingQueue.value = [];

        const mergedText = queuedItems
            .map(item => item.text)
            .filter(t => t && t.trim().length > 0)
            .join('\n\n---\n\n');

        const mergedAttachments = queuedItems.flatMap(item => item.attachments || []);
        const useAltModel = queuedItems.some(item => item.useAltModel);

        nextTick(() => {
            sendMessage(mergedText, mergedAttachments, useAltModel);
        });
    }

    function startEditQueuedItem(id: string) {
        const item = pendingQueue.value.find(i => i.id === id);
        if (item) item.isEditing = true;
    }

    function cancelEditQueuedItem(id: string) {
        const item = pendingQueue.value.find(i => i.id === id);
        if (item) item.isEditing = false;
        
        // После отмены проверяем, можно ли запустить очередь
        checkAndProcessQueue();
    }

    function saveEditQueuedItem(id: string, newText: string) {
        const item = pendingQueue.value.find(i => i.id === id);
        if (item) {
            item.text = newText;
            item.isEditing = false;
        }
        
        // После сохранения проверяем, можно ли запустить очередь
        checkAndProcessQueue();
    }

    function deleteQueuedItem(id: string) {
        pendingQueue.value = pendingQueue.value.filter(i => i.id !== id);
        
        // После удаления проверяем, можно ли запустить очередь
        checkAndProcessQueue();
    }

    async function _executeAI(targetSessionId: string, newUserTokens: number = 0, useAltModel: boolean = false) {
        const session = sessionStore.sessions.find(s => s.id === targetSessionId);
        if (!session) return;

        const currentRunId = crypto.randomUUID();
        const startTime = Date.now();
        const abortController = new AbortController();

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
            attachments: []
        });

        activeGenerations.value[targetSessionId] = {
            runId: currentRunId,
            startTime: startTime,
            generatingMessage: newMsg,
            abortController: abortController
        };

        let targetText = '';
        let targetThought = '';
        let isAnimating = false;
        let animationFrameId: number = 0;
        let finalUsage: any = undefined;
        let hasError = false;

        try {
            const messagesForGeneration = sessionStore.currentSessionId === targetSessionId
                ? [...sessionStore.currentMessages]
                : await db.getMessagesBySession(targetSessionId);

            await new Promise(resolve => setTimeout(resolve, 10));

            if (sessionStore.currentSessionId === targetSessionId) {
                const exists = sessionStore.currentMessages.some(m => m.id === newMsg.id);
                if (!exists) {
                    sessionStore.currentMessages = [...sessionStore.currentMessages, newMsg as Message];
                }
            } else {
                sessionStore.incrementUnreadCount(targetSessionId);
            }

            sessionStore.touchSession(targetSessionId, true);

            // Проверяем существование файлов в GCS и пытаемся восстановить, если нужно (если бакет включен)
            if (config.useGcsBucket) {
                const API_BASE = import.meta.env.VITE_YT_API_BASE_URL || 'http://localhost:8000';
                const allFilesExist = await ensureGcsFilesExist(messagesForGeneration, auth.apiKey, API_BASE);
                if (!allFilesExist) {
                    // Удаляем созданное сообщение, если файлы потеряны навсегда
                    delete activeGenerations.value[targetSessionId];
                    if (sessionStore.currentSessionId === targetSessionId) {
                        sessionStore.currentMessages = sessionStore.currentMessages.filter(m => m.id !== newMsg.id);
                    }
                    await db.deleteMessage(newMsg.id);
                    return;
                }
            }

            const typewriterLoop = () => {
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

                let addedChars = false;

                if (newMsg.text.length < targetText.length) {
                    const diff = targetText.length - newMsg.text.length;
                    const charsToAdd = Math.max(1, Math.ceil(diff / 4));
                    newMsg.text += targetText.substring(newMsg.text.length, newMsg.text.length + charsToAdd);
                    addedChars = true;

                    try {
                        const fenceMatches = newMsg.text.match(/^[ \t]*`{3,}/gm);
                        const isCodeBlockOpen = fenceMatches ? fenceMatches.length % 2 !== 0 : false;
                        newMsg.html = renderMarkdown(newMsg.text, { isCodeBlockOpen });
                    } catch (e) {}
                }

                const currentThoughtLen = newMsg.thought?.length || 0;
                if (currentThoughtLen < targetThought.length) {
                    const diff = targetThought.length - currentThoughtLen;
                    const charsToAdd = Math.max(1, Math.ceil(diff / 4));
                    newMsg.thought = (newMsg.thought || '') + targetThought.substring(currentThoughtLen, currentThoughtLen + charsToAdd);
                    addedChars = true;

                    try {
                        const thoughtFenceMatches = newMsg.thought.match(/^[ \t]*`{3,}/gm);
                        const isThoughtCodeBlockOpen = thoughtFenceMatches ? thoughtFenceMatches.length % 2 !== 0 : false;
                        newMsg.thoughtHtml = renderMarkdown(newMsg.thought, { isCodeBlockOpen: isThoughtCodeBlockOpen });
                    } catch (e) {}
                }

                // --- СВЕРХТОЧНЫЙ ТАКТИЛЬНЫЙ КЛИК НА КАЖДЫЙ ПЕЧАТАЕМЫЙ СИМВОЛ (КАК НА ПЕЧАТНОЙ МАШИНКЕ) ---
                if (addedChars && ui.isHapticFeedbackEnabled && typeof navigator !== 'undefined' && navigator.vibrate) {
                    navigator.vibrate(2); // Кристально чистый короткий клик клавиатуры на 2 миллисекунды
                }

                if (newMsg.text.length < targetText.length || currentThoughtLen < targetThought.length) {
                    animationFrameId = requestAnimationFrame(typewriterLoop);
                } else {
                    isAnimating = false;
                }
            };
            let effectiveSystemInstruction = session.systemInstruction || '';
            
            const getCountryInfo = () => {
                let timeZoneName = 'Неизвестно';
                try {
                    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
                    timeZoneName = tz;
                } catch(e) {}
                return { timeZoneName };
            };

            if (config.includeCurrentTime) {
                const now = new Date();
                const dateStr = now.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
                const { timeZoneName } = getCountryInfo();
                const timePrefix = `Current date: ${dateStr}, Timezone: ${timeZoneName}. Please take this date and timezone into account in your responses if the user's request depends on the current date or their location.`;
                effectiveSystemInstruction = effectiveSystemInstruction
                    ? `${timePrefix}\n\n${effectiveSystemInstruction}`
                    : timePrefix;
            }

            let finalMessagesForGeneration = messagesForGeneration;
            if (config.includeMessageTime) {
                finalMessagesForGeneration = messagesForGeneration.map(m => {
                    if (m.role !== 'user') return m;
                    const clone = { ...m };
                    const mDate = new Date(m.timestamp);
                    const dateStr = mDate.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
                    const timeStr = mDate.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
                    const timePrefix = `[Sent: ${dateStr} ${timeStr}]`;
                    clone.text = clone.text ? `${clone.text}\n\n${timePrefix}` : timePrefix;
                    return clone;
                });
            }

            const mcp = useMcpStore();
            const activeBaseUrl = mcp.isAnyServerEnabled ? mcp.proxyUrl : auth.baseUrl;
            const customHeaders: Record<string, string> = {};
            if (mcp.isAnyServerEnabled && mcp.mcpHeaderValue) {
                customHeaders['x-mcp-servers'] = mcp.mcpHeaderValue;
                if (mcp.mcpExcludedToolsHeaderValue) {
                    customHeaders['x-mcp-excluded-tools'] = mcp.mcpExcludedToolsHeaderValue;
                }
            }

            const modelIdToUse = useAltModel ? config.altModelId : (session.model || config.selectedModelId);
            const thinkingLevelToUse = useAltModel ? config.altThinkingLevel : (session.thinkingLevel ?? config.thinkingLevel);
            const thinkingBudgetToUse = useAltModel ? config.altThinkingBudget : (session.thinkingBudget ?? config.thinkingBudget);

            let finalApiKey = auth.apiKey;
            let finalBaseUrl = activeBaseUrl;
            let finalModelId = modelIdToUse;
            let providerType = 'gemini';

            if (modelIdToUse && modelIdToUse.includes('::')) {
                const [providerId, rawModelName] = modelIdToUse.split('::');
                const provider = config.customProviders.find(p => p.id === providerId);
                if (provider) {
                    finalApiKey = provider.apiKey;
                    finalBaseUrl = provider.baseUrl;
                    finalModelId = rawModelName;
                    providerType = provider.type;
                    
                    if (provider.customHeaders) {
                        try {
                            const parsed = JSON.parse(provider.customHeaders);
                            Object.assign(customHeaders, parsed);
                        } catch (e) {
                            console.error("Failed to parse provider custom headers:", e);
                        }
                    }
                }
            }

            let stream;
            
            if (providerType === 'openai') {
                stream = generateOpenAIResponseStream(
                    finalApiKey,
                    finalBaseUrl,
                    finalMessagesForGeneration,
                    finalModelId,
                    effectiveSystemInstruction,
                    abortController.signal,
                    Object.keys(customHeaders).length > 0 ? customHeaders : undefined
                );
            } else {
                stream = generateResponseStream(
                    finalApiKey,
                    finalBaseUrl,
                    finalMessagesForGeneration,
                    finalModelId,
                    effectiveSystemInstruction,
                    thinkingLevelToUse,
                    thinkingBudgetToUse,
                    abortController.signal,
                    Object.keys(customHeaders).length > 0 ? customHeaders : undefined
                );
            }

            for await (const chunk of (stream as any)) {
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

                if (chunk.rawParts && chunk.rawParts.length > 0) {
                    newMsg.rawParts = JSON.parse(JSON.stringify(chunk.rawParts));
                }

                if (chunk.attachments && chunk.attachments.length > 0) {
                    if (!newMsg.attachments) newMsg.attachments = [];
                    
                    for (const att of chunk.attachments) {
                        if (att.content && !att.gcsUri) {
                            try {
                                const API_BASE = import.meta.env.VITE_YT_API_BASE_URL || 'http://localhost:8000';
                                
                                if (att.type === 'image') {
                                    // 1. Сохраняем оригинал локально для просмотра/скачивания
                                    att.originalContent = att.content; 
                                    
                                    // 2. Сжимаем изображение для локальной БД (content) и для отправки модели
                                    att.content = await compressImageBase64(att.content, att.mimeType || 'image/jpeg');
                                    att.mimeType = 'image/jpeg';
                                    att.name = att.name.replace(/\.[^/.]+$/, "") + ".jpg";

                                    // 3. Если бакет включен, загружаем только сжатую версию
                                    if (config.useGcsBucket) {
                                        const compressedBlob = base64ToBlob(att.content, att.mimeType);
                                        const compressedFile = new File([compressedBlob], att.name, { type: att.mimeType });
                                        
                                        const optFilename = `${Date.now()}_model_gen_opt_${att.name}`;
                                        const optGcsData = await generateUploadUrl(
                                            auth.apiKey,
                                            API_BASE,
                                            optFilename,
                                            compressedFile.size,
                                            compressedFile.type
                                        );
                                        await uploadFileToGCS(compressedFile, optGcsData.upload_url);
                                        att.gcsUri = optGcsData.external_url;
                                        console.log(`Model generated OPTIMIZED file uploaded to GCS: ${att.gcsUri}`);
                                    }
                                } else if (config.useGcsBucket) {
                                    // Для не-картинок (pdf, аудио и т.д.) загружаем как есть
                                    const blob = base64ToBlob(att.content, att.mimeType || 'application/octet-stream');
                                    const fileToUpload = new File([blob], att.name, { type: att.mimeType || 'application/octet-stream' });
                                    const uniqueFilename = `${Date.now()}_model_gen_${att.name}`;
                                    const gcsData = await generateUploadUrl(
                                        auth.apiKey,
                                        API_BASE,
                                        uniqueFilename,
                                        fileToUpload.size,
                                        fileToUpload.type
                                    );

                                    await uploadFileToGCS(fileToUpload, gcsData.upload_url);
                                    att.gcsUri = gcsData.external_url;
                                }
                            } catch (e) {
                                console.warn('Failed to upload/compress model generated attachment:', e);
                            }
                        }
                        newMsg.attachments.push(att);
                    }
                }

                if (!isAnimating) {
                    isAnimating = true;
                    typewriterLoop();
                }
            }

            let safetyTimeout = 0;
            while (isAnimating && activeGenerations.value[targetSessionId]?.runId === currentRunId) {
                await new Promise(resolve => setTimeout(resolve, 50));
                safetyTimeout += 50;

                if (safetyTimeout > 3000) {
                    isAnimating = false;
                    break;
                }
            }

        } catch (error: any) {
            cancelAnimationFrame(animationFrameId);

            if (error.name === 'AbortError' || error.message?.includes('aborted')) {
                console.log('Stream aborted by user');
                return;
            }

            if (activeGenerations.value[targetSessionId]?.runId === currentRunId) {
                hasError = true;
                let userMessage = error.message || 'Unknown error';

                if (userMessage.includes('NetworkError') || userMessage.includes('Failed to fetch') || userMessage.includes('CORS')) {
                    userMessage = 'Network or CORS error. Please check your proxy or API URL configuration.';
                } else if (userMessage.includes('Error in input stream')) {
                    userMessage = 'Connection lost while receiving the response. Please check your internet connection.';
                }

                const errMsg: Message = {
                    id: crypto.randomUUID(),
                    sessionId: targetSessionId,
                    role: 'error',
                    text: `⚠️ ${userMessage}`,
                    timestamp: Date.now()
                };

                if (sessionStore.currentSessionId === targetSessionId) {
                    sessionStore.currentMessages = [...sessionStore.currentMessages, errMsg];
                }

                await db.putMessage(errMsg);
                sessionStore.touchSession(targetSessionId, false);
            }
        } finally {
            cancelAnimationFrame(animationFrameId);

            const isAborted = activeGenerations.value[targetSessionId]?.runId !== currentRunId;
            const isEmpty = !targetText.trim() && !targetThought.trim() && (!newMsg.attachments || newMsg.attachments.length === 0);

            newMsg.text = targetText;
            newMsg.html = renderMarkdown(targetText, { isCodeBlockOpen: false });
            if (targetThought) {
                newMsg.thought = targetThought;
                newMsg.thoughtHtml = renderMarkdown(targetThought, { isCodeBlockOpen: false });
            }

            if (isEmpty && (isAborted || hasError)) {
                if (sessionStore.currentSessionId === targetSessionId) {
                    sessionStore.currentMessages = sessionStore.currentMessages.filter(m => m.id !== newMsg.id);
                }
                await db.deleteMessage(newMsg.id);
            } else {
                newMsg.generationTime = Date.now() - startTime;

                await db.putMessage(newMsg);
                sessionStore.touchSession(targetSessionId, false);

                if (!isAborted && !hasError) {
                    // --- СОЧНЫЙ ТАКТИЛЬНЫЙ КЛИК В КОНЦЕ УСПЕШНОЙ ГЕНЕРАЦИИ (КАК ТОЧКА В КОНЦЕ ПЕСНИ) ---
                    if (ui.isHapticFeedbackEnabled && typeof navigator !== 'undefined' && navigator.vibrate) {
                        navigator.vibrate(40); // Сочная завершающая вибрация на 40 миллисекунд
                    }

                    if (finalUsage) {
                        const historyTokens = finalUsage.historyPrompt + finalUsage.historyResponse;
                        const billedInput = finalUsage.historyPrompt + finalUsage.toolTokens;
                        const billedOutput = finalUsage.historyResponse + finalUsage.thoughtTokens; // В Gemini токены ответа уже содержат токены мыслей, так что нам не нужно их еще раз суммировать в historyTokens!
                        const cachedTokens = (finalUsage as any).cachedPromptTokens || 0;

                        callbacks.onTokensUpdate(targetSessionId, historyTokens, billedInput, billedOutput, newUserTokens, cachedTokens);
                        
                        // Ретроспективная калибровка текстовых вложений
                        if (sessionStore.currentSessionId === targetSessionId) {
                            const { useChatStore } = await import('../../stores/chat');
                            useChatStore().calibrateSessionTokens(finalUsage.historyPrompt);
                        }
                    } else {
                        if (sessionStore.currentSessionId === targetSessionId) {
                            callbacks.onTokensRefresh();
                        }
                    }
                }
            }

            if (sessionStore.currentSessionId === targetSessionId) {
                // Заменяем реактивный объект сообщения на обычный (plain object).
                // Это предотвращает состояние гонки, возникающее при асинхронном
                // db.getMessagesBySession(), если пользователь успел отправить новое сообщение.
                const idx = sessionStore.currentMessages.findIndex(m => m.id === newMsg.id);
                if (idx !== -1) {
                    const newMsgs = [...sessionStore.currentMessages];
                    newMsgs[idx] = JSON.parse(JSON.stringify(newMsg));
                    sessionStore.currentMessages = newMsgs;
                }
            }

            if (activeGenerations.value[targetSessionId]?.runId === currentRunId) {
                delete activeGenerations.value[targetSessionId];
            }

            // После завершения генерации проверяем, есть ли сообщения в очереди
            if (pendingQueue.value.length > 0) {
                // Если хоть одно сообщение в очереди сейчас редактируется пользователем, приостанавливаем отправку
                const isAnyEditing = pendingQueue.value.some(item => item.isEditing);
                if (isAnyEditing) {
                    console.log("Queue execution paused because an item is currently being edited.");
                    return;
                }

                // Забираем ВСЕ сообщения из очереди для объединения в один пакетный запрос!
                const queuedItems = [...pendingQueue.value];
                pendingQueue.value = []; // Очищаем очередь

                // Объединяем текстовые промпты через аккуратный читаемый разделитель
                const mergedText = queuedItems
                    .map(item => item.text)
                    .filter(t => t && t.trim().length > 0)
                    .join('\n\n---\n\n');

                // Объединяем вложения из всех запросов в один плоский массив
                const mergedAttachments = queuedItems.flatMap(item => item.attachments || []);

                // Если хотя бы для одного запроса был выбран ALT-модель, отправляем объединенный запрос на ALT-модель
                const useAltModel = queuedItems.some(item => item.useAltModel);

                nextTick(() => {
                    sendMessage(mergedText, mergedAttachments, useAltModel);
                });
            }
        }
    }

    async function sendMessage(text: string, attachments?: Attachment[], useAltModel: boolean = false) {
        let targetSessionId = sessionStore.currentSessionId;

        if (targetSessionId && activeGenerations.value[targetSessionId]) {
            // Если ИИ занят генерацией, добавляем запрос в очередь!
            pendingQueue.value.push({ 
                id: crypto.randomUUID(),
                text, 
                attachments, 
                useAltModel,
                isEditing: false
            });
            callbacks.onPromptReset(); // Очищаем инпут в UI, чтобы пользователь мог писать дальше
            return;
        }
        if ((!text.trim() && (!attachments || attachments.length === 0))) return;

        if (!targetSessionId) {
            targetSessionId = sessionStore.createSession(
                config.selectedModelId,
                config.systemPrompt,
                config.thinkingLevel,
                config.thinkingBudget,
                config.cloudSyncMode === 'auto',
                false
            );
        }

        const session = sessionStore.sessions.find(s => s.id === targetSessionId);
        if (!session) return;

        if (sessionStore.currentMessages.length === 0) {
            const titleText = text || (attachments ? attachments[0].name : 'New Chat');
            session.title = titleText.length > 30 ? titleText.substring(0, 30) + '...' : titleText;
        }

        // Клонируем вложения. Мы сохраняем статус 'uploading', чтобы UI (FilePreview) крутил спиннер
        const cleanAttachments = attachments ? JSON.parse(JSON.stringify(attachments)) : undefined;
        let newUserInputTokens = callbacks.estimateMessageTokens(text, cleanAttachments);

        const newMsg: Message = {
            id: crypto.randomUUID(),
            sessionId: session.id,
            role: 'user',
            text,
            attachments: cleanAttachments,
            timestamp: Date.now()
        };

        // Добавляем сообщение в UI мгновенно (даже если файлы еще грузятся)
        sessionStore.currentMessages = [...sessionStore.currentMessages, newMsg];
        await db.putMessage(newMsg);

        config.recordModelUsage(session.model || config.selectedModelId);
        callbacks.onPromptReset();

        if (session.isNotes) {
            sessionStore.touchSession(session.id, false);
            return;
        }

        sessionStore.touchSession(session.id, true);
        
        // Помечаем генерацию начатой, чтобы заблокировать инпут (создаем пустой стейт)
        activeGenerations.value[session.id] = {
            runId: '0',
            startTime: Date.now(),
            generatingMessage: newMsg,
            abortController: new AbortController()
        };

        // Ждем завершения загрузки всех вложений, если они еще загружаются, перед вызовом AI
        if (attachments && attachments.length > 0) {
            const promises = attachments.map(a => a.uploadPromise).filter(Boolean);
            if (promises.length > 0) {
                console.log(`Waiting for ${promises.length} attachments to finish uploading...`);
                await Promise.allSettled(promises);
            }
            
            // Если генерация была отменена (или удалена) во время загрузки, прерываем процесс
            if (!activeGenerations.value[session.id]) {
                return;
            }
            
            // Обновляем newMsg.attachments из оригинальных объектов (так как они были мутированы)
            const resolvedAttachments = JSON.parse(JSON.stringify(attachments.filter(a => a.uploadStatus !== 'error')));
            resolvedAttachments.forEach((a: any) => {
                delete a.uploadStatus;
                delete a.uploadPromise;
            });
            
            // Напрямую обновляем оригинальный объект, чтобы гарантировать синхронность изменений
            newMsg.attachments = resolvedAttachments;
            
            // Обновляем сообщение в БД с актуальными ссылками и удаленными статусами загрузки
            await db.putMessage(newMsg);
            
            const msgIndex = sessionStore.currentMessages.findIndex(m => m.id === newMsg.id);
            if (msgIndex !== -1) {
                const updatedMsgs = [...sessionStore.currentMessages];
                // Создаем новый объект сообщения, чтобы Vue отследил изменение пропса
                updatedMsgs[msgIndex] = {
                    ...updatedMsgs[msgIndex],
                    attachments: resolvedAttachments
                };
                sessionStore.currentMessages = updatedMsgs;
            } else {
                // Фолбек на случай непредвиденных изменений массива во время асинхронного ожидания
                sessionStore.currentMessages = [...sessionStore.currentMessages];
            }
            
            if (!text.trim() && (!newMsg.attachments || newMsg.attachments.length === 0)) {
                delete activeGenerations.value[session.id];
                return;
            }
            
            // Нужно также обновить newUserInputTokens с актуальными данными файлов
            newUserInputTokens = callbacks.estimateMessageTokens(text, newMsg.attachments);
        }

        // Вызываем ИИ
        _executeAI(session.id, newUserInputTokens, useAltModel);
    }

    async function retry(messageId: string, useAltModel: boolean = false) {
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
        sessionStore.touchSession(sessionStore.currentSession.id, true);

        _executeAI(sessionStore.currentSession.id, undefined, useAltModel);
    }

    function retryLastMessage() {
        if (!sessionStore.currentSession || isGenerating.value || sessionStore.currentMessages.length === 0) return;
        const lastMsg = sessionStore.currentMessages[sessionStore.currentMessages.length - 1];
        retry(lastMsg.id);
    }

    return {
        isGenerating,
        generatingMessageId,
        generationStartTime,
        isSessionGenerating,
        sendMessage,
        retry,
        retryLastMessage,
        stopGeneration,
        pendingQueue,
        startEditQueuedItem,
        cancelEditQueuedItem,
        saveEditQueuedItem,
        deleteQueuedItem,
        checkAndProcessQueue
    };
}