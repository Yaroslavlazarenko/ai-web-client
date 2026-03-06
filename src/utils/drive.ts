// src/utils/drive.ts

const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';

/**
 * Получает email авторизованного пользователя Google
 */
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

/**
 * Получает список всех JSON-файлов в папке приложения на Google Диске
 */
export async function listDriveFiles(token: string, folderId: string) {
    // Ищем файлы только в нашей папке, которые не удалены в корзину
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
        ? { name: `${title}.json` }
        : { name: `${title}.json`, parents: [folderId] };

    const url = fileId ? `${UPLOAD_API}/${fileId}?uploadType=multipart` : `${UPLOAD_API}?uploadType=multipart`;
    const method = fileId ? 'PATCH' : 'POST';

    // Формируем строгий multipart/related запрос (Официальный стандарт Google)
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
        console.error("Google API Upload Error:", errData);
        if (res.status === 401) throw new Error('401_UNAUTHORIZED');
        if ([400, 403, 404].includes(res.status)) throw new Error('FILE_INACCESSIBLE');
        throw new Error('Failed to save to Google Drive');
    }

    const data = await res.json();
    return data.id;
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

        // ВЫВОДИМ ТОЧНУЮ ПРИЧИНУ В КОНСОЛЬ
        const errorMessage = errData.error?.message || 'Unknown error';
        console.error("Google API Permissions Error:", errorMessage, errData);

        if (res.status === 401) throw new Error('401_UNAUTHORIZED');
        if ([400, 403, 404].includes(res.status)) throw new Error('FILE_INACCESSIBLE');
        throw new Error('Failed to update permissions');
    }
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