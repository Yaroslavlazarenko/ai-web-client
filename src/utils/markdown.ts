import MarkdownIt, { type Options } from 'markdown-it';
import hljs from 'highlight.js';

// 1. Создаем "чистый" экземпляр для вывода типов
const mdForTyping = new MarkdownIt();

// 2. Выводим тип Token из того, что возвращает метод .parse()
//    - ReturnType<typeof mdForTyping.parse> -> получает тип возвращаемого значения (Token[])
//    - [number] -> извлекает тип одного элемента из массива
type Token = ReturnType<typeof mdForTyping.parse>[number];

// 3. Выводим тип Renderer из свойства .renderer
type Renderer = typeof mdForTyping.renderer;

// --- Теперь у нас есть 100% корректные типы Token и Renderer ---

// 4. Создаем и настраиваем наш основной, рабочий экземпляр
const md = new MarkdownIt({
    html: true,
    linkify: true,
    typographer: true,
    highlight: (str: string, lang: string): string => {
        if (lang && hljs.getLanguage(lang)) {
            try {
                return `<pre class="hljs"><code>${
                    hljs.highlight(str, { language: lang, ignoreIllegals: true }).value
                }</code></pre>`;
            } catch (__) { /* Игнорируем ошибки */ }
        }
        return `<pre class="hljs"><code>${md.utils.escapeHtml(str)}</code></pre>`;
    }
});

// Сохраняем оригинальный рендерер для блоков кода (fence)
const defaultRender = md.renderer.rules.fence;

// Переопределяем правило, используя наши выведенные типы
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

    // Вызываем оригинальный рендерер, если он есть, иначе - безопасный фолбэк
    const rendered = defaultRender
        ? defaultRender(tokens, idx, options, env, self)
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


export function renderMarkdown(text: string): string {
    return md.render(text);
}