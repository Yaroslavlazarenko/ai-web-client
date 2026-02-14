<script setup lang="ts">
import { ref, watch, onMounted } from 'vue'; // Импортируем watch и onMounted

const props = defineProps<{ disabled: boolean }>();
const emit = defineEmits<{ (e: 'send', text: string): void }>();
const text = ref('');

// 1. Создаем ref для доступа к DOM-элементу textarea
const textareaRef = ref<HTMLTextAreaElement | null>(null);

// 2. Функция для регулировки высоты textarea
const adjustTextareaHeight = () => {
  if (textareaRef.value) {
    textareaRef.value.style.height = 'auto'; // Сбрасываем высоту для корректного расчета scrollHeight
    textareaRef.value.style.height = `${textareaRef.value.scrollHeight}px`; // Устанавливаем высоту равную scrollHeight
  }
};

// 3. Отслеживаем изменения в text и регулируем высоту
watch(text, () => {
  adjustTextareaHeight();
}, { flush: 'post' }); // { flush: 'post' } гарантирует, что DOM обновлен до вычисления scrollHeight

// 3. Регулируем высоту при монтировании компонента
onMounted(() => {
  adjustTextareaHeight();
});

const send = () => {
  if (text.value.trim() && !props.disabled) {
    emit('send', text.value.trim());
    text.value = '';
    // Высота будет автоматически отрегулирована watcher'ом после очистки text.value
  }
};

const onKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    send();
  }
};
</script>

<template>
  <div class="input-box">
    <textarea
        ref="textareaRef"
        v-model="text"
        @keydown="onKeydown"
        placeholder="Message Gemini..."
        rows="1"
        :disabled="disabled"
    ></textarea>
    <button @click="send" :disabled="!text.trim() || disabled" class="send-btn">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M7 11L12 6L17 11M12 18V7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    </button>
  </div>
</template>

<style scoped>
.input-box {
  background: #2f2f2f;
  border: 1px solid #424242;
  border-radius: 16px;
  padding: 10px 14px;
  display: flex;
  align-items: flex-end;
  gap: 10px;
  transition: border-color 0.2s;
  box-shadow: 0 4px 12px rgba(0,0,0,0.2);
}

.input-box:focus-within {
  border-color: #666;
}

textarea {
  flex: 1;
  background: transparent;
  border: none;
  color: white;
  resize: none; /* Отключаем изменение размера пользователем */
  font-family: inherit;
  font-size: 1rem;
  padding: 8px 0;
  max-height: 200px; /* Сохраняем максимальную высоту, после которой появится прокрутка */
  outline: none;
  overflow-y: auto; /* Показываем полосу прокрутки, если текст превышает max-height */
  box-sizing: border-box; /* Важно для корректного расчета высоты с padding */
}

.send-btn {
  background: #fff;
  color: #000;
  border: none;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: opacity 0.2s;
}

.send-btn:disabled {
  background: #444;
  color: #666;
  cursor: not-allowed;
}
</style>