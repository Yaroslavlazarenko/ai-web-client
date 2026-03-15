// src/utils/printService.ts
import type { Message } from '../types/chat';

export const printChat = (messages: Message[], sessionTitle?: string) => {
    if (!messages || messages.length === 0) return;

    const title = sessionTitle || 'Chat Transcript';

    // Генерируем чистый HTML для печати со всеми продвинутыми правилами разметки
    let printHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>${title}</title>
        <!-- ПОДКЛЮЧАЕМ СТИЛИ KATEX ДЛЯ ИДЕАЛЬНЫХ ФОРМУЛ В PDF -->
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css">
        
        <style>
          /* Базовые стили */
          body { 
            font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; 
            line-height: 1.6; 
            color: #222; 
            max-width: 800px; 
            margin: 0 auto; 
            padding: 40px 20px; 
          }
          h1 { border-bottom: 2px solid #000; padding-bottom: 10px; margin-bottom: 30px; }
          a { color: #0366d6; text-decoration: none; }
          blockquote { border-left: 4px solid #ced4da; padding-left: 15px; color: #6c757d; font-style: italic; }
          
          /* --- ИСПРАВЛЕНИЕ ДУБЛИРОВАНИЯ ФОРМУЛ --- */
          .katex-mathml { display: none !important; }
          
          /* --- СООБЩЕНИЯ --- */
          .message { 
            margin-bottom: 24px; 
            padding-bottom: 24px; 
            border-bottom: 1px solid #ddd; 
            page-break-inside: auto; 
            break-inside: auto;
          }
          
          .role { 
            font-weight: bold; 
            margin-bottom: 8px; 
            font-size: 1.1em; 
            page-break-after: avoid; 
            break-after: avoid;
          }
          .user .role { color: #1a73e8; }
          .model .role { color: #188038; }
          .content { font-size: 1rem; }
          
          /* --- БЛОКИ КОДА --- */
          .code-wrapper { 
            background: #f8f9fa; 
            border: 1px solid #dee2e6; 
            border-radius: 8px; 
            margin: 16px 0; 
            page-break-inside: auto; 
            break-inside: auto;
            -webkit-box-decoration-break: clone;
            box-decoration-break: clone;
          }
          
          .code-header { 
            background: #e9ecef; 
            padding: 8px 12px; 
            font-weight: bold; 
            font-family: monospace;
            border-bottom: 1px solid #dee2e6; 
            font-size: 0.85em; 
            color: #495057; 
            page-break-after: avoid;
            break-after: avoid;
          }
          
          .copy-btn { display: none !important; }
          
          pre { 
            margin: 0; 
            padding: 16px; 
            background: transparent;
            page-break-inside: auto;
            break-inside: auto;
            white-space: pre-wrap !important;
            word-wrap: break-word !important;
            overflow-wrap: anywhere !important;
          }
          
          code { 
            font-family: 'Fira Code', Consolas, Monaco, monospace; 
            font-size: 13px; 
          }
          
          p code, li code { 
            background: #f1f3f5; 
            padding: 2px 5px; 
            border-radius: 4px; 
            color: #d63384; 
          }
          
          /* --- ТАБЛИЦЫ --- */
          table { width: 100%; border-collapse: collapse; margin-bottom: 1em; page-break-inside: auto; }
          tr { page-break-inside: avoid; page-break-after: auto; }
          th, td { border: 1px solid #dee2e6; padding: 8px 12px; text-align: left; }
          th { background-color: #f8f9fa; }
          
          /* --- ВЛОЖЕНИЯ --- */
          img { max-width: 100%; height: auto; border-radius: 8px; margin-top: 10px; page-break-inside: avoid; }
          .attachment { background: #f8f9fa; border: 1px solid #dadce0; padding: 10px; border-radius: 8px; margin-top: 10px; page-break-inside: avoid; }
          .attachment-title { font-weight: bold; font-size: 0.85em; color: #5f6368; margin-bottom: 5px; }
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

        // Увеличили таймаут до 500мс, чтобы стили KaTeX успели загрузиться по сети перед печатью
        setTimeout(() => {
            printWindow.focus();
            printWindow.print();
            printWindow.onafterprint = () => printWindow.close();
        }, 500);
    }
};

export const printSingleMessageAsPdf = (htmlContent: string) => {
    let printHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Message Export</title>
        <!-- ПОДКЛЮЧАЕМ СТИЛИ KATEX -->
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css">
        
        <style>
          body { 
            font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; 
            line-height: 1.6; 
            color: #222; 
            max-width: 800px; 
            margin: 0 auto; 
            padding: 40px 20px; 
          }
          
          /* --- ИСПРАВЛЕНИЕ ДУБЛИРОВАНИЯ ФОРМУЛ --- */
          .katex-mathml { display: none !important; }
          
          h1, h2, h3, h4 { color: #111; margin-top: 1.5em; margin-bottom: 0.5em; page-break-after: avoid; }
          p { margin-bottom: 1em; page-break-inside: avoid; }
          a { color: #0366d6; text-decoration: none; }
          blockquote { border-left: 4px solid #ced4da; padding-left: 15px; color: #6c757d; font-style: italic; }
          
          .code-wrapper { 
            background: #f8f9fa; 
            border: 1px solid #dee2e6; 
            border-radius: 8px; 
            margin: 16px 0; 
            page-break-inside: auto; 
            break-inside: auto;
            -webkit-box-decoration-break: clone;
            box-decoration-break: clone;
          }
          
          .code-header { 
            background: #e9ecef; 
            padding: 8px 12px; 
            font-weight: bold; 
            font-family: monospace;
            border-bottom: 1px solid #dee2e6; 
            font-size: 0.85em; 
            color: #495057;
            page-break-after: avoid;
            break-after: avoid;
          }
          
          .copy-btn { display: none !important; }
          
          pre { 
            margin: 0; 
            padding: 16px; 
            background: transparent;
            page-break-inside: auto;
            break-inside: auto;
            white-space: pre-wrap !important;
            word-wrap: break-word !important;
            overflow-wrap: anywhere !important;
          }
          
          code { font-family: 'Fira Code', Consolas, Monaco, monospace; font-size: 13px; }
          p code, li code { background: #f1f3f5; padding: 2px 5px; border-radius: 4px; color: #d63384; }
          
          table { width: 100%; border-collapse: collapse; margin-bottom: 1em; page-break-inside: auto; }
          tr { page-break-inside: avoid; page-break-after: auto; }
          th, td { border: 1px solid #dee2e6; padding: 8px 12px; text-align: left; }
          th { background-color: #f8f9fa; }
        </style>
      </head>
      <body>
        ${htmlContent}
      </body>
      </html>
    `;

    const printWindow = window.open('', '_blank');
    if (printWindow) {
        printWindow.document.open();
        printWindow.document.write(printHtml);
        printWindow.document.close();

        // Увеличили таймаут
        setTimeout(() => {
            printWindow.focus();
            printWindow.print();
            printWindow.onafterprint = () => printWindow.close();
        }, 500);
    }
};