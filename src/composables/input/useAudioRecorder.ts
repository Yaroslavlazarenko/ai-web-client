import { ref } from 'vue';
import { useAuthStore } from '../../stores/auth';

export function useAudioRecorder(onTextDelta: (text: string) => void) {
    const auth = useAuthStore();

    const isRecording = ref(false);
    const isTranscribing = ref(false);
    const error = ref('');

    let stream: MediaStream | null = null;
    let mediaRecorder: MediaRecorder | null = null;
    let audioChunks: Blob[] = [];

    const startRecording = async () => {
        error.value = '';
        audioChunks = [];

        try {
            stream = await navigator.mediaDevices.getUserMedia({
                audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }
            });

            // Определяем поддерживаемый MIME-тип
            let mimeType = 'audio/webm';
            if (!MediaRecorder.isTypeSupported(mimeType)) {
                if (MediaRecorder.isTypeSupported('audio/mp4')) {
                    mimeType = 'audio/mp4';
                } else if (MediaRecorder.isTypeSupported('audio/ogg')) {
                    mimeType = 'audio/ogg';
                } else {
                    mimeType = ''; // Браузер выберет по умолчанию
                }
            }

            mediaRecorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);

            mediaRecorder.ondataavailable = (event) => {
                if (event.data.size > 0) {
                    audioChunks.push(event.data);
                }
            };

            mediaRecorder.onstop = async () => {
                isRecording.value = false;
                isTranscribing.value = true;

                const audioBlob = new Blob(audioChunks, { type: mimeType || 'audio/webm' });
                
                // Расширение файла для Groq Whisper должно быть поддерживаемым
                let extension = 'webm';
                if (mimeType.includes('mp4')) extension = 'm4a';
                if (mimeType.includes('ogg')) extension = 'ogg';

                let base = import.meta.env.VITE_YT_API_BASE_URL || 'http://localhost:8000';
                base = base.replace(/\/$/, '');
                
                const formData = new FormData();
                formData.append('file', audioBlob, `recording.${extension}`);

                try {
                    const response = await fetch(`${base}/transcribe`, {
                        method: 'POST',
                        headers: {
                            'Authorization': `Bearer ${auth.apiKey}`
                        },
                        body: formData
                    });

                    if (!response.ok) {
                        const errText = await response.text();
                        throw new Error(`Ошибка сервера: ${response.status} ${errText}`);
                    }

                    const result = await response.json();
                    if (result.text) {
                        onTextDelta(result.text + ' ');
                    }
                } catch (err: any) {
                    console.error("Transcription error:", err);
                    error.value = err.message || "Failed to transcribe audio.";
                } finally {
                    isTranscribing.value = false;
                    cleanup();
                }
            };

            isRecording.value = true;
            mediaRecorder.start();

        } catch (err: any) {
            console.error('Mic error:', err);
            error.value = err.message || 'Microphone access denied.';
            alert(error.value);
            cleanup();
        }
    };

    const stopRecording = () => {
        if (mediaRecorder && mediaRecorder.state !== 'inactive') {
            mediaRecorder.stop();
        } else {
            cleanup();
        }
    };

    const cleanup = () => {
        isRecording.value = false;
        if (stream) {
            stream.getTracks().forEach(track => track.stop());
        }
        stream = null;
        mediaRecorder = null;
    };

    return {
        isRecording,
        isTranscribing,
        error,
        startRecording,
        stopRecording
    };
}