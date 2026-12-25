// src/utils/markdownLoader.ts
//
// On-demand access to the Markdown renderer. Stored messages already carry their HTML, so
// the parser, highlighter and KaTeX are needed only once something new has to be rendered;
// they are downloaded in the background after the first screen (see preload.ts).
type MarkdownModule = typeof import('./markdown');

let loaded: MarkdownModule | null = null;
let loading: Promise<MarkdownModule> | null = null;

export function loadMarkdown(): Promise<MarkdownModule> {
    return loading ??= import('./markdown').then(
        m => (loaded = m),
        err => {
            loading = null; // allow another attempt
            throw err;
        }
    );
}

/** The renderer if it is already here, else null. */
export const getMarkdown = (): MarkdownModule | null => loaded;

const escapeHtml = (text: string) =>
    text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Render now with whatever is available: without the renderer (it failed to download)
 *  the text is kept readable as plain paragraphs. */
export function renderMarkdownNow(text: string, env: any = {}): string {
    if (loaded) return loaded.renderMarkdown(text, env);
    return text.split(/\n{2,}/).map(p => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`).join('\n');
}

/** Whether a Markdown code fence is still open at the end of `text`. */
export function isCodeFenceOpen(text: string): boolean {
    const fences = text.match(/^[ \t]*`{3,}/gm);
    return fences ? fences.length % 2 !== 0 : false;
}
