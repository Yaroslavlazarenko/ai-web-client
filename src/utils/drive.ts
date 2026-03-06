// src/utils/drive.ts

const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';

/**
 * Ищет папку "Gemini Chats" на диске. Если нет — создает её.
 */
export async function getOrCreateAppFolder(token: string): Promise<string> {
    const folderName = 'Gemini AI Chats';

    // 1. Ищем папку
    const searchRes = await fetch(`${DRIVE_API}?q=name='${folderName}' and mimeType='application/vnd.google-apps.folder' and trashed=false&spaces=drive`, {
        headers: { 'Authorization': `Bearer ${token}` }
    });
    const searchData = await searchRes.json();

    if (searchData.files && searchData.files.length > 0) {
        return searchData.files[0].id; // Папка найдена
    }

    // 2. Создаем папку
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

/**
 * Сохраняет чат (создает новый файл или перезаписывает существующий)
 */
export async function saveChatToDrive(token: string, folderId: string, fileId: string | undefined, title: string, chatData: any): Promise<string> {
    const metadata = fileId
        ? { name: `${title}.json` } // Если обновляем, папку указывать нельзя
        : { name: `${title}.json`, parents: [folderId] }; // Если создаем, кладем в нашу папку

    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
    form.append('file', new Blob([JSON.stringify(chatData)], { type: 'application/json' }));

    const url = fileId ? `${UPLOAD_API}/${fileId}?uploadType=multipart` : `${UPLOAD_API}?uploadType=multipart`;
    const method = fileId ? 'PATCH' : 'POST';

    const res = await fetch(url, {
        method,
        headers: { 'Authorization': `Bearer ${token}` },
        body: form
    });

    if (!res.ok) throw new Error('Failed to save to Google Drive');
    const data = await res.json();
    return data.id; // Возвращаем ID файла
}

/**
 * Выдает права доступа к файлу (Reader или Writer) по ссылке
 */
export async function shareDriveFile(token: string, fileId: string, role: 'reader' | 'writer') {
    const res = await fetch(`${DRIVE_API}/${fileId}/permissions`, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({ type: 'anyone', role })
    });
    if (!res.ok) throw new Error('Failed to update permissions');
}

/**
 * Скачивает файл по ID (для импорта чужих чатов)
 */
export async function loadChatFromDrive(token: string, fileId: string) {
    const API_KEY = import.meta.env.VITE_GOOGLE_API_KEY;

    try {
        // 1. Пытаемся скачать файл как владелец (используя OAuth токен)
        const metaRes = await fetch(`${DRIVE_API}/${fileId}?fields=capabilities/canEdit`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });

        // Если Гугл выдает 404 - значит файл создал КТО-ТО ДРУГОЙ.
        // Прыгаем в блок catch для публичного скачивания!
        if (!metaRes.ok) throw new Error('Not owner');

        const contentRes = await fetch(`${DRIVE_API}/${fileId}?alt=media`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const chatData = await contentRes.json();

        return { chatData, canEdit: true };

    } catch (e) {
        // 2. ЕСЛИ ФАЙЛ ЧУЖОЙ (404), скачиваем его публично через API KEY
        if (!API_KEY) throw new Error("API Key is missing for public access");

        const publicRes = await fetch(`${DRIVE_API}/${fileId}?alt=media&key=${API_KEY}`);
        if (!publicRes.ok) throw new Error('File is not public or does not exist');

        const chatData = await publicRes.json();

        // Отдаем данные и говорим, что редактировать оригинал нельзя (делаем локальную копию)
        return { chatData, canEdit: false };
    }
}

export async function deleteDriveFile(token: string, fileId: string) {
    const res = await fetch(`${DRIVE_API}/${fileId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
    });

    // 204 No Content - это успешное удаление. 404 - файл уже удален (тоже ок).
    if (!res.ok && res.status !== 404) {
        throw new Error(`Failed to delete file from Drive: ${res.statusText}`);
    }
}