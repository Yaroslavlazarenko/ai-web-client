import { ref } from 'vue';
import { useAuthStore } from '../../stores/auth';

export function useAudioRecorder(onTextDelta: (text: string) => void) {
    const auth = useAuthStore();

    const isRecording = ref(false);
    const isTranscribing = ref(false);
    const error = ref('');

    let stream: MediaStream | null = null;
    let audioContext: AudioContext | null = null;
    let source: MediaStreamAudioSourceNode | null = null;
    let processor: ScriptProcessorNode | null = null;
    let gainNode: GainNode | null = null;
    let ws: WebSocket | null = null;

    const startRecording = async () => {
        error.value = '';

        let base = import.meta.env.VITE_YT_API_BASE_URL || 'http://localhost:8000';
        base = base.replace(/\/$/, '').replace(/^http/, 'ws');
        const wsUrl = `${base}/ws/transcribe?api_key=${auth.apiKey}`;

        try {
            ws = new WebSocket(wsUrl);

            ws.onopen = async () => {
                isRecording.value = true;

                // Просим у браузера микрофон с эхоподавлением
                stream = await navigator.mediaDevices.getUserMedia({
                    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }
                });

                // Создаем контекст БЕЗ принудительного указания sampleRate (браузер выберет сам, обычно 48000)
                audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
                const inputSampleRate = audioContext.sampleRate; // Узнаем, какую частоту выбрал браузер
                const targetSampleRate = 16000; // То, что нужно для Mistral

                source = audioContext.createMediaStreamSource(stream);
                processor = audioContext.createScriptProcessor(4096, 1, 1);

                processor.onaudioprocess = (e) => {
                    if (!isRecording.value || ws?.readyState !== WebSocket.OPEN) return;

                    const inputData = e.inputBuffer.getChannelData(0);

                    // --- Быстрый ресэмплинг "на лету" из родной частоты (48k) в нужную (16k) ---
                    const ratio = inputSampleRate / targetSampleRate;
                    const outLength = Math.round(inputData.length / ratio);
                    const pcm16 = new Int16Array(outLength);

                    for (let i = 0; i < outLength; i++) {
                        const inIndex = Math.round(i * ratio);
                        let s = inputData[inIndex] || 0;
                        // Конвертация Float32 -> Int16
                        s = Math.max(-1, Math.min(1, s));
                        pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
                    }

                    ws.send(pcm16.buffer);
                };

                gainNode = audioContext.createGain();
                gainNode.gain.value = 0;

                source.connect(processor);
                processor.connect(gainNode);
                gainNode.connect(audioContext.destination);
            };

            ws.onmessage = (event) => {
                const data = JSON.parse(event.data);
                if (data.type === 'delta' && data.text) {
                    onTextDelta(data.text);
                } else if (data.type === 'error') {
                    console.error("Transcription WS Error:", data.message);
                    error.value = data.message;
                    stopRecording();
                }
            };

            ws.onerror = (err) => {
                console.error("WS Error:", err);
                error.value = "WebSocket connection failed.";
                stopRecording();
            };

            ws.onclose = () => {
                stopRecording();
            };

        } catch (err: any) {
            console.error('Mic error:', err);
            error.value = err.message || 'Microphone access denied.';
            alert(error.value);
            stopRecording();
        }
    };

    const stopRecording = () => {
        isRecording.value = false;

        if (processor) processor.disconnect();
        if (source) source.disconnect();
        if (gainNode) gainNode.disconnect();
        if (audioContext && audioContext.state !== 'closed') audioContext.close();
        if (stream) stream.getTracks().forEach(track => track.stop());
        if (ws && ws.readyState === WebSocket.OPEN) ws.close();

        processor = null;
        source = null;
        gainNode = null;
        audioContext = null;
        stream = null;
        ws = null;
    };

    return {
        isRecording,
        isTranscribing,
        error,
        startRecording,
        stopRecording
    };
}