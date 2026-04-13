import MarkdownIt, { type Options } from 'markdown-it';
import hljs from 'highlight.js';
import tm from 'markdown-it-texmath';
import katex from 'katex';

const mdForTyping = new MarkdownIt();
type Token = ReturnType<typeof mdForTyping.parse>[number];
type Renderer = typeof mdForTyping.renderer;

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
                <button class="copy-btn copy-table-btn" title="Copy as TSV (for Excel/Sheets)">
                    <span class="copy-default">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                        </svg>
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
            <div class="table-scroll-area">` + defaultTableOpen(tokens, idx, options, env, self);
};

md.renderer.rules.table_close = function(tokens, idx, options, env, self) {
    return defaultTableClose(tokens, idx, options, env, self) + `</div></div>`;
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

    // Проверяем, генерируется ли сейчас этот блок (передано через env)
    const isLastFence = tokens.slice(idx + 1).findIndex(t => t.type === 'fence') === -1;
    const showTyping = env.isCodeBlockOpen && isLastFence;
    const typingClass = showTyping ? 'is-typing' : '';

    // ХАК ДЛЯ АНИМАЦИИ: Привязываем задержку анимации к глобальному времени
    // Это не даст точкам "зависать", даже если v-html перерисовывает их 60 раз в секунду
    const t = Date.now() / 1000;
    const d1 = -(t % 1.2).toFixed(3);
    const d2 = -((t - 0.2) % 1.2).toFixed(3);
    const d3 = -((t - 0.4) % 1.2).toFixed(3);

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
                            <span style="animation-delay: ${d1}s"></span>
                            <span style="animation-delay: ${d2}s"></span>
                            <span style="animation-delay: ${d3}s"></span>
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

md.renderer.rules.math_block = (tokens: Token[], idx: number): string => {
    const token = tokens[idx];
    const content = token.content.trim();

    let renderedMath = '';
    try {
        renderedMath = katex.renderToString(content, {
            displayMode: true,
            throwOnError: false
        });
    } catch (e) {
        renderedMath = md.utils.escapeHtml(content);
    }

    return `
        <div class="code-wrapper math-block-wrapper">
            <div class="code-header">
                <span class="code-lang">LaTeX</span>
                <button class="copy-btn" data-clipboard-code="${safeEncodeURIComponent(content)}">
                    <span class="copy-default">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                        </svg>
                        <span class="copy-text">Copy Formula</span>
                    </span>
                    <span class="copy-success">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <polyline points="20 6 9 17 4 12"></polyline>
                        </svg>
                        <span>Copied!</span>
                    </span>
                </button>
            </div>
            <div class="math-content copyable-math-block" data-clipboard-code="${safeEncodeURIComponent(content)}">
                ${renderedMath}
            </div>
        </div>
    `;
};

md.renderer.rules.math_inline = (tokens: Token[], idx: number): string => {
    const token = tokens[idx];
    const content = token.content.trim();
    const isMultiline = content.includes('\n') || content.includes('\\begin');

    let renderedMath = '';
    try {
        renderedMath = katex.renderToString(content, {
            displayMode: isMultiline,
            throwOnError: false
        });
    } catch (e) {
        renderedMath = md.utils.escapeHtml(content);
    }

    return `<span class="copyable-math" data-clipboard-code="${safeEncodeURIComponent(content)}" title="Click to copy formula">${renderedMath}</span>`;
};

export function renderMarkdown(text: string, env: any = {}): string {
    return md.render(text, env);
}