// src/utils/markdown.ts
//
// The configured markdown-it renderer used to turn model output into HTML. On top of
// the base parser it adds: highlight.js code blocks, KaTeX math (`$…$` / `$$…$$`),
// "Copy" affordances on code/table/formula blocks, a streaming "typing" indicator on
// the open code fence, and safe external links. {@link renderMarkdown} renders a whole
// text; {@link createBlockRenderer} renders a growing text and only redoes the blocks
// that changed since the previous call.
//
// This module is heavy (parser, highlighter, KaTeX): import it through markdownLoader.ts.
import MarkdownIt, { type Options } from 'markdown-it';
import hljs from 'highlight.js/lib/common';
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

// The common languages ship with this module. A fence in any other language triggers a
// one-time download of the full set; `languagesVersion` tells cached output is outdated.
let allLanguages: Promise<unknown> | null = null;
let languagesVersion = 0;
const PLAIN_LANGUAGES = new Set(['text', 'txt', 'plain', 'plaintext', 'none', 'vue', 'html:artifact']);

/** Load the remaining highlight.js languages if `text` has a fence that needs them.
 *  Resolves to true when they have just been added (previous output is then outdated). */
export async function ensureLanguages(text: string): Promise<boolean> {
    if (languagesVersion > 0) return false;
    const missing = [...text.matchAll(/^[ \t>*\-\d.]*(?:`{3,}|~{3,})[ \t]*([^\s`]+)/gm)]
        .some(m => !PLAIN_LANGUAGES.has(m[1].toLowerCase()) && !hljs.getLanguage(m[1]));
    if (!missing) return false;
    try {
        await (allLanguages ??= import('highlight.js'));
    } catch {
        allLanguages = null; // offline: the block stays unhighlighted, try again next time
        return false;
    }
    if (languagesVersion > 0) return false;
    languagesVersion++;
    return true;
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

// --- Incremental rendering ---

const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

/** Whether raw HTML in a block leaves an element open (or closes one opened earlier),
 *  so that the block cannot be turned into DOM on its own. */
function hasUnbalancedHtml(source: string): boolean {
    if (!source.includes('<')) return false;
    const open = new Map<string, number>();
    for (const [, slash, name, selfClosing] of source.matchAll(/<(\/?)([a-z][\w-]*)\b[^>]*?(\/?)>/gi)) {
        const tag = name.toLowerCase();
        if (selfClosing || VOID_TAGS.has(tag)) continue;
        open.set(tag, (open.get(tag) || 0) + (slash ? -1 : 1));
    }
    return [...open.values()].some(n => n !== 0) || /<!--(?![\s\S]*-->)/.test(source);
}

/** A block in pieces: `before + items.join('') + after`. The items are complete elements that
 *  all have the same parent, so a view can update them one by one. */
export interface BlockPieces {
    before: string;
    items: string[];
    after: string;
}

export interface RenderedBlock {
    /** The block's part of what {@link renderMarkdown} returns for the whole text. */
    readonly html: string;
    /** False when the block's raw HTML spills over into its neighbours. */
    standalone: boolean;
    /** Lists, tables and the code block being written: the same content for a live view.
     *  Cheaper than `html`, which is only put together when it is asked for. */
    pieces?: BlockPieces;
}

/** Render block tokens of a longer text (`md.block.parse` output, inline content not parsed
 *  yet). With an empty source only the later steps have something to do. */
function renderTokens(tokens: Token[], env: any): string {
    const state = new md.core.State('', md, env);
    state.tokens = tokens;
    md.core.process(state);
    return md.renderer.render(state.tokens, md.options, env);
}

/** Everything the output of some block tokens depends on. */
const signature = (tokens: Token[]): string => tokens.map(t =>
    `${t.type}|${t.hidden ? 1 : 0}|${t.attrs ? JSON.stringify(t.attrs) : ''}|${t.info}|${t.markup}|${t.content}`).join('\n');

/** Where the rows of a table or the items of a list are: [start, end) token ranges. */
function findItems(tokens: Token[]): Array<[number, number]> | null {
    const isTable = tokens[0].type === 'table_open';
    if (!isTable && !/^(bullet|ordered)_list_open$/.test(tokens[0].type)) return null;
    const first = isTable ? tokens.findIndex(t => t.type === 'tbody_open') + 1 : 1;
    if (first === 0) return null;
    const level = tokens[first].level;
    const items: Array<[number, number]> = [];
    let start = -1;
    for (let i = first; i < tokens.length; i++) {
        if (tokens[i].level !== level) continue;
        if (tokens[i].nesting === 1) start = i;
        else if (tokens[i].nesting === -1 && start !== -1) {
            items.push([start, i + 1]);
            start = -1;
        }
    }
    return items.length > 0 ? items : null;
}

const LINES_PER_PART = 30;

/** Cut highlighted code into parts of a few lines, each with its own complete tags. */
function splitCode(html: string): string[] {
    const parts: string[] = [];
    const open: string[] = [];
    let part = '';
    let from = 0;
    let lines = 0;
    for (const match of html.matchAll(/<span[^>]*>|<\/span>|\n/g)) {
        if (match[0] === '\n') {
            if (++lines % LINES_PER_PART !== 0) continue;
            const to = match.index! + 1;
            parts.push(part + html.slice(from, to) + '</span>'.repeat(open.length));
            part = open.join('');
            from = to;
        } else if (match[0] === '</span>') open.pop();
        else open.push(match[0]);
    }
    parts.push(part + html.slice(from));
    return parts;
}

/**
 * Live view of the code block at the end of a growing text. Highlighting needs the code from
 * its beginning, so it runs at most a tenth of the time; code that arrives in between is
 * shown without colours until the next run.
 */
function createOpenFenceRenderer() {
    let info: string | null = null;
    let shell: [string, string] | null = null;
    let done = { source: '', parts: [''], at: 0, cost: 0 };

    return (fence: Token): BlockPieces | null => {
        if (info !== fence.info) {
            info = fence.info;
            done = { source: '', parts: [''], at: 0, cost: 0 };
            const empty = Object.assign(Object.create(fence) as Token, { content: '' });
            const html = md.renderer.render([empty], md.options, { isCodeBlockOpen: true }).split('<code></code>');
            shell = html.length === 2 ? [html[0] + '<code>', '</code>' + html[1]] : null;
        }
        if (!shell) return null; // not shown as code (artifacts)

        const now = performance.now();
        if (!fence.content.startsWith(done.source) || now - done.at > done.cost * 10) {
            const html = md.options.highlight!(fence.content, info.trim().split(/\s+/g)[0], '');
            const parts = splitCode(html.slice(html.indexOf('<code>') + 6, html.lastIndexOf('</code>')));
            const at = performance.now();
            done = { source: fence.content, parts, at, cost: at - now };
        }
        const items = [...done.parts];
        items[items.length - 1] += md.utils.escapeHtml(fence.content.slice(done.source.length));
        return {
            before: shell[0],
            items: items.map(html => `<span style="display: block">${html}</span>`),
            after: shell[1]
        };
    };
}

/**
 * Renderer for a text that grows (a streaming answer). Block structure is parsed anew on
 * every call, which is cheap; the expensive part (inline parsing, highlighting, KaTeX) runs
 * only for what is new: top-level blocks, and within lists and tables single items and rows.
 * The joined HTML equals `renderMarkdown`.
 */
export function createBlockRenderer(): (text: string, env?: any) => RenderedBlock[] {
    let cache = new Map<string, RenderedBlock>();
    let itemCache = new Map<string, { html: string; standalone: boolean }>();
    let cacheContext = '';
    const renderOpenFence = createOpenFenceRenderer();

    return (text, env = {}) => {
        const src = text.replace(/\r\n?|\n/g, '\n').replace(/\0/g, '\uFFFD');
        const blockEnv: any = {};
        const tokens: Token[] = [];
        md.block.parse(src, md, blockEnv, tokens);
        const references = blockEnv.references;

        // Link definitions may come after their use, so they affect every block
        const context = `${languagesVersion}|${references ? JSON.stringify(references) : ''}`;
        if (context !== cacheContext) {
            cache = new Map();
            itemCache = new Map();
            cacheContext = context;
        }

        const lines = src.split('\n');
        const ranges: Array<{ from: number; tokens: Token[]; hasRawHtml: boolean; hasFence: boolean }> = [];
        for (const token of tokens) {
            if (token.level === 0 && token.nesting !== -1) {
                if (!token.map) return [{ html: md.render(text, { ...env }), standalone: true }];
                ranges.push({ from: token.map[0], tokens: [], hasRawHtml: false, hasFence: false });
            }
            const current = ranges[ranges.length - 1];
            if (!current) continue;
            current.tokens.push(token);
            if (token.type === 'fence') current.hasFence = true;
            if (token.type === 'html_block' || (token.type === 'inline' && token.content.includes('<'))) current.hasRawHtml = true;
        }

        let openFenceAt = -1;
        if (env.isCodeBlockOpen) ranges.forEach((r, i) => { if (r.hasFence) openFenceAt = i; });

        const nextCache = new Map<string, RenderedBlock>();
        const nextItemCache = new Map<string, { html: string; standalone: boolean }>();

        const renderItem = (item: Token[], isCodeBlockOpen: boolean) => {
            const key = signature(item);
            const known = isCodeBlockOpen ? undefined : nextItemCache.get(key) ?? itemCache.get(key);
            const result = known ?? {
                standalone: !item.some(t => t.content.includes('<')) || !hasUnbalancedHtml(item.map(t => t.content).join('\n')),
                html: renderTokens(item, { references, isCodeBlockOpen })
            };
            if (!isCodeBlockOpen) nextItemCache.set(key, result);
            return result;
        };

        const renderPieces = (block: Token[], isCodeBlockOpen: boolean): BlockPieces | null => {
            const items = findItems(block);
            if (!items) return null;
            // As in the whole block, only the last fence shows that it is being written
            const openItem = isCodeBlockOpen
                ? items.reduce((last, [from, to], i) => block.slice(from, to).some(t => t.type === 'fence') ? i : last, -1)
                : -1;
            const rendered = items.map(([from, to], i) => renderItem(block.slice(from, to), i === openItem));
            if (rendered.some(item => !item.standalone)) return null;
            return {
                before: renderItem(block.slice(0, items[0][0]), false).html,
                items: rendered.map(item => item.html),
                after: renderItem(block.slice(items[items.length - 1][1]), false).html
            };
        };

        const blocks = ranges.map((range, i): RenderedBlock => {
            // Up to the next block, not just to the end of this one: whether a line break
            // follows is visible in the output of raw HTML and unfinished fences
            const next = ranges[i + 1]?.from;
            const source = lines.slice(range.from, next).join('\n') + (next === undefined ? '' : '\n');
            const isOpen = i === openFenceAt;
            if (isOpen && range.tokens[0].type === 'fence') {
                return {
                    get html() { return md.render(source, { references, isCodeBlockOpen: true }); },
                    pieces: renderOpenFence(range.tokens[0]) ?? undefined,
                    standalone: true
                };
            }

            const known = isOpen ? undefined : nextCache.get(source) ?? cache.get(source);
            if (known) {
                nextCache.set(source, known);
                return known;
            }
            const standalone = !range.hasRawHtml || !hasUnbalancedHtml(source);
            const pieces = standalone ? renderPieces(range.tokens, isOpen) : null;
            const block: RenderedBlock = pieces
                ? { get html() { return pieces.before + pieces.items.join('') + pieces.after; }, pieces, standalone }
                : { html: md.render(source, { references, isCodeBlockOpen: isOpen }), standalone };
            if (!isOpen) nextCache.set(source, block);
            return block;
        });
        cache = nextCache;
        itemCache = nextItemCache;
        return blocks;
    };
}
