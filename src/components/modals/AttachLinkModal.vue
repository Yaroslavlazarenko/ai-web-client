<!-- src/components/modals/AttachLinkModal.vue -->
<script setup lang="ts">
/**
 * AttachLinkModal — lets the user attach a remote file (HTTPS/gs:// URL) or a YouTube
 * video to the message. Opened via the ui store's `isLinkModalOpen` flag; on attach it
 * invokes the `ui.onLinkAttach` callback with the resolved URL + MIME type (or extracted
 * subtitle text). Detects/validates MIME types locally and via the YouTube/MIME proxy
 * (useYoutubeApi), with special handling for YouTube live, Dropbox and Drive links.
 */
import { ref, watch, computed } from 'vue';
import { useUIStore } from '../../stores/ui';
import BaseModal from '../ui/BaseModal.vue';
import BaseInput from '../ui/BaseInput.vue';
import BaseButton from '../ui/BaseButton.vue';
import BaseDropdown from '../ui/BaseDropdown.vue';
import BaseSpinner from '../ui/BaseSpinner.vue';
import { Link2, FileType, AlertTriangle, Info, CheckCircle2, Youtube, RefreshCw, XCircle } from 'lucide-vue-next';

import { useYoutubeApi, type YoutubeLanguage } from '../../composables/useYoutubeApi';

const ui = useUIStore();
const linkUrl = ref('');

const mimeMode = ref('preset');
const selectedMime = ref('application/octet-stream');
const customMime = ref('');
const isValidating = ref(false);
const urlError = ref('');
const urlWarning = ref('');
const urlSuccess = ref(false);
const serverValidatedMime = ref('');
let validationTimeout: ReturnType<typeof setTimeout> | null = null;

const {
  isLoadingLangs, isFetchingText, isUpdating, errorMsg: ytError,
  fetchLanguages, getSubtitlesText, updateServerLib, checkMimeType
} = useYoutubeApi();

const ytMode = ref<'native' | 'subtitles'>('native');
const availableLangs = ref<YoutubeLanguage[]>([]);
const selectedLang = ref('orig');
const updateSuccess = ref(false);

// True when the entered URL is a recognizable YouTube watch/live/short link.
const isYoutubeUrl = computed(() => {
  const url = linkUrl.value.trim().toLowerCase();
  return url.includes('youtube.com/watch') || url.includes('youtube.com/live') || url.includes('youtu.be/');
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

// Guess a MIME type purely from the URL's file extension (local fallback, no network).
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

// Validate the URL and resolve its MIME type. Handles YouTube/gs:// shortcuts, rewrites
// YouTube-live and Dropbox links, blocks known-unsupported hosts, and falls back to a
// backend HEAD-style MIME probe (checkMimeType) for plain HTTPS links.
const validateUrl = async (url: string) => {
  urlError.value = '';
  urlWarning.value = '';
  urlSuccess.value = false;
  serverValidatedMime.value = '';

  const cleanUrl = url.trim().toLowerCase();
  if (!cleanUrl) return;

  // --- SPECIAL HANDLING FOR YOUTUBE LIVE ---
  try {
    const urlObj = new URL(url);
    if (urlObj.hostname.includes('youtube.com') && urlObj.pathname.startsWith('/live/')) {
        const videoId = urlObj.pathname.split('/')[2];
        const newUrl = new URL(`https://youtu.be/${videoId}`);
        if (urlObj.searchParams.has('si')) {
             newUrl.searchParams.set('si', urlObj.searchParams.get('si') || '');
        }
        linkUrl.value = newUrl.toString();
        return; // Watcher will re-trigger
    }
  } catch (e) {
    // Ignore URL parsing errors here, handled below
  }

  if (isYoutubeUrl.value) {
    urlSuccess.value = true;
    return;
  }

  if (cleanUrl.startsWith('gs://')) {
    urlSuccess.value = true;
    if (mimeMode.value === 'preset') selectedMime.value = detectMimeType(cleanUrl);
    return;
  }

  if (!cleanUrl.startsWith('https://') && !cleanUrl.startsWith('http://')) {
    urlError.value = "URL must start with https:// or gs://";
    return;
  }

  const blocklist = [
    { domain: 'drive.google.com', msg: 'Google Drive links are heavily restricted by Google and often return HTML virus warning pages instead of the file. Please use a direct link.' },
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

  // --- SPECIAL HANDLING FOR DROPBOX ---
  if (cleanUrl.includes('dropbox.com') || cleanUrl.includes('dropboxusercontent.com')) {

    // Automatically fix ?dl=0 to ?dl=1
    if (cleanUrl.includes('dropbox.com') && !cleanUrl.includes('dl.dropboxusercontent.com')) {
      try {
        const urlObj = new URL(url);
        if (urlObj.searchParams.get('dl') !== '1' && urlObj.searchParams.get('raw') !== '1') {
          urlObj.searchParams.set('dl', '1');
          linkUrl.value = urlObj.toString();
          return;
        }
      } catch (e) {
        urlError.value = "Invalid Dropbox URL format.";
        return;
      }
    }

    urlSuccess.value = true;
    const localMime = detectMimeType(cleanUrl);

    const exists = mimeOptions.find(opt => opt.value === localMime);
    if (exists) {
      mimeMode.value = 'preset';
      selectedMime.value = localMime;
    } else {
      mimeMode.value = 'custom';
      customMime.value = localMime;
    }
    return;
  }

  // --- REGULAR LINKS (BACKEND REQUEST) ---
  isValidating.value = true;
  try {
    const returnedMime = await checkMimeType(url);
    if (returnedMime && returnedMime.includes('text/html')) {
      urlError.value = "This link points to a Webpage (HTML), not a direct file. Gemini API cannot read webpages.";
    } else if (returnedMime) {
      urlSuccess.value = true;
      const baseMime = returnedMime.split(';')[0].trim();

      serverValidatedMime.value = baseMime;

      const exists = mimeOptions.find(opt => opt.value === baseMime);
      if (exists) {
        mimeMode.value = 'preset';
        selectedMime.value = baseMime;
      } else {
        mimeMode.value = 'custom';
        customMime.value = baseMime;
      }
    }
  } catch (error: any) {
    console.warn("Backend MIME check failed:", error);
    const localMime = detectMimeType(cleanUrl);
    if (mimeMode.value === 'preset') selectedMime.value = localMime;
    urlWarning.value = `Server check failed (${error.message}). Relying on local extension detection.`;
  } finally {
    isValidating.value = false;
  }
};

watch(linkUrl, (newUrl) => {
  if (validationTimeout) clearTimeout(validationTimeout);
  urlError.value = '';
  urlWarning.value = '';
  urlSuccess.value = false;
  serverValidatedMime.value = '';
  availableLangs.value = [];
  selectedLang.value = 'orig';
  if (!newUrl.trim()) return;
  validationTimeout = setTimeout(() => validateUrl(newUrl), 500);
});

watch(() => ui.isLinkModalOpen, (open) => {
  if (open) {
    linkUrl.value = '';
    mimeMode.value = 'preset';
    selectedMime.value = 'application/octet-stream';
    customMime.value = '';
    serverValidatedMime.value = '';
    ytMode.value = 'native';
    availableLangs.value = [];
    urlError.value = '';
    urlWarning.value = '';
    urlSuccess.value = false;
  }
});

// Load the available subtitle language tracks for the current YouTube URL.
const handleFetchLangs = async () => {
  if (!linkUrl.value.trim()) return;
  availableLangs.value = await fetchLanguages(linkUrl.value.trim());
  if (availableLangs.value.length > 0) selectedLang.value = 'orig';
};

// Admin helper: ask the proxy to update its server-side yt-dlp library, flashing a success state.
const handleAdminUpdate = async () => {
  if (await updateServerLib()) {
    updateSuccess.value = true;
    setTimeout(() => { updateSuccess.value = false; }, 3000);
  }
};

// Finalize the attachment: emit native video, extracted subtitles, or a generic file
// link (with chosen/custom MIME) through ui.onLinkAttach, then close the modal.
const handleAttach = async () => {
  const url = linkUrl.value.trim();
  if (!url || urlError.value || isValidating.value) return;

  if (isYoutubeUrl.value) {
    if (ytMode.value === 'native') {
      ui.onLinkAttach?.({ url, mimeType: 'video/mp4', isText: false });
    } else {
      // Pass URL + language so the caller can fetch subtitles asynchronously
      // while showing a loading placeholder in the attachment grid
      ui.onLinkAttach?.({ url, lang: selectedLang.value, isText: true, isAsync: true });
    }
  } else {
    const finalMime = mimeMode.value === 'custom' && customMime.value.trim()
        ? customMime.value.trim()
        : selectedMime.value;
    ui.onLinkAttach?.({ url, mimeType: finalMime, isText: false });
  }
  ui.isLinkModalOpen = false;
};
</script>

<template>
  <BaseModal
      :is-open="ui.isLinkModalOpen"
      max-width="33.75rem"
      title="Attach Cloud File / Link"
      @close="ui.isLinkModalOpen = false"
      class="attach-link-modal"
  >
    <template #default>
      <div class="modal-body-content">

        <div class="helper-panel" v-if="!isYoutubeUrl">
          <div class="helper-title">Supported Formats:</div>
          <ul class="helper-list">
            <li>
              <CheckCircle2 :size="14" class="icon-success" />
              <span><strong>YouTube:</strong> Standard videos & live streams.</span>
            </li>
            <li>
              <CheckCircle2 :size="14" class="icon-success" />
              <span><strong>Direct HTTPS Links:</strong> Raw files (AWS S3, raw GitHub, etc.)</span>
            </li>
            <li>
              <CheckCircle2 :size="14" class="icon-success" />
              <span><strong>Dropbox:</strong> Supported! Just paste, we'll auto-format the URL.</span>
            </li>
            <li>
              <CheckCircle2 :size="14" class="icon-success" />
              <span><strong>Google Cloud:</strong> <code>gs://bucket/file.ext</code></span>
            </li>
            <li class="disabled-item">
              <XCircle :size="14" class="icon-error" />
              <span><strong>Google Drive:</strong> <u>Not supported</u>. The API gets blocked by their HTML preview pages.</span>
            </li>
          </ul>
        </div>

        <p class="description-text" v-else>
          YouTube video detected. Choose how you want Gemini to process it.
        </p>

        <div class="input-container">
          <BaseInput
              v-model="linkUrl"
              type="text"
              label="File URL"
              placeholder="https://... or gs://..."
              @keydown.enter="handleAttach"
          >
            <template #prefix>
              <Youtube v-if="isYoutubeUrl" :size="18" style="margin-left: 0.875rem; color: var(--color-error); flex-shrink: 0;" />
              <Link2 v-else :size="18" style="margin-left: 0.875rem; color: var(--color-text-muted); flex-shrink: 0;" />
            </template>
            <template #suffix>
              <div class="status-icon-wrapper">
                <BaseSpinner v-if="isValidating" size="sm" color="var(--color-text-muted)" />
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

        <div v-if="isYoutubeUrl" class="youtube-section">
          <div class="segmented-control">
            <button :class="{ active: ytMode === 'native' }" @click="ytMode = 'native'">Watch Video (Gemini)</button>
            <button :class="{ active: ytMode === 'subtitles' }" @click="ytMode = 'subtitles'">Read Subtitles (yt-dlp)</button>
          </div>

          <div v-if="ytMode === 'native'" class="yt-info-box">
            <Info :size="18" class="icon" />
            <div>
              <strong>Native Video Processing</strong>
              <p>Gemini will watch the public video directly. Supports up to 8 hours (Free Tier limit). Best for visual reasoning and action tracking.</p>
            </div>
          </div>

          <div v-else class="yt-subtitles-box">
            <div v-if="ytError" class="alert-box error" style="margin-bottom: 0.625rem;">
              <AlertTriangle :size="16" class="icon" />
              <span>{{ ytError }}</span>
            </div>

            <div class="row-between mb-2">
              <BaseButton variant="secondary" size="sm" :loading="isLoadingLangs" @click="handleFetchLangs">
                Load Language Tracks
              </BaseButton>

              <BaseButton variant="ghost" size="icon" :disabled="isUpdating" @click="handleAdminUpdate" title="Update yt-dlp on server">
                <CheckCircle2 v-if="updateSuccess" :size="16" style="color: var(--color-success);" />
                <RefreshCw v-else :size="16" :class="{ 'spinning': isUpdating }" style="color: var(--color-text-muted);" />
              </BaseButton>
            </div>

            <BaseDropdown
                v-if="availableLangs.length > 0"
                v-model="selectedLang"
                :options="ytDropdownOptions"
            />
          </div>
        </div>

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
              <span v-if="linkUrl && selectedMime !== 'application/octet-stream' && !urlError && selectedMime === serverValidatedMime" class="status-success">
                ✓ Validated by server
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
                <FileType :size="18" style="margin-left: 0.875rem; color: var(--color-text-muted); flex-shrink: 0;" />
              </template>
            </BaseInput>
          </div>
        </div>
      </div>
    </template>

    <template #footer>
      <BaseButton variant="ghost" @click="ui.isLinkModalOpen = false">Cancel</BaseButton>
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

.modal-body-content { display: flex; flex-direction: column; gap: 1.25rem; }
.description-text { color: var(--color-text-secondary); font-size: 0.9rem; line-height: 1.5; margin: 0; }
.description-text code { background: var(--color-input); border: 0.0625rem solid var(--color-border); padding: 0.125rem 0.375rem; border-radius: var(--radius-sm); font-size: 0.85rem; color: var(--color-text-primary); }

/* Styles for Helper Panel */
.helper-panel {
  background: var(--color-background-mute);
  border: 0.0625rem solid var(--color-border);
  border-radius: 0.5rem;
  padding: 0.875rem;
}
.helper-title {
  font-size: 0.8rem;
  color: var(--color-text-secondary);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.0313rem;
  margin-bottom: 0.625rem;
}
.helper-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.helper-list li {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  font-size: 0.85rem;
  color: var(--color-text-secondary);
  line-height: 1.4;
}
.helper-list code {
  background: var(--color-input);
  border: 0.0625rem solid var(--color-border);
  padding: 0.0625rem 0.25rem;
  border-radius: var(--radius-sm);
  font-size: 0.8rem;
  color: var(--color-text-primary);
}
.icon-success { color: var(--color-success); flex-shrink: 0; margin-top: 0.125rem; }
.icon-error { color: var(--color-error); flex-shrink: 0; margin-top: 0.125rem; }
.disabled-item { opacity: 0.8; }

.input-container { display: flex; flex-direction: column; gap: 0.5rem; }

.status-icon-wrapper { display: flex; align-items: center; justify-content: center; width: 2.5rem; height: 100%; }
.success-icon { color: var(--color-success); }

.alert-box { display: flex; align-items: flex-start; gap: 0.5rem; padding: 0.625rem 0.75rem; border-radius: 0.5rem; font-size: 0.85rem; line-height: 1.4; }
.alert-box .icon { flex-shrink: 0; margin-top: 0.125rem; }
.alert-box.error { background: rgba(var(--accent-rgb), 0.1); border: 0.0625rem solid rgba(var(--accent-rgb), 0.2); color: var(--color-error); }
.alert-box.warning { background: rgba(255, 152, 0, 0.1); border: 0.0625rem solid rgba(255, 152, 0, 0.2); color: var(--color-warning); }

.mime-type-section { display: flex; flex-direction: column; gap: 0.5rem; background: var(--color-background-soft); padding: 1rem; border-radius: var(--radius-xl); border: 0.0625rem solid var(--color-border); transition: opacity 0.3s; }
.disabled-section { opacity: 0.5; pointer-events: none; }
.mime-header { display: flex; justify-content: space-between; align-items: center; }
.custom-label { font-size: 0.8rem; color: var(--color-text-secondary); font-weight: 500; text-transform: uppercase; letter-spacing: 0.0313rem; }

.switch-mode-btn { background: transparent; border: none; color: var(--accent-color); font-size: 0.8rem; cursor: pointer; padding: 0; transition: opacity var(--transition-normal); }
.switch-mode-btn:hover { text-decoration: underline; opacity: 0.8; }
.mime-control-group { display: flex; flex-direction: column; gap: 0.375rem; }
.status-hint { font-size: 0.75rem; min-height: 1rem; }
.status-success { color: var(--color-success); }
.status-warning { color: var(--color-warning); }

/* Youtube Specific Styles */
.youtube-section { display: flex; flex-direction: column; gap: 0.75rem; }
.segmented-control { display: flex; background: var(--color-background-soft); padding: 0.25rem; border-radius: 0.5rem; border: 0.0625rem solid var(--color-border); }
.segmented-control button { flex: 1; background: transparent; border: none; color: var(--color-text-muted); padding: 0.5rem 0; border-radius: var(--radius-md); cursor: pointer; font-size: 0.85rem; font-weight: 500; transition: all var(--transition-normal); }
.segmented-control button.active { background: var(--color-border); color: var(--color-text-primary); box-shadow: 0 0.125rem 0.25rem rgba(0,0,0,0.2); }

.yt-info-box { display: flex; align-items: flex-start; gap: 0.75rem; background: rgba(var(--accent-rgb), 0.1); padding: 0.875rem; border-radius: 0.5rem; border: 0.0625rem solid rgba(var(--accent-rgb), 0.2); color: var(--color-text-primary); font-size: 0.85rem; line-height: 1.4; }
.yt-info-box .icon { color: var(--accent-color); flex-shrink: 0; margin-top: 0.125rem; }
.yt-info-box strong { display: block; margin-bottom: 0.25rem; color: var(--color-text-primary); }

.yt-subtitles-box { background: var(--color-background-soft); padding: 0.875rem; border-radius: 0.5rem; border: 0.0625rem solid var(--color-border); }
.row-between { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem; }

.fade-slide-enter-active, .fade-slide-leave-active { transition: all 0.3s ease; }
.fade-slide-enter-from, .fade-slide-leave-to { opacity: 0; transform: translateY(-0.3125rem); }
</style>

<style lang="scss">
.attach-link-modal {
  .modal-content, .modal-body {
    overflow: visible !important;
  }
}
</style>