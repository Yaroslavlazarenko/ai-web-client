// src/utils/drive.ts
//
// Google Drive REST helpers for cloud chat backup/sync. Each synced session is one
// JSON file inside a "Gemini AI Chats" app folder. The `sessions` store layers
// conflict resolution and ghost-cleanup on top of these primitives (see STATE.md).
//
// Two conventions throughout:
//  • `_t=${Date.now()}` cache-busters defeat stale PWA/CDN caches.
//  • Errors are normalized to sentinel messages the store branches on:
//    `401_UNAUTHORIZED` (token dead → log out) and `FILE_INACCESSIBLE`
//    (400/403/404 that isn't a rate limit → unlink the session from Drive).

import { jsonParts, toBody } from './jsonBlob';

const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';

const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);
const folderInitPromises = new Map<string, Promise<string>>();

interface RetryOptions {
    maxRetries?: number;
    retryOnNetworkError?: boolean;
}

/**
 * Fetch wrapper with exponential backoff + jitter for transient Drive errors
 * (429 rate-limits, 5xx responses, and optionally network blips). Never retries 401.
 */
async function fetchWithRetry(
    url: string,
    init: RequestInit = {},
    options: RetryOptions = {}
): Promise<Response> {
    const { maxRetries = 2, retryOnNetworkError = true } = options;

    let lastError: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
            const res = await fetch(url, init);
            if (res.status === 401 || !RETRYABLE_STATUSES.has(res.status) || attempt === maxRetries) {
                return res;
            }

            const retryAfterSec = Number(res.headers.get('Retry-After'));
            const baseDelay = Number.isFinite(retryAfterSec) && retryAfterSec > 0
                ? Math.min(retryAfterSec * 1000, 10000)
                : 450 * Math.pow(2, attempt);
            const jitter = Math.floor(Math.random() * 200);
            await new Promise(resolve => setTimeout(resolve, baseDelay + jitter));
        } catch (err) {
            lastError = err;
            if (!retryOnNetworkError || attempt === maxRetries) {
                throw err;
            }
            const delay = 450 * Math.pow(2, attempt) + Math.floor(Math.random() * 200);
            await new Promise(resolve => setTimeout(resolve, delay));
        }
    }

    throw lastError;
}

/** Resolve the authenticated account's email from an OAuth token, or `null`. */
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

/** List all JSON chat files in the app folder (id, name, modifiedTime, appProperties),
 *  following nextPageToken pagination so large libraries are never truncated. Throws
 *  `401_UNAUTHORIZED` if the token is rejected. */
export async function listDriveFiles(token: string, folderId: string) {
    const query = encodeURIComponent(`'${folderId}' in parents and trashed=false and mimeType != 'application/vnd.google-apps.folder'`);
    const fields = encodeURIComponent('nextPageToken,files(id,name,modifiedTime,appProperties)');
    const orderBy = encodeURIComponent('modifiedTime desc');

    const allFiles: any[] = [];
    let pageToken: string | undefined;

    do {
        const pageParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
        // Cache-busting guard against PWA caching (the _t timestamp param below)
        const url = `${DRIVE_API}?q=${query}&fields=${fields}&orderBy=${orderBy}&pageSize=1000${pageParam}&_t=${Date.now()}`;
        const res = await fetchWithRetry(url, {
            headers: {
                'Authorization': `Bearer ${token}`
            }
        });

        if (!res.ok) {
            if (res.status === 401) throw new Error('401_UNAUTHORIZED');
            throw new Error(`Failed to list files from Drive (${res.status})`);
        }

        const data = await res.json();
        if (Array.isArray(data.files)) {
            allFiles.push(...data.files);
        }
        pageToken = data.nextPageToken;
    } while (pageToken);

    return allFiles;
}

/** Return the id of the "Gemini AI Chats" folder, creating it if absent. If
 *  duplicates exist, picks the oldest by `createdTime` so all clients converge. */
export async function getOrCreateAppFolder(token: string): Promise<string> {
    const existingPromise = folderInitPromises.get(token);
    if (existingPromise) return existingPromise;

    const promise = (async () => {
        const folderName = 'Gemini AI Chats';

        const query = encodeURIComponent(`name='${folderName}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
        // Order by createdTime to always pick the oldest (original) folder if there are duplicates
        const url = `${DRIVE_API}?q=${query}&spaces=drive&orderBy=createdTime&fields=files(id)&_t=${Date.now()}`;
        const searchRes = await fetchWithRetry(url, {
            headers: {
                'Authorization': `Bearer ${token}`
            }
        });

        if (!searchRes.ok) {
            if (searchRes.status === 401) throw new Error('401_UNAUTHORIZED');
            throw new Error(`Failed to query Drive folder (${searchRes.status})`);
        }

        const searchData = await searchRes.json();
        if (searchData.files && searchData.files.length > 0 && searchData.files[0].id) {
            return searchData.files[0].id as string;
        }

        const createRes = await fetchWithRetry(DRIVE_API, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                name: folderName,
                mimeType: 'application/vnd.google-apps.folder'
            })
        }, { maxRetries: 2, retryOnNetworkError: false });

        if (!createRes.ok) {
            if (createRes.status === 401) throw new Error('401_UNAUTHORIZED');
            throw new Error(`Failed to create Drive folder (${createRes.status})`);
        }

        const createData = await createRes.json();
        if (!createData?.id) {
            throw new Error('Drive folder creation returned no id');
        }
        return createData.id as string;
    })();

    folderInitPromises.set(token, promise);
    try {
        return await promise;
    } finally {
        folderInitPromises.delete(token);
    }
}

/** Upload a chat as a multipart JSON file: PATCH if `fileId` is given (update),
 *  otherwise POST into `folderId` (create). Returns the file id. Distinguishes rate
 *  limits from access errors so the caller doesn't unlink on a transient 403/429. */
export async function saveChatToDrive(
    token: string,
    folderId: string,
    fileId: string | undefined,
    title: string,
    chatData: any,
    customAppProps?: Record<string, string>
): Promise<{ id: string; modifiedTime?: string }> {
    const cleanTitle = title.trim().toLowerCase() === 'categories' ? `${title} (chat)` : title;
    const appProps: Record<string, string> = {
        categoryId: chatData.session?.categoryId ? String(chatData.session.categoryId) : '',
        ...(customAppProps || {})
    };
    const metadata: any = fileId
        ? { name: `${cleanTitle}.json`, mimeType: 'application/json', appProperties: appProps }
        : { name: `${cleanTitle}.json`, parents: [folderId], mimeType: 'application/json', appProperties: appProps };

    const url = fileId
        ? `${UPLOAD_API}/${fileId}?uploadType=multipart&fields=id,modifiedTime`
        : `${UPLOAD_API}?uploadType=multipart&fields=id,modifiedTime`;
    const method = fileId ? 'PATCH' : 'POST';

    const boundary = '-------gemini_chat_boundary_314159265358979323846';
    const delimiter = `\r\n--${boundary}\r\n`;
    const closeDelimiter = `\r\n--${boundary}--`;

    const bodyData = await toBody([
        delimiter,
        'Content-Type: application/json; charset=UTF-8\r\n\r\n',
        JSON.stringify(metadata),
        delimiter,
        'Content-Type: application/json; charset=UTF-8\r\n\r\n',
        ...jsonParts(chatData),
        closeDelimiter
    ]);

    const res = await fetchWithRetry(url, {
        method,
        headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': `multipart/related; boundary=${boundary}`
        },
        body: bodyData
    }, { maxRetries: 2, retryOnNetworkError: Boolean(fileId) });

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
    return { id: data.id, modifiedTime: data.modifiedTime };
}

/** Upload categories as a multipart JSON file: PATCH if `fileId` is given (update),
 *  otherwise POST into `folderId` (create). Returns the file id. */
export async function saveCategoriesToDrive(token: string, folderId: string, fileId: string | undefined, categoriesData: any): Promise<string> {
    const fileName = 'categories.json';
    const metadata = fileId
        ? { name: fileName, mimeType: 'application/json' }
        : { name: fileName, parents: [folderId], mimeType: 'application/json' };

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
        JSON.stringify(categoriesData) +
        closeDelimiter;

    const res = await fetchWithRetry(url, {
        method,
        headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': `multipart/related; boundary=${boundary}`
        },
        body: bodyData
    }, { maxRetries: 2, retryOnNetworkError: Boolean(fileId) });

    if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        console.error(`Google API Upload Categories Error (Status: ${res.status}):`, errData);

        if (res.status === 401) throw new Error('401_UNAUTHORIZED');

        const isRateLimit = res.status === 429 || (res.status === 403 && errData.error?.errors?.[0]?.reason?.toLowerCase().includes('rate'));

        if (!isRateLimit && [400, 403, 404].includes(res.status)) {
            throw new Error('FILE_INACCESSIBLE');
        }

        throw new Error('Failed to save categories to Google Drive');
    }

    const data = await res.json();
    return data.id;
}

/** Load categories JSON file content from Drive by `fileId`. */
export async function loadCategoriesFromDrive(token: string, fileId: string): Promise<any> {
    const cacheBuster = `_t=${Date.now()}`;
    const url = `${DRIVE_API}/${fileId}?alt=media&${cacheBuster}`;
    const res = await fetchWithRetry(url, {
        headers: {
            'Authorization': `Bearer ${token}`
        }
    });

    if (!res.ok) {
        if (res.status === 401) throw new Error('401_UNAUTHORIZED');
        if ([400, 403, 404].includes(res.status)) throw new Error('FILE_INACCESSIBLE');
        throw new Error('Failed to load categories from Google Drive');
    }

    return await res.json();
}

/**
 * Download many chat files by id, in chunks of 10 to stay under rate limits. Each
 * result is tagged with its `fileId`; a single file's failure resolves to `null` and
 * is dropped rather than failing the whole batch.
 */
export async function downloadChatsBatch(token: string, fileIds: string[]): Promise<{fileId: string, chatData: any}[]> {
    if (fileIds.length === 0) return [];

    const results: {fileId: string, chatData: any}[] = [];
    const CHUNK_SIZE = 10; // Small batches to stay within rate limits

    for (let i = 0; i < fileIds.length; i += CHUNK_SIZE) {
        const chunk = fileIds.slice(i, i + CHUNK_SIZE);
        
        const promises = chunk.map(async (fileId) => {
            try {
                // Add a cache-buster to the URL so the PWA doesn't serve stale data
                const url = `${DRIVE_API}/${fileId}?alt=media&_t=${Date.now()}`;
                const res = await fetchWithRetry(url, {
                    headers: {
                        'Authorization': `Bearer ${token}`
                        // No Cache-Control headers, to avoid triggering a CORS preflight (OPTIONS)
                    }
                });

                if (res.status === 401) {
                    throw new Error('401_UNAUTHORIZED');
                }
                
                if (res.ok) {
                    const chatData = await res.json();
                    return { fileId, chatData };
                } else {
                    const errorText = await res.text().catch(() => 'No details');
                    console.error(`Failed to download file ${fileId}, status: ${res.status}, details: ${errorText}`);
                    return null;
                }
            } catch (e: any) {
                if (e?.message === '401_UNAUTHORIZED') throw e;
                console.error(`Error downloading file ${fileId}:`, e);
                return null; // Return null so one failing file doesn't break the whole batch
            }
        });

        const chunkResults = await Promise.all(promises);
        
        for (const result of chunkResults) {
            if (result) {
                results.push(result);
            }
        }
    }

    return results;
}

/** Grant `anyone` the given role on a file, producing a public read or write link. */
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

/**
 * Load a shared chat file, detecting whether the current user can edit it.
 *
 * When a `token` is provided, tries the authenticated endpoint first to check
 * `capabilities.canEdit`. On failure (or when `token` is empty) falls back to
 * public read via the `VITE_GOOGLE_API_KEY` (`canEdit: false`).
 */
export async function loadChatFromDrive(token: string, fileId: string) {
    const API_KEY = import.meta.env.VITE_GOOGLE_API_KEY;
    const cacheBuster = `_t=${Date.now()}`;

    if (token) {
        try {
            const metaRes = await fetchWithRetry(`${DRIVE_API}/${fileId}?fields=capabilities/canEdit&${cacheBuster}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (metaRes.status === 401) throw new Error('401_UNAUTHORIZED');
            if (!metaRes.ok) throw new Error('Not owner');

            const meta = await metaRes.json();
            const canEdit = !!meta.capabilities?.canEdit;

            const contentRes = await fetchWithRetry(`${DRIVE_API}/${fileId}?alt=media&${cacheBuster}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (contentRes.status === 401) throw new Error('401_UNAUTHORIZED');
            if (!contentRes.ok) throw new Error(`Failed to download shared chat (${contentRes.status})`);
            const chatData = await contentRes.json();

            return { chatData, canEdit };
        } catch (err: any) {
            if (err?.message === '401_UNAUTHORIZED') throw err;
            // Fall through to public access
        }
    }

    if (!API_KEY) throw new Error("API Key is missing for public access");

    const publicRes = await fetchWithRetry(`${DRIVE_API}/${fileId}?alt=media&key=${API_KEY}&${cacheBuster}`);
    if (!publicRes.ok) throw new Error('File is not public or does not exist');

    const chatData = await publicRes.json();
    return { chatData, canEdit: false };
}

/** Delete a file from Drive. A 404 is treated as success (already gone). */
export async function deleteDriveFile(token: string, fileId: string) {
    const res = await fetchWithRetry(`${DRIVE_API}/${fileId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
    });

    if (res.status === 401) throw new Error('401_UNAUTHORIZED');
    if (!res.ok && res.status !== 404) {
        throw new Error(`Failed to delete file from Drive: ${res.statusText}`);
    }
}