const API_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';

export async function transcribeAudio(audioBlob: Blob, apiKey: string): Promise<string> {
    if (!apiKey) throw new Error("Groq API key is missing");

    const formData = new FormData();
    const audioFile = new File([audioBlob], 'recording.webm', {
        type: audioBlob.type || 'audio/webm'
    });

    formData.append('file', audioFile);
    formData.append('model', 'whisper-large-v3');
    // formData.append('language', 'ru'); // Опционально: можно раскомментировать для ускорения русского языка

    const response = await fetch(API_URL, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${apiKey}`,
        },
        body: formData,
    });

    if (!response.ok) {
        const error = await response.text();
        throw new Error(`Groq API error: ${response.status} ${error}`);
    }

    const data = await response.json();
    return data.text;
}