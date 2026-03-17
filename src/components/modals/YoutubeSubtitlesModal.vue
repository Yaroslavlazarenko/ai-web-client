<!-- src/components/modals/YoutubeSubtitlesModal.vue -->
<script setup lang="ts">
import { ref, computed, watch, onUnmounted } from 'vue';
import BaseModal from '../ui/BaseModal.vue';
import BaseInput from '../ui/BaseInput.vue';
import BaseButton from '../ui/BaseButton.vue';
import BaseDropdown from '../ui/BaseDropdown.vue';
import { Youtube, RefreshCw, CheckCircle2, AlertTriangle } from 'lucide-vue-next';

import { useYoutubeApi, type YoutubeLanguage } from '../../composables/useYoutubeApi';

const props = defineProps<{ isOpen: boolean }>();
const emit = defineEmits(['close', 'attach']);

const {
  isLoadingLangs,
  isFetchingText,
  isUpdating,
  errorMsg,
  fetchLanguages,
  getSubtitlesText,
  updateServerLib
} = useYoutubeApi();

const ytUrl = ref('');
const availableLangs = ref<YoutubeLanguage[]>([]);
const selectedLang = ref('orig');
const updateSuccess = ref(false);

// Сбрасываем стейт при каждом открытии
watch(() => props.isOpen, (open) => {
  if (open) {
    ytUrl.value = '';
    availableLangs.value = [];
    selectedLang.value = 'orig';
    errorMsg.value = '';
    updateSuccess.value = false;

    // ДОБАВЛЕНО: Глобальный класс
    document.body.classList.add('yt-modal-active');
  } else {
    // ДОБАВЛЕНО: Убираем класс при закрытии
    document.body.classList.remove('yt-modal-active');
  }
});

onUnmounted(() => {
  document.body.classList.remove('yt-modal-active');
});


const dropdownOptions = computed(() => {
  const options = [
    { value: 'orig', label: 'Auto (Best Quality)', description: 'Smart detection of original language' }
  ];

  availableLangs.value.forEach(lang => {
    options.push({
      value: lang.code,
      label: lang.name,
      description: lang.description
    });
  });

  return options;
});

const handleFetchLangs = async () => {
  if (!ytUrl.value.trim()) return;
  availableLangs.value = await fetchLanguages(ytUrl.value.trim());
  if (availableLangs.value.length > 0) {
    selectedLang.value = 'orig'; // Сбрасываем на Auto при новой ссылке
  }
};

const handleAttach = async () => {
  if (!ytUrl.value.trim()) return;
  const result = await getSubtitlesText(ytUrl.value.trim(), selectedLang.value);

  if (result && result.text) {
    emit('attach', result); // Отправляем текст и имя файла в инпут чата
  }
};

const handleUpdate = async () => {
  const ok = await updateServerLib();
  if (ok) {
    updateSuccess.value = true;
    setTimeout(() => { updateSuccess.value = false; }, 3000);
  }
};
</script>

<template>
  <BaseModal :is-open="isOpen" max-width="500px" @close="$emit('close')" class="yt-modal-override">
    <template #header>
      <div class="header-row">
        <h3>Import YouTube Subtitles</h3>

        <!-- Скрытая кнопка администратора для обновления бэкенда -->
        <BaseButton
            variant="ghost"
            size="sm"
            class="update-btn"
            :disabled="isUpdating"
            @click="handleUpdate"
            title="Update yt-dlp on server"
        >
          <CheckCircle2 v-if="updateSuccess" :size="16" style="color: #4caf50;" />
          <RefreshCw v-else :size="16" :class="{ 'spinning': isUpdating }" />
        </BaseButton>
      </div>
    </template>

    <template #default>
      <div class="modal-body-content">

        <div v-if="errorMsg" class="error-msg">
          <AlertTriangle :size="16" />
          <span>{{ errorMsg }}</span>
        </div>

        <div class="input-group">
          <BaseInput
              v-model="ytUrl"
              type="text"
              label="YouTube Video URL"
              placeholder="https://www.youtube.com/watch?v=..."
              @keydown.enter="handleFetchLangs"
          >
            <template #prefix>
              <Youtube :size="18" class="input-icon" />
            </template>
          </BaseInput>

          <BaseButton
              variant="secondary"
              size="md"
              class="fetch-langs-btn"
              :loading="isLoadingLangs"
              :disabled="!ytUrl"
              @click="handleFetchLangs"
          >
            Load Available Languages
          </BaseButton>
        </div>

        <!-- Показываем дропдаун только если языки загружены ИЛИ если хотим довериться умному 'orig' -->
        <div class="input-group" :class="{ 'opacity-50': availableLangs.length === 0 }">
          <label class="base-label">Select Track</label>
          <BaseDropdown
              v-model="selectedLang"
              :options="dropdownOptions"
              :disabled="availableLangs.length === 0 && !ytUrl"
          />
        </div>
      </div>
    </template>

    <template #footer>
      <BaseButton variant="ghost" @click="$emit('close')">Cancel</BaseButton>
      <BaseButton
          variant="primary"
          :loading="isFetchingText"
          :disabled="!ytUrl"
          @click="handleAttach"
      >
        Extract & Attach
      </BaseButton>
    </template>
  </BaseModal>
</template>

<style scoped lang="scss">
@keyframes spin { 100% { transform: rotate(360deg); } }
.spinning { animation: spin 1s linear infinite; }

.header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;

  h3 { margin: 0; color: #fff; font-size: 1.1rem; font-weight: 600; }

  .update-btn {
    padding: 4px 8px !important;
    height: auto !important;
    color: #666 !important;
    &:hover { color: #fff !important; }
  }
}

.modal-body-content {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.input-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
  transition: opacity 0.3s;

  &.opacity-50 {
    opacity: 0.5;
    pointer-events: none; /* Запрещаем менять язык, пока не загрузили список */
  }
}

.input-icon {
  margin-left: 12px;
  color: #ff0000;
}

.fetch-langs-btn {
  margin-top: 4px;
}

.base-label {
  font-size: 0.8rem;
  color: #ccc;
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.error-msg {
  background: rgba(255, 107, 107, 0.1);
  color: #ff6b6b;
  padding: 10px 14px;
  border-radius: 8px;
  font-size: 0.85rem;
  display: flex;
  align-items: center;
  gap: 8px;
  border: 1px solid rgba(255, 107, 107, 0.2);
}
</style>

<style lang="scss">
body.yt-modal-active {
  .modal-content, .modal-body {
    overflow: visible !important;
  }
}
</style>