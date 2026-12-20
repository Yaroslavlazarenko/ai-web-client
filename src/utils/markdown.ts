// src/utils/markdown.ts
//
// The configured markdown-it renderer used to turn model output into HTML. On top of
// the base parser it adds: highlight.js code blocks, KaTeX math (`$…$` / `$$…$$`),
// "Copy" affordances on code/table/formula blocks, a streaming "typing" indicator on
// the open code fence, and safe external links. The single exported entry point is
// {@link renderMarkdown}.
import MarkdownIt, { type Options } from 'markdown-it';
import hljs from 'highlight.js';
import tm from 'markdown-it-texmath';
import katex from 'katex';

const mdForTyping = new MarkdownIt();
type Token = ReturnType<typeof mdForTyping.parse>[number];
type Renderer = typeof mdForTyping.renderer;

/** `encodeURIComponent` that won't throw on lone surrogate pairs (which can appear in
 *  partially-streamed text) — it strips them and retries. */
function safeEncodeURIComponent(str: string): string {
    try {
        return encodeURIComponent(str);
    } catch (e) {
        return encodeURIComponent(str.replace(/[\uD800-\uDFFF]/g, ''));
    }
}

const md = new MarkdownIt({
    html: true,
    linkify: true,
    typographer: true,
    highlight: (str: string, lang: string): string => {
        let languageToUse = lang;
        if (lang === 'vue') {
            languageToUse = 'xml';
        }

        // Fast-path for very large code blocks (>50k chars) to avoid freezing highlight.js
        if (str.length > 50000) {
            return `<pre class="hljs"><code>${md.utils.escapeHtml(str)}</code></pre>`;
        }

        if (languageToUse && hljs.getLanguage(languageToUse)) {
            try {
                const highlighted = hljs.highlight(str, { language: languageToUse, ignoreIllegals: true }).value;
                return `<pre class="hljs"><code>${highlighted}</code></pre>`;
            } catch (__) { }
        }
        return `<pre class="hljs"><code>${md.utils.escapeHtml(str)}</code></pre>`;
    }
});

md.use(tm, {
    engine: katex,
    delimiters: 'dollars',
    katexOptions: {
        macros: { "\\RR": "\\mathbb{R}" },
        throwOnError: false
    }
});

const defaultLinkRender = md.renderer.rules.link_open || function(tokens, idx, options, env, self) {
    return self.renderToken(tokens, idx, options);
};

md.renderer.rules.link_open = function (tokens, idx, options, env, self) {
    tokens[idx].attrSet('target', '_blank');
    tokens[idx].attrSet('rel', 'noopener noreferrer');
    return defaultLinkRender(tokens, idx, options, env, self);
};

const defaultTableOpen = md.renderer.rules.table_open || function(tokens, idx, options, env, self) {
    return self.renderToken(tokens, idx, options);
};
const defaultTableClose = md.renderer.rules.table_close || function(tokens, idx, options, env, self) {
    return self.renderToken(tokens, idx, options);
};

md.renderer.rules.table_open = function(tokens, idx, options, env, self) {
    return `
        <div class="code-wrapper table-wrapper">
            <div class="code-header">
                <span class="code-lang">Table</span>
                <div class="table-copy-actions">
                    <button class="copy-btn copy-table-img-btn" title="Copy as Image (PNG)" type="button">
                        <span class="copy-default">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                                <circle cx="8.5" cy="8.5" r="1.5"></circle>
                                <polyline points="21 15 16 10 5 21"></polyline>
                            </svg>
                            <span class="copy-text">Image</span>
                        </span>
                        <span class="copy-success">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <polyline points="20 6 9 17 4 12"></polyline>
                            </svg>
                            <span>Copied!</span>
                        </span>
                    </button>
                    <button class="copy-btn copy-table-text-btn" title="Copy as Text" type="button">
                        <span class="copy-default">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                            </svg>
                            <span class="copy-text">Text</span>
                        </span>
                        <span class="copy-success">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <polyline points="20 6 9 17 4 12"></polyline>
                            </svg>
                            <span>Copied!</span>
                        </span>
                    </button>
                </div>
            </div>
            <div class="table-scroll-area">` + defaultTableOpen(tokens, idx, options, env, self);
};

md.renderer.rules.table_close = function(tokens, idx, options, env, self) {
    return defaultTableClose(tokens, idx, options, env, self) + `</div>
        <div class="table-resize-handle handle-left" data-side="left" title="Drag to resize table (double-click to reset)">
            <div class="resize-handle-line"></div>
        </div>
        <div class="table-resize-handle handle-right" data-side="right" title="Drag to resize table (double-click to reset)">
            <div class="resize-handle-line"></div>
        </div>
    </div>`;
};

const defaultFenceRender = md.renderer.rules.fence;
md.renderer.rules.fence = (
    tokens: Token[],
    idx: number,
    options: Options,
    env: any,
    self: Renderer
): string => {
    const token = tokens[idx];
    const code = token.content.trim();
    const info = token.info ? token.info.trim() : '';
    const langName = info.split(/\s+/g)[0] || 'text';

    if (langName === 'html:artifact') {
        const titleMatch = info.match(/title="([^"]+)"/);
        const title = titleMatch ? titleMatch[1] : 'Interactive Artifact';
        return `<div class="artifact-placeholder" data-artifact-title="${md.utils.escapeHtml(title)}" data-artifact-code="${safeEncodeURIComponent(code)}"></div>`;
    }

    // Show the typing indicator only on the *last* fence while it's still streaming
    // (env.isCodeBlockOpen is set by the generator when a code fence is unterminated).
    const isLastFence = tokens.slice(idx + 1).findIndex(t => t.type === 'fence') === -1;
    const showTyping = env.isCodeBlockOpen && isLastFence;
    const typingClass = showTyping ? 'is-typing' : '';

    // Animation hack: anchor the dot animation delays to a global wall clock so the
    // dots don't "freeze" when v-html re-renders this block dozens of times a second.
    // Only emit dynamic delays when the typing dots are actually visible so finished
    // code blocks remain deterministic for DOM diffing/caching (e.g. ThoughtBlock).
    let d1Attr = '';
    let d2Attr = '';
    let d3Attr = '';
    if (showTyping) {
        const t = Date.now() / 1000;
        d1Attr = ` style="animation-delay: ${-(t % 1.2).toFixed(3)}s"`;
        d2Attr = ` style="animation-delay: ${-((t - 0.2) % 1.2).toFixed(3)}s"`;
        d3Attr = ` style="animation-delay: ${-((t - 0.4) % 1.2).toFixed(3)}s"`;
    }

    const rendered = defaultFenceRender
        ? defaultFenceRender(tokens, idx, options, env, self)
        : md.utils.escapeHtml(code);

    return `
        <div class="code-wrapper">
            <div class="code-header">
                <span class="code-lang">${langName}</span>
                <button class="copy-btn copy-code-btn" data-clipboard-code="${safeEncodeURIComponent(code)}">
                    <span class="copy-default ${typingClass}">
                        <svg class="copy-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                        </svg>
                        <div class="typing-dots">
                            <span${d1Attr}></span>
                            <span${d2Attr}></span>
                            <span${d3Attr}></span>
                        </div>
                        <span class="copy-text">Copy</span>
                    </span>
                    <span class="copy-success">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <polyline points="20 6 9 17 4 12"></polyline>
                        </svg>
                        <span>Copied!</span>
                    </span>
                </button>
            </div>
            ${rendered}
        </div>
    `;
};

function renderMathWithFallback(content: string, displayMode: boolean): string {
    // 1. Try standard KaTeX rendering
    try {
        return katex.renderToString(content, {
            displayMode,
            throwOnError: true
        });
    } catch (_) {
        // 2. If it failed, check for unescaped currency dollars ($0.14 -> \$0.14) inside formulas
        try {
            const sanitized = content.replace(/(?<!\\)\$/g, '\\$');
            return katex.renderToString(sanitized, {
                displayMode,
                throwOnError: true
            });
        } catch (_) {
            // 3. Last resort fallback with KaTeX visual error handling
            try {
                return katex.renderToString(content, {
                    displayMode,
                    throwOnError: false,
                    errorColor: 'var(--color-error, #ff6b6b)'
                });
            } catch (fallbackErr) {
                return md.utils.escapeHtml(content);
            }
        }
    }
}

md.renderer.rules.math_block = (tokens: Token[], idx: number): string => {
    const token = tokens[idx];
    const content = token.content.trim();

    const renderedMath = renderMathWithFallback(content, true);

    return `<span class="code-wrapper math-block-wrapper" style="display: flex; flex-direction: column;"><span class="code-header"><span class="code-lang">LaTeX</span><button class="copy-btn" data-clipboard-code="${safeEncodeURIComponent(content)}"><span class="copy-default"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg><span class="copy-text">Copy Formula</span></span><span class="copy-success"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg><span>Copied!</span></span></button></span><span class="math-content copyable-math-block" data-clipboard-code="${safeEncodeURIComponent(content)}">${renderedMath}</span></span>`;
};

md.renderer.rules.math_inline_double = md.renderer.rules.math_block;
md.renderer.rules.math_block_eqno = md.renderer.rules.math_block;

md.renderer.rules.math_inline = (tokens: Token[], idx: number): string => {
    const token = tokens[idx];
    const content = token.content.trim();
    const isMultiline = content.includes('\n') || content.includes('\\begin');

    const renderedMath = renderMathWithFallback(content, isMultiline);

    return `<span class="copyable-math" data-clipboard-code="${safeEncodeURIComponent(content)}" title="Click to copy formula">${renderedMath}</span>`;
};

/**
 * Render Markdown to HTML using the configured instance.
 * @param env Per-render environment. Set `env.isCodeBlockOpen = true` while a code
 *            fence is still streaming to show the typing indicator on the last block.
 */
export function renderMarkdown(text: string, env: any = {}): string {
    return md.render(text, env);
}