// src/utils/drive.ts

const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';
const BATCH_API = 'https://www.googleapis.com/batch/drive/v3';

export async function getUserEmail(token: string): Promise<string | null> {
    try {
        const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) return null;
        const data = await res.json();
        return data.email || null;
    } catch (e) {
        console.error("Failed to fetch user info", e);
        return null;
    }
}

export async function listDriveFiles(token: string, folderId: string) {
    const query = encodeURIComponent(`'${folderId}' in parents and trashed=false and mimeType='application/json'`);
    const res = await fetch(`${DRIVE_API}?q=${query}&fields=files(id, name, modifiedTime)`, {
        headers: { 'Authorization': `Bearer ${token}` }
    });

    if (!res.ok) {
        if (res.status === 401) throw new Error('401_UNAUTHORIZED');
        throw new Error('Failed to list files from Drive');
    }

    const data = await res.json();
    return data.files || [];
}

export async function getOrCreateAppFolder(token: string): Promise<string> {
    const folderName = 'Gemini AI Chats';

    const searchRes = await fetch(`${DRIVE_API}?q=name='${folderName}' and mimeType='application/vnd.google-apps.folder' and trashed=false&spaces=drive`, {
        headers: { 'Authorization': `Bearer ${token}` }
    });
    const searchData = await searchRes.json();

    if (searchData.files && searchData.files.length > 0) {
        return searchData.files[0].id;
    }

    const createRes = await fetch(DRIVE_API, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            name: folderName,
            mimeType: 'application/vnd.google-apps.folder'
        })
    });
    const createData = await createRes.json();
    return createData.id;
}

export async function saveChatToDrive(token: string, folderId: string, fileId: string | undefined, title: string, chatData: any): Promise<string> {
    const metadata = fileId
        ? { name: `${title}.json` }
        : { name: `${title}.json`, parents: [folderId] };

    const url = fileId ? `${UPLOAD_API}/${fileId}?uploadType=multipart` : `${UPLOAD_API}?uploadType=multipart`;
    const method = fileId ? 'PATCH' : 'POST';

    const boundary = '-------gemini_chat_boundary_314159265358979323846';
    const delimiter = `\r\n--${boundary}\r\n`;
    const closeDelimiter = `\r\n--${boundary}--`;

    const bodyData =
        delimiter +
        'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
        JSON.stringify(metadata) +
        delimiter +
        'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
        JSON.stringify(chatData) +
        closeDelimiter;

    const res = await fetch(url, {
        method,
        headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': `multipart/related; boundary=${boundary}`
        },
        body: bodyData
    });

    if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        console.error(`Google API Upload Error (Status: ${res.status}):`, errData);

        if (res.status === 401) throw new Error('401_UNAUTHORIZED');

        const isRateLimit = res.status === 429 || (res.status === 403 && errData.error?.errors?.[0]?.reason?.toLowerCase().includes('rate'));

        if (!isRateLimit && [400, 403, 404].includes(res.status)) {
            throw new Error('FILE_INACCESSIBLE');
        }

        throw new Error('Failed to save to Google Drive');
    }

    const data = await res.json();
    return data.id;
}

/**
 * ИДЕАЛЬНАЯ ВЕРСИЯ Batch-запроса с жесткой привязкой по ID
 */
export async function downloadChatsBatch(token: string, fileIds: string[]): Promise<{fileId: string, chatData: any}[]> {
    if (fileIds.length === 0) return [];

    const results: {fileId: string, chatData: any}[] = [];
    const CHUNK_SIZE = 100;

    for (let i = 0; i < fileIds.length; i += CHUNK_SIZE) {
        const chunk = fileIds.slice(i, i + CHUNK_SIZE);
        const boundary = 'batch_gemini_' + Date.now();

        let body = '';
        for (const id of chunk) {
            body += `--${boundary}\r\n`;
            body += `Content-Type: application/http\r\n`;
            body += `Content-ID: req-${id}\r\n\r\n`;
            body += `GET /drive/v3/files/${id}?alt=media HTTP/1.1\r\n`;
            body += `Authorization: Bearer ${token}\r\n\r\n`;
        }
        body += `--${boundary}--`;

        const res = await fetch(BATCH_API, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': `multipart/mixed; boundary=${boundary}`
            },
            body
        });

        if (!res.ok) continue;

        const text = await res.text();
        const contentType = res.headers.get('content-type') || '';
        const match = contentType.match(/boundary=([^\s;]+)/);
        if (!match) continue;

        const resBoundary = match[1].replace(/["']/g, '');
        const parts = text.split(`--${resBoundary}`);

        for (const part of parts) {
            if (part.includes('HTTP/1.1 200') || part.includes('HTTP/2 200') || part.includes('HTTP/2.0 200')) {

                // ВЫТАСКИВАЕМ ID ФАЙЛА ИЗ ЗАГОЛОВКОВ ОТВЕТА (Content-ID: response-req-XXX)
                const contentIdMatch = part.match(/Content-ID:\s*response-req-([a-zA-Z0-9_-]+)/i);
                const fileId = contentIdMatch ? contentIdMatch[1] : null;

                const firstBrace = part.indexOf('{');
                const lastBrace = part.lastIndexOf('}');

                if (firstBrace !== -1 && lastBrace !== -1 && fileId) {
                    try {
                        const jsonStr = part.substring(firstBrace, lastBrace + 1);
                        results.push({ fileId, chatData: JSON.parse(jsonStr) });
                    } catch(e) {
                        console.warn("Failed to parse batch item JSON");
                    }
                }
            }
        }
    }

    return results;
}

export async function shareDriveFile(token: string, fileId: string, role: 'reader' | 'writer') {
    const res = await fetch(`${DRIVE_API}/${fileId}/permissions`, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({ type: 'anyone', role })
    });

    if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const errorMessage = errData.error?.message || 'Unknown error';
        console.error("Google API Permissions Error:", errorMessage, errData);

        if (res.status === 401) throw new Error('401_UNAUTHORIZED');
        if ([400, 403, 404].includes(res.status)) throw new Error('FILE_INACCESSIBLE');
        throw new Error('Failed to update permissions');
    }
}

export async function loadChatFromDrive(token: string, fileId: string) {
    const API_KEY = import.meta.env.VITE_GOOGLE_API_KEY;

    try {
        const metaRes = await fetch(`${DRIVE_API}/${fileId}?fields=capabilities/canEdit`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });

        if (!metaRes.ok) throw new Error('Not owner');

        const contentRes = await fetch(`${DRIVE_API}/${fileId}?alt=media`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const chatData = await contentRes.json();

        return { chatData, canEdit: true };

    } catch (e) {
        if (!API_KEY) throw new Error("API Key is missing for public access");

        const publicRes = await fetch(`${DRIVE_API}/${fileId}?alt=media&key=${API_KEY}`);
        if (!publicRes.ok) throw new Error('File is not public or does not exist');

        const chatData = await publicRes.json();
        return { chatData, canEdit: false };
    }
}

export async function deleteDriveFile(token: string, fileId: string) {
    const res = await fetch(`${DRIVE_API}/${fileId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
    });

    if (!res.ok && res.status !== 404) {
        throw new Error(`Failed to delete file from Drive: ${res.statusText}`);
    }
}