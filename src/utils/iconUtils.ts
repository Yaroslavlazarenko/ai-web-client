// src/utils/iconUtils.ts
//
// Helpers for processing and validating custom MCP server icons.
// Icons are rendered at 20–38px, so raster images (and non-trivial SVGs) are
// downscaled to <= 48px WebP to keep localStorage and chat backups tiny (~1 KB).

import { decodeImage } from './decodeImage';

const MAX_ICON_PX = 48;
const MAX_INLINE_SVG_BYTES = 4 * 1024;
const WEBP_QUALITY = 0.72;
const WEBP_COMPACT_QUALITY = 0.52;
const TARGET_DATA_URL_LEN = 2400;
const MAX_CACHED_DATA_ICON_LEN = 8192;

export interface McpIconEntry {
    src: string;
    mimeType?: string;
    sizes?: string[];
    theme?: 'light' | 'dark';
}

export function isValidIconSource(value?: string): boolean {
    if (!value || typeof value !== 'string') return false;
    const trimmed = value.trim();
    if (!trimmed) return false;
    if (trimmed.startsWith('data:image/')) {
        const commaIdx = trimmed.indexOf(',');
        return commaIdx > 'data:image/'.length && commaIdx < trimmed.length - 1;
    }
    if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
        try {
            const parsed = new URL(trimmed);
            return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && Boolean(parsed.host);
        } catch {
            return false;
        }
    }
    return false;
}

function scoreIconEntry(icon: McpIconEntry): number {
    const mime = (icon.mimeType || '').toLowerCase();
    const sizes = icon.sizes || [];
    if (mime === 'image/svg+xml' || sizes.includes('any') || icon.src.toLowerCase().includes('.svg')) {
        return 1000;
    }
    let bestPx = 0;
    for (const s of sizes) {
        const match = /^(\d+)x(\d+)$/i.exec(s.trim());
        if (match) {
            const px = Math.max(Number(match[1]), Number(match[2]));
            if (px >= 24 && px <= 64) {
                bestPx = Math.max(bestPx, 500 - Math.abs(48 - px));
            } else if (px > 64) {
                bestPx = Math.max(bestPx, 300 - Math.min(200, px - 64));
            } else {
                bestPx = Math.max(bestPx, 100 + px);
            }
        }
    }
    return bestPx || 200;
}

/**
 * Select the best MCP icon URL for the current theme from a SEP-973 `icons` list.
 * Preference: matching `theme` > theme-neutral > any valid icon, breaking ties by size/SVG.
 */
export function pickMcpIcon(icons: McpIconEntry[] | undefined, isDark: boolean): string | undefined {
    if (!Array.isArray(icons) || icons.length === 0) return undefined;
    const valid = icons.filter(icon => icon && isValidIconSource(icon.src));
    if (valid.length === 0) return undefined;

    const targetTheme = isDark ? 'dark' : 'light';
    const themed = valid.filter(icon => icon.theme === targetTheme);
    const neutral = valid.filter(icon => !icon.theme);
    const candidates = themed.length > 0 ? themed : (neutral.length > 0 ? neutral : valid);

    let best = candidates[0];
    let bestScore = scoreIconEntry(best);
    for (let i = 1; i < candidates.length; i++) {
        const score = scoreIconEntry(candidates[i]);
        if (score > bestScore) {
            best = candidates[i];
            bestScore = score;
        }
    }
    return best.src.trim();
}

/**
 * Sanitize and normalize an MCP `icons` array, optionally dropping oversized `data:` URLs
 * before persisting to `localStorage`.
 */
export function sanitizeMcpIcons(raw: unknown, maxDataUrlLen?: number): McpIconEntry[] {
    if (!Array.isArray(raw)) return [];
    const result: McpIconEntry[] = [];
    for (const item of raw) {
        if (!item || typeof item !== 'object') continue;
        const src = typeof (item as any).src === 'string' ? (item as any).src.trim() : '';
        if (!isValidIconSource(src)) continue;
        if (maxDataUrlLen !== undefined && src.startsWith('data:') && src.length > maxDataUrlLen) {
            continue;
        }
        const entry: McpIconEntry = { src };
        if (typeof (item as any).mimeType === 'string' && (item as any).mimeType.trim()) {
            entry.mimeType = (item as any).mimeType.trim();
        }
        if (Array.isArray((item as any).sizes)) {
            const cleanSizes = (item as any).sizes.filter((s: unknown): s is string => typeof s === 'string' && Boolean(s.trim()));
            if (cleanSizes.length > 0) entry.sizes = cleanSizes;
        }
        if ((item as any).theme === 'light' || (item as any).theme === 'dark') {
            entry.theme = (item as any).theme;
        }
        result.push(entry);
    }
    return result;
}

export function compactMcpIconsForStorage(raw: unknown): McpIconEntry[] {
    const clean = sanitizeMcpIcons(raw, MAX_CACHED_DATA_ICON_LEN);
    if (clean.length <= 3) return clean;
    // Keep at most one light, one dark, and one neutral icon to avoid localStorage bloat
    const kept: McpIconEntry[] = [];
    const seenThemes = new Set<string>();
    for (const entry of clean) {
        const key = entry.theme || 'default';
        if (!seenThemes.has(key)) {
            seenThemes.add(key);
            kept.push(entry);
        }
    }
    return kept;
}

/**
 * Resize an uploaded icon image file to a tiny data URL (<= 48px).
 * Preserves transparency (WebP or PNG) and keeps only minimal SVGs inline.
 */
export async function resizeIconFile(file: File): Promise<string> {
    if (file.type === 'image/svg+xml' && file.size <= MAX_INLINE_SVG_BYTES) {
        const text = await file.text();
        const encoded = btoa(unescape(encodeURIComponent(text)));
        return `data:image/svg+xml;base64,${encoded}`;
    }

    // Pre-downscale large raster files during decode so multi-megapixel images don't stall the UI
    let bitmap: ImageBitmap | null = null;
    if (file.size > 32 * 1024 && file.type !== 'image/svg+xml' && 'createImageBitmap' in window && !navigator.userAgent.includes('Firefox/')) {
        bitmap = await createImageBitmap(file, {
            imageOrientation: 'from-image',
            resizeWidth: MAX_ICON_PX * 2,
            resizeQuality: 'medium',
        }).catch(() => null);
    }

    const decoded = bitmap
        ? { image: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap!.close() }
        : await decodeImage(file);
    try {
        const srcW = decoded.width || MAX_ICON_PX;
        const srcH = decoded.height || MAX_ICON_PX;
        const scale = Math.min(1, MAX_ICON_PX / Math.max(srcW, srcH));
        const targetW = Math.max(1, Math.round(srcW * scale));
        const targetH = Math.max(1, Math.round(srcH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
            throw new Error('Failed to acquire 2D canvas context');
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(decoded.image, 0, 0, targetW, targetH);

        let webp = canvas.toDataURL('image/webp', WEBP_QUALITY);
        if (webp.startsWith('data:image/webp')) {
            if (webp.length > TARGET_DATA_URL_LEN) {
                webp = canvas.toDataURL('image/webp', WEBP_COMPACT_QUALITY);
            }
            return webp;
        }
        return canvas.toDataURL('image/png');
    } finally {
        decoded.close();
    }
}
