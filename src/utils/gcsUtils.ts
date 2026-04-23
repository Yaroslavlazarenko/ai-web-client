import { checkFilesExist, generateUploadUrl, uploadFileToGCS, registerFile } from '../api/gcs';
import type { Message, Attachment } from '../types/chat';
import * as db from './db';

function base64ToBlob(base64: string, mimeType: string): Blob {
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

export async function ensureGcsFilesExist(
    messages: Message[],
    apiKey: string,
    baseUrl: string
): Promise<boolean> {
    const gcsUris = new Set<string>();
    const uriToAttachment = new Map<string, { msgId: string; att: Attachment }>();

    // 1. Собрать все gcsUri из истории
    for (const msg of messages) {
        if (msg.attachments) {
            for (const att of msg.attachments) {
                if (att.gcsUri) {
                    gcsUris.add(att.gcsUri);
                    uriToAttachment.set(att.gcsUri, { msgId: msg.id, att });
                }
            }
        }
    }

    if (gcsUris.size === 0) return true;

    // 2. Проверить, существуют ли они
    let missingUris: string[] = [];
    try {
        missingUris = await checkFilesExist(apiKey, baseUrl, Array.from(gcsUris));
    } catch (err) {
        console.warn("Failed to check GCS files existence, assuming they exist.", err);
        return true;
    }
    
    if (missingUris.length === 0) return true;

    // 3. Попытаться восстановить отсутствующие
    let someFailed = false;
    for (const missingNameOrUri of missingUris) {
        // Найдем нужный аттачмент, так как бекенд может вернуть только имя файла, а не полный URL
        let item: { msgId: string; att: Attachment } | undefined;
        
        for (const [uri, mapItem] of uriToAttachment.entries()) {
            if (uri === missingNameOrUri || uri.endsWith('/' + missingNameOrUri) || uri.endsWith(missingNameOrUri)) {
                item = mapItem;
                break;
            }
        }

        if (item) {
            const { att, msgId } = item;
            if (att.content) {
                try {
                    console.log(`Attempting to recover missing GCS file: ${att.name}`);
                    let blob: Blob;
                    let mimeType = att.mimeType || 'application/octet-stream';
                    const aType = att.type as string;
                    
                    if (aType === 'text-file') {
                        mimeType = 'text/plain';
                        blob = new Blob([att.content], { type: mimeType });
                    } else if (aType === 'image' || aType === 'pdf' || aType === 'link') {
                        blob = base64ToBlob(att.content, mimeType);
                    } else {
                        throw new Error(`Unsupported recovery type: ${att.type}`);
                    }
                    
                    const file = new File([blob], att.name, { type: mimeType });
                    
                    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
                    const maxSize = isPdf ? 50 * 1024 * 1024 : 100 * 1024 * 1024;
                    if (file.size > maxSize) {
                        throw new Error(`File size limit exceeded. Max size for ${isPdf ? 'PDFs is 50MB' : 'this file is 100MB'}.`);
                    }

                    const uniqueFilename = `${Date.now()}_recovered_${att.name}`;
                    const gcsData = await generateUploadUrl(apiKey, baseUrl, uniqueFilename, file.size, mimeType);
                    await uploadFileToGCS(file, gcsData.upload_url);

                    // Обновляем gcsUri
                    att.gcsUri = gcsData.external_url;
                    att.geminiUri = gcsData.external_url;
                    console.log(`Recovered GCS file to external URI: ${att.gcsUri}`);

                    // Обновляем сообщение в БД
                    const msg = messages.find(m => m.id === msgId);
                    if (msg) {
                        await db.putMessage(msg);
                    }
                } catch (err) {
                    console.error(`Failed to recover file ${att.name}:`, err);
                    someFailed = true;
                }
            } else {
                // Нет контента для восстановления
                someFailed = true;
            }
        }
    }

    if (someFailed) {
        alert("Некоторые файлы были удалены сервером для экономии места и их не удалось восстановить. Пожалуйста, загрузите их заново.");
        return false;
    }

    // 4. Убедимся, что для всех валидных файлов есть geminiUri
    for (const [uri, item] of uriToAttachment.entries()) {
        const isMissing = missingUris.some(missing => uri === missing || uri.endsWith('/' + missing) || uri.endsWith(missing));
        if (!isMissing && !item.att.geminiUri) {
            try {
                const geminiData = await registerFile(apiKey, baseUrl, uri);
                item.att.geminiUri = geminiData.gemini_uri;
                item.att.mimeType = geminiData.mime_type || item.att.mimeType;
                console.log(`Registered existing GCS file with Gemini: ${item.att.geminiUri}`);
                // Сохраним в БД, чтобы не регистрировать каждый раз
                const msg = messages.find(m => m.id === item.msgId);
                if (msg) {
                    await db.putMessage(msg);
                }
            } catch (err) {
                console.error(`Failed to register existing GCS file ${uri}:`, err);
                return false;
            }
        }
    }

    return true;
}
