// src/utils/imageThumbnail.ts
//
// Small previews of image attachments. Attachments are kept as base64 of up to several
// megabytes; putting that into an <img> for a 32px icon makes the browser copy and decode
// the full picture on the main thread. Here it is decoded in the background, scaled down
// once, and the result is remembered.
import type { Attachment } from '../types/chat';
import { base64ToBlob } from './attachmentUtils';
import { decodeImage } from './decodeImage';

const SIZE = 96; // CSS size of a preview is 32px; enough for 3x screens
const CACHE_LIMIT = 500;
const cache = new Map<string, Promise<string>>();

async function render(source: string, mimeType: string): Promise<string> {
    const dataUrl = source.startsWith('data:') ? source : `data:${mimeType};base64,${source}`;
    try {
        const blob = source.startsWith('data:') ? await (await fetch(source)).blob() : base64ToBlob(source, mimeType);
        const full = await decodeImage(blob);
        const scale = Math.min(1, SIZE / Math.min(full.width, full.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(full.width * scale));
        canvas.height = Math.max(1, Math.round(full.height * scale));
        const ctx = canvas.getContext('2d')!;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(full.image, 0, 0, canvas.width, canvas.height);
        full.close();
        return canvas.toDataURL('image/webp', 0.8); // browsers without WebP encoding return PNG
    } catch {
        return dataUrl; // formats that cannot be drawn this way (SVG): let <img> handle it
    }
}

export function getThumbnail(file: Attachment): Promise<string> {
    const source = file.content || file.originalContent || '';
    if (!source) return Promise.resolve('');
    const key = `${file.id}:${source.length}:${source.slice(-32)}`;
    let thumbnail = cache.get(key);
    if (!thumbnail) {
        thumbnail = render(source, file.mimeType || 'image/jpeg');
        cache.set(key, thumbnail);
        if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
    }
    return thumbnail;
}
