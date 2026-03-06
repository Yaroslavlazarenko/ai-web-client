<script setup lang="ts">
import { ref, watch, nextTick, onUnmounted } from 'vue';
import type { Attachment } from '../../types/chat';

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

// --- ОБРАБОТЧИК КЛАВИШИ ESCAPE ---
const handleKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Escape' && props.isOpen) {
    e.preventDefault();
    e.stopPropagation(); // Блокируем передачу события в App.vue
    emit('close');
  }
};

watch(() => props.isOpen, async (open) => {
  if (open) {
    history.value =[];
    mode.value = 'draw';
    cropStart.value = { x: 0, y: 0 };
    cropEnd.value = { x: 0, y: 0 };

    // Подписываемся на события клавиатуры с перехватом
    window.addEventListener('keydown', handleKeydown, { capture: true });

    await nextTick();
    initCanvas();
  } else {
    window.removeEventListener('keydown', handleKeydown, { capture: true });
  }
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown, { capture: true });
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
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="isOpen" class="modal-overlay" @click.self="$emit('close')">
        <div class="editor-content">

          <!-- ШАПКА / ИНСТРУМЕНТЫ -->
          <header class="editor-header">
            <div class="tools-left">
              <button class="tool-btn" :class="{ active: mode === 'draw' }" @click="mode = 'draw'; clearCrop()">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/></svg>
                Draw
              </button>
              <button class="tool-btn" :class="{ active: mode === 'crop' }" @click="mode = 'crop'">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6.13 1L6 16a2 2 0 0 0 2 2h15"/><path d="M1 6.13L16 6a2 2 0 0 1 2 2v15"/></svg>
                Crop
              </button>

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
                <button class="btn-apply-crop" @click="applyCrop">Apply</button>
                <button class="btn-cancel-crop" @click="clearCrop">Cancel</button>
              </div>
            </div>

            <div class="tools-right">
              <button class="tool-btn" @click="undo" :disabled="history.length <= 1" title="Undo">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3l-3 2.7"/></svg>
              </button>
              <button class="save-btn" @click="handleSave">Save</button>
              <button class="close-btn" @click="$emit('close')">✕</button>
            </div>
          </header>

          <!-- РАБОЧАЯ ОБЛАСТЬ -->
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

        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped lang="scss">
/* --- АНИМАЦИИ --- */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

/* --- ОБЩИЕ СТИЛИ --- */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.9);
  backdrop-filter: blur(5px);
  z-index: 100000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.editor-content {
  background: #1e1e1e;
  width: 100%;
  max-width: 1000px;
  height: 85vh;
  border-radius: 16px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.5);

  /* --- ШАПКА / ИНСТРУМЕНТЫ --- */
  .editor-header {
    background: #252525;
    padding: 12px 20px;
    border-bottom: 1px solid #333;
    display: flex;
    justify-content: space-between;
    align-items: center;

    .tools-left,
    .tools-right {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .tool-btn {
      background: transparent;
      border: 1px solid transparent;
      color: #aaa;
      padding: 6px 12px;
      border-radius: 8px;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 0.85rem;
      transition: all 0.2s;

      &:hover:not(:disabled) {
        background: #333;
        color: #fff;
      }

      &.active {
        background: rgba(var(--accent-rgb), 0.15);
        color: var(--accent-color);
        border-color: rgba(var(--accent-rgb), 0.3);
      }

      &:disabled {
        opacity: 0.4;
        cursor: not-allowed;
      }
    }

    .divider {
      width: 1px;
      height: 20px;
      background: #444;
      margin: 0 8px;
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

      .btn-apply-crop {
        background: #34c759;
        color: #fff;
        border: none;
        padding: 4px 12px;
        border-radius: 6px;
        cursor: pointer;
        font-size: 0.8rem;
        font-weight: bold;
      }

      .btn-cancel-crop {
        background: #444;
        color: #fff;
        border: none;
        padding: 4px 12px;
        border-radius: 6px;
        cursor: pointer;
        font-size: 0.8rem;
      }
    }

    .save-btn {
      background: var(--accent-color);
      color: #fff;
      border: none;
      padding: 6px 16px;
      border-radius: 8px;
      font-weight: 600;
      cursor: pointer;
    }

    .close-btn {
      background: transparent;
      border: none;
      color: #888;
      font-size: 1.2rem;
      cursor: pointer;

      &:hover {
        color: #fff;
      }
    }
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
        max-height: 80vh;
        touch-action: none;
        cursor: crosshair;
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
}
</style>