// useAudioRecorder — real-time speech-to-text over a WebSocket. Captures microphone
// audio, resamples any browser sample rate down to 16kHz mono via an AudioWorklet PCM
// processor (linear interpolation), streams ~50ms buffers to the transcription backend,
// exposes an RMS `volume` for the live waveform, surfaces partial/committed transcripts,
// and auto-commits the partial text on disconnect. Handles webkit-prefixed APIs.
import { ref } from 'vue';
import { useAuthStore } from '../../stores/auth';

export function useAudioRecorder(onTextCommit: (text: string) => void) {
    const auth = useAuthStore();

    const isRecording = ref(false);
    const isTranscribing = ref(false); // True while connecting (getUserMedia + WS handshake)
    const error = ref('');
    const partialText = ref('');
    const volume = ref(0);

    let stream: MediaStream | null = null;
    let audioContext: AudioContext | null = null;
    let workletNode: AudioWorkletNode | null = null;
    let ws: WebSocket | null = null;
    let isCleaningUp = false;

    let totalBytesSent = 0;

    const getBaseUrl = () => {
        let base = import.meta.env.VITE_YT_API_BASE_URL || 'http://localhost:8000';
        base = base.replace(/\/$/, '');
        if (base.startsWith('http://')) {
            return base.replace('http://', 'ws://');
        } else if (base.startsWith('https://')) {
            return base.replace('https://', 'wss://');
        }
        return `ws://${window.location.host}`; // Fallback
    };

    const startRecording = async () => {
        // Tear down any lingering previous session before starting a new one
        await cleanup();

        error.value = '';
        partialText.value = '';
        volume.value = 0;
        totalBytesSent = 0;

        // Show spinner immediately so the user knows something is happening
        isTranscribing.value = true;

        try {
            stream = await navigator.mediaDevices.getUserMedia({
                audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }
            });

            const wsUrl = `${getBaseUrl()}/ws/transcribe?api_key=${auth.apiKey}`;
            ws = new WebSocket(wsUrl);

            ws.onopen = async () => {
                // Connection established — switch from "connecting" spinner to "recording" state
                isTranscribing.value = false;
                isRecording.value = true;

                // Do not force sampleRate here to avoid mismatch errors in Firefox
                audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();

                const workletCode = `
                    class PCMProcessor extends AudioWorkletProcessor {
                        constructor(options) {
                            super();
                            this.inSampleRate = options.processorOptions.sampleRate || 48000;
                            this.outSampleRate = 16000;
                            this.nextInOffset = 0;
                        }
                        process(inputs, outputs, parameters) {
                            const input = inputs[0];
                            if (input && input.length > 0) {
                                const channelData = input[0];
                                const ratio = this.inSampleRate / this.outSampleRate;

                                const outBuf = new Int16Array(Math.ceil(channelData.length / ratio) + 1);
                                let outIdx = 0;
                                let sum = 0;

                                while (this.nextInOffset < channelData.length) {
                                    const inIdx = Math.floor(this.nextInOffset);
                                    const fraction = this.nextInOffset - inIdx;
                                    let s = channelData[inIdx];
                                    if (fraction > 0 && inIdx + 1 < channelData.length) {
                                        s = s + fraction * (channelData[inIdx + 1] - s);
                                    }

                                    s = Math.max(-1, Math.min(1, s));
                                    const val = s < 0 ? s * 0x8000 : s * 0x7FFF;
                                    outBuf[outIdx++] = val;
                                    sum += Math.abs(val);
                                    this.nextInOffset += ratio;
                                }
                                this.nextInOffset -= channelData.length;

                                if (outIdx > 0) {
                                    const finalBuf = outBuf.slice(0, outIdx);
                                    // Send buffer and average volume (0 to 1)
                                    this.port.postMessage({ buffer: finalBuf.buffer, volume: sum / outIdx / 32768 }, [finalBuf.buffer]);
                                }
                            }
                            return true;
                        }
                    }
                    registerProcessor('pcm-processor', PCMProcessor);
                `;
                const blob = new Blob([workletCode], { type: 'application/javascript' });
                const workletUrl = URL.createObjectURL(blob);

                await audioContext.audioWorklet.addModule(workletUrl);
                URL.revokeObjectURL(workletUrl);

                workletNode = new AudioWorkletNode(audioContext, 'pcm-processor', {
                    processorOptions: {
                        sampleRate: audioContext.sampleRate
                    }
                });
                let accumulatedBuffers: ArrayBuffer[] = [];
                let accumulatedLength = 0;

                workletNode.port.onmessage = (event) => {
                    const { buffer, volume: vol } = event.data;
                    volume.value = vol; // update reactive volume in real-time

                    if (ws && ws.readyState === WebSocket.OPEN) {
                        accumulatedBuffers.push(buffer);
                        accumulatedLength += buffer.byteLength;

                        // Send consolidated audio every ~50ms (at 16kHz 16-bit mono PCM: 16000 samples/sec * 2 bytes/sample * 0.05 sec = 1600 bytes)
                        if (accumulatedLength >= 1600) {
                            const combined = new Uint8Array(accumulatedLength);
                            let offset = 0;
                            for (const b of accumulatedBuffers) {
                                combined.set(new Uint8Array(b), offset);
                                offset += b.byteLength;
                            }
                            ws.send(combined.buffer);
                            totalBytesSent += accumulatedLength;

                            accumulatedBuffers = [];
                            accumulatedLength = 0;
                        }
                    }
                };

                const source = audioContext.createMediaStreamSource(stream!);
                source.connect(workletNode);
                const gainNode = audioContext.createGain();
                gainNode.gain.value = 0;
                workletNode.connect(gainNode);
                gainNode.connect(audioContext.destination);
            };

            ws.onmessage = (event) => {
                try {
                    const data = JSON.parse(event.data);
                    if (data.type === 'partial') {
                        partialText.value = data.text;
                    } else if (data.type === 'committed') {
                        partialText.value = '';
                        onTextCommit(data.text + ' ');
                    } else if (data.type === 'error') {
                        console.error('STT Error:', data.error);
                        error.value = data.error;
                    }
                } catch (e) {
                    console.error('Failed to parse WS message:', e);
                }
            };

            ws.onerror = (err) => {
                console.error('WebSocket error:', err);
                error.value = 'WebSocket connection error.';
                cleanup();
            };

            ws.onclose = () => {
                cleanup();
            };

        } catch (err: any) {
            console.error('Mic error:', err);
            error.value = err.message || 'Microphone access denied.';
            alert(error.value);
            cleanup();
        }
    };

    const stopRecording = () => {
        cleanup();
    };

    const cleanup = async () => {
        // Guard against concurrent/recursive cleanup calls (e.g. ws.onclose firing
        // after we already tore everything down manually)
        if (isCleaningUp) return;
        isCleaningUp = true;

        // Reset UI state immediately so the button responds instantly
        isRecording.value = false;
        isTranscribing.value = false;
        volume.value = 0;

        // Auto-commit any remaining partial text before closing (e.g. on unexpected disconnect)
        if (partialText.value) {
            const textToCommit = partialText.value;
            partialText.value = '';
            onTextCommit(textToCommit + ' ');
        } else {
            partialText.value = '';
        }

        // Tear down the audio pipeline first to stop producing data
        if (workletNode) {
            workletNode.port.onmessage = null;
            workletNode.disconnect();
            workletNode = null;
        }
        if (audioContext) {
            try {
                await audioContext.close();
            } catch { /* already closed */ }
            audioContext = null;
        }
        if (stream) {
            stream.getTracks().forEach(track => track.stop());
            stream = null;
        }

        // Close the WebSocket last — after audio pipeline is fully torn down
        // so no more data arrives during close
        const wsRef = ws;
        ws = null;
        if (wsRef) {
            // Remove handlers to prevent recursive cleanup from onclose
            wsRef.onopen = null;
            wsRef.onmessage = null;
            wsRef.onerror = null;
            wsRef.onclose = null;
            if (wsRef.readyState === WebSocket.OPEN || wsRef.readyState === WebSocket.CONNECTING) {
                wsRef.close();
            }
        }

        isCleaningUp = false;
    };

    return {
        isRecording,
        isTranscribing,
        error,
        partialText,
        volume,
        startRecording,
        stopRecording
    };
}
