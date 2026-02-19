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

<style scoped>
/* Основной контейнер */
.thought-block {
  margin-bottom: 20px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.05);
  border-left: 3px solid #444; /* Акцентная линия слева */
  border-radius: 10px;
  overflow: hidden;
  transition: all 0.3s ease;
}

/* Эффект при наведении на весь блок */
.thought-block:hover {
  background: rgba(255, 255, 255, 0.05);
  border-left-color: #666;
}

/* Заголовок (Summary) */
.thought-block summary {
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
}

/* Убираем стандартный треугольник в Firefox */
.thought-block summary::-webkit-details-marker {
  display: none;
}

/* Кастомный индикатор (стрелочка) */
.thought-block summary::before {
  content: '→';
  display: inline-block;
  font-size: 1rem;
  transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  color: #555;
}

/* Состояние, когда блок открыт */
.thought-block details[open] > summary {
  color: #aaa;
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
  margin-bottom: 4px;
}

.thought-block details[open] > summary::before {
  transform: rotate(90deg);
  color: var(--accent-color); /* Подсвечиваем стрелочку при открытии */
}

.thought-block summary:hover {
  color: #ccc;
}

/* Контент внутри */
.thought-content {
  padding: 12px 16px 20px 20px;
  color: #999; /* Текст мыслей чуть тусклее основного */
  position: relative;
  /* Анимация появления текста */
  animation: slideDown 0.3s ease-out;
}

/* Специфические стили для Markdown внутри размышлений */
:deep(.thought-content.markdown-body) {
  font-size: 0.9rem;
  line-height: 1.6;
}

/* Делаем заголовки внутри мыслей менее кричащими */
:deep(.thought-content.markdown-body h1),
:deep(.thought-content.markdown-body h2),
:deep(.thought-content.markdown-body h3) {
  font-size: 1.1em;
  margin: 1em 0 0.5em;
  color: #bbb;
}

/* Уменьшаем яркость блоков кода внутри мыслей */
:deep(.thought-content.markdown-body pre) {
  background: rgba(0, 0, 0, 0.3);
  border: 1px solid rgba(255, 255, 255, 0.05);
  border-radius: 8px;
}

/* Цитаты внутри мыслей */
:deep(.thought-content.markdown-body blockquote) {
  border-left: 2px solid #333;
  padding-left: 12px;
  color: #777;
  font-style: italic;
}

/* Ссылки внутри мыслей */
:deep(.thought-content.markdown-body a) {
  color: var(--accent-color);
  opacity: 0.7;
  text-decoration: underline;
}

:deep(.thought-content.markdown-body a:hover) {
  opacity: 1;
}

/* Анимация "выпадания" контента */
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

/* Адаптив для мобилок */
@media (max-width: 600px) {
  .thought-block {
    margin-left: 0;
    border-radius: 8px;
  }
  .thought-content {
    padding: 10px 14px 16px;
  }
}
</style>