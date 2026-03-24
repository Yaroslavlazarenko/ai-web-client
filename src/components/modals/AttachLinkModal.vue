<!-- src/components/modals/AttachLinkModal.vue -->
<script setup lang="ts">
import { ref, watch, computed } from 'vue';
import BaseModal from '../ui/BaseModal.vue';
import BaseInput from '../ui/BaseInput.vue';
import BaseButton from '../ui/BaseButton.vue';
import BaseDropdown from '../ui/BaseDropdown.vue';
import BaseSpinner from '../ui/BaseSpinner.vue';
import { Link2, FileType, AlertTriangle, Info, CheckCircle2, Youtube, RefreshCw } from 'lucide-vue-next';

// Подключаем функционал Youtube
import { useYoutubeApi, type YoutubeLanguage } from '../../composables/useYoutubeApi';

const props = defineProps<{ isOpen: boolean }>();
const emit = defineEmits(['close', 'attach-link', 'attach-text']);

const linkUrl = ref('');

// Стейт стандартных ссылок
const mimeMode = ref('preset');
const selectedMime = ref('application/octet-stream');
const customMime = ref('');
const isValidating = ref(false);
const urlError = ref('');
const urlWarning = ref('');
const urlSuccess = ref(false);
let validationTimeout: ReturnType<typeof setTimeout> | null = null;

// Стейт YouTube
const { isLoadingLangs, isFetchingText, isUpdating, errorMsg: ytError, fetchLanguages, getSubtitlesText, updateServerLib } = useYoutubeApi();
const ytMode = ref<'native' | 'subtitles'>('native');
const availableLangs = ref<YoutubeLanguage[]>([]);
const selectedLang = ref('orig');
const updateSuccess = ref(false);

const isYoutubeUrl = computed(() => {
  const url = linkUrl.value.trim().toLowerCase();
  return url.includes('youtube.com/watch') || url.includes('youtu.be/');
});

const mimeOptions = [
  { value: 'application/pdf', label: 'PDF Document (application/pdf)' },
  { value: 'video/mp4', label: 'Video (video/mp4)' },
  { value: 'audio/mp3', label: 'Audio (audio/mp3)' },
  { value: 'audio/wav', label: 'Audio (audio/wav)' },
  { value: 'image/jpeg', label: 'Image (image/jpeg)' },
  { value: 'image/png', label: 'Image (image/png)' },
  { value: 'text/plain', label: 'Plain Text/Code (text/plain)' },
  { value: 'text/csv', label: 'CSV Data (text/csv)' },
  { value: 'application/octet-stream', label: 'Unknown/Binary (application/octet-stream)' }
];

const ytDropdownOptions = computed(() => {
  const options = [{ value: 'orig', label: 'Auto (Best Quality)', description: 'Smart detection of original language' }];
  availableLangs.value.forEach(lang => {
    options.push({ value: lang.code, label: lang.name, description: lang.description });
  });
  return options;
});

const detectMimeType = (url: string) => {
  const cleanUrl = url.split('?')[0].split('#')[0].toLowerCase();
  if (cleanUrl.endsWith('.pdf')) return 'application/pdf';
  if (cleanUrl.endsWith('.mp4') || cleanUrl.endsWith('.mov')) return 'video/mp4';
  if (cleanUrl.endsWith('.mp3')) return 'audio/mp3';
  if (cleanUrl.endsWith('.wav')) return 'audio/wav';
  if (cleanUrl.endsWith('.jpg') || cleanUrl.endsWith('.jpeg')) return 'image/jpeg';
  if (cleanUrl.endsWith('.png')) return 'image/png';
  if (cleanUrl.endsWith('.csv')) return 'text/csv';
  if (cleanUrl.match(/\.(txt|md|js|ts|py|html|css|json)$/)) return 'text/plain';
  return 'application/octet-stream';
};

const validateUrl = async (url: string) => {
  urlError.value = '';
  urlWarning.value = '';
  urlSuccess.value = false;

  const cleanUrl = url.trim().toLowerCase();
  if (!cleanUrl) return;

  // Если это Youtube, пропускаем валидацию
  if (isYoutubeUrl.value) {
    urlSuccess.value = true;
    return;
  }

  if (cleanUrl.startsWith('gs://')) {
    urlSuccess.value = true;
    return;
  }

  if (!cleanUrl.startsWith('https://') && !cleanUrl.startsWith('http://')) {
    urlError.value = "URL must start with https:// or gs://";
    return;
  }

  const blocklist = [
    { domain: 'drive.google.com', msg: 'Google Drive viewer links are not supported by Gemini API. Use a direct download link or gs:// URI.' },
    { domain: 'dropbox.com', msg: 'Dropbox web links are not supported. You need a direct download link.' },
    { domain: 'disk.yandex.', msg: 'Yandex Disk web pages are not supported.' }
  ];

  for (const item of blocklist) {
    if (cleanUrl.includes(item.domain)) {
      urlError.value = item.msg;
      return;
    }
  }

  if (cleanUrl.includes('github.com') && cleanUrl.includes('/blob/')) {
    urlError.value = "This is a GitHub webpage. Click 'Raw' on GitHub and paste that link instead.";
    return;
  }

  isValidating.value = true;
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3000);
    const response = await fetch(url, { method: 'HEAD', signal: controller.signal });
    clearTimeout(timeoutId);

    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('text/html')) {
      urlError.value = "This link points to a Webpage (HTML), not a direct file. Gemini API cannot read webpages.";
    } else {
      urlSuccess.value = true;
      if (mimeMode.value === 'preset' && contentType) {
        const baseMime = contentType.split(';')[0].trim();
        const exists = mimeOptions.find(opt => opt.value === baseMime);
        if (exists) selectedMime.value = baseMime;
      }
    }
  } catch (error: any) {
    if (error.name === 'AbortError') {
      urlWarning.value = "The server took too long to respond. You can still try to attach it.";
    } else {
      const urlWithoutParams = cleanUrl.split('?')[0].split('#')[0];
      const validExtensions = ['.pdf', '.mp4', '.mp3', '.wav', '.png', '.jpg', '.jpeg', '.csv', '.txt'];
      if (validExtensions.some(ext => urlWithoutParams.endsWith(ext))) {
        urlWarning.value = "Cannot verify link due to server security (CORS), but the file extension looks correct. You can try it.";
      } else {
        urlWarning.value = "Cannot verify link. It does not end in a standard file extension. It might fail in Gemini.";
      }
    }
  } finally {
    isValidating.value = false;
  }
};

watch(linkUrl, (newUrl) => {
  if (validationTimeout) clearTimeout(validationTimeout);
  urlError.value = '';
  urlWarning.value = '';
  urlSuccess.value = false;

  // Сбрасываем стейт YT при смене URL
  availableLangs.value = [];
  selectedLang.value = 'orig';

  if (!newUrl.trim()) return;

  const detected = detectMimeType(newUrl);
  if (mimeMode.value === 'preset') selectedMime.value = detected;

  validationTimeout = setTimeout(() => validateUrl(newUrl), 500);
});

watch(() => props.isOpen, (open) => {
  if (open) {
    linkUrl.value = '';
    mimeMode.value = 'preset';
    selectedMime.value = 'application/octet-stream';
    customMime.value = '';
    ytMode.value = 'native';
    availableLangs.value = [];
  }
});

// --- YOUTUBE FUNCTIONS ---
const handleFetchLangs = async () => {
  if (!linkUrl.value.trim()) return;
  availableLangs.value = await fetchLanguages(linkUrl.value.trim());
  if (availableLangs.value.length > 0) selectedLang.value = 'orig';
};

const handleAdminUpdate = async () => {
  if (await updateServerLib()) {
    updateSuccess.value = true;
    setTimeout(() => { updateSuccess.value = false; }, 3000);
  }
};

// --- SUBMIT ---
const handleAttach = async () => {
  const url = linkUrl.value.trim();
  if (!url || urlError.value || isValidating.value) return;

  if (isYoutubeUrl.value) {
    if (ytMode.value === 'native') {
      // Нативная отправка YT в Gemini (Используем video/mp4 как рекомендует документация)
      emit('attach-link', { url, mimeType: 'video/mp4' });
    } else {
      // Извлечение субтитров
      const result = await getSubtitlesText(url, selectedLang.value);
      if (result && result.text) emit('attach-text', result);
    }
  } else {
    // Обычная ссылка
    const finalMime = mimeMode.value === 'custom' && customMime.value.trim()
        ? customMime.value.trim()
        : selectedMime.value;
    emit('attach-link', { url, mimeType: finalMime });
  }
};
</script>

<template>
  <BaseModal
      :is-open="isOpen"
      max-width="520px"
      title="Attach Cloud File / Link"
      @close="$emit('close')"
      class="attach-link-modal"
  >
    <template #default>
      <div class="modal-body-content">
        <p class="description-text" v-if="!isYoutubeUrl">
          Provide a Google Cloud Storage URI (<code>gs://...</code>) or a direct HTTPS URL. Gemini requires a valid MIME type to process the file correctly.
        </p>
        <p class="description-text" v-else>
          YouTube video detected. Choose how you want Gemini to process it.
        </p>

        <!-- ПОЛЕ ВВОДА URL -->
        <div class="input-container">
          <BaseInput
              v-model="linkUrl"
              type="text"
              label="File URL"
              placeholder="https://... or gs://..."
              @keydown.enter="handleAttach"
          >
            <template #prefix>
              <Youtube v-if="isYoutubeUrl" :size="18" style="margin-left: 14px; color: #ff0000; flex-shrink: 0;" />
              <Link2 v-else :size="18" style="margin-left: 14px; color: #888; flex-shrink: 0;" />
            </template>
            <template #suffix>
              <div class="status-icon-wrapper">
                <BaseSpinner v-if="isValidating" size="sm" color="#888" />
                <CheckCircle2 v-else-if="urlSuccess" :size="18" class="success-icon" />
              </div>
            </template>
          </BaseInput>

          <Transition name="fade-slide">
            <div v-if="urlError" class="alert-box error">
              <AlertTriangle :size="16" class="icon" />
              <span>{{ urlError }}</span>
            </div>
            <div v-else-if="urlWarning" class="alert-box warning">
              <Info :size="16" class="icon" />
              <span>{{ urlWarning }}</span>
            </div>
          </Transition>
        </div>

        <!-- === СЕКЦИЯ YOUTUBE === -->
        <div v-if="isYoutubeUrl" class="youtube-section">
          <!-- Переключатель режимов (Segmented Control) -->
          <div class="segmented-control">
            <button :class="{ active: ytMode === 'native' }" @click="ytMode = 'native'">Watch Video (Gemini)</button>
            <button :class="{ active: ytMode === 'subtitles' }" @click="ytMode = 'subtitles'">Read Subtitles (yt-dlp)</button>
          </div>

          <!-- Режим 1: Native Video -->
          <div v-if="ytMode === 'native'" class="yt-info-box">
            <Info :size="18" class="icon" />
            <div>
              <strong>Native Video Processing</strong>
              <p>Gemini will watch the public video directly. Supports up to 8 hours (Free Tier limit). Best for visual reasoning and action tracking.</p>
            </div>
          </div>

          <!-- Режим 2: Subtitles -->
          <div v-else class="yt-subtitles-box">
            <div v-if="ytError" class="alert-box error" style="margin-bottom: 10px;">
              <AlertTriangle :size="16" class="icon" />
              <span>{{ ytError }}</span>
            </div>

            <div class="row-between mb-2">
              <BaseButton variant="secondary" size="sm" :loading="isLoadingLangs" @click="handleFetchLangs">
                Load Language Tracks
              </BaseButton>

              <!-- Кнопка админа yt-dlp -->
              <BaseButton variant="ghost" size="icon" :disabled="isUpdating" @click="handleAdminUpdate" title="Update yt-dlp on server">
                <CheckCircle2 v-if="updateSuccess" :size="16" style="color: #4caf50;" />
                <RefreshCw v-else :size="16" :class="{ 'spinning': isUpdating }" style="color: #666;" />
              </BaseButton>
            </div>

            <BaseDropdown
                v-if="availableLangs.length > 0"
                v-model="selectedLang"
                :options="ytDropdownOptions"
            />
          </div>
        </div>

        <!-- === СЕКЦИЯ СТАНДАРТНОЙ ССЫЛКИ === -->
        <div v-else class="mime-type-section" :class="{ 'disabled-section': urlError || isValidating }">
          <div class="mime-header">
            <span class="custom-label">File Type (MIME)</span>
            <button
                class="switch-mode-btn"
                @click="mimeMode = mimeMode === 'preset' ? 'custom' : 'preset'"
                :disabled="urlError !== '' || isValidating"
            >
              {{ mimeMode === 'preset' ? 'Enter manually' : 'Choose from list' }}
            </button>
          </div>

          <div v-if="mimeMode === 'preset'" class="mime-control-group">
            <BaseDropdown
                v-model="selectedMime"
                :options="mimeOptions"
                :disabled="urlError !== '' || isValidating"
            />
            <div class="status-hint">
              <span v-if="linkUrl && selectedMime !== 'application/octet-stream' && !urlError" class="status-success">
                ✓ MIME Type detected
              </span>
            </div>
          </div>

          <div v-else class="mime-control-group">
            <BaseInput
                v-model="customMime"
                type="text"
                placeholder="e.g. application/json"
                :disabled="urlError !== '' || isValidating"
                @keydown.enter="handleAttach"
            >
              <template #prefix>
                <FileType :size="18" style="margin-left: 14px; color: #888; flex-shrink: 0;" />
              </template>
            </BaseInput>
          </div>
        </div>

      </div>
    </template>

    <template #footer>
      <BaseButton variant="ghost" @click="$emit('close')">Cancel</BaseButton>
      <BaseButton
          variant="primary"
          :disabled="!linkUrl.trim() || !!urlError || isValidating"
          :loading="isFetchingText"
          @click="handleAttach"
      >
        <template v-if="isYoutubeUrl && ytMode === 'subtitles'">Extract & Attach</template>
        <template v-else-if="isValidating">Checking...</template>
        <template v-else>Attach Link</template>
      </BaseButton>
    </template>
  </BaseModal>
</template>

<style scoped>
@keyframes spin { 100% { transform: rotate(360deg); } }
.spinning { animation: spin 1s linear infinite; }

.modal-body-content { display: flex; flex-direction: column; gap: 20px; }
.description-text { color: #aaa; font-size: 0.9rem; line-height: 1.5; margin: 0; }
.description-text code { background: #252525; border: 1px solid #333; padding: 2px 6px; border-radius: 4px; font-size: 0.85rem; color: #ddd; }
.input-container { display: flex; flex-direction: column; gap: 8px; }

.status-icon-wrapper { display: flex; align-items: center; justify-content: center; width: 40px; height: 100%; }
.success-icon { color: #4caf50; }

.alert-box { display: flex; align-items: flex-start; gap: 8px; padding: 10px 12px; border-radius: 8px; font-size: 0.85rem; line-height: 1.4; }
.alert-box .icon { flex-shrink: 0; margin-top: 2px; }
.alert-box.error { background: rgba(255, 107, 107, 0.1); border: 1px solid rgba(255, 107, 107, 0.2); color: #ff6b6b; }
.alert-box.warning { background: rgba(255, 152, 0, 0.1); border: 1px solid rgba(255, 152, 0, 0.2); color: #ff9800; }

.mime-type-section { display: flex; flex-direction: column; gap: 8px; background: #1a1a1a; padding: 16px; border-radius: 12px; border: 1px solid #333; transition: opacity 0.3s; }
.disabled-section { opacity: 0.5; pointer-events: none; }
.mime-header { display: flex; justify-content: space-between; align-items: center; }
.custom-label { font-size: 0.8rem; color: #ccc; font-weight: 500; text-transform: uppercase; letter-spacing: 0.5px; }

.switch-mode-btn { background: transparent; border: none; color: var(--accent-color, #007aff); font-size: 0.8rem; cursor: pointer; padding: 0; transition: opacity 0.2s; }
.switch-mode-btn:hover { text-decoration: underline; opacity: 0.8; }
.mime-control-group { display: flex; flex-direction: column; gap: 6px; }
.status-hint { font-size: 0.75rem; min-height: 16px; }
.status-success { color: #4caf50; }
.status-warning { color: #ff9800; }

/* Youtube Specific Styles */
.youtube-section { display: flex; flex-direction: column; gap: 12px; }
.segmented-control { display: flex; background: #1a1a1a; padding: 4px; border-radius: 8px; border: 1px solid #333; }
.segmented-control button { flex: 1; background: transparent; border: none; color: #888; padding: 8px 0; border-radius: 6px; cursor: pointer; font-size: 0.85rem; font-weight: 500; transition: all 0.2s; }
.segmented-control button.active { background: #333; color: #fff; box-shadow: 0 2px 4px rgba(0,0,0,0.2); }

.yt-info-box { display: flex; align-items: flex-start; gap: 12px; background: rgba(var(--accent-rgb), 0.1); padding: 14px; border-radius: 8px; border: 1px solid rgba(var(--accent-rgb), 0.2); color: #ddd; font-size: 0.85rem; line-height: 1.4; }
.yt-info-box .icon { color: var(--accent-color); flex-shrink: 0; margin-top: 2px; }
.yt-info-box strong { display: block; margin-bottom: 4px; color: #fff; }

.yt-subtitles-box { background: #1a1a1a; padding: 14px; border-radius: 8px; border: 1px solid #333; }
.row-between { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }

.fade-slide-enter-active, .fade-slide-leave-active { transition: all 0.3s ease; }
.fade-slide-enter-from, .fade-slide-leave-to { opacity: 0; transform: translateY(-5px); }
</style>

<style lang="scss">
.attach-link-modal {
  .modal-content, .modal-body {
    overflow: visible !important;
  }
}
</style>