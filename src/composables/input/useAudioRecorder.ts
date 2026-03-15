import { ref } from 'vue';
import { transcribeAudio } from '../../api/groq';
import { useAuthStore } from '../../stores/auth';

export function useAudioRecorder() {
    const auth = useAuthStore();

    const isRecording = ref(false);
    const isTranscribing = ref(false);
    const error = ref('');

    let mediaRecorder: MediaRecorder | null = null;
    let audioChunks: Blob[] = [];
    let stream: MediaStream | null = null;

    const startRecording = async () => {
        if (!auth.groqApiKey) {
            error.value = "Groq API Key is missing. Add it in settings.";
            alert(error.value);
            return;
        }

        error.value = '';
        try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });
            audioChunks = [];

            mediaRecorder.ondataavailable = (event) => {
                if (event.data.size > 0) audioChunks.push(event.data);
            };

            mediaRecorder.start();
            isRecording.value = true;
        } catch (err) {
            console.error('Mic error:', err);
            error.value = 'Microphone access denied or not available.';
            alert(error.value);
        }
    };

    const stopRecording = (): Promise<string | null> => {
        return new Promise((resolve) => {
            if (!mediaRecorder || mediaRecorder.state === 'inactive') {
                resolve(null);
                return;
            }

            mediaRecorder.onstop = async () => {
                const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });

                // Освобождаем микрофон
                stream?.getTracks().forEach(track => track.stop());
                isRecording.value = false;
                isTranscribing.value = true;

                try {
                    const text = await transcribeAudio(audioBlob, auth.groqApiKey);
                    resolve(text);
                } catch (err: any) {
                    console.error('Transcription error:', err);
                    error.value = err.message;
                    alert('Transcription failed: ' + error.value);
                    resolve(null);
                } finally {
                    isTranscribing.value = false;
                }
            };

            mediaRecorder.stop();
        });
    };

    return {
        isRecording,
        isTranscribing,
        error,
        startRecording,
        stopRecording
    };
}