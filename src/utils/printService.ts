import type { Message } from '../types/chat';

export const printChat = (messages: Message[], sessionTitle?: string) => {
    if (!messages || messages.length === 0) return;

    const title = sessionTitle || 'Chat Transcript';

    // Генерируем чистый HTML для печати
    let printHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>${title}</title>
        <style>
          body { font-family: system-ui, -apple-system, sans-serif; line-height: 1.6; color: #000; max-width: 800px; margin: 0 auto; padding: 20px; }
          h1 { border-bottom: 2px solid #000; padding-bottom: 10px; margin-bottom: 30px; }
          .message { margin-bottom: 24px; padding-bottom: 24px; border-bottom: 1px solid #ddd; page-break-inside: avoid; }
          .role { font-weight: bold; margin-bottom: 8px; font-size: 1.1em; }
          .user .role { color: #1a73e8; }
          .model .role { color: #188038; }
          .content { font-size: 1rem; }
          pre, code { background: #f1f3f4; padding: 12px; border-radius: 8px; white-space: pre-wrap; word-wrap: break-word; font-family: monospace; font-size: 0.9em; }
          code { padding: 2px 4px; }
          img { max-width: 100%; height: auto; border-radius: 8px; margin-top: 10px; }
          .attachment { background: #f8f9fa; border: 1px solid #dadce0; padding: 10px; border-radius: 8px; margin-top: 10px; }
          .attachment-title { font-weight: bold; font-size: 0.85em; color: #5f6368; margin-bottom: 5px; }
          /* Прячем кнопки копирования */
          .copy-btn, .code-header button { display: none !important; }
          .code-header { font-weight: bold; background: #e8eaed; padding: 5px 10px; border-radius: 8px 8px 0 0; font-size: 0.8em; }
          .code-wrapper pre { margin-top: 0; border-radius: 0 0 8px 8px; }
        </style>
      </head>
      <body>
        <h1>${title}</h1>
    `;

    messages.forEach(m => {
        if (m.role === 'error') return;

        const roleName = m.role === 'user' ? 'You' : 'Gemini';
        printHtml += `<div class="message ${m.role}">`;
        printHtml += `<div class="role">${roleName}</div>`;
        printHtml += `<div class="content">`;

        if (m.role === 'model' && m.html) {
            printHtml += m.html;
        } else {
            // Текст пользователя (экранируем HTML-теги)
            const escapedText = m.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');
            printHtml += escapedText;

            if (m.attachments && m.attachments.length > 0) {
                m.attachments.forEach(att => {
                    if (att.type === 'image') {
                        printHtml += `<img src="data:${att.mimeType};base64,${att.content}" alt="attached image" />`;
                    } else {
                        const escapedContent = att.content.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                        printHtml += `
                <div class="attachment">
                  <div class="attachment-title">📎 ${att.name}</div>
                  <pre>${escapedContent}</pre>
                </div>`;
                    }
                });
            }
        }
        printHtml += `</div></div>`;
    });

    printHtml += `</body></html>`;

    const printWindow = window.open('', '_blank');
    if (printWindow) {
        printWindow.document.open();
        printWindow.document.write(printHtml);
        printWindow.document.close();

        setTimeout(() => {
            printWindow.focus();
            printWindow.print();
            printWindow.onafterprint = () => printWindow.close();
        }, 250);
    }
};