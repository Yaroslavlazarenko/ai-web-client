// src/composables/useTts.ts
//
// TTS composable — Edge Neural Text-to-Speech audio player, language, and voice management.
// Shared singleton state ensures only one audio stream plays at a time across
// the entire application. Handles markdown stripping, streaming fetch, audio playback,
// and dynamic language & voice listing from the backend.
import { ref } from 'vue';
import { useAuthStore } from '../stores/auth';
import { useConfigStore } from '../stores/config';
import { useUIStore } from '../stores/ui';
import { stripMarkdown } from '../utils/textUtils';

export interface TtsVoice {
    name: string;
    short_name: string;
    gender: string;
    locale: string;
    locale_name: string;
    friendly_name: string;
    suggested_codec: string;
    status: string;
    personalities: string[];
    categories: string[];
}

export interface TtsLanguage {
    code: string;
    name: string;
    description: string;
    voice_count: number;
    locales: string[];
}

// Module-level shared singleton state
const isPlaying = ref(false);
const isLoading = ref(false);
const currentMessageId = ref<string | null>(null);
const currentVoiceUsed = ref<string>('');
const error = ref('');

const voices = ref<TtsVoice[]>([]);
const isLoadingVoices = ref(false);
let voicesFetched = false;

const languages = ref<TtsLanguage[]>([]);
const isLoadingLanguages = ref(false);
let languagesFetched = false;

let activeAudio: HTMLAudioElement | null = null;
let activeAudioUrl: string | null = null;
let abortController: AbortController | null = null;

const getTtsBaseUrl = () => {
    const custom = localStorage.getItem('gemini_tools_backend_url');
    if (custom && custom.trim()) {
        return custom.trim().replace(/\/+$/, '');
    }
    let base = import.meta.env.VITE_UTILS_API_BASE_URL || import.meta.env.VITE_YT_API_BASE_URL || 'https://utils.example.com';
    return base.replace(/\/$/, '');
};

const getTtsApiKey = (authApiKey?: string) => {
    const custom = localStorage.getItem('gemini_tools_api_key');
    if (custom && custom.trim()) return custom.trim();
    return authApiKey || localStorage.getItem('gemini_api_key') || '';
};

export function useTts() {
    const auth = useAuthStore();
    const config = useConfigStore();
    const ui = useUIStore();

    /** Stop any currently playing TTS audio and reset playback state */
    const stop = () => {
        if (abortController) {
            abortController.abort();
            abortController = null;
        }

        if (activeAudio) {
            activeAudio.pause();
            activeAudio.currentTime = 0;
            activeAudio.onended = null;
            activeAudio.onerror = null;
            activeAudio.onpause = null;
            activeAudio = null;
        }

        if (activeAudioUrl) {
            URL.revokeObjectURL(activeAudioUrl);
            activeAudioUrl = null;
        }

        isPlaying.value = false;
        isLoading.value = false;
        currentMessageId.value = null;
    };

    /** Fetch available languages list from backend */
    const fetchLanguages = async (force = false): Promise<TtsLanguage[]> => {
        if (languagesFetched && !force && languages.value.length > 0) {
            return languages.value;
        }

        const API_BASE = getTtsBaseUrl();
        if (!API_BASE) return [];

        isLoadingLanguages.value = true;
        try {
            const res = await fetch(`${API_BASE}/tts/languages`, {
                headers: {
                    'X-API-Key': getTtsApiKey(auth.apiKey)
                }
            });

            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData.detail || `HTTP ${res.status}`);
            }

            const data = await res.json();
            const list: TtsLanguage[] = data.languages || [];
            languages.value = list;
            languagesFetched = true;
            return list;
        } catch (e: any) {
            console.error('Failed to load TTS languages:', e);
            return languages.value;
        } finally {
            isLoadingLanguages.value = false;
        }
    };

    /** Fetch the list of available Microsoft Edge TTS voices from backend */
    const fetchVoices = async (locale?: string, force = false): Promise<TtsVoice[]> => {
        if (voicesFetched && !force && voices.value.length > 0 && !locale) {
            return voices.value;
        }

        const API_BASE = getTtsBaseUrl();
        if (!API_BASE) return [];

        isLoadingVoices.value = true;
        try {
            const url = locale
                ? `${API_BASE}/tts/voices?locale=${encodeURIComponent(locale)}`
                : `${API_BASE}/tts/voices`;

            const res = await fetch(url, {
                headers: {
                    'X-API-Key': getTtsApiKey(auth.apiKey)
                }
            });

            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData.detail || `HTTP ${res.status}`);
            }

            const data = await res.json();
            const list: TtsVoice[] = data.voices || [];
            if (!locale) {
                voices.value = list;
                voicesFetched = true;
            }
            return list;
        } catch (e: any) {
            console.error('Failed to load TTS voices:', e);
            return voices.value;
        } finally {
            isLoadingVoices.value = false;
        }
    };

    /** Synthesize and play audio for a given message */
    const playMessage = async (messageId: string, rawText: string) => {
        // If already playing this message, stop it (toggle behavior)
        if (currentMessageId.value === messageId && (isPlaying.value || isLoading.value)) {
            stop();
            return;
        }

        stop();

        const cleanText = stripMarkdown(rawText || '').trim();
        if (!cleanText) {
            return;
        }

        const API_BASE = getTtsBaseUrl();
        if (!API_BASE) {
            ui.showError('TTS service URL is not configured.');
            return;
        }

        isLoading.value = true;
        currentMessageId.value = messageId;
        error.value = '';

        abortController = new AbortController();

        try {
            const voicePayload = config.ttsVoice && config.ttsVoice !== 'auto' ? config.ttsVoice : undefined;

            const res = await fetch(`${API_BASE}/tts`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-API-Key': getTtsApiKey(auth.apiKey)
                },
                body: JSON.stringify({
                    text: cleanText,
                    voice: voicePayload,
                    rate: config.ttsRate || '+0%',
                    pitch: config.ttsPitch || '+0Hz'
                }),
                signal: abortController.signal
            });

            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData.detail || `TTS Error (HTTP ${res.status})`);
            }

            const selectedVoice = res.headers.get('X-Selected-Voice') || config.ttsVoice || 'auto';
            currentVoiceUsed.value = selectedVoice;

            const audioBlob = await res.blob();
            const audioUrl = URL.createObjectURL(audioBlob);

            activeAudioUrl = audioUrl;
            const audio = new Audio(audioUrl);
            activeAudio = audio;

            audio.onended = () => {
                stop();
            };

            audio.onerror = (e) => {
                console.error('Audio playback error:', e);
                ui.showError('Audio playback failed.');
                stop();
            };

            await audio.play();
            isPlaying.value = true;
            isLoading.value = false;

        } catch (err: any) {
            if (err.name === 'AbortError') {
                return;
            }
            console.error('TTS speech generation failed:', err);
            error.value = err.message || 'Failed to synthesize speech';
            ui.showError(error.value);
            stop();
        }
    };

    /** Preview a voice with custom or sample text */
    const previewVoice = async (voice: string, sampleText?: string, rate?: string) => {
        const testId = '__preview_voice__';
        if (currentMessageId.value === testId && (isPlaying.value || isLoading.value)) {
            stop();
            return;
        }

        stop();

        const API_BASE = getTtsBaseUrl();
        if (!API_BASE) return;

        const defaultSample = voice.startsWith('ru-')
            ? 'Привет! Это проверка голоса синтеза речи Microsoft Edge.'
            : voice.startsWith('uk-')
            ? 'Привіт! Це перевірка голосу синтезу мовлення Microsoft Edge.'
            : 'Hello! This is a preview of the Microsoft Edge neural voice.';

        const text = sampleText || defaultSample;

        isLoading.value = true;
        currentMessageId.value = testId;
        abortController = new AbortController();

        try {
            const res = await fetch(`${API_BASE}/tts`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-API-Key': getTtsApiKey(auth.apiKey)
                },
                body: JSON.stringify({
                    text,
                    voice: voice === 'auto' ? undefined : voice,
                    rate: rate || config.ttsRate || '+0%',
                    pitch: config.ttsPitch || '+0Hz'
                }),
                signal: abortController.signal
            });

            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData.detail || `HTTP ${res.status}`);
            }

            const audioBlob = await res.blob();
            const audioUrl = URL.createObjectURL(audioBlob);

            activeAudioUrl = audioUrl;
            const audio = new Audio(audioUrl);
            activeAudio = audio;

            audio.onended = () => { stop(); };
            audio.onerror = () => { stop(); };

            await audio.play();
            isPlaying.value = true;
            isLoading.value = false;
        } catch (err: any) {
            if (err.name === 'AbortError') return;
            console.error('Voice preview failed:', err);
            ui.showError(err.message || 'Voice preview failed.');
            stop();
        }
    };

    return {
        isPlaying,
        isLoading,
        currentMessageId,
        currentVoiceUsed,
        error,
        voices,
        isLoadingVoices,
        languages,
        isLoadingLanguages,
        fetchLanguages,
        fetchVoices,
        playMessage,
        previewVoice,
        stop
    };
}
