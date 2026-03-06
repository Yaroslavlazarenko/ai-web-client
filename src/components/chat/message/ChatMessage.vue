<!--
  БЛОК 1: ГЛОБАЛЬНЫЙ СКРИПТ (SINGLETON)
  Выполняется ровно 1 раз при загрузке страницы.
  Создает один общий Observer для всех 100+ сообщений.
-->
<script lang="ts">
// WeakMap связывает конкретный HTML-элемент с функцией внутри конкретного сообщения.
// Когда сообщение удаляется из DOM, сборщик мусора автоматически очищает память.
const resizeCallbacks = new WeakMap<Element, () => void>();

let sharedResObserver: ResizeObserver | null = null;

function observeResize(el: Element, callback: () => void) {
  if (!sharedResObserver) {
    sharedResObserver = new ResizeObserver((entries) => {
      entries.forEach(entry => {
        const cb = resizeCallbacks.get(entry.target);
        if (cb) cb();
      });
    });
  }
  resizeCallbacks.set(el, callback);
  sharedResObserver.observe(el);
}

function unobserveAll(wrapperEl: Element | null) {
  if (wrapperEl && sharedResObserver) {
    sharedResObserver.unobserve(wrapperEl);
    resizeCallbacks.delete(wrapperEl);
  }
}
</script>

<!--
  БЛОК 2: СКРИПТ КОМПОНЕНТА
  Выполняется для каждого отдельного сообщения.
-->
<script setup lang="ts">
import { ref, computed, nextTick, onMounted, onUnmounted } from 'vue';
import { useChatStore } from '../../../stores/chat';
import type { Attachment, Message } from '../../../types/chat';

import FileEditorModal from '../../modals/FileEditorModal.vue';
import FilePreview from '../../shared/FilePreview.vue';
import MessageActions from './MessageActions.vue';
import MarkdownContent from './MarkdownContent.vue';
import MessageMediaViewer from '../../modals/MessageMediaViewer.vue';
import MessageAvatar from './MessageAvatar.vue';
import MessageEditForm from './MessageEditForm.vue';
import ImageEditorModal from '../../modals/ImageEditorModal.vue';

const props = defineProps<{ message: Message; dataMessageId: string }>();
const chat = useChatStore();

const isEditing = ref(false);
const viewingFile = ref<Attachment | null>(null);
const fullScreenImage = ref<Attachment | null>(null);
const editingFileId = ref<string | null>(null);
const currentEditText = ref('');
const currentEditAttachments = ref<Attachment[]>([]);
const editingImageFile = ref<Attachment | null>(null);

const wrapperRef = ref<HTMLElement | null>(null);

const currentEditingFile = computed(() => props.message.attachments?.find(a => a.id === editingFileId.value));

// --- ЛОГИКА СТИКЕРОВ (КНОПОК) ---
const isTallEnough = ref(false);

// Кнопки становятся вертикальными (справа) если сообщение достаточно высокое, чтобы вместить их
const isActionsStuck = computed(() => isTallEnough.value);

let checkTimeout: ReturnType<typeof setTimeout> | null = null;

const isBranchedFromHere = computed(() => {
  return chat.currentSession?.branchedFrom?.messageId === props.message.id;
});

// ПРОТЕКТОР: Проверяем, существует ли родительский чат, прежде чем показывать кнопку "Назад"
const validBranchBack = computed(() => {
  if (!isBranchedFromHere.value) return null;
  const parentId = chat.currentSession?.branchedFrom?.sessionId;
  if (!parentId) return null;
  // Вернем ID только если чат всё еще существует в списке
  return chat.sessions.some(s => s.id === parentId) ? parentId : null;
});

// ПРОТЕКТОР: Оставляем только те чаты "Вперед", которые еще не были удалены
const validBranchesForward = computed(() => {
  if (!props.message.branchedTo) return [];
  return props.message.branchedTo.filter(id => chat.sessions.some(s => s.id === id));
});

onMounted(() => {
  const checkHeight = () => {
    // Если виртуализатор уже уничтожил компонент, прерываем функцию!
    if (!wrapperRef.value) return;

    // УВЕЛИЧИЛИ ЗНАЧЕНИЕ ДО 200px
    // Если сообщение выше 200px, кнопки становятся вертикальными справа.
    // Иначе они остаются горизонтальной строчкой сверху.
    isTallEnough.value = wrapperRef.value.offsetHeight > 200;
  };

  // 1. Подписываемся на глобальный Resize Observer
  if (wrapperRef.value) {
    observeResize(wrapperRef.value, checkHeight);
  }

  // 2. Первоначальная проверка
  checkHeight();

  // 3. Страховочный таймаут на случай рендера картинок или тяжелого markdown
  checkTimeout = setTimeout(checkHeight, 300);
});

onUnmounted(() => {
  // Аккуратно отписываем именно ЭТО сообщение от глобального обзервера при его удалении
  unobserveAll(wrapperRef.value);
  if (checkTimeout) clearTimeout(checkTimeout);
});
// --- КОНЕЦ ЛОГИКИ СТИКЕРОВ ---


// Логика редактирования и ветвления
const handleStartEdit = async () => {
  if (chat.isGenerating) return;

  // БЕЗОПАСНЫЙ ФОЛБЕК: если текст undefined, превращаем в пустую строку
  currentEditText.value = props.message.text || '';

  // Создаем глубокую копию существующих вложений для безопасного редактирования
  currentEditAttachments.value = props.message.attachments
      ? JSON.parse(JSON.stringify(props.message.attachments))
      : [];

  isEditing.value = true;

  // Ждем, пока Vue вставит компонент в DOM и форма растянется под размер текста
  setTimeout(() => {
    // Ищем конкретно контейнер формы редактирования внутри текущего сообщения
    const editContainer = document.querySelector(`[data-message-id="${props.message.id}"] .edit-container`);

    if (editContainer) {
      // Скроллим так, чтобы форма оказалась по центру видимой области
      editContainer.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
      // Запасной фолбек, если форма не найдена
      const msgEl = document.querySelector(`[data-message-id="${props.message.id}"]`);
      msgEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, 50); // 50мс достаточно, чтобы textarea успела пересчитать высоту
};

const handleSaveMessage = (newText: string, newAttachments: Attachment[]) => {
  chat.editMessage(props.message.id, newText, newAttachments);
  isEditing.value = false;
};

const handleSaveAndRegenerate = (newText: string, newAttachments: Attachment[]) => {
  chat.editMessage(props.message.id, newText, newAttachments);
  chat.retry(props.message.id);
  isEditing.value = false;
};

const handleSaveAndRegenerateFile = () => {
  if (!currentEditingFile.value) return;

  chat.updateAttachment(props.message.id, currentEditingFile.value.id, currentEditingFile.value.content);

  editingFileId.value = null;
  chat.retry(props.message.id);
};

const getSessionTitle = (id: string) => {
  const s = chat.sessions.find(session => session.id === id);
  return s ? s.title : 'Unknown Chat';
};

const goToSession = (sessionId: string) => {
  chat.switchSession(sessionId);
};
</script>

<template>
  <div class="message-wrapper" ref="wrapperRef" :class="[message.role, { 'is-editing': isEditing }]" :data-message-id="dataMessageId">
    <div class="message-content">

      <!-- ДЕСКТОПНЫЙ АВАТАР (скрывается на мобилках) -->
      <MessageAvatar :role="message.role" class="desktop-avatar" />

      <div class="text-block">
        <div class="header-row">
          <!-- МОБИЛЬНЫЙ АВАТАР (показывается только на мобилках над текстом) -->
          <MessageAvatar :role="message.role" class="mobile-avatar" />
          <span class="role-name">{{ message.role === 'user' ? 'You' : 'Gemini' }}</span>
          <span v-if="message.role === 'model' && message.generationTime" class="generation-time">
                {{ (message.generationTime / 1000).toFixed(1) }}s
            </span>
        </div>

        <div class="sticky-actions-container">
          <MessageActions
              :message-id="message.id"
              :text="message.text || ''"
              :html="message.html || ''"
              :is-editing="isEditing"
              :is-generating="chat.isGenerating"
              :is-vertical="isActionsStuck"
              @edit="handleStartEdit"
              @branch="chat.branchChat(message.id)"
          />
        </div>

        <MessageEditForm
            v-if="isEditing"
            :initial-text="currentEditText"
            :initial-attachments="currentEditAttachments"
            @save="handleSaveMessage"
            @save-regenerate="handleSaveAndRegenerate"
            @cancel="isEditing = false"
            @view="f => f.type === 'image' ? fullScreenImage = f : viewingFile = f"
        />

        <!-- ОБЕРТКА ДЛЯ ТЕКСТА (ОБЛАЧКО) -->
        <div v-else class="bubble-content">
          <MarkdownContent
              :role="message.role"
              :text="message.text || ''"
              :html="message.html"
              :thought-html="message.thoughtHtml"
          />

          <div v-if="message.sources && message.sources.length > 0" class="sources-container">
            <a
                v-for="(source, sIdx) in message.sources"
                :key="sIdx"
                :href="source.uri"
                target="_blank"
                rel="noopener noreferrer"
                class="source-pill"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>
              </svg>
              <span class="source-title">{{ source.title }}</span>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>
              </svg>
            </a>
          </div>

          <div v-if="message.attachments?.length" class="attachments-list">
            <FilePreview
                v-for="file in message.attachments" :key="file.id" :file="file" mode="message"
                @view="f => f.type === 'image' ? fullScreenImage = f : viewingFile = f"
                @edit="f => {
                    if (f.type === 'image') {
                      editingImageFile = f;
                    } else {
                      editingFileId = f.id;
                    }
                  }"
                @remove="id => chat.deleteAttachment(message.id, id)"
            />
          </div>

          <div v-if="validBranchBack || validBranchesForward.length > 0" class="branch-links-container">
            <button v-if="validBranchBack" class="branch-link link-back" @click="goToSession(validBranchBack)">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
              Branched from: {{ getSessionTitle(validBranchBack) }}
            </button>
            <template v-if="validBranchesForward.length > 0">
              <button v-for="branchId in validBranchesForward" :key="branchId" class="branch-link link-forward" @click="goToSession(branchId)">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 3v12"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/></svg>
                View branch: {{ getSessionTitle(branchId) }}
              </button>
            </template>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- Модалки вынесены в специализированный компонент -->
  <MessageMediaViewer
      :viewing-file="viewingFile"
      :full-screen-image="fullScreenImage"
      @close-file="viewingFile = null"
      @close-image="fullScreenImage = null"
  />

  <FileEditorModal
      v-if="currentEditingFile"
      v-model="currentEditingFile.content"
      :title="currentEditingFile.name"
      :is-open="!!editingFileId"
      @close="editingFileId = null"
      @save="chat.updateAttachment(message.id, currentEditingFile.id, currentEditingFile.content)"
      @save-regenerate="handleSaveAndRegenerateFile"
  />

  <ImageEditorModal
      :is-open="!!editingImageFile"
      :file="editingImageFile"
      @close="editingImageFile = null"
      @save="(updatedFile) => {
        chat.updateAttachment(message.id, updatedFile.id, updatedFile.content);
        editingImageFile = null;
      }"
  />
</template>

<style lang="scss" scoped>
// --- Анимации ---
@keyframes blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0; }
}

// --- Аватарки ---
.desktop-avatar {
  display: flex;
}

.mobile-avatar {
  display: none;
}

// --- Заголовок и метаданные сообщения ---
.header-row {
  margin-bottom: 8px;
  display: flex;
  align-items: center;
}

.role-name {
  font-weight: 700;
  font-size: 0.85rem;
  color: #fff;
  text-transform: capitalize;
  letter-spacing: 0.5px;
}

.generation-time {
  font-size: 0.7rem;
  color: #666;
  margin-left: 8px;
  font-weight: 500;
  font-family: 'Fira Code', monospace; // Моноширинный шрифт для красивых цифр

  &::before {
    content: '·';
    margin-right: 8px;
    color: #555;
  }
}

// --- Источники (Sources) ---
.sources-container {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px dashed rgba(255, 255, 255, 0.05);

  @media print {
    display: none !important;
  }
}

.source-pill {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 20px;
  text-decoration: none;
  color: #aaa;
  font-size: 0.75rem;
  font-weight: 500;
  transition: all 0.2s ease;
  box-shadow: 0 2px 5px rgba(0,0,0,0.2);

  &:hover {
    background: rgba(var(--accent-rgb), 0.1);
    border-color: var(--accent-color);
    color: var(--accent-color);
    transform: translateY(-1px);
  }

  .source-title {
    max-width: 180px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

// --- Ссылки на ветки (Branch Links) ---
.branch-links-container {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 16px;
  padding-top: 12px;
  border-top: 1px dashed rgba(255, 255, 255, 0.1);

  @media print {
    display: none !important;
  }
}

.branch-link {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  width: fit-content;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.08);
  padding: 6px 12px;
  border-radius: 8px;
  color: #aaa;
  font-size: 0.8rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s ease;

  svg {
    opacity: 0.7;
  }

  &:hover {
    background: rgba(255, 255, 255, 0.08);
    color: #fff;
  }

  &.link-back {
    border-color: rgba(var(--accent-rgb), 0.2);
    color: var(--accent-color);

    &:hover {
      background: rgba(var(--accent-rgb), 0.1);
    }
  }

  &.link-forward {
    border-color: rgba(156, 39, 176, 0.3);
    color: #ce93d8;

    &:hover {
      background: rgba(156, 39, 176, 0.15);
    }
  }
}

// --- ОСНОВНОЙ КОНТЕЙНЕР СООБЩЕНИЯ ---
.message-wrapper {
  width: 100%;
  display: flex;
  justify-content: center;
  padding: 24px 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.03);
  scroll-margin-top: 60px;
  transition: background 0.3s;

  // Модификаторы ролей для десктопа
  &.user {
    background: rgba(255, 255, 255, 0.02);
  }

  // Ховер-эффект для показа кнопок MessageActions
  &:hover :deep(.action-buttons) {
    opacity: 1;
  }

  // Мигающий курсор для последнего сообщения в процессе генерации
  &:last-child:not(:has(.generation-time)) :deep(.markdown-body > *:last-child::after) {
    content: '▋';
    display: inline-block;
    margin-left: 4px;
    color: var(--accent-color);
    animation: blink 1s step-end infinite;
    vertical-align: baseline;
  }

  // --- Внутренние контейнеры десктопа ---
  .message-content {
    width: 100%;
    max-width: 840px;
    display: flex;
    gap: 20px;
    padding: 0 4px 0 20px;
    position: relative;
  }

  .text-block {
    flex: 1;
    min-width: 0;
    position: relative;
    padding-right: 44px; // Резерв под колонку кнопок
  }

  .sticky-actions-container {
    position: absolute;
    top: 0;
    right: 0;
    height: 100%;
    pointer-events: none;
    z-index: 5;
  }

  .attachments-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 14px;
  }

  // ==========================================
  // --- АДАПТИВ ДЛЯ МОБИЛЬНЫХ УСТРОЙСТВ ---
  // ==========================================
  @media (max-width: 768px) {
    padding: 8px 0;
    background: transparent !important;
    border-bottom: none;

    .message-content {
      padding: 0 12px;
      gap: 0;
      flex-direction: column;
    }

    .text-block {
      padding-right: 0;
      display: flex;
      flex-direction: column;
      max-width: 95%;
      width: 100%;
    }

    // Переключение аватарок
    .desktop-avatar { display: none; }
    .mobile-avatar {
      display: flex;
      width: 22px;
      height: 22px;
      position: static;
    }

    .header-row {
      gap: 8px;
      margin-bottom: 4px;
    }

    .sticky-actions-container {
      position: relative;
      height: auto;
      pointer-events: auto;
      margin-bottom: 6px;
    }

    // Базовый дизайн облачка на мобилке
    .bubble-content {
      padding: 12px 16px;
      border-radius: 18px;
      width: fit-content;
      max-width: 100%;
      overflow-x: auto;
    }

    // --- ЛОГИКА РАЗДЕЛЕНИЯ USER / MODEL НА МОБИЛКЕ ---
    &.user {
      .message-content { align-items: flex-end; }
      .text-block { align-items: flex-end; }
      .header-row { flex-direction: row-reverse; } // Имя слева от аватарки

      .bubble-content {
        background: rgba(var(--accent-rgb), 0.15);
        border: 1px solid rgba(var(--accent-rgb), 0.3);
        border-top-right-radius: 4px; // Острый уголок справа
      }
    }

    &.model {
      .message-content { align-items: flex-start; }
      .text-block { align-items: flex-start; }

      .bubble-content {
        background: #1e1e1e;
        border: 1px solid #2a2a2a;
        border-top-left-radius: 4px; // Острый уголок слева
        box-shadow: 0 4px 12px rgba(0,0,0,0.1);
      }
    }
  }

  // ==========================================
  // --- СТИЛИ ДЛЯ ПЕЧАТИ (PRINT) ---
  // ==========================================
  @media print {
    page-break-inside: auto !important;
    break-inside: auto !important;
    padding: 16px 0 !important;
    border-bottom: 1px solid #333 !important;

    .message-content {
      padding: 0 20px !important; // Одинаковые отступы
      max-width: 100% !important; // Текст на весь лист
    }

    .text-block {
      padding-right: 0 !important; // Убираем отступ для кнопок
    }

    .sticky-actions-container {
      display: none !important;
    }
  }
}
</style>