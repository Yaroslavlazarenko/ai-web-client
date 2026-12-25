/**
 * Strip Markdown formatting to plain text while preserving LaTeX math intact.
 *
 * Three steps: (1) protect `$$…$$` / `$…$` math by swapping it for underscore-free
 * placeholders that the stripping regexes can't touch, (2) remove Markdown syntax
 * (headings, emphasis, links, images, code fences/spans, blockquotes, list markers,
 * rules), (3) restore the original math. Used for plain-text export and search.
 */
export function stripMarkdown(text: string): string {
    if (!text) return '';

    const placeholders: string[] = [];

    // 1. PROTECTION STEP (shield formulas)
    // Use a solid placeholder word free of _, *, ` and other special characters
    const protectedText = text.replace(/(\$\$[\s\S]*?\$\$)|(\$[^$\n]+\$)/g, (match) => {
        const id = placeholders.length;
        placeholders.push(match);
        return `@@@MATHSECRET${id}@@@`;
    });

    // 2. STRIPPING STEP (remove Markdown)
    let clean = protectedText
        // Remove headings (# H1, ## H2...)
        .replace(/^#+\s+/gm, '')
        // Remove bold (**txt** or __txt__) -> txt
        .replace(/(\*\*|__)(.*?)\1/g, '$2')
        // Remove italics (*txt* or _txt_) -> txt
        .replace(/(\*|_)(.*?)\1/g, '$2')
        // Remove strikethrough (~~txt~~) -> txt
        .replace(/~~(.*?)~~/g, '$1')
        // Remove links [txt](url) -> txt
        .replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1')
        // Remove images ![alt](url) -> alt
        .replace(/!\[([^\]]*)\]\([^\)]+\)/g, '$1')
        // Remove code fences ``` ... ``` -> contents
        .replace(/```[\s\S]*?\n([\s\S]*?)\n```/g, '$1')
        // Remove inline code `txt` -> txt
        .replace(/`([^`]+)`/g, '$1')
        // Remove blockquotes (> txt)
        .replace(/^>\s+/gm, '')
        // Remove list markers (-, *, 1.)
        .replace(/^[\s\t]*[-*+]\s+/gm, '')
        .replace(/^[\s\t]*\d+\.\s+/gm, '')
        // Remove horizontal rules (---, ***)
        .replace(/^[\s\t]*([*-])\1{2,}\s*$/gm, '');

    // 3. RESTORATION STEP (restore formulas)
    // Match our clean underscore-free placeholders
    return clean.replace(/@@@MATHSECRET(\d+)@@@/g, (_, id) => {
        return placeholders[Number(id)] || '';
    }).trim();
}

/**
 * UTF-8 safe base64 encoding (supports Cyrillic, emoji, and non-Latin1 characters)
 */
export function safeBtoa(str: string): string {
    return btoa(encodeURIComponent(str).replace(/%([0-9A-F]{2})/g, (_, p1) => {
        return String.fromCharCode(parseInt(p1, 16));
    }));
}

/**
 * UTF-8 safe base64 decoding
 */
export function safeAtob(b64: string): string {
    try {
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
            bytes[i] = bin.charCodeAt(i);
        }
        return new TextDecoder().decode(bytes);
    } catch {
        return atob(b64);
    }
}

/** Text of a file that may come from an older program: UTF-8, UTF-16 with a byte order mark,
 *  or a Windows code page (Cyrillic if letters outside ASCII come in rows, else Western). */
export function decodeText(bytes: ArrayBuffer): string {
    const [first, second] = new Uint8Array(bytes);
    if (first === 0xFF && second === 0xFE) return new TextDecoder('utf-16le').decode(bytes);
    if (first === 0xFE && second === 0xFF) return new TextDecoder('utf-16be').decode(bytes);
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
        const western = new TextDecoder('windows-1252').decode(bytes);
        return /[\xC0-\xFF]{3}/.test(western) ? new TextDecoder('windows-1251').decode(bytes) : western;
    }
}
