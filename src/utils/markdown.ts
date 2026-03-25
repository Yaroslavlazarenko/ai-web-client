import MarkdownIt, { type Options } from 'markdown-it';
import hljs from 'highlight.js';
import tm from 'markdown-it-texmath';
import katex from 'katex';

/**
 * Типизация для MarkdownIt рендереров
 */
const mdForTyping = new MarkdownIt();
type Token = ReturnType<typeof mdForTyping.parse>[number];
type Renderer = typeof mdForTyping.renderer;

function safeEncodeURIComponent(str: string): string {
    try {
        return encodeURIComponent(str);
    } catch (e) {
        // Если попадается неполный юникод-символ, удаляем все суррогатные пары из строки
        return encodeURIComponent(str.replace(/[\uD800-\uDFFF]/g, ''));
    }
}

/**
 * Инициализация MarkdownIt
 */
const md = new MarkdownIt({
    html: true,
    linkify: true,
    typographer: true,
    // Настройка подсветки синтаксиса
    highlight: (str: string, lang: string): string => {
        // --- ИЗМЕНЕНИЕ НАЧАЛО ---
        // Если модель вернула ```vue, говорим хайлайтеру использовать режим xml (HTML),
        // так как он идеально подходит для подсветки .vue файлов (<template>, <script>, <style>)
        let languageToUse = lang;
        if (lang === 'vue') {
            languageToUse = 'xml';
        }

        if (languageToUse && hljs.getLanguage(languageToUse)) {
            try {
                // Используем API v11: { language: languageToUse }
                const highlighted = hljs.highlight(str, { language: languageToUse, ignoreIllegals: true }).value;
                // Класс hljs важен для применения стилей темы
                return `<pre class="hljs"><code>${highlighted}</code></pre>`;
            } catch (__) { /* Игнорируем ошибки */ }
        }
        // --- ИЗМЕНЕНИЕ КОНЕЦ ---

        // Фолбек без подсветки
        return `<pre class="hljs"><code>${md.utils.escapeHtml(str)}</code></pre>`;
    }
});

/**
 * Подключение плагина LaTeX (texmath)
 */
md.use(tm, {
    engine: katex,
    delimiters: 'dollars',
    katexOptions: {
        macros: { "\\RR": "\\mathbb{R}" },
        throwOnError: false
    }
});

/**
 * Подключение плагина LaTeX (texmath)
 */
md.use(tm, {
    engine: katex,
    delimiters: 'dollars',
    katexOptions: {
        macros: { "\\RR": "\\mathbb{R}" },
        throwOnError: false
    }
});

// --- НОВОЕ: Заставляем ссылки открываться в новой вкладке ---
const defaultLinkRender = md.renderer.rules.link_open || function(tokens, idx, options, env, self) {
    return self.renderToken(tokens, idx, options);
};

md.renderer.rules.link_open = function (tokens, idx, options, env, self) {
    // Добавляем target="_blank"
    tokens[idx].attrSet('target', '_blank');
    // Добавляем rel="noopener noreferrer" для безопасности
    tokens[idx].attrSet('rel', 'noopener noreferrer');

    return defaultLinkRender(tokens, idx, options, env, self);
};
// -----------------------------------------------------------

// --- КАСТОМНЫЕ РЕНДЕРЕРЫ ---

/**
 * 0. Рендерер для ТАБЛИЦ (добавление скролла и кнопки копирования)
 */
const defaultTableOpen = md.renderer.rules.table_open || function(tokens, idx, options, env, self) {
    return self.renderToken(tokens, idx, options);
};
const defaultTableClose = md.renderer.rules.table_close || function(tokens, idx, options, env, self) {
    return self.renderToken(tokens, idx, options);
};

md.renderer.rules.table_open = function(tokens, idx, options, env, self) {
    // Мы используем классы code-wrapper и code-header, так как они уже
    // имеют идеальные стили контейнера для нашего приложения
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
                        <span>Copy</span>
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


/**
 * 1. Рендерер для блоков кода (fence)
 */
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

    const rendered = defaultFenceRender
        ? defaultFenceRender(tokens, idx, options, env, self)
        : md.utils.escapeHtml(code);

    return `
        <div class="code-wrapper">
            <div class="code-header">
                <span class="code-lang">${langName}</span>
                <!-- ЗАМЕНА ЗДЕСЬ -->
                <button class="copy-btn" data-clipboard-code="${safeEncodeURIComponent(code)}">
                    <span class="copy-default">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                        </svg>
                        <span>Copy</span>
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

/**
 * 2. Рендерер для блочных формул LaTeX (math_block)
 */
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
                <!-- ЗАМЕНА ЗДЕСЬ -->
                <button class="copy-btn" data-clipboard-code="${safeEncodeURIComponent(content)}">
                    <span class="copy-default">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                        </svg>
                        <span>Copy Formula</span>
                    </span>
                    <span class="copy-success">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <polyline points="20 6 9 17 4 12"></polyline>
                        </svg>
                        <span>Copied!</span>
                    </span>
                </button>
            </div>
            <!-- И ЗАМЕНА ЗДЕСЬ -->
            <div class="math-content copyable-math-block" data-clipboard-code="${safeEncodeURIComponent(content)}">
                ${renderedMath}
            </div>
        </div>
    `;
};

/**
 * 3. Рендерер для СТРОЧНЫХ формул LaTeX (math_inline)
 */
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

    // ЗАМЕНА ЗДЕСЬ
    return `<span class="copyable-math" data-clipboard-code="${safeEncodeURIComponent(content)}" title="Click to copy formula">${renderedMath}</span>`;
};

/**
 * Основная функция рендеринга
 */
export function renderMarkdown(text: string): string {
    return md.render(text);
}