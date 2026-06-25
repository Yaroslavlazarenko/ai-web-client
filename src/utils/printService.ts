// src/utils/printService.ts
//
// Browser-print → PDF export. Both functions build a self-contained print document
// (with print-tuned CSS that hides chat chrome, thoughts and tool blocks, links the
// KaTeX stylesheet, and forces exact colors) and render it inside a hidden full-
// viewport iframe. The iframe is kept on-screen at opacity 0 (not display:none) so
// iOS Safari doesn't skip it; an ~800 ms delay lets the KaTeX CSS load before
// printing, and a 2 s delay before removal lets the print dialog initialize.
import type { Message } from '../types/chat';

/** Open the browser print dialog for a full chat transcript. Model messages reuse
 *  their pre-rendered `html`; user text and non-image attachments are escaped. */
export const printChat = (messages: Message[], sessionTitle?: string) => {
    if (!messages || messages.length === 0) return;

    const title = sessionTitle || 'Chat Transcript';

    // Build a clean print HTML with all the advanced layout rules
    let printHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>${title}</title>
        <!-- Link the KaTeX stylesheet for crisp formulas in the PDF -->
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css">
        
        <style>
          @media print {
            body { background-color: #ffffff !important; color: #000000 !important; }
            * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          }
          
          /* Base styles */
          body { 
            font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; 
            line-height: 1.6; 
            color: #000000; 
            background-color: #ffffff;
            max-width: 50rem; 
            margin: 0 auto; 
            padding: 2.5rem 1.25rem; 
          }
          h1 { border-bottom: 0.125rem solid #000; padding-bottom: 0.625rem; margin-bottom: 1.875rem; }
          a { color: #0366d6; text-decoration: none; }
          blockquote { border-left: 0.25rem solid #ced4da; padding-left: 0.9375rem; color: #6c757d; font-style: italic; }
          
          /* --- FIX DUPLICATED FORMULAS AND HIDE CRUFT --- */
          .katex-mathml { display: none !important; }
          think { display: none !important; }
          .thought-block { display: none !important; }
          .tool-completed { display: none !important; }
          
          /* --- MESSAGES --- */
          .message { 
            margin-bottom: 1.5rem; 
            padding-bottom: 1.5rem; 
            border-bottom: 0.0625rem solid #ddd; 
            page-break-inside: auto; 
            break-inside: auto;
          }
          
          .role { 
            font-weight: bold; 
            margin-bottom: 0.5rem; 
            font-size: 1.1em; 
            page-break-after: avoid; 
            break-after: avoid;
          }
          .user .role { color: #1a73e8; }
          .model .role { color: #188038; }
          .content { font-size: 1rem; }
          
          /* --- CODE BLOCKS --- */
          .code-wrapper { 
            background: #f8f9fa; 
            border: 0.0625rem solid #dee2e6; 
            border-radius: 0.5rem; 
            margin: 1rem 0; 
            page-break-inside: auto; 
            break-inside: auto;
            -webkit-box-decoration-break: clone;
            box-decoration-break: clone;
          }
          
          .code-header { 
            background: #e9ecef; 
            padding: 0.5rem 0.75rem; 
            font-weight: bold; 
            font-family: monospace;
            border-bottom: 0.0625rem solid #dee2e6; 
            font-size: 0.85em; 
            color: #495057; 
            page-break-after: avoid;
            break-after: avoid;
          }
          
          .copy-btn { display: none !important; }
          
          pre { 
            margin: 0; 
            padding: 1rem; 
            background: transparent;
            page-break-inside: auto;
            break-inside: auto;
            white-space: pre-wrap !important;
            word-wrap: break-word !important;
            overflow-wrap: anywhere !important;
          }
          
          code { 
            font-family: 'Fira Code', Consolas, Monaco, monospace; 
            font-size: 0.8125rem; 
          }
          
          p code, li code { 
            background: #f1f3f5; 
            padding: 0.125rem 0.3125rem; 
            border-radius: 0.25rem; 
            color: #d63384; 
          }
          
          /* --- TABLES --- */
          table { width: 100%; border-collapse: collapse; margin-bottom: 1em; page-break-inside: auto; }
          tr { page-break-inside: avoid; page-break-after: auto; }
          th, td { border: 0.0625rem solid #dee2e6; padding: 0.5rem 0.75rem; text-align: left; }
          th { background-color: #f8f9fa; }
          
          /* --- ATTACHMENTS --- */
          img { max-width: 100%; height: auto; border-radius: 0.5rem; margin-top: 0.625rem; page-break-inside: avoid; }
          .attachment { background: #f8f9fa; border: 0.0625rem solid #dadce0; padding: 0.625rem; border-radius: 0.5rem; margin-top: 0.625rem; page-break-inside: avoid; }
          .attachment-title { font-weight: bold; font-size: 0.85em; color: #5f6368; margin-bottom: 0.3125rem; }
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

    const iframe = document.createElement('iframe');
    // Hide the iframe but keep it sized in the DOM so iOS Safari doesn't ignore it when printing
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '100vw';
    iframe.style.height = '100vh';
    iframe.style.zIndex = '-1';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (doc) {
        doc.open();
        doc.write(printHtml);
        doc.close();

        // Give the browser time to load external styles (KaTeX) before printing
        setTimeout(() => {
            iframe.contentWindow?.focus();
            iframe.contentWindow?.print();
            
            // Remove the iframe after a short timeout so the print dialog can initialize
            setTimeout(() => {
                document.body.removeChild(iframe);
            }, 2000);
        }, 800);
    }
};

/** Open the browser print dialog for a single message's pre-rendered HTML. */
export const printSingleMessageAsPdf = (htmlContent: string) => {
    let printHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Message Export</title>
        <!-- Link the KaTeX stylesheet -->
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css">
        
        <style>
          @media print {
            body { background-color: #ffffff !important; color: #000000 !important; }
            * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          }
          
          body { 
            font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; 
            line-height: 1.6; 
            color: #000000; 
            background-color: #ffffff;
            max-width: 50rem; 
            margin: 0 auto; 
            padding: 2.5rem 1.25rem; 
          }
          
          /* --- FIX DUPLICATED FORMULAS AND HIDE CRUFT --- */
          .katex-mathml { display: none !important; }
          think { display: none !important; }
          .thought-block { display: none !important; }
          .tool-completed { display: none !important; }
          
          h1, h2, h3, h4 { color: #111; margin-top: 1.5em; margin-bottom: 0.5em; page-break-after: avoid; }
          p { margin-bottom: 1em; page-break-inside: avoid; }
          a { color: #0366d6; text-decoration: none; }
          blockquote { border-left: 0.25rem solid #ced4da; padding-left: 0.9375rem; color: #6c757d; font-style: italic; }
          
          .code-wrapper { 
            background: #f8f9fa; 
            border: 0.0625rem solid #dee2e6; 
            border-radius: 0.5rem; 
            margin: 1rem 0; 
            page-break-inside: auto; 
            break-inside: auto;
            -webkit-box-decoration-break: clone;
            box-decoration-break: clone;
          }
          
          .code-header { 
            background: #e9ecef; 
            padding: 0.5rem 0.75rem; 
            font-weight: bold; 
            font-family: monospace;
            border-bottom: 0.0625rem solid #dee2e6; 
            font-size: 0.85em; 
            color: #495057;
            page-break-after: avoid;
            break-after: avoid;
          }
          
          .copy-btn { display: none !important; }
          
          pre { 
            margin: 0; 
            padding: 1rem; 
            background: transparent;
            page-break-inside: auto;
            break-inside: auto;
            white-space: pre-wrap !important;
            word-wrap: break-word !important;
            overflow-wrap: anywhere !important;
          }
          
          code { font-family: 'Fira Code', Consolas, Monaco, monospace; font-size: 0.8125rem; }
          p code, li code { background: #f1f3f5; padding: 0.125rem 0.3125rem; border-radius: 0.25rem; color: #d63384; }
          
          table { width: 100%; border-collapse: collapse; margin-bottom: 1em; page-break-inside: auto; }
          tr { page-break-inside: avoid; page-break-after: auto; }
          th, td { border: 0.0625rem solid #dee2e6; padding: 0.5rem 0.75rem; text-align: left; }
          th { background-color: #f8f9fa; }
        </style>
      </head>
      <body>
        ${htmlContent}
      </body>
      </html>
    `;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '100vw';
    iframe.style.height = '100vh';
    iframe.style.zIndex = '-1';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (doc) {
        doc.open();
        doc.write(printHtml);
        doc.close();

        // Increased the timeout
        setTimeout(() => {
            iframe.contentWindow?.focus();
            iframe.contentWindow?.print();
            
            setTimeout(() => {
                document.body.removeChild(iframe);
            }, 2000);
        }, 800);
    }
};