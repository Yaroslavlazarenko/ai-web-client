// useAudioRecorder — real-time speech-to-text over a WebSocket. Captures microphone
// audio, resamples any browser sample rate down to 16kHz mono via an AudioWorklet PCM
// processor (linear interpolation), streams ~250ms buffers to the transcription backend,
// exposes an RMS `volume` for the live waveform, surfaces partial/committed transcripts,
// and gracefully closes the session (commit → drain → close). Handles webkit-prefixed APIs.
import { ref } from 'vue';
import { useAuthStore } from '../../stores/auth';
import { useUIStore } from '../../stores/ui';

export function useAudioRecorder(onTextCommit: (text: string) => void) {
    const auth = useAuthStore();
    const ui = useUIStore();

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
    // True once the server has confirmed the ElevenLabs session is ready for audio
    let sessionReady = false;

    let totalBytesSent = 0;
    let accumulatedBuffers: ArrayBuffer[] = [];
    let accumulatedLength = 0;

    const flushAccumulatedAudio = (targetWs: WebSocket | null) => {
        if (targetWs && targetWs.readyState === WebSocket.OPEN && accumulatedLength > 0) {
            const combined = new Uint8Array(accumulatedLength);
            let offset = 0;
            for (const b of accumulatedBuffers) {
                combined.set(new Uint8Array(b), offset);
                offset += b.byteLength;
            }
            targetWs.send(combined.buffer);
            totalBytesSent += accumulatedLength;

            accumulatedBuffers = [];
            accumulatedLength = 0;
        }
    };

    const getBaseUrl = () => {
        const custom = localStorage.getItem('gemini_tools_backend_url');
        let base = (custom && custom.trim()) ? custom.trim().replace(/\/+$/, '') : (import.meta.env.VITE_UTILS_API_BASE_URL || '').trim();
        base = base.replace(/\/+$/, '');
        if (base.startsWith('http://')) {
            return base.replace('http://', 'ws://');
        } else if (base.startsWith('https://')) {
            return base.replace('https://', 'wss://');
        }
        return '';
    };

    const getToolsKey = () => {
        const custom = localStorage.getItem('gemini_tools_api_key');
        if (custom && custom.trim()) return custom.trim();
        return auth.apiKey || '';
    };

    const startRecording = async () => {
        // Tear down any lingering previous session before starting a new one
        await cleanup();

        error.value = '';
        partialText.value = '';
        volume.value = 0;
        totalBytesSent = 0;
        accumulatedBuffers = [];
        accumulatedLength = 0;
        sessionReady = false;

        // Show spinner immediately so the user knows something is happening
        isTranscribing.value = true;

        try {
            stream = await navigator.mediaDevices.getUserMedia({
                audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }
            });

            const wsBaseUrl = getBaseUrl();
            if (!wsBaseUrl) {
                throw new Error('Tools Server URL is not configured for voice transcription.');
            }
            const wsUrl = `${wsBaseUrl}/ws/transcribe?api_key=${encodeURIComponent(getToolsKey())}`;
            ws = new WebSocket(wsUrl);

            ws.onopen = () => {
                // Connection established but we must wait for 'session_started'
                // before sending any audio. Keep spinner until then.
            };

            ws.onmessage = async (event) => {
                try {
                    const data = JSON.parse(event.data);

                    if (data.type === 'session_started') {
                        // ElevenLabs session is ready — now we can start capturing audio
                        sessionReady = true;
                        isTranscribing.value = false;
                        isRecording.value = true;
                        await setupAudioPipeline();
                    } else if (data.type === 'partial') {
                        partialText.value = data.text;
                    } else if (data.type === 'committed') {
                        partialText.value = '';
                        onTextCommit(data.text + ' ');
                    } else if (data.type === 'error') {
                        console.error('STT Error:', data.error);
                        error.value = data.error;
                        ui.showError(`Speech-to-text error: ${data.error}`);
                        cleanup();
                    } else if (data.type === 'closed') {
                        // Server-side ElevenLabs session ended — clean up
                        cleanup();
                    }
                } catch (e) {
                    console.error('Failed to parse WS message:', e);
                }
            };

            ws.onerror = (err) => {
                console.error('WebSocket error:', err);
                error.value = 'WebSocket connection error.';
                ui.showError('Voice input connection failed. Please check your network and try again.');
                cleanup();
            };

            ws.onclose = () => {
                cleanup();
            };

        } catch (err: any) {
            console.error('Mic error:', err);
            error.value = err.message || 'Microphone access denied.';
            ui.showError(error.value || 'Microphone access denied.');
            cleanup();
        }
    };

    /** Set up the AudioWorklet pipeline — called only after session_started. */
    const setupAudioPipeline = async () => {
        if (!stream || !ws || ws.readyState !== WebSocket.OPEN) return;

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

        workletNode.port.onmessage = (event) => {
            const { buffer, volume: vol } = event.data;
            volume.value = vol; // update reactive volume in real-time

            if (ws && ws.readyState === WebSocket.OPEN && sessionReady) {
                accumulatedBuffers.push(buffer);
                accumulatedLength += buffer.byteLength;

                // Send consolidated audio every ~250ms (at 16kHz 16-bit mono PCM: 16000 samples/sec * 2 bytes/sample * 0.25 sec = 8000 bytes)
                if (accumulatedLength >= 8000) {
                    flushAccumulatedAudio(ws);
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

    const stopRecording = () => {
        return cleanup();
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
        sessionReady = false;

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

        // Close the WebSocket — flush any remaining buffered audio, then send a commit command
        // first so the server processes trailing audio, then wait briefly for final transcripts.
        const wsRef = ws;
        ws = null;
        if (wsRef) {
            if (wsRef.readyState === WebSocket.OPEN) {
                // Send trailing audio that hasn't reached the 1-second threshold yet
                flushAccumulatedAudio(wsRef);

                // Send commit to flush remaining audio on the server side
                try {
                    wsRef.send(JSON.stringify({ action: 'commit' }));
                } catch { /* ws may be closing */ }

                // Give the server a short window to send back final committed messages
                // before we tear down the handler and close. The onmessage handler is
                // still active so committed/partial messages will be processed.
                await new Promise<void>((resolve) => {
                    let drainTimeout: ReturnType<typeof setTimeout>;

                    const finishDrain = () => {
                        clearTimeout(drainTimeout);
                        wsRef.onmessage = null;
                        wsRef.onerror = null;
                        wsRef.onclose = null;
                        if (wsRef.readyState === WebSocket.OPEN || wsRef.readyState === WebSocket.CONNECTING) {
                            wsRef.close();
                        }
                        resolve();
                    };

                    wsRef.onmessage = (event) => {
                        try {
                            const data = JSON.parse(event.data);
                            if (data.type === 'committed') {
                                // Process this final committed text
                                partialText.value = '';
                                onTextCommit(data.text + ' ');
                            } else if (data.type === 'partial') {
                                partialText.value = data.text;
                            } else if (data.type === 'closed' || data.type === 'error') {
                                // Server closed or errored — stop draining
                                finishDrain();
                                return;
                            }
                        } catch (e) {
                            console.error('Failed to parse WS message during drain:', e);
                        }
                    };

                    wsRef.onerror = () => finishDrain();
                    wsRef.onclose = () => { clearTimeout(drainTimeout); resolve(); };

                    // Safety timeout: don't wait forever for the server
                    drainTimeout = setTimeout(finishDrain, 2000);
                });
            } else {
                // WS not open — just clean up handlers and close
                wsRef.onopen = null;
                wsRef.onmessage = null;
                wsRef.onerror = null;
                wsRef.onclose = null;
                if (wsRef.readyState === WebSocket.CONNECTING) {
                    wsRef.close();
                }
            }

            // Auto-commit any remaining partial text that wasn't flushed
            if (partialText.value) {
                const textToCommit = partialText.value;
                partialText.value = '';
                onTextCommit(textToCommit + ' ');
            }
        } else {
            // No WS — just commit leftover partial text
            if (partialText.value) {
                const textToCommit = partialText.value;
                partialText.value = '';
                onTextCommit(textToCommit + ' ');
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
