// useChatExport — export the current chat transcript to Markdown, plain text, or PDF.
// MD/TXT are built here and downloaded as a Blob; PDF is delegated to the print
// service. Thinking (`<think>…</think>`) tags are stripped from every export and
// TXT additionally has its Markdown removed via `stripMarkdown`.
import { useChatStore } from '../../stores/chat';
import { printChat } from '../../utils/printService';
import { stripMarkdown } from '../../utils/textUtils';
import { getAttachmentMeta } from '../../utils/attachmentUtils';

export function useChatExport() {
    const chat = useChatStore();

    /** Trigger a browser download of in-memory `content` as a file with the given
     *  MIME type, cleaning up the temporary object URL afterwards. */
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

    /**
     * Export the active chat. `pdf` opens the browser print dialog via the print
     * service; `md`/`txt` build a transcript (role, time, message, attachment refs)
     * and download it. The filename is sanitized to strip path-unsafe characters.
     * Error messages and thinking blocks are excluded.
     */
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

            // Strip thinking tags from the raw text so they don't end up in the export
            let msgText = m.text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
            
            if (format === 'txt') msgText = stripMarkdown(msgText);

            if (format === 'md') {
                content += `### ${roleName} (${time}):\n${msgText}\n`;
            } else {
                content += `[${time}] ${roleName.toUpperCase()}:\n${msgText}\n`;
            }

            if (m.attachments?.length) {
                m.attachments.forEach(att => {
                    const meta = getAttachmentMeta(att);
                    if (format === 'md') content += `> 📎 Attached: *${att.name}* (${meta.label} • ${meta.formattedSize})\n`;
                    else content += `[Attachment: ${att.name} (${meta.label} • ${meta.formattedSize})]\n`;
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