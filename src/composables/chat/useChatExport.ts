import { useChatStore } from '../../stores/chat';
import { printChat } from '../../utils/printService';
import { stripMarkdown } from '../../utils/textUtils';

export function useChatExport() {
    const chat = useChatStore();

    const triggerDownload = (content: string, filename: string, mime: string) => {
        const blob = new Blob([content], { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    const handleExport = (format: 'md' | 'txt' | 'pdf') => {
        if (!chat.currentSession || chat.messages.length === 0) return;

        const rawTitle = chat.currentSession.title || 'Chat Export';
        const safeTitle = rawTitle.replace(/[/\\?%*:|"<>]/g, '-').trim();

        if (format === 'pdf') {
            printChat(chat.messages, chat.currentSession?.title);
            return;
        }

        let content = '';
        if (format === 'md') content += `# ${rawTitle}\n\n`;
        if (format === 'txt') content += `${rawTitle.toUpperCase()}\n${'='.repeat(rawTitle.length)}\n\n`;

        chat.messages.forEach(m => {
            if (m.role === 'error') return;

            const roleName = m.role === 'user' ? 'You' : 'Gemini';
            const time = new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

            // Удаляем теги мыслей из сырого текста, чтобы они не попадали в экспорт
            let msgText = m.text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
            
            if (format === 'txt') msgText = stripMarkdown(msgText);

            if (format === 'md') {
                content += `### ${roleName} (${time}):\n${msgText}\n`;
            } else {
                content += `[${time}] ${roleName.toUpperCase()}:\n${msgText}\n`;
            }

            if (m.attachments?.length) {
                m.attachments.forEach(att => {
                    if (format === 'md') content += `> 📎 Attached: *${att.name}*\n`;
                    else content += `[Attachment: ${att.name}]\n`;
                });
                content += '\n';
            }
            content += format === 'md' ? `\n---\n\n` : `\n${'-'.repeat(40)}\n\n`;
        });

        if (format === 'md') triggerDownload(content, `${safeTitle}.md`, 'text/markdown');
        if (format === 'txt') triggerDownload(content, `${safeTitle}.txt`, 'text/plain');
    };

    return { handleExport };
}