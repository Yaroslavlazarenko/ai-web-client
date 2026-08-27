// src/utils/gcsUtils.ts
//
// GCS attachment recovery and image compression. Bucket files can go missing
// (lifecycle expiry, bucket toggled off when the message was created, etc.), so
// before a generation the chat generator calls `ensureGcsFilesExist` to verify and
// re-upload any non-text attachment from its locally-cached base64/text content.
import { checkFilesExist, generateUploadUrl, uploadFileToGCS } from '../api/gcs';
import type { Message, Attachment } from '../types/chat';
import * as db from './db';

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

/**
 * Make sure every non-text attachment referenced by `messages` is present in the
 * bucket, re-uploading from local content where needed, and persist any new
 * `gcsUri`s back to IndexedDB.
 *
 * Steps: (1) collect image/pdf/link attachments — those with a `gcsUri` are checked,
 * those without are queued for immediate upload; (2) ask the backend which checked
 * URIs are missing; (3) re-upload the missing/queued items (recovered files get a
 * `${Date.now()}_recovered_` prefix); (4) save mutated messages.
 *
 * @returns `false` (and alerts the user) if any upload failed, otherwise `true`.
 */
export async function ensureGcsFilesExist(
    messages: Message[],
    apiKey: string,
    baseUrl: string
): Promise<boolean> {
    let someFailed = false;
    let dbModified = false;
    const gcsUrisToCheck = new Set<string>();
    const uriToAttachment = new Map<string, { msgId: string; att: Attachment }>();
    const missingUrisToRecover = new Set<string>();
    const itemsToUpload: { msgId: string; att: Attachment }[] = [];

    // 1. Collect all attachments that should live in the bucket (non-text)
    for (const msg of messages) {
        if (msg.attachments) {
            for (const att of msg.attachments) {
                // Text files and quotes are sent inline; everything else goes to the bucket
                if (att.type !== 'quote' && (att.type !== 'text-file' || att.gcsUri)) {
                    if (att.gcsUri) {
                        gcsUrisToCheck.add(att.gcsUri);
                        uriToAttachment.set(att.gcsUri, { msgId: msg.id, att });
                    } else if (att.content) {
                        // If there's no gcsUri at all (e.g. the bucket was off when this was created),
                        // queue it for immediate upload
                        itemsToUpload.push({ msgId: msg.id, att });
                    }
                }
            }
        }
    }

    // 2. Check which of the files that have a gcsUri actually exist on the server
    if (gcsUrisToCheck.size > 0) {
        try {
            const missingUris = await checkFilesExist(apiKey, baseUrl, Array.from(gcsUrisToCheck));
            for (const missingNameOrUri of missingUris) {
                for (const [uri, mapItem] of uriToAttachment.entries()) {
                    if (uri === missingNameOrUri || uri.endsWith('/' + missingNameOrUri) || uri.endsWith(missingNameOrUri)) {
                        if (mapItem.att.content) {
                            itemsToUpload.push(mapItem);
                        } else {
                            console.error(`Cannot recover ${mapItem.att.name}: local content is missing.`);
                            someFailed = true;
                        }
                        break;
                    }
                }
            }
        } catch (err) {
            console.warn("Failed to check GCS files existence, assuming they exist.", err);
        }
    }

    // 3. Upload all missing files (those without a gcsUri and those deleted server-side)
    if (itemsToUpload.length > 0) {
        console.log(`Uploading ${itemsToUpload.length} missing files to GCS...`);
        for (const item of itemsToUpload) {
            const { att, msgId } = item;
            try {
                let blob: Blob;
                let mimeType = att.mimeType || 'application/octet-stream';
                
                if (att.type === 'text-file') {
                    mimeType = 'text/plain';
                    blob = new Blob([att.content], { type: mimeType });
                } else if (att.originalContent || att.content) {
                    blob = base64ToBlob(att.originalContent || att.content, mimeType);
                } else {
                    throw new Error(`Unsupported recovery type: ${att.type}`);
                }
                
                const file = new File([blob], att.name, { type: mimeType });
                const uniqueFilename = `${Date.now()}_recovered_${att.name}`;
                const gcsData = await generateUploadUrl(apiKey, baseUrl, uniqueFilename, file.size, mimeType);
                
                await uploadFileToGCS(file, gcsData.upload_url);
                att.gcsUri = gcsData.external_url;
                console.log(`Successfully uploaded file: ${att.gcsUri}`);
                
                dbModified = true;
            } catch (err) {
                console.error(`Failed to upload file ${att.name}:`, err);
                someFailed = true;
            }
        }
    }

    // 4. If any gcsUri was updated, persist the changes to the local DB
    if (dbModified) {
        const updatedMsgIds = new Set(itemsToUpload.map(i => i.msgId));
        for (const msg of messages) {
            if (updatedMsgIds.has(msg.id)) {
                // Save the original message object from the array,
                // since the att inside it has already been mutated (got its gcsUri)
                await db.putMessage(JSON.parse(JSON.stringify(msg)));
            }
        }
    }

    if (someFailed) {
        alert("Some files could not be uploaded to the bucket. Make sure the bucket is accessible.");
        return false;
    }

    return true;
}
