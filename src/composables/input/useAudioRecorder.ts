import { ref } from 'vue';
import { useAuthStore } from '../../stores/auth';

export function useAudioRecorder(onTextCommit: (text: string) => void) {
    const auth = useAuthStore();

    const isRecording = ref(false);
    const isTranscribing = ref(false); // Can be used to show connection status
    const error = ref('');
    const partialText = ref('');

    let stream: MediaStream | null = null;
    let audioContext: AudioContext | null = null;
    let workletNode: AudioWorkletNode | null = null;
    let ws: WebSocket | null = null;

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
        error.value = '';
        partialText.value = '';
        totalBytesSent = 0;

        try {
            stream = await navigator.mediaDevices.getUserMedia({
                audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }
            });

            const wsUrl = `${getBaseUrl()}/ws/transcribe?api_key=${auth.apiKey}`;
            ws = new WebSocket(wsUrl);

            ws.onopen = async () => {
                isRecording.value = true;
                isTranscribing.value = false;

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
                                
                                while (this.nextInOffset < channelData.length) {
                                    const inIdx = Math.floor(this.nextInOffset);
                                    const fraction = this.nextInOffset - inIdx;
                                    let s = channelData[inIdx];
                                    if (fraction > 0 && inIdx + 1 < channelData.length) {
                                        s = s + fraction * (channelData[inIdx + 1] - s);
                                    }
                                    
                                    s = Math.max(-1, Math.min(1, s));
                                    outBuf[outIdx++] = s < 0 ? s * 0x8000 : s * 0x7FFF;
                                    this.nextInOffset += ratio;
                                }
                                this.nextInOffset -= channelData.length;
                                
                                if (outIdx > 0) {
                                    const finalBuf = outBuf.slice(0, outIdx);
                                    this.port.postMessage(finalBuf.buffer, [finalBuf.buffer]);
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
                workletNode.port.onmessage = (event) => {
                    if (ws && ws.readyState === WebSocket.OPEN) {
                        const buffer = event.data;
                        ws.send(buffer);
                        totalBytesSent += buffer.byteLength;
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
                        
                        // If we are waiting for the final commit after stopping, cleanup now
                        if (isTranscribing.value) {
                            if ((ws as any)?._closeTimeout) {
                                clearTimeout((ws as any)._closeTimeout);
                            }
                            cleanup();
                        }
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
        if (ws && ws.readyState === WebSocket.OPEN) {
            isRecording.value = false;
            isTranscribing.value = true;
            
            // Stop processing new audio
            if (workletNode) {
                workletNode.disconnect();
                workletNode = null;
            }
            if (stream) {
                stream.getTracks().forEach(track => track.stop());
                stream = null;
            }

            // Need at least 0.3s of audio (0.3 * 16000 * 2 bytes = 9600 bytes)
            if (totalBytesSent > 9600) {
                ws.send(JSON.stringify({ action: "commit" }));
            } else {
                cleanup();
                return;
            }
            
            // Close connection after a delay to receive final committed message
            // Wait up to 5 seconds
            const timeoutId = setTimeout(() => {
                cleanup();
            }, 5000);
            
            // Store the timeout ID on the WebSocket object so we can clear it if needed
            (ws as any)._closeTimeout = timeoutId;
        } else {
            cleanup();
        }
    };

    const cleanup = () => {
        isRecording.value = false;
        isTranscribing.value = false;
        partialText.value = '';
        if (workletNode) {
            workletNode.disconnect();
            workletNode = null;
        }
        if (audioContext) {
            audioContext.close();
            audioContext = null;
        }
        if (stream) {
            stream.getTracks().forEach(track => track.stop());
            stream = null;
        }
        if (ws && ws.readyState === WebSocket.OPEN) {
            ws.close();
        }
        ws = null;
    };

    return {
        isRecording,
        isTranscribing,
        error,
        partialText,
        startRecording,
        stopRecording
    };
}
