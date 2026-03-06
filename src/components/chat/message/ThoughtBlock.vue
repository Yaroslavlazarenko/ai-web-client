<script setup lang="ts">
defineProps<{ thoughtHtml: string }>();
</script>

<template>
  <div class="thought-block">
    <details>
      <summary>Reasoning Process</summary>
      <div class="thought-content markdown-body" v-html="thoughtHtml"></div>
    </details>
  </div>
</template>

<style lang="scss" scoped>
// --- Анимация выпадания ---
@keyframes slideDown {
  from {
    opacity: 0;
    transform: translateY(-5px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

// --- Основной контейнер ---
.thought-block {
  margin-bottom: 20px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.05);
  border-left: 3px solid #444; /* Акцентная линия слева */
  border-radius: 10px;
  overflow: hidden;
  transition: all 0.3s ease;

  &:hover {
    background: rgba(255, 255, 255, 0.05);
    border-left-color: #666;
  }

  @media (max-width: 600px) {
    margin-left: 0;
    border-radius: 8px;
  }

  // --- Состояние, когда блок открыт ---
  details[open] > summary {
    color: #aaa;
    border-bottom: 1px solid rgba(255, 255, 255, 0.05);
    margin-bottom: 4px;

    &::before {
      transform: rotate(90deg);
      color: var(--accent-color); /* Подсвечиваем стрелочку при открытии */
    }
  }

  // --- Заголовок (Summary) ---
  summary {
    padding: 12px 16px;
    color: #888;
    cursor: pointer;
    font-size: 0.85rem;
    font-weight: 600;
    user-select: none;
    list-style: none; /* Убираем стандартный треугольник в Chrome */
    display: flex;
    align-items: center;
    gap: 10px;
    transition: color 0.2s;

    &:hover {
      color: #ccc;
    }

    /* Убираем стандартный треугольник в Firefox */
    &::-webkit-details-marker {
      display: none;
    }

    /* Кастомный индикатор (стрелочка) */
    &::before {
      content: '→';
      display: inline-block;
      font-size: 1rem;
      transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
      color: #555;
    }
  }
}

// --- Контент внутри ---
.thought-content {
  padding: 12px 16px 20px 20px;
  color: #999; /* Текст мыслей чуть тусклее основного */
  position: relative;
  animation: slideDown 0.3s ease-out;

  @media (max-width: 600px) {
    padding: 10px 14px 16px;
  }
}

// --- Специфические стили для Markdown внутри размышлений ---
:deep(.thought-content.markdown-body) {
  font-size: 0.9rem;
  line-height: 1.6;

  // Делаем заголовки менее кричащими
  h1, h2, h3 {
    font-size: 1.1em;
    margin: 1em 0 0.5em;
    color: #bbb;
  }

  // Уменьшаем яркость блоков кода
  pre {
    background: rgba(0, 0, 0, 0.3);
    border: 1px solid rgba(255, 255, 255, 0.05);
    border-radius: 8px;
  }

  // Цитаты
  blockquote {
    border-left: 2px solid #333;
    padding-left: 12px;
    color: #777;
    font-style: italic;
  }

  // Ссылки
  a {
    color: var(--accent-color);
    opacity: 0.7;
    text-decoration: underline;

    &:hover {
      opacity: 1;
    }
  }
}
</style>