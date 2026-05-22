import { checkFilesExist, generateUploadUrl, uploadFileToGCS } from '../api/gcs';
import type { Message, Attachment } from '../types/chat';
import * as db from './db';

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

    // 1. Собрать все вложения, которые должны быть в бакете (не-текстовые)
    for (const msg of messages) {
        if (msg.attachments) {
            for (const att of msg.attachments) {
                // Текстовые файлы и цитаты отправляем текстом, остальное - в бакет
                if (['image', 'pdf', 'link'].includes(att.type)) {
                    if (att.gcsUri) {
                        gcsUrisToCheck.add(att.gcsUri);
                        uriToAttachment.set(att.gcsUri, { msgId: msg.id, att });
                    } else if (att.content) {
                        // Если gcsUri нет вообще (например, бакет был выключен при создании), 
                        // ставим в очередь на немедленную загрузку
                        itemsToUpload.push({ msgId: msg.id, att });
                    }
                }
            }
        }
    }

    // 2. Проверить, существуют ли на сервере те файлы, у которых есть gcsUri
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

    // 3. Загрузить все недостающие файлы (те, что без gcsUri, и те, что удалены сервером)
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
                } else if (['image', 'pdf', 'link'].includes(att.type)) {
                    blob = base64ToBlob(att.content, mimeType);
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

    // 4. Если мы обновили gcsUri, сохраняем изменения в локальной БД
    if (dbModified) {
        const updatedMsgIds = new Set(itemsToUpload.map(i => i.msgId));
        for (const msg of messages) {
            if (updatedMsgIds.has(msg.id)) {
                // При сохранении используем оригинальный объект сообщения из массива,
                // так как att внутри него уже мутирован (получил gcsUri)
                await db.putMessage(JSON.parse(JSON.stringify(msg)));
            }
        }
    }

    if (someFailed) {
        alert("Некоторые файлы не удалось загрузить в бакет. Убедитесь, что бакет доступен.");
        return false;
    }

    return true;
}
