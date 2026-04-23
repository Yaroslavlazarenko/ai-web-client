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


export async function registerFile(apiKey: string, baseUrl: string, fileUrl: string) {
    const response = await fetch(`${baseUrl}/gcs/register-file`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-API-Key': apiKey
        },
        body: JSON.stringify({ file_url: fileUrl })
    });

    if (!response.ok) {
        const err = await response.text();
        throw new Error(err || 'Failed to register file in Gemini');
    }

    return await response.json(); // { gemini_uri, mime_type, name }
}
