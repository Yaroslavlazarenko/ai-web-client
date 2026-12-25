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

export function isValidIconSource(value?: string): boolean {
    if (!value) return false;
    const trimmed = value.trim();
    return (
        trimmed.startsWith('data:image/') ||
        trimmed.startsWith('https://') ||
        trimmed.startsWith('http://')
    );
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
