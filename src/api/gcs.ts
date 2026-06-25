/**
 * Google Cloud Storage transport for attachment binaries.
 *
 * The browser never holds GCS credentials. A backend mints a short-lived presigned
 * PUT URL, the browser uploads the bytes directly to the bucket, and existence is
 * verified through the backend. The app's API key authenticates to the backend via
 * the `X-API-Key` header (not to GCS, which trusts the presigned URL itself).
 */

/**
 * Ask the backend for a presigned upload URL.
 * @returns `{ upload_url, external_url, filename }` — PUT to `upload_url`, then
 *          reference the file by its public `external_url`.
 */
export async function generateUploadUrl(apiKey: string, baseUrl: string, filename: string, fileSize: number, contentType: string) {
    const response = await fetch(`${baseUrl}/gcs/generate-upload-url`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-API-Key': apiKey
        },
        body: JSON.stringify({
            filename: filename,
            file_size: fileSize,
            content_type: contentType
        })
    });

    if (!response.ok) {
        const err = await response.text();
        throw new Error(err || 'Failed to generate upload URL');
    }

    return await response.json(); // { upload_url, external_url, filename }
}

/**
 * PUT a file's bytes to a presigned URL from {@link generateUploadUrl}. The URL is
 * single-use and time-limited; no API key is needed here. Throws on non-OK status.
 */
export async function uploadFileToGCS(file: File, uploadUrl: string) {
    const response = await fetch(uploadUrl, {
        method: 'PUT',
        headers: {
            'Content-Type': file.type || 'application/octet-stream',
        },
        body: file
    });

    if (!response.ok) {
        throw new Error('Failed to upload file to Google Cloud');
    }
}

/**
 * Check which of the given GCS URLs are missing from the bucket.
 * @returns The subset of `fileUrls` that do **not** exist (so callers can
 *          re-upload them). Returns `[]` early for empty input.
 */
export async function checkFilesExist(apiKey: string, baseUrl: string, fileUrls: string[]) {
    if (!fileUrls.length) return [];
    const response = await fetch(`${baseUrl}/gcs/check-files`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-API-Key': apiKey
        },
        body: JSON.stringify({ file_urls: fileUrls })
    });

    if (!response.ok) {
        const err = await response.text();
        throw new Error(err || 'Failed to check files');
    }

    const data = await response.json();
    return data.missing_files || []; // array of missing URLs
}



