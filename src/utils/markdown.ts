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

// --- КАСТОМНЫЕ РЕНДЕРЕРЫ ---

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
    // Берем первое слово как язык (js, python и т.д.)
    const langName = info.split(/\s+/g)[0] || 'text';

    // Вызываем стандартный рендер, который теперь использует нашу функцию highlight выше
    const rendered = defaultFenceRender
        ? defaultFenceRender(tokens, idx, options, env, self)
        : md.utils.escapeHtml(code);

    return `
        <div class="code-wrapper">
            <div class="code-header">
                <span class="code-lang">${langName}</span>
                <button class="copy-btn" data-clipboard-code="${encodeURIComponent(code)}">
                    Copy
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
                <button class="copy-btn" data-clipboard-code="${encodeURIComponent(content)}">
                    Copy Formula
                </button>
            </div>
            <!-- ДОБАВЛЕН КЛАСС copyable-math-block И АТРИБУТ data-clipboard-code -->
            <div class="math-content copyable-math-block" data-clipboard-code="${encodeURIComponent(content)}">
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

    // Если в строчной формуле есть переносы или матрицы, делаем её крупной (displayMode: true)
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

    return `<span class="copyable-math" data-clipboard-code="${encodeURIComponent(content)}" title="Click to copy formula">${renderedMath}</span>`;
};

/**
 * Основная функция рендеринга
 */
export function renderMarkdown(text: string): string {
    return md.render(text);
}