<!-- src/components/chat/message/ThoughtBlock.vue -->
<script setup lang="ts">
import { ref } from 'vue';
import { BrainCircuit, ChevronRight } from 'lucide-vue-next';

defineProps<{ thoughtHtml: string }>();

const detailsRef = ref<HTMLDetailsElement | null>(null);

const toggleDetails = () => {
  if (detailsRef.value) {
    detailsRef.value.open = !detailsRef.value.open;
  }
};
</script>

<template>
  <div class="thought-block">
    <div class="left-click-area" @click="toggleDetails" @mousedown.prevent title="Toggle reasoning"></div>
    <details ref="detailsRef">
      <summary>
        <div class="summary-content">
          <BrainCircuit :size="16" class="brain-icon" />
          <span>Reasoning Process</span>
        </div>
        <ChevronRight :size="16" class="chevron-icon" />
      </summary>
      <div class="thought-content markdown-body" v-html="thoughtHtml"></div>
    </details>
  </div>
</template>

<style lang="scss" scoped>
// --- Анимация появления контента ---
@keyframes slideDownFade {
  from {
    opacity: 0;
    transform: translateY(-0.25rem);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

// --- Главный контейнер размышлений ---
.thought-block {
  position: relative;
  margin-bottom: 1.25rem;
  background: var(--color-background-soft);
  border: 0.0625rem solid var(--color-border);
  border-left: 0.1875rem solid var(--color-border-hover);
  border-radius: var(--radius-xl);
  overflow: hidden;
  transition: border-color 0.3s ease, background 0.3s ease;

  &:hover {
    border-left-color: var(--accent-color);
    background: var(--color-background-mute);
  }

  @media (max-width: 37.5rem) {
    border-radius: 0.5rem;
  }

  // Стили для открытого состояния
  details[open] > summary {
    background: rgba(var(--accent-rgb), 0.05);
    border-bottom: 0.0625rem solid var(--color-border);

    .chevron-icon {
      transform: rotate(90deg);
      color: var(--accent-color);
    }

    .brain-icon {
      color: var(--accent-color);
    }
  }

  // --- Заголовок (Summary) ---
  summary {
    padding: 0.75rem 1rem;
    color: var(--color-text-secondary);
    cursor: pointer;
    font-size: 0.85rem;
    font-weight: 600;
    -webkit-user-select: none;
    user-select: none;
    list-style: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    transition: all var(--transition-normal) ease;
    position: relative;
    z-index: 1;

    &::-webkit-details-marker {
      display: none;
    }

    &:hover {
      color: var(--color-text-primary);
      background: rgba(var(--accent-rgb), 0.02);
    }

    .summary-content {
      display: flex;
      align-items: center;
      gap: 0.625rem;
    }

    .chevron-icon, .brain-icon {
      transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
    }
  }
}

.left-click-area {
  position: absolute;
  top: 0;
  left: 0;
  bottom: 0;
  width: 1rem;
  cursor: pointer;
  z-index: 10;
}

// --- Внутренний контейнер с Markdown ---
.thought-content {
  padding: 1rem 1.25rem;
  color: var(--color-text-secondary);
  font-size: 0.9rem;
  line-height: 1.6;
  animation: slideDownFade 0.3s ease-out;

  @media (max-width: 37.5rem) {
    padding: 0.75rem 1rem;
  }
}

// --- СПЕЦИФИЧНЫЕ СТИЛИ ДЛЯ ИНЪЕКТИРОВАННОГО MARKDOWN ---
:deep(.thought-content.markdown-body) {

  p { margin-top: 0; margin-bottom: 0.625rem; }
  p:last-child { margin-bottom: 0; }

  // 1. Стилизация логов поиска (blockquote)
  blockquote {
    border-left: 0.1875rem solid var(--accent-color);
    background: var(--color-background-mute);
    padding: 0.625rem 0.875rem;
    margin: 0.75rem 0;
    border-radius: 0 0.5rem 0.5rem 0;
    color: var(--color-text-secondary);
    font-style: normal;
    font-family: system-ui, -apple-system, sans-serif;

    p { margin: 0; }
  }

  // 2. ВЛОЖЕННЫЕ СПОЙЛЕРЫ (Результаты от Grok)
  details {
    background: var(--color-background-soft);
    border: 0.0625rem solid var(--color-border);
    border-radius: 0.5rem;
    margin: 0.75rem 0;
    overflow: hidden;

    summary {
      padding: 0.625rem 0.875rem;
      background: rgba(var(--accent-rgb), 0.04);
      color: var(--color-text-primary);
      font-size: 0.85rem;
      font-weight: 500;
      cursor: pointer;
      list-style: none;
      transition: background var(--transition-normal);

      &::-webkit-details-marker { display: none; }
      &:hover { background: rgba(var(--accent-rgb), 0.08); }

      &::before {
        content: '▶';
        display: inline-block;
        margin-right: 0.5rem;
        font-size: 0.8rem;
        transition: transform var(--transition-normal);
        color: var(--color-text-muted);
      }
    }

    &[open] > summary {
      border-bottom: 0.0625rem solid var(--color-border);
      &::before { transform: rotate(90deg); color: var(--color-text-primary); }
    }
  }

  // 3. БЛОКИ КОДА И КНОПКА КОПИРОВАНИЯ
  .code-wrapper {
    background: var(--color-background-mute);
    border: 0.0625rem solid var(--color-border);
    border-radius: 0.5rem;
    overflow: hidden;
    margin: 0.75rem 0;

    .code-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 0.5rem 0.75rem;
      background: var(--color-card);
      border-bottom: 0.0625rem solid var(--color-background-soft);

      .code-lang {
        font-size: 0.75rem;
        color: var(--color-text-muted);
        text-transform: uppercase;
        font-family: system-ui, sans-serif;
      }

      .copy-btn {
        background: transparent;
        border: none;
        color: var(--color-text-muted);
        cursor: pointer;
        font-size: 0.75rem;
        font-family: system-ui, sans-serif;
        padding: 0.25rem 0.5rem;
        border-radius: var(--radius-sm);
        transition: all var(--transition-normal);

        &:hover {
          background: rgba(var(--accent-rgb), 0.1);
          color: var(--color-text-primary);
        }

        // Выравнивание иконок и текста
        .copy-default, .copy-success {
          display: flex;
          align-items: center;
          gap: 0.375rem;
        }

        // Логика переключения стейтов (копирование)
        .copy-success { display: none; color: var(--color-success); }

        &.copied .copy-default { display: none; }
        &.copied .copy-success { display: flex; }
      }
    }

    pre {
      margin: 0;
      padding: 0.875rem;
      background: transparent;
      border: none;
      border-radius: 0;
      overflow-x: auto;
      font-family: 'Fira Code', monospace;
      font-size: 0.85rem;
      color: var(--color-text-primary);
    }
  }

  // Если блок кода лежит прямо внутри спойлера (как отчет Grok), убираем у него двойные рамки
  details > .code-wrapper {
    margin: 0 !important;
    border: none !important;
    border-radius: 0 0 0.5rem 0.5rem !important;

    .code-header { border-top: none; }
  }

  a {
    color: var(--accent-color);
    text-decoration: none;
    &:hover { text-decoration: underline; }
  }
}
</style>