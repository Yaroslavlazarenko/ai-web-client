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
          
          /* --- СООБЩЕНИЯ --- */
          .message { 
            margin-bottom: 24px; 
            padding-bottom: 24px; 
            border-bottom: 1px solid #ddd; 
            /* ИЗМЕНЕНО: разрешаем резать сообщения на страницы */
            page-break-inside: auto; 
            break-inside: auto;
          }
          
          .role { 
            font-weight: bold; 
            margin-bottom: 8px; 
            font-size: 1.1em; 
            /* Имя не должно отрываться от текста на другую страницу */
            page-break-after: avoid; 
            break-after: avoid;
          }
          .user .role { color: #1a73e8; }
          .model .role { color: #188038; }
          .content { font-size: 1rem; }
          
          /* --- БЛОКИ КОДА (Адаптировано для разрывов) --- */
          .code-wrapper { 
            background: #f8f9fa; 
            border: 1px solid #dee2e6; 
            border-radius: 8px; 
            margin: 16px 0; 
            
            /* Разрешаем резать блок кода */
            page-break-inside: auto; 
            break-inside: auto;
            
            /* Клонируем рамки на разрывах (сверху и снизу разрыва будет рамка) */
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
            /* Шапка не отрывается от кода */
            page-break-after: avoid;
            break-after: avoid;
          }
          
          .copy-btn { display: none !important; }
          
          pre { 
            margin: 0; 
            padding: 16px; 
            background: transparent;
            
            /* ВАЖНО: Разрешаем резать сам текст кода */
            page-break-inside: auto;
            break-inside: auto;
            
            /* ВАЖНО: Перенос длинных строк */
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
        }, 300); // Даем 300мс на рендер длинных чатов
    }
};

export const printSingleMessageAsPdf = (htmlContent: string) => {
    let printHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Message Export</title>
        <style>
          /* Базовые стили для документа */
          body { 
            font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; 
            line-height: 1.6; 
            color: #222; 
            max-width: 800px; 
            margin: 0 auto; 
            padding: 40px 20px; 
          }
          
          h1, h2, h3, h4 { color: #111; margin-top: 1.5em; margin-bottom: 0.5em; page-break-after: avoid; }
          p { margin-bottom: 1em; page-break-inside: avoid; }
          a { color: #0366d6; text-decoration: none; }
          blockquote { border-left: 4px solid #ced4da; padding-left: 15px; color: #6c757d; font-style: italic; }
          
          /* --- ИСПРАВЛЕННЫЕ СТИЛИ ДЛЯ РАЗРЫВА КОДА МЕЖДУ СТРАНИЦАМИ --- */
          .code-wrapper { 
            background: #f8f9fa; 
            border: 1px solid #dee2e6; 
            border-radius: 8px; 
            margin: 16px 0; 
            
            /* Разрешаем браузеру резать блок на несколько страниц */
            page-break-inside: auto; 
            break-inside: auto;
            
            /* При разрыве блока рамка и скругления будут нарисованы на обеих страницах */
            -webkit-box-decoration-break: clone;
            box-decoration-break: clone;
            
            /* Убрано overflow: hidden, так как он блокирует разрыв страниц в Chrome! */
          }
          
          .code-header { 
            background: #e9ecef; 
            padding: 8px 12px; 
            font-weight: bold; 
            font-family: monospace;
            border-bottom: 1px solid #dee2e6; 
            font-size: 0.85em; 
            color: #495057;
            /* Шапка кода не должна отрываться от самого кода */
            page-break-after: avoid;
            break-after: avoid;
          }
          
          /* Прячем кнопки копирования из интерфейса */
          .copy-btn { display: none !important; }
          
          pre { 
            margin: 0; 
            padding: 16px; 
            background: transparent;
            
            /* Разрешаем резать текст внутри pre */
            page-break-inside: auto;
            break-inside: auto;
            
            /* Сохраняем пробелы, но переносим длинные строки */
            white-space: pre-wrap !important;
            word-wrap: break-word !important;
            overflow-wrap: anywhere !important;
          }
          
          code { 
            font-family: 'Fira Code', Consolas, Monaco, monospace; 
            font-size: 13px; 
          }
          
          /* Строчный код */
          p code, li code { 
            background: #f1f3f5; 
            padding: 2px 5px; 
            border-radius: 4px; 
            color: #d63384; 
          }
          
          /* Таблицы */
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

        setTimeout(() => {
            printWindow.focus();
            printWindow.print();
            printWindow.onafterprint = () => printWindow.close();
        }, 250);
    }
};