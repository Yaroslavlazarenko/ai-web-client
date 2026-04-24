import { checkFilesExist, generateUploadUrl, uploadFileToGCS } from '../api/gcs';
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

    // 2. Проверить, существуют ли они на бекенде
    let missingUris: string[] = [];
    try {
        missingUris = await checkFilesExist(apiKey, baseUrl, Array.from(gcsUris));
    } catch (err) {
        console.warn("Failed to check GCS files existence, assuming they exist.", err);
        return true;
    }
    
    if (missingUris.length === 0) return true;

    console.log(`Found ${missingUris.length} missing GCS files, attempting recovery...`);

    // 3. Попытаться восстановить отсутствующие
    let someFailed = false;
    for (const missingNameOrUri of missingUris) {
        // Найдем нужный аттачмент в нашей карте
        let item: { msgId: string; att: Attachment } | undefined;
        
        for (const [uri, mapItem] of uriToAttachment.entries()) {
            if (uri === missingNameOrUri || uri.endsWith('/' + missingNameOrUri) || uri.endsWith(missingNameOrUri)) {
                item = mapItem;
                break;
            }
        }

        if (item) {
            const { att, msgId } = item;
            // У нас теперь всегда должен быть content, так как мы перестали его удалять
            if (att.content) {
                try {
                    console.log(`Recovering missing GCS file from local backup: ${att.name}`);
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
                    
                    const uniqueFilename = `${Date.now()}_recovered_${att.name}`;
                    const gcsData = await generateUploadUrl(apiKey, baseUrl, uniqueFilename, file.size, mimeType);
                    await uploadFileToGCS(file, gcsData.upload_url);

                    // Обновляем gcsUri на новый
                    att.gcsUri = gcsData.external_url;
                    
                    console.log(`Successfully re-uploaded missing file: ${att.gcsUri}`);

                    // Обновляем сообщение в локальной БД
                    const msg = messages.find(m => m.id === msgId);
                    if (msg) {
                        await db.putMessage(msg);
                    }
                } catch (err) {
                    console.error(`Failed to recover file ${att.name}:`, err);
                    someFailed = true;
                }
            } else {
                console.error(`Cannot recover ${att.name}: local content is missing.`);
                someFailed = true;
            }
        }
    }

    if (someFailed) {
        alert("Некоторые файлы были удалены сервером и их не удалось восстановить автоматически. Пожалуйста, загрузите их заново.");
        return false;
    }

    return true;
}
