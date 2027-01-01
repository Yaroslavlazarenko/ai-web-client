<!-- src/components/modals/AttachLinkModal.vue -->
<script setup lang="ts">
/**
 * AttachLinkModal — lets the user extract and attach YouTube video subtitles into the chat.
 * Opened via the ui store's `isLinkModalOpen` flag; invokes `ui.onLinkAttach` callback
 * with the YouTube URL and selected language track for asynchronous fetching.
 */
import { ref, watch, computed, nextTick } from 'vue';
import { useUIStore } from '../../stores/ui';
import BaseModal from '../ui/BaseModal.vue';
import BaseInput from '../ui/BaseInput.vue';
import BaseButton from '../ui/BaseButton.vue';
import BaseDropdown from '../ui/BaseDropdown.vue';
import BaseSpinner from '../ui/BaseSpinner.vue';
import { Youtube, AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-vue-next';

import { useYoutubeApi, type YoutubeLanguage } from '../../composables/useYoutubeApi';

const ui = useUIStore();
const urlInputRef = ref<InstanceType<typeof BaseInput> | null>(null);
const linkUrl = ref('');
const urlError = ref('');
const availableLangs = ref<YoutubeLanguage[]>([]);
const langsChecked = ref(false);
const selectedLang = ref('orig');
const updateSuccess = ref(false);

const {
  isLoadingLangs, isFetchingText, isUpdating, errorMsg: ytError,
  fetchLanguages, updateServerLib
} = useYoutubeApi();

// True when the entered URL is a recognizable YouTube watch/live/short link.
const isYoutubeUrl = computed(() => {
  const url = linkUrl.value.trim().toLowerCase();
  return url.includes('youtube.com/watch') ||
         url.includes('youtube.com/live') ||
         url.includes('youtube.com/shorts') ||
         url.includes('youtu.be/');
});

const ytDropdownOptions = computed(() => {
  if (langsChecked.value && availableLangs.value.length === 0) {
    return [{ value: '', label: 'No subtitles available', description: 'This video has no manual or auto-generated captions' }];
  }
  const options = [{ value: 'orig', label: 'Auto (Best Quality)', description: 'Smart detection of original language' }];
  availableLangs.value.forEach(lang => {
    options.push({ value: lang.code, label: lang.name, description: lang.description });
  });
  return options;
});

const hasSubtitles = computed(() => availableLangs.value.length > 0);

// Prepend https:// for schemeless links (e.g. www.youtube.com/watch?v=...) and rewrite /live/ URLs to youtu.be/<id>.
const normalizeYoutubeUrl = (rawUrl: string): string => {
  let candidate = rawUrl.trim();
  if (candidate.startsWith('//')) {
    candidate = `https:${candidate}`;
  } else if (!candidate.includes('://') && /^(?:[a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}(?::\d+)?(?:[/?#]|$)/.test(candidate)) {
    candidate = `https://${candidate}`;
  }
  try {
    const urlObj = new URL(candidate);
    if (urlObj.hostname.includes('youtube.com') && urlObj.pathname.startsWith('/live/')) {
      const videoId = urlObj.pathname.split('/')[2];
      if (videoId) {
        const newUrl = new URL(`https://youtu.be/${videoId}`);
        if (urlObj.searchParams.has('si')) {
          newUrl.searchParams.set('si', urlObj.searchParams.get('si') || '');
        }
        return newUrl.toString();
      }
    }
    return candidate;
  } catch {}
  return rawUrl;
};

const validateUrl = async (url: string) => {
  urlError.value = '';
  const cleanUrl = url.trim();
  if (!cleanUrl) return;

  const normalized = normalizeYoutubeUrl(cleanUrl);
  if (normalized !== cleanUrl) {
    linkUrl.value = normalized;
    return;
  }

  if (!isYoutubeUrl.value) {
    urlError.value = 'Please enter a valid YouTube video URL (e.g. https://youtu.be/... or https://youtube.com/watch?v=...)';
    return;
  }

  // Automatically load languages for valid YouTube URLs
  handleFetchLangs();
};

let debounceTimer: ReturnType<typeof setTimeout> | null = null;
watch(linkUrl, (newUrl) => {
  if (debounceTimer) clearTimeout(debounceTimer);
  urlError.value = '';
  availableLangs.value = [];
  langsChecked.value = false;
  selectedLang.value = 'orig';
  if (!newUrl.trim()) return;
  debounceTimer = setTimeout(() => validateUrl(newUrl), 400);
});

watch(() => ui.isLinkModalOpen, async (open) => {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  if (open) {
    linkUrl.value = '';
    availableLangs.value = [];
    langsChecked.value = false;
    selectedLang.value = 'orig';
    urlError.value = '';
    await nextTick();
    urlInputRef.value?.focus();
  }
}, { immediate: true });

const handleFetchLangs = async () => {
  const url = linkUrl.value.trim();
  if (!url || !isYoutubeUrl.value) return;
  langsChecked.value = false;
  availableLangs.value = await fetchLanguages(url);
  langsChecked.value = true;
  if (availableLangs.value.length > 0) {
    selectedLang.value = 'orig';
  }
};

const handleAdminUpdate = async () => {
  if (await updateServerLib()) {
    updateSuccess.value = true;
    setTimeout(() => { updateSuccess.value = false; }, 3000);
    if (isYoutubeUrl.value) {
      await handleFetchLangs();
    }
  }
};

const handleAttach = () => {
  const rawUrl = linkUrl.value.trim();
  if (!rawUrl || !isYoutubeUrl.value || urlError.value || (langsChecked.value && !ytError.value && !hasSubtitles.value)) return;

  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }

  // Allow attaching before tracks finish loading by falling back to the auto track ('orig').
  ui.onLinkAttach?.({
    url: normalizeYoutubeUrl(rawUrl),
    lang: selectedLang.value || 'orig',
    isText: true,
    isAsync: true
  });

  ui.isLinkModalOpen = false;
};
</script>

<template>
  <BaseModal
    :is-open="ui.isLinkModalOpen"
    max-width="32rem"
    title="Get YouTube Video Subtitles"
    @close="ui.isLinkModalOpen = false"
    class="youtube-subtitles-modal"
  >
    <template #default>
      <div class="modal-body-content">
        <p class="description-text">
          Enter a YouTube video URL to extract and attach its subtitles directly into the chat for reasoning and analysis.
        </p>

        <div class="input-container">
          <BaseInput
            ref="urlInputRef"
            v-model="linkUrl"
            type="text"
            label="YouTube Video URL"
            placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
            @keydown.enter="handleAttach"
          >
            <template #prefix>
              <Youtube :size="18" class="youtube-prefix-icon" />
            </template>
            <template #suffix>
              <div class="status-icon-wrapper">
                <BaseSpinner v-if="isLoadingLangs" size="sm" color="var(--color-text-muted)" />
                <CheckCircle2 v-else-if="isYoutubeUrl && !urlError && (!langsChecked || hasSubtitles)" :size="18" class="success-icon" />
                <AlertTriangle v-else-if="isYoutubeUrl && langsChecked && !hasSubtitles && !ytError" :size="18" style="color: var(--color-error);" />
              </div>
            </template>
          </BaseInput>

          <Transition name="fade-slide">
            <div v-if="urlError" class="alert-box error">
              <AlertTriangle :size="16" class="icon" />
              <span>{{ urlError }}</span>
            </div>
            <div v-else-if="ytError" class="alert-box error">
              <AlertTriangle :size="16" class="icon" />
              <span>{{ ytError }}</span>
            </div>
            <div v-else-if="isYoutubeUrl && langsChecked && !isLoadingLangs && !hasSubtitles" class="alert-box error">
              <AlertTriangle :size="16" class="icon" />
              <span>No subtitles or auto-generated captions are available for this video on YouTube.</span>
            </div>
          </Transition>
        </div>

        <div v-if="isYoutubeUrl" class="subtitles-section">
          <div class="row-between">
            <span class="subtitles-label">Subtitle Language Track</span>
            <div class="header-actions">
              <BaseButton variant="secondary" size="sm" :disabled="isLoadingLangs" @click="handleFetchLangs">
                Refresh Tracks
              </BaseButton>

              <BaseButton variant="ghost" size="icon" :disabled="isUpdating" @click="handleAdminUpdate" title="Update yt-dlp on server">
                <CheckCircle2 v-if="updateSuccess" :size="16" style="color: var(--color-success);" />
                <RefreshCw v-else :size="16" :class="{ 'spinning': isUpdating }" style="color: var(--color-text-muted);" />
              </BaseButton>
            </div>
          </div>

          <BaseDropdown
            v-model="selectedLang"
            :options="ytDropdownOptions"
          />
        </div>
      </div>
    </template>

    <template #footer>
      <BaseButton variant="ghost" @click="ui.isLinkModalOpen = false">Cancel</BaseButton>
      <BaseButton
        variant="primary"
        :disabled="!linkUrl.trim() || !isYoutubeUrl || !!urlError || (langsChecked && !ytError && !hasSubtitles)"
        :loading="isFetchingText"
        @click="handleAttach"
      >
        Extract & Attach Subtitles
      </BaseButton>
    </template>
  </BaseModal>
</template>

<style scoped>
@keyframes spin { 100% { transform: rotate(360deg); } }
.spinning { animation: spin 1s linear infinite; }

.modal-body-content {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.description-text {
  color: var(--color-text-secondary);
  font-size: 0.85rem;
  line-height: 1.5;
  margin: 0;
}

.input-container {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.youtube-prefix-icon {
  margin-left: 0.875rem;
  color: var(--color-text-muted);
  flex-shrink: 0;
}

.status-icon-wrapper {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2.5rem;
  height: 100%;
}

.success-icon {
  color: var(--color-success);
}

.alert-box {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  padding: 0.625rem 0.75rem;
  border-radius: 0.5rem;
  font-size: 0.85rem;
  line-height: 1.4;
}

.alert-box .icon {
  flex-shrink: 0;
  margin-top: 0.125rem;
}

.alert-box.error {
  background: rgba(255, 107, 107, 0.1);
  border: 0.0625rem solid rgba(255, 107, 107, 0.25);
  color: var(--color-error);
}

.subtitles-section {
  background: var(--color-background-soft);
  padding: 1rem;
  border-radius: var(--radius-lg);
  border: 0.0625rem solid var(--color-border);
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.row-between {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.subtitles-label {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--color-text-secondary);
  text-transform: uppercase;
  letter-spacing: 0.0313rem;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.fade-slide-enter-active { animation: motion-drop-in var(--motion-in) var(--ease-out) var(--motion-lead) both; }
.fade-slide-leave-active { animation: motion-drop-out var(--motion-out) ease-out var(--motion-lead) both; }
</style>

<style lang="scss">
.youtube-subtitles-modal {
  .modal-content, .modal-body {
    overflow: visible !important;
  }
}
</style>
