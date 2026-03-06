<!-- src/components/modals/ImageEditorModal.vue -->
<script setup lang="ts">
import { ref, watch, nextTick } from 'vue';
import type { Attachment } from '../../types/chat';

// --- БАЗОВЫЕ КОМПОНЕНТЫ И ИКОНКИ ---
import BaseModal from '../ui/BaseModal.vue';
import BaseButton from '../ui/BaseButton.vue';
import { Brush, Crop, Undo2, X } from 'lucide-vue-next';

const props = defineProps<{
  isOpen: boolean;
  file: Attachment | null;
}>();

const emit = defineEmits(['close', 'save']);

const canvasRef = ref<HTMLCanvasElement | null>(null);
const containerRef = ref<HTMLDivElement | null>(null);

const mode = ref<'draw' | 'crop'>('draw');
const color = ref('#ff3b30'); // Текущий цвет кисти
const brushSize = ref(4);

// История для Undo
const history = ref<string[]>([]);

// Внутренние переменные Canvas
let ctx: CanvasRenderingContext2D | null = null;
let isDrawing = false;
let lastX = 0;
let lastY = 0;

// Логика Crop (Обрезки)
const isCropping = ref(false);
const cropStart = ref({ x: 0, y: 0 });
const cropEnd = ref({ x: 0, y: 0 });

const colors =['#ff3b30', '#34c759', '#007aff', '#ffcc00', '#ffffff', '#000000'];

// Инициализация изображения на Canvas
const initCanvas = () => {
  if (!props.file || !canvasRef.value) return;

  const img = new Image();
  img.onload = () => {
    const canvas = canvasRef.value!;
    ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Устанавливаем реальные размеры холста по изображению
    canvas.width = img.width;
    canvas.height = img.height;
    ctx.drawImage(img, 0, 0);

    // Сохраняем изначальное состояние
    saveHistoryState();
  };
  img.src = `data:${props.file.mimeType};base64,${props.file.content}`;
};

watch(() => props.isOpen, async (open) => {
  if (open) {
    history.value =[];
    mode.value = 'draw';
    cropStart.value = { x: 0, y: 0 };
    cropEnd.value = { x: 0, y: 0 };

    await nextTick();
    initCanvas();
  }
});

// --- ВСПОМОГАТЕЛЬНАЯ ФУНКЦИЯ ДЛЯ КООРДИНАТ ---
const getCoordinates = (e: MouseEvent | TouchEvent) => {
  if (!canvasRef.value) return { x: 0, y: 0 };
  const rect = canvasRef.value.getBoundingClientRect();
  const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
  const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

  const scaleX = canvasRef.value.width / rect.width;
  const scaleY = canvasRef.value.height / rect.height;

  return {
    x: (clientX - rect.left) * scaleX,
    y: (clientY - rect.top) * scaleY
  };
};

// --- СОБЫТИЯ МЫШИ / ТАЧА ---
const startAction = (e: MouseEvent | TouchEvent) => {
  e.preventDefault();
  const { x, y } = getCoordinates(e);

  if (mode.value === 'draw') {
    isDrawing = true;
    lastX = x;
    lastY = y;
  } else if (mode.value === 'crop') {
    isCropping.value = true;
    cropStart.value = { x, y };
    cropEnd.value = { x, y };
  }
};

const moveAction = (e: MouseEvent | TouchEvent) => {
  e.preventDefault();
  const { x, y } = getCoordinates(e);

  if (mode.value === 'draw' && isDrawing && ctx) {
    ctx.beginPath();
    ctx.moveTo(lastX, lastY);
    ctx.lineTo(x, y);
    ctx.strokeStyle = color.value;
    ctx.lineWidth = brushSize.value;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    lastX = x;
    lastY = y;
  } else if (mode.value === 'crop' && isCropping.value) {
    cropEnd.value = { x, y };
  }
};

const endAction = () => {
  if (mode.value === 'draw' && isDrawing) {
    isDrawing = false;
    saveHistoryState();
  } else if (mode.value === 'crop' && isCropping.value) {
    isCropping.value = false;
  }
};

// --- ЛОГИКА ОБРЕЗКИ (CROP) ---
const applyCrop = () => {
  if (!canvasRef.value || !ctx) return;
  const canvas = canvasRef.value;

  const startX = Math.min(cropStart.value.x, cropEnd.value.x);
  const startY = Math.min(cropStart.value.y, cropEnd.value.y);
  const width = Math.abs(cropEnd.value.x - cropStart.value.x);
  const height = Math.abs(cropEnd.value.y - cropStart.value.y);

  if (width < 10 || height < 10) {
    clearCrop();
    return;
  }

  const tempCanvas = document.createElement('canvas');
  const tempCtx = tempCanvas.getContext('2d');
  tempCanvas.width = width;
  tempCanvas.height = height;

  tempCtx?.drawImage(canvas, startX, startY, width, height, 0, 0, width, height);

  canvas.width = width;
  canvas.height = height;
  ctx.drawImage(tempCanvas, 0, 0);

  clearCrop();
  saveHistoryState();
};

const clearCrop = () => {
  cropStart.value = { x: 0, y: 0 };
  cropEnd.value = { x: 0, y: 0 };
};

// --- ИСТОРИЯ И СОХРАНЕНИЕ ---
const saveHistoryState = () => {
  if (canvasRef.value) {
    history.value.push(canvasRef.value.toDataURL());
  }
};

const undo = () => {
  if (history.value.length > 1) {
    history.value.pop();
    const prevData = history.value[history.value.length - 1];
    const img = new Image();
    img.onload = () => {
      const canvas = canvasRef.value!;
      canvas.width = img.width;
      canvas.height = img.height;
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
      ctx?.drawImage(img, 0, 0);
    };
    img.src = prevData;
  }
};

const handleSave = () => {
  if (!canvasRef.value || !props.file) return;

  const dataUrl = canvasRef.value.toDataURL(props.file.mimeType);
  const base64Content = dataUrl.split(',')[1];

  emit('save', { id: props.file.id, content: base64Content });
};
</script>

<template>
  <BaseModal :is-open="isOpen" max-width="1000px" @close="$emit('close')">

    <!-- КАСТОМНАЯ ШАПКА (Инструменты) -->
    <template #header>
      <div class="tools-left">
        <BaseButton
            :variant="mode === 'draw' ? 'secondary' : 'ghost'"
            size="sm"
            @click="mode = 'draw'; clearCrop()"
        >
          <Brush :size="16" /> Draw
        </BaseButton>
        <BaseButton
            :variant="mode === 'crop' ? 'secondary' : 'ghost'"
            size="sm"
            @click="mode = 'crop'"
        >
          <Crop :size="16" /> Crop
        </BaseButton>

        <div class="divider"></div>

        <!-- Цвета (Только для кисти) -->
        <div v-if="mode === 'draw'" class="color-picker">
          <button
              v-for="c in colors" :key="c"
              class="color-dot"
              :class="{ active: color === c }"
              :style="{ backgroundColor: c }"
              @click="color = c"
          ></button>
        </div>

        <!-- Кнопки обрезки (Только при выделении) -->
        <div v-if="mode === 'crop' && cropStart.x !== cropEnd.x" class="crop-actions">
          <BaseButton variant="primary" size="sm" @click="applyCrop">Apply</BaseButton>
          <BaseButton variant="secondary" size="sm" @click="clearCrop">Cancel</BaseButton>
        </div>
      </div>

      <div class="tools-right">
        <BaseButton variant="ghost" size="icon" @click="undo" :disabled="history.length <= 1" title="Undo">
          <Undo2 :size="18" />
        </BaseButton>
        <BaseButton variant="primary" size="sm" @click="handleSave">Save</BaseButton>
        <BaseButton variant="ghost" size="icon" @click="$emit('close')" title="Close">
          <X :size="18" />
        </BaseButton>
      </div>
    </template>

    <!-- РАБОЧАЯ ОБЛАСТЬ (Canvas) -->
    <template #default>
      <div class="canvas-container" ref="containerRef">
        <div class="canvas-wrapper">
          <canvas
              ref="canvasRef"
              class="main-canvas"
              :class="{ 'crosshair': mode === 'crop' }"
              @mousedown="startAction"
              @mousemove="moveAction"
              @mouseup="endAction"
              @mouseleave="endAction"
              @touchstart="startAction"
              @touchmove="moveAction"
              @touchend="endAction"
          ></canvas>

          <!-- ВИЗУАЛЬНАЯ РАМКА ОБРЕЗКИ -->
          <div
              v-if="mode === 'crop' && cropStart.x !== cropEnd.x"
              class="crop-overlay"
              :style="{
              left: `${Math.min(cropStart.x, cropEnd.x) / canvasRef!.width * 100}%`,
              top: `${Math.min(cropStart.y, cropEnd.y) / canvasRef!.height * 100}%`,
              width: `${Math.abs(cropEnd.x - cropStart.x) / canvasRef!.width * 100}%`,
              height: `${Math.abs(cropEnd.y - cropStart.y) / canvasRef!.height * 100}%`
            }"
          ></div>
        </div>
      </div>
    </template>

  </BaseModal>
</template>

<style scoped lang="scss">
/* --- ПЕРЕОПРЕДЕЛЕНИЕ СТИЛЕЙ БАЗОВОЙ МОДАЛКИ (Full-bleed дизайн) --- */
:deep(.modal-content) {
  height: 85vh; /* Заставляем модалку растянуться почти на весь экран */
}

:deep(.modal-body) {
  padding: 0 !important; /* Убираем отступы, чтобы холст заполнил всё тело */
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

/* --- ПАНЕЛЬ ИНСТРУМЕНТОВ В ШАПКЕ --- */
.tools-left,
.tools-right {
  display: flex;
  align-items: center;
  gap: 12px;
}

.divider {
  width: 1px;
  height: 20px;
  background: #444;
  margin: 0 4px;
}

.color-picker {
  display: flex;
  gap: 8px;

  .color-dot {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    border: 2px solid transparent;
    cursor: pointer;
    transition: transform 0.2s;

    &.active {
      transform: scale(1.2);
      border-color: #fff;
      box-shadow: 0 0 5px rgba(255, 255, 255, 0.5);
    }
  }
}

.crop-actions {
  display: flex;
  gap: 8px;
}

/* --- РАБОЧАЯ ОБЛАСТЬ --- */
.canvas-container {
  flex: 1;
  background: #111;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  padding: 20px;
  position: relative;

  .canvas-wrapper {
    position: relative;
    max-width: 100%;
    max-height: 100%;
    box-shadow: 0 0 20px rgba(0, 0, 0, 0.5);

    .main-canvas {
      display: block;
      max-width: 100%;
      max-height: 75vh;
      touch-action: none;

      &.crosshair {
        cursor: crosshair;
      }
    }

    .crop-overlay {
      position: absolute;
      border: 2px dashed #fff;
      background: rgba(255, 255, 255, 0.1);
      box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.6);
      pointer-events: none;
    }
  }
}
</style>