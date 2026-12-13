// src/utils/attachmentUtils.ts
//
// Centralized metadata, classification, and helper utilities for message attachments.
// Ensures consistent detection of file kinds, prevents binary/base64 data from ever
// being rendered as raw character strings, and provides unified download & format helpers.
import type { Attachment, AttachmentType } from '../types/chat';

/** Decode a base64 string into a Blob, chunking to avoid large intermediate arrays. */
export function base64ToBlob(base64: string, mimeType: string): Blob {
    const byteCharacters = atob(base64);
    const byteArrays = [];
    for (let offset = 0; offset < byteCharacters.length; offset += 512) {
        const slice = byteCharacters.slice(offset, offset + 512);
        const byteNumbers = new Array(slice.length);
        for (let i = 0; i < slice.length; i++) {
            byteNumbers[i] = slice.charCodeAt(i);
        }
        const byteArray = new Uint8Array(byteNumbers);
        byteArrays.push(byteArray);
    }
    return new Blob(byteArrays, { type: mimeType });
}

/** Downscale an image to fit within 1920×1080 and re-encode as JPEG (quality 0.85),
 *  flattening transparency onto white. Returns the original base64 unchanged if it's
 *  already small enough or if decoding fails. Resolves to bare base64 (no data-URL prefix). */
export function compressImageBase64(base64: string, mimeType: string): Promise<string> {
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
            let { width, height } = img;
            const MAX_WIDTH = 1920;
            const MAX_HEIGHT = 1080;
            if (width > MAX_WIDTH || height > MAX_HEIGHT) {
                const ratio = Math.min(MAX_WIDTH / width, MAX_HEIGHT / height);
                width = Math.round(width * ratio);
                height = Math.round(height * ratio);
            } else {
                resolve(base64);
                return;
            }
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (ctx) {
                ctx.fillStyle = '#FFFFFF';
                ctx.fillRect(0, 0, width, height);
                ctx.drawImage(img, 0, 0, width, height);
                const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
                resolve(dataUrl.split(',')[1]);
            } else {
                resolve(base64);
            }
        };
        img.onerror = () => resolve(base64);
        img.src = `data:${mimeType};base64,${base64}`;
    });
}

export interface AttachmentMeta {
    label: string;
    iconName: string;
    emoji: string;
    bytes: number;
    formattedSize: string;
    isImage: boolean;
    isPdf: boolean;
    isWord: boolean;
    isSpreadsheet: boolean;
    isPresentation: boolean;
    isArchive: boolean;
    isAudio: boolean;
    isVideo: boolean;
    isBinary: boolean;
    isText: boolean;
}

/** Formats byte length into human-readable B / KB / MB / GB */
export function formatBytes(bytes: number): string {
    if (bytes <= 0 || isNaN(bytes)) return '0 B';
    if (bytes < 1024) return `${bytes.toFixed(0)} B`;
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

/**
 * Checks whether an attachment's `content` is binary/base64 data rather than plain text.
 * Prevents dumping raw base64 or corrupted binary bytes into text viewers, pre blocks, or PDF export.
 */
export function isBinaryAttachment(att: Partial<Attachment>): boolean {
    if (!att) return false;
    if (att.type === 'image' || att.type === 'pdf' || att.type === 'sandbox-link') return true;

    const name = (att.name || '').toLowerCase();
    const mime = (att.mimeType || '').toLowerCase();

    if (mime.startsWith('image/') || mime.startsWith('video/') || mime.startsWith('audio/')) return true;
    if (mime === 'application/pdf' || mime === 'application/zip' || mime === 'application/x-rar-compressed') return true;
    if (mime === 'application/msword' || mime === 'application/octet-stream') return true;

    // Binary file extension check
    if (/\.(pdf|zip|rar|7z|tar|gz|bz2|xz|tgz|7zip|iso|dmg|apk|exe|dll|bin|msi|deb|rpm|wasm|dat|sqlite|db|so|dylib)$/i.test(name)) return true;
    if (/\.(mp4|avi|mov|mkv|webm|wmv|flv|3gp|mp3|wav|ogg|m4a|aac|flac|wma|opus)$/i.test(name)) return true;
    if (/\.(doc|dot|ppt|pps|pot)$/i.test(name)) return true;

    // Content heuristic: check for base64 signature or null characters
    if (att.content && typeof att.content === 'string') {
        if (att.content.includes('\0')) return true;
        // Long string without spaces/newlines matching base64 pattern (typical base64 payload >= 200 chars)
        if (att.content.length > 200 && !/\s/.test(att.content) && /^[A-Za-z0-9+/=]+$/.test(att.content.slice(0, 500))) {
            return true;
        }
    }

    return false;
}

/** Compute the real byte length of an attachment */
export function getAttachmentByteSize(att: Partial<Attachment>): number {
    if (att.sizeBytes && att.sizeBytes > 0) return att.sizeBytes;
    if (!att.content) return 0;
    const len = att.content.length;
    if (isBinaryAttachment(att)) {
        return Math.round(len * 0.75);
    }
    return len;
}

/** Comprehensive metadata analysis for an attachment */
export function getAttachmentMeta(att: Partial<Attachment>): AttachmentMeta {
    const name = (att.name || '').toLowerCase();
    const mime = (att.mimeType || '').toLowerCase();
    const type: AttachmentType = att.type || 'text-file';

    const isQuote = type === 'quote';
    const isLink = type === 'link';
    const isImage = type === 'image' || mime.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|bmp|svg|ico|tiff)$/i.test(name);
    const isPdf = type === 'pdf' || mime === 'application/pdf' || name.endsWith('.pdf');
    const isAudio = mime.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|aac|flac|wma|opus)$/i.test(name) || mime.includes('pcm') || mime.includes('l16');
    const isVideo = mime.startsWith('video/') || /\.(mp4|avi|mov|mkv|webm|wmv|flv|3gp)$/i.test(name);
    const isArchive = mime === 'application/zip' || mime === 'application/x-rar-compressed' || /\.(zip|rar|7z|tar|gz|bz2|xz|tgz|7zip|iso|dmg)$/i.test(name);
    const isSpreadsheet = mime.includes('spreadsheet') || mime === 'text/csv' || /\.(xlsx|xlsm|xlsb|xls|ods|csv|tsv)$/i.test(name);
    const isWord = mime.includes('word') || mime === 'application/msword' || /\.(docx|doc|dot|dotx|rtf)$/i.test(name);
    const isPresentation = mime.includes('presentation') || mime.includes('powerpoint') || /\.(pptx|ppt|pps|pot|odp)$/i.test(name);
    const isEbook = /\.(epub|mobi|azw|azw3|fb2)$/i.test(name);
    const isCode = /\.(js|ts|vue|jsx|tsx|py|json|html|css|scss|cpp|c|h|hpp|cs|java|go|rs|php|rb|sh|bash|sql|yaml|yml|xml|toml)$/i.test(name);

    const isBinary = isBinaryAttachment(att) || isImage || isPdf || isAudio || isVideo || isArchive || (isWord && name.endsWith('.doc'));
    const isText = !isBinary && (type === 'text-file' || isQuote || isCode || isEbook || (!isSpreadsheet && !isPresentation));

    let label = 'Text File';
    let iconName = 'FileText';
    let emoji = '📄';

    if (isQuote) {
        label = 'Quoted Text';
        iconName = 'Quote';
        emoji = '💬';
    } else if (isLink) {
        label = 'Cloud Link';
        iconName = 'Link';
        emoji = '🔗';
    } else if (isImage) {
        label = 'Image';
        iconName = 'Image';
        emoji = '🖼️';
    } else if (isPdf) {
        label = 'PDF Document';
        iconName = 'FileBox';
        emoji = '📑';
    } else if (isArchive) {
        label = 'Archive';
        iconName = 'FileArchive';
        emoji = '📦';
    } else if (isWord) {
        label = 'Word Document';
        iconName = 'FileCheck';
        emoji = '📝';
    } else if (isSpreadsheet) {
        label = name.endsWith('.csv') ? 'CSV Table' : 'Spreadsheet';
        iconName = 'FileSpreadsheet';
        emoji = '📊';
    } else if (isPresentation) {
        label = 'Presentation';
        iconName = 'Presentation';
        emoji = '📽️';
    } else if (isEbook) {
        label = 'E-Book';
        iconName = 'BookOpen';
        emoji = '📚';
    } else if (isVideo) {
        label = 'Video File';
        iconName = 'FileVideo';
        emoji = '🎬';
    } else if (isAudio) {
        label = 'Audio File';
        iconName = 'FileAudio';
        emoji = '🎵';
    } else if (isCode) {
        label = 'Source Code';
        iconName = 'FileCode';
        emoji = '💻';
    } else if (isBinary) {
        label = 'Binary File';
        iconName = 'FileBox';
        emoji = '💾';
    }

    const bytes = getAttachmentByteSize(att);
    const formattedSize = isQuote
        ? `${att.content?.length || 0} chars`
        : (bytes > 0 ? formatBytes(bytes) : (att.url ? 'Remote' : '0 B'));

    return {
        label,
        iconName,
        emoji,
        bytes,
        formattedSize,
        isImage,
        isPdf,
        isWord,
        isSpreadsheet,
        isPresentation,
        isArchive,
        isAudio,
        isVideo,
        isBinary,
        isText
    };
}

/**
 * Safely downloads an attachment to user's disk with proper filename and MIME handling.
 * Decodes base64 content to binary Blobs so archives, PDFs, audio, video, etc. remain intact.
 */
export function downloadAttachment(att: Partial<Attachment>): void {
    if (!att) return;

    // Remote link file with no local content: direct navigation/open
    if (att.url && !att.content) {
        const a = document.createElement('a');
        a.href = att.url;
        a.download = att.name || 'download';
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        return;
    }

    if (!att.content) return;

    let blob: Blob;
    const mime = att.mimeType || 'application/octet-stream';

    if (isBinaryAttachment(att)) {
        try {
            const base64Clean = att.content.includes(',') ? att.content.split(',')[1] : att.content;
            blob = base64ToBlob(base64Clean, mime);
        } catch (e) {
            console.warn('Failed to decode base64, falling back to text Blob:', e);
            blob = new Blob([att.content], { type: mime });
        }
    } else {
        blob = new Blob([att.content], { type: mime.startsWith('text/') ? mime : 'text/plain;charset=utf-8' });
    }

    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = att.name || 'file';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);
}
