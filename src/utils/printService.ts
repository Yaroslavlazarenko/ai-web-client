// src/utils/printService.ts
//
// Browser-print → PDF export. Builds a self-contained print document
// (with print-tuned CSS that hides chat chrome, thoughts and tool blocks, links the
// KaTeX stylesheet, and forces exact colors) and renders it inside a hidden iframe as wide
// as a sheet of paper.
// Attachments are rendered cleanly as cards/badges (with image previews for images
// and blockquotes for quotes) — raw binary or base64 data is NEVER dumped as text.
import type { Message, Attachment } from '../types/chat';
import { getAttachmentMeta } from './attachmentUtils';

function escapeHtml(text: string): string {
    return (text || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function renderAttachmentsHtml(attachments: Attachment[]): string {
    if (!attachments || attachments.length === 0) return '';
    let html = '<div class="attachments-container">';

    for (const att of attachments) {
        const meta = getAttachmentMeta(att);

        if (att.type === 'image') {
            const imgSrc = att.content
                ? `data:${att.mimeType || 'image/jpeg'};base64,${att.content}`
                : (att.url || '');
            html += `
                <div class="attachment-image-wrap">
                    <img src="${imgSrc}" alt="${escapeHtml(att.name || 'Image')}" />
                    <div class="attachment-caption">📷 ${escapeHtml(att.name || 'Image')} (${meta.formattedSize})</div>
                </div>`;
        } else if (att.type === 'quote') {
            const escapedQuote = escapeHtml(att.content).replace(/\n/g, '<br>');
            html += `
                <div class="attachment-quote">
                    <blockquote>${escapedQuote}</blockquote>
                </div>`;
        } else {
            // Clean attachment card for all files (PDF, archives, doc, docx, spreadsheets, audio, video, binary)
            html += `
                <div class="attachment-card">
                    <span class="attachment-icon">${meta.emoji}</span>
                    <div class="attachment-details">
                        <span class="attachment-name">📎 ${escapeHtml(att.name || 'Attached File')}</span>
                        <span class="attachment-meta">${meta.label} • ${meta.formattedSize}</span>
                    </div>
                </div>`;

            // Only display code/text block if it is genuine plain text (never for binary, base64, PDF, archives, Word docs)
            if (meta.isText && att.content && !meta.isBinary && !meta.isWord && !meta.isPdf && !meta.isArchive && !meta.isSpreadsheet) {
                if (att.content.length <= 3000) {
                    const escapedCode = escapeHtml(att.content);
                    html += `
                        <div class="code-wrapper attachment-code-block">
                            <div class="code-header">${escapeHtml(att.name)}</div>
                            <pre><code>${escapedCode}</code></pre>
                        </div>`;
                } else {
                    html += `
                        <div class="attachment-text-note">
                            <em>[Attached text file preview omitted — ${att.content.length.toLocaleString()} characters]</em>
                        </div>`;
                }
            }
        }
    }

    html += '</div>';
    return html;
}

const COMMON_PRINT_CSS = `
  @media print {
    body { background-color: #ffffff !important; color: #000000 !important; }
    * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  }
  
  /* On the screen nobody sees the document, so only what is printed gets laid out */
  @media screen {
    .message { content-visibility: auto; contain-intrinsic-size: auto 40rem; }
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
  h1 { border-bottom: 0.125rem solid #000; padding-bottom: 0.625rem; margin-bottom: 1.875rem; font-size: 1.6rem; }
  h1, h2, h3, h4 { color: #111; margin-top: 1.5em; margin-bottom: 0.5em; page-break-after: avoid; }
  p { margin-bottom: 1em; }
  a { color: #0366d6; text-decoration: none; }
  blockquote { border-left: 0.25rem solid #ced4da; padding-left: 0.9375rem; color: #6c757d; font-style: italic; margin: 0.5rem 0; }
  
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
  .attachments-container {
    margin-top: 0.75rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .attachment-card {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    background: #f8f9fa;
    border: 0.0625rem solid #dee2e6;
    border-radius: 0.5rem;
    padding: 0.625rem 0.875rem;
    page-break-inside: avoid;
  }
  .attachment-icon {
    font-size: 1.35rem;
    line-height: 1;
    flex-shrink: 0;
  }
  .attachment-details {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    min-width: 0;
  }
  .attachment-name {
    font-weight: 600;
    font-size: 0.9rem;
    color: #212529;
    word-break: break-all;
  }
  .attachment-meta {
    font-size: 0.75rem;
    color: #6c757d;
  }
  .attachment-image-wrap {
    margin-top: 0.625rem;
    page-break-inside: avoid;
  }
  .attachment-image-wrap img {
    max-width: 100%;
    max-height: 25rem;
    object-fit: contain;
    border-radius: 0.5rem;
    border: 0.0625rem solid #dee2e6;
  }
  .attachment-caption {
    font-size: 0.75rem;
    color: #6c757d;
    margin-top: 0.25rem;
  }
  .attachment-quote {
    border-left: 0.25rem solid #1a73e8;
    background: #f1f3f4;
    padding: 0.5rem 0.875rem;
    margin: 0.5rem 0;
    border-radius: 0 0.375rem 0.375rem 0;
    font-style: italic;
    page-break-inside: avoid;
  }
  .attachment-text-note {
    font-size: 0.8rem;
    color: #6c757d;
    margin: 0.25rem 0 0.5rem 0.5rem;
  }
  .attachment-code-block {
    margin-top: 0.25rem !important;
  }
`;

const PRINT_WAIT = 3000; // ms, for pictures, the KaTeX stylesheet and its fonts

/** Everything the document needs before it can be printed. */
async function whenReady(iframe: HTMLIFrameElement, loaded: Promise<unknown>) {
    await loaded;
    const doc = iframe.contentDocument;
    // Fonts are fetched when a text that uses them is drawn, which is too late for formulas
    // further down
    if (doc?.querySelector('.katex')) {
        const fonts: Promise<unknown>[] = [];
        doc.fonts.forEach(font => fonts.push(font.load().catch(() => null)));
        await Promise.all(fonts);
    }
}

function executePrint(printHtml: string) {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.bottom = '0';
    iframe.style.right = '0';
    // About A4. In a frame of one pixel every letter became a line of its own, and laying out
    // a long chat like that took seconds
    iframe.style.width = '794px';
    iframe.style.height = '1123px';
    iframe.style.border = 'none';
    iframe.style.clipPath = 'inset(100%)';
    iframe.style.pointerEvents = 'none';
    iframe.tabIndex = -1;
    iframe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(iframe);

    let cleanedUp = false;
    const cleanup = () => {
        if (cleanedUp) return;
        cleanedUp = true;
        try {
            if (iframe.parentNode) document.body.removeChild(iframe);
        } catch {}
    };

    const doc = iframe.contentWindow?.document;
    if (doc) {
        doc.open();
        const loaded = new Promise(resolve => iframe.contentWindow?.addEventListener('load', resolve, { once: true }));
        doc.write(printHtml);
        doc.close();

        const doPrint = () => {
            if (cleanedUp) return;
            try {
                iframe.contentWindow?.focus();
                iframe.contentWindow?.print();
            } catch (err) {
                console.warn("Iframe printing failed or was blocked, falling back to window:", err);
                const win = window.open('', '_blank');
                if (win) {
                    win.document.open();
                    win.document.write(printHtml);
                    win.document.close();
                    win.focus();
                    setTimeout(() => {
                        win.print();
                    }, 500);
                }
            }
        };

        if (iframe.contentWindow) {
            iframe.contentWindow.onafterprint = cleanup;
        }

        const waited = new Promise(resolve => setTimeout(resolve, PRINT_WAIT));
        Promise.race([whenReady(iframe, loaded), waited]).catch(() => null).then(doPrint);
        // Fallback cleanup if onafterprint does not fire
        setTimeout(cleanup, 120000);
    } else {
        cleanup();
    }
}

/** The KaTeX stylesheet for crisp formulas in the PDF, if there are any. */
const katexStylesheet = (html: string) => html.includes('class="katex')
    ? '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css">'
    : '';

/** Open the browser print dialog for a full chat transcript. */
export const printChat = (messages: Message[], sessionTitle?: string) => {
    if (!messages || messages.length === 0) return;

    const title = sessionTitle || 'Chat Transcript';

    let body = `<h1>${escapeHtml(title)}</h1>`;

    messages.forEach(m => {
        if (m.role === 'error') return;

        const roleName = m.role === 'user' ? 'You' : 'Gemini';
        body += `<div class="message ${m.role}">`;
        body += `<div class="role">${roleName}</div>`;
        body += `<div class="content">`;

        if (m.role === 'model' && m.html) {
            body += m.html;
            if (m.attachments && m.attachments.length > 0) {
                body += renderAttachmentsHtml(m.attachments);
            }
        } else {
            const escapedText = escapeHtml(m.text).replace(/\n/g, '<br>');
            body += escapedText;

            if (m.attachments && m.attachments.length > 0) {
                body += renderAttachmentsHtml(m.attachments);
            }
        }
        body += `</div></div>`;
    });

    executePrint(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>${escapeHtml(title)}</title>
        ${katexStylesheet(body)}
        <style>${COMMON_PRINT_CSS}</style>
      </head>
      <body>${body}</body>
      </html>
    `);
};

/** Open the browser print dialog for a single message's pre-rendered HTML. */
export const printSingleMessageAsPdf = (htmlContent: string, attachments?: Attachment[]) => {
    let attachmentsHtml = '';
    if (attachments && attachments.length > 0) {
        attachmentsHtml = renderAttachmentsHtml(attachments);
    }

    let printHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Message Export</title>
        ${katexStylesheet(htmlContent)}
        <style>${COMMON_PRINT_CSS}</style>
      </head>
      <body>
        ${htmlContent}
        ${attachmentsHtml}
      </body>
      </html>
    `;

    executePrint(printHtml);
};
