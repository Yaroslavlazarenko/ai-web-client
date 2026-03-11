import { useSessionStore } from '../../stores/sessions';
import { useConfigStore } from '../../stores/config';
import * as db from '../../utils/db';
import { renderMarkdown } from '../../utils/markdown'; // <--- ВАЖНО
import type {Attachment, Message} from '../../types/chat';

export function useMessageManager(
    updateSessionTokens: () => void
) {
    const sessionStore = useSessionStore();
    const config = useConfigStore();

    async function editMessage(messageId: string, newText: string, newAttachments?: Attachment[]) {
        if (!sessionStore.currentSession) return;

        const newMsgs = [...sessionStore.currentMessages];
        const msgIndex = newMsgs.findIndex(m => m.id === messageId);

        if (msgIndex !== -1) {
            // Создаем новый объект сообщения
            const updatedMsg = { ...newMsgs[msgIndex], text: newText };

            if (newAttachments !== undefined) {
                updatedMsg.attachments = JSON.parse(JSON.stringify(newAttachments));
            }

            if (updatedMsg.role === 'model') {
                updatedMsg.html = renderMarkdown(newText);
            }

            newMsgs[msgIndex] = updatedMsg;
            sessionStore.currentMessages = newMsgs;
            await db.putMessage(updatedMsg);

            sessionStore.touchSession(sessionStore.currentSession.id);
            updateSessionTokens();
        }
    }

    async function deleteMessage(messageId: string) {
        if (!sessionStore.currentSession) return;

        const newMsgs = [...sessionStore.currentMessages];
        const idx = newMsgs.findIndex(m => m.id === messageId);
        if (idx !== -1) {
            newMsgs.splice(idx, 1);
            sessionStore.currentMessages = newMsgs;
            await db.deleteMessage(messageId);

            sessionStore.touchSession(sessionStore.currentSession.id);
            updateSessionTokens();
        }
    }

    async function updateAttachment(messageId: string, attachmentId: string, newContent: string) {
        const newMsgs = [...sessionStore.currentMessages];
        const msgIndex = newMsgs.findIndex(m => m.id === messageId);

        if (msgIndex !== -1) {
            const msg = newMsgs[msgIndex];
            const attachments = msg.attachments || [];
            const attIndex = attachments.findIndex(a => a.id === attachmentId);

            if (attIndex !== -1) {
                // Копируем вложения и заменяем нужное
                const updatedAttachments = [...attachments];
                updatedAttachments[attIndex] = { ...updatedAttachments[attIndex], content: newContent };

                // Создаем новый объект сообщения
                const updatedMsg = { ...msg, attachments: updatedAttachments };

                newMsgs[msgIndex] = updatedMsg;
                sessionStore.currentMessages = newMsgs;
                await db.putMessage(updatedMsg);

                if (sessionStore.currentSession) {
                    sessionStore.touchSession(sessionStore.currentSession.id);
                    updateSessionTokens();
                }
            }
        }
    }

    async function deleteAttachment(messageId: string, attachmentId: string) {
        const newMsgs = [...sessionStore.currentMessages];
        const msgIndex = newMsgs.findIndex(m => m.id === messageId);

        if (msgIndex !== -1 && newMsgs[msgIndex].attachments) {
            // СОЗДАЕМ НОВЫЙ ОБЪЕКТ сообщения, чтобы сработала реактивность
            const updatedMsg = {
                ...newMsgs[msgIndex],
                attachments: newMsgs[msgIndex].attachments.filter(a => a.id !== attachmentId)
            };

            newMsgs[msgIndex] = updatedMsg;
            sessionStore.currentMessages = newMsgs;

            await db.putMessage(updatedMsg);

            if (sessionStore.currentSession) {
                sessionStore.touchSession(sessionStore.currentSession.id);
                updateSessionTokens();
            }
        }
    }

    async function clearChat() {
        if (sessionStore.currentSession) {
            const id = sessionStore.currentSession.id;
            sessionStore.currentMessages = [];
            sessionStore.currentSession.title = 'New Chat';
            sessionStore.updateSessionTokenCount(id, 0);
            sessionStore.touchSession(id);

            await db.deleteMessagesBySession(id);
            updateSessionTokens();
        }
    }

    async function branchChat(messageId: string) {
        if (!sessionStore.currentSession) return;

        const oldSessionId = sessionStore.currentSession.id;
        const oldSessionTitle = sessionStore.currentSession.title;
        const oldModel = sessionStore.currentSession.model || config.selectedModelId;
        const oldSystem = sessionStore.currentSession.systemInstruction || config.systemPrompt;

        const currentIndex = sessionStore.currentMessages.findIndex(m => m.id === messageId);
        if (currentIndex === -1) return;

        // Копируем историю
        const historyToCopy = JSON.parse(JSON.stringify(sessionStore.currentMessages.slice(0, currentIndex + 1)));

        // Создаем новую сессию
        const newSessionId = sessionStore.createSession(oldModel, oldSystem);
        const newSession = sessionStore.sessions.find(s => s.id === newSessionId);
        if (!newSession) return;

        // Раздаем новые ID
        let newTargetMessageId = '';
        for (let i = 0; i < historyToCopy.length; i++) {
            const msg = historyToCopy[i];
            msg.id = crypto.randomUUID();
            msg.sessionId = newSessionId;
            delete msg.branchedTo;

            if (i === historyToCopy.length - 1) {
                newTargetMessageId = msg.id;
            }
        }

        // Сохраняем и обновляем UI
        await db.putMessagesBulk(historyToCopy);
        sessionStore.currentMessages = historyToCopy;

        // Связь "Назад"
        newSession.title = oldSessionTitle + ' (Branch)';
        newSession.branchedFrom = {
            sessionId: oldSessionId,
            messageId: newTargetMessageId
        };
        sessionStore.touchSession(newSessionId);

        // Связь "Вперед" (в старой сессии)
        const oldMessages = await db.getMessagesBySession(oldSessionId);
        if (oldMessages) {
            const oldMsgToUpdate = oldMessages.find(m => m.id === messageId);
            if (oldMsgToUpdate) {
                if (!oldMsgToUpdate.branchedTo) oldMsgToUpdate.branchedTo = [];
                if (!oldMsgToUpdate.branchedTo.includes(newSessionId)) {
                    oldMsgToUpdate.branchedTo.push(newSessionId);
                    await db.putMessage(oldMsgToUpdate);
                }
            }
        }

        updateSessionTokens();
    }

    return {
        editMessage,
        deleteMessage,
        updateAttachment,
        deleteAttachment,
        clearChat,
        branchChat
    };
}