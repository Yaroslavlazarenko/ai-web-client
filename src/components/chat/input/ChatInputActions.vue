<!-- src/components/chat/input/ChatInputActions.vue -->
<script setup lang="ts">
/**
 * ChatInputActions — the action row below the chat textarea (rendered inside ChatInput).
 * Hosts the attachment menu, link/voice buttons, the ModelSelector, and the Run/Stop/Queue
 * send button. Renders the live recording waveform on a canvas, and on mobile implements a
 * long-press radial gesture on the send button to send with the alternative model.
 * Pulls shared input state/handlers via the injected `chatInputContext`.
 */
import { ref, computed, onMounted, onUnmounted, inject, watch, nextTick } from 'vue';
import { useChatStore } from '../../../stores/chat';
import { useConfigStore } from '../../../stores/config';
import ModelSelector from '../../shared/ModelSelector.vue';
import BaseDropdown, { type DropdownOption } from '../../ui/BaseDropdown.vue';
import BaseButton from '../../ui/BaseButton.vue';
import BaseSpinner from '../../ui/BaseSpinner.vue';
import { Mic, X, Sparkles, Square, Youtube, CornerDownLeft, Plus } from 'lucide-vue-next';

const chat = useChatStore();
const config = useConfigStore();

// Destructure directly! Since we passed a plain object of Refs, they stay reactive.
const {
  attachments, canSend, isDraining, isRecording, isTranscribing, volume,
  triggerFileInput, triggerImageInput, triggerCameraInput, handleOpenLinkModal, handleOpenCameraModal, handleToggleMic, handleSend, stopGeneration
} = inject<any>('chatInputContext');

const isMac = ref(false);
const isMobile = ref(false);
// Check if current model is TTS/Audio
const isCurrentModelAudio = computed(() => {
  const currentModel = config.sortedModels.find(m => m.name === config.selectedModelId);
  const clean = (currentModel?.name || config.selectedModelId || '').replace(/^models\//, '');
  return clean.includes('tts') || currentModel?.supportedActions?.some(a => a.includes('speech'));
});

// Dynamically get voices for the current model from the API catalog
const geminiSpeechVoiceOptions = computed<DropdownOption[]>(() => {
  const currentModel = config.sortedModels.find(m => m.name === config.selectedModelId);
  const voicesList = currentModel?.voices && currentModel.voices.length > 0
    ? currentModel.voices
    : ['Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir', 'Aoede', 'Leda', 'Orus', 'Callirrhoe', 'Autonoe', 'Enceladus', 'Iapetus', 'Umbriel', 'Fola', 'Rami'];

  return voicesList.map(v => ({
    value: v,
    label: v
  }));
});
const isAttachmentMenuOpen = ref(false);
const attachmentMenuRef = ref<HTMLElement | null>(null);
const popoverMenuRef = ref<HTMLElement | null>(null);

// Audio Waveform Visualization
const waveformCanvas = ref<HTMLCanvasElement | null>(null);
let animationFrameId: number | null = null;
let volumeHistory: number[] = [];
let scrollOffset = 0;

const barWidth = 4;
const barGap = 3;
const stepDistance = barWidth + barGap;
const scrollSpeed = 1.6; // Slightly faster scroll for responsive columns

// Begin the requestAnimationFrame loop that draws the scrolling microphone-volume waveform
// onto the canvas (handles high-DPI scaling and live resize). Stops itself when not recording.
const startVisualizer = () => {
  nextTick(() => {
    const canvas = waveformCanvas.value;
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Handle high-DPI scaling
    const rect = canvas.getBoundingClientRect();
    const width = rect.width || 300;
    const height = rect.height || 38;
    
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    // Populate history with standard base value (flat quiet line)
    const numBars = Math.ceil(width / stepDistance) + 1;
    volumeHistory = Array(numBars).fill(0.005);
    scrollOffset = 0;

    const draw = () => {
      if (!isRecording.value) return;

      const currentRect = canvas.getBoundingClientRect();
      const currentWidth = currentRect.width || 300;
      const currentHeight = currentRect.height || 38;
      
      // Dynamic resize of canvas in case of window/layout change
      if (canvas.width !== currentWidth * dpr || canvas.height !== currentHeight * dpr) {
        canvas.width = currentWidth * dpr;
        canvas.height = currentHeight * dpr;
        ctx.scale(dpr, dpr);
        
        const newNumBars = Math.ceil(currentWidth / stepDistance) + 1;
        while (volumeHistory.length < newNumBars) {
          volumeHistory.unshift(0.005);
        }
        if (volumeHistory.length > newNumBars) {
          volumeHistory = volumeHistory.slice(volumeHistory.length - newNumBars);
        }
      }

      ctx.clearRect(0, 0, currentWidth, currentHeight);

      // Increment horizontal offset
      scrollOffset += scrollSpeed;
      if (scrollOffset >= stepDistance) {
        scrollOffset -= stepDistance;
        volumeHistory.shift();
        
        // Push the latest normalized volume level (0 to 1)
        volumeHistory.push(volume.value);
      }

      // Query real-time active CSS theme variables to look integrated
      const style = getComputedStyle(canvas);
      const accent = style.getPropertyValue('--accent-color').trim() || '#b3204d';
      const errorColor = style.getPropertyValue('--color-error').trim() || '#ff6b6b';
      const secondaryColor = style.getPropertyValue('--color-secondary').trim() || '#ab47bc';

      // Beautiful vertical linear gradient mirroring premium voice note designs
      const grad = ctx.createLinearGradient(0, 0, 0, currentHeight);
      grad.addColorStop(0, errorColor);
      grad.addColorStop(0.5, accent);
      grad.addColorStop(1, secondaryColor);

      ctx.fillStyle = grad;

      const time = Date.now();
      const numBarsToDraw = volumeHistory.length;
      
      for (let i = 0; i < numBarsToDraw; i++) {
        const x = i * stepDistance - scrollOffset;
        if (x + barWidth < 0 || x > currentWidth) continue;

        const volVal = volumeHistory[i];
        const maxH = currentHeight * 0.95;
        
        // Non-linear sqrt scaling is perfect for human loudness perception
        // which makes peaks look very sharp, prominent, and proportional to loudness
        const baseH = Math.sqrt(volVal) * maxH;
        
        // Very subtle baseline (3px ± 0.5px ripple) when silent, so the flat line is clear
        const idleH = 3 + Math.sin(time * 0.005 + i * 0.3) * 0.5;
        
        const h = Math.max(baseH, idleH);
        const y = (currentHeight - h) / 2;

        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(x, y, barWidth, h, barWidth / 2);
        } else {
          ctx.rect(x, y, barWidth, h);
        }
        ctx.fill();
      }

      animationFrameId = requestAnimationFrame(draw);
    };

    animationFrameId = requestAnimationFrame(draw);
  });
};

const stopVisualizer = () => {
  if (animationFrameId) {
    cancelAnimationFrame(animationFrameId);
    animationFrameId = null;
  }
};

watch(isRecording, (recording) => {
  if (recording) {
    startVisualizer();
  } else {
    stopVisualizer();
  }
});

// Desktop: open the file picker directly; mobile: toggle the bottom-sheet attachment menu
const toggleAttachmentMenu = () => {
  if (!isMobile.value) {
    triggerFileInput();
  } else {
    isAttachmentMenuOpen.value = !isAttachmentMenuOpen.value;
  }
};

const handleUploadFile = () => {
  isAttachmentMenuOpen.value = false;
  triggerFileInput();
};

const handlePhotoGallery = () => {
  isAttachmentMenuOpen.value = false;
  triggerImageInput();
};

const handleTakePhoto = () => {
  isAttachmentMenuOpen.value = false;
  triggerCameraInput();
};

const handleClickOutside = (e: MouseEvent) => {
  const target = e.target as Node;
  if (
    attachmentMenuRef.value &&
    !attachmentMenuRef.value.contains(target) &&
    (!popoverMenuRef.value || !popoverMenuRef.value.contains(target))
  ) {
    isAttachmentMenuOpen.value = false;
  }
};

const updateIsMobile = () => {
  isMobile.value = window.innerWidth <= 600;
};

onMounted(() => {
  isMac.value = /Mac|iPod|iPhone|iPad/.test(navigator.platform) || /Mac OS X/.test(navigator.userAgent);
  updateIsMobile();
  window.addEventListener('resize', updateIsMobile);
  document.addEventListener('click', handleClickOutside);
});

onUnmounted(() => {
  window.removeEventListener('resize', updateIsMobile);
  document.removeEventListener('click', handleClickOutside);
});

// --- Swipe to close on mobile ---
// Drag the attachment bottom-sheet down past a threshold to dismiss it
const touchStartY = ref(0);
const touchCurrentY = ref(0);
const dropdownTransform = computed(() => {
  if (touchStartY.value === 0) return {};
  const delta = touchCurrentY.value - touchStartY.value;
  if (delta > 0) {
    return { transform: `translateY(${delta}px)`, transition: 'none' };
  }
  return {};
});
const onTouchStart = (e: TouchEvent) => {
  touchStartY.value = e.touches[0].clientY;
  touchCurrentY.value = e.touches[0].clientY;
};
const onTouchMove = (e: TouchEvent) => {
  if (!touchStartY.value) return;
  const currentY = e.touches[0].clientY;
  if (currentY > touchStartY.value) {
    touchCurrentY.value = currentY;
    e.preventDefault();
  }
};
const onTouchEnd = () => {
  if (!touchStartY.value) return;
  const delta = touchCurrentY.value - touchStartY.value;
  // A closing sheet keeps its place under the finger, the leave animation goes on from there
  if (delta > 60) isAttachmentMenuOpen.value = false;
  else endSwipe();
};
const endSwipe = () => {
  touchStartY.value = 0;
  touchCurrentY.value = 0;
};

// --- LONG PRESS ON THE SEND BUTTON ON MOBILE ---
let longPressTimer: ReturnType<typeof setTimeout> | null = null;
// The send button element a send-tap began on; null when no tap is in progress. A tap
// survives small finger drift (which only cancels the long-press) as long as the finger
// is released over the button.
let tapButtonEl: HTMLElement | null = null;
const isCircularMenuOpen = ref(false);
const startX = ref(0);
const startY = ref(0);
const isAltHovered = ref(false);

// Start a long-press timer on the send button; on fire it opens the radial "ALT model" menu
const handleSendTouchStart = (e: TouchEvent) => {
  if (chat.isGenerating || !canSend.value || !isMobile.value) return;
  
  startX.value = e.touches[0].clientX;
  startY.value = e.touches[0].clientY;
  isAltHovered.value = false;
  tapButtonEl = e.currentTarget as HTMLElement;

  // Start a 200ms long-press timer for smooth, quick radial activation
  longPressTimer = setTimeout(() => {
    if (navigator.vibrate) {
      navigator.vibrate(30);
    }
    isCircularMenuOpen.value = true;
    longPressTimer = null;
  }, 200);
};

// Track the finger: cancel the long-press if it drifts before activation; once the radial
// menu is open, highlight the ALT target when the finger is dragged sufficiently upward.
const handleSendTouchMove = (e: TouchEvent) => {
  if (!isCircularMenuOpen.value) {
    // If the finger moved too far before activation, cancel the long press
    const curX = e.touches[0].clientX;
    const curY = e.touches[0].clientY;
    const dist = Math.hypot(curX - startX.value, curY - startY.value);
    if (dist > 15 && longPressTimer) {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    }
    return;
  }

  // Read the current finger coordinates
  const curX = e.touches[0].clientX;
  const curY = e.touches[0].clientY;

  // Compute the offset vector relative to the center
  const dx = curX - startX.value;
  const dy = curY - startY.value; // negative dy means upward movement
  const dist = Math.hypot(dx, dy);

  // If the finger moved up (dy < -30px and horizontal dx no more than 50px) and the distance is large enough
  const isUp = dy < -30 && Math.abs(dx) < 50;

  if (isUp && dist > 35) {
    isAltHovered.value = true;
  } else {
    isAltHovered.value = false;
  }
};

// On release: a quick tap sends/queues/stops; releasing over the ALT target sends with the
// alternative model; otherwise just closes the radial menu.
// Handled touches call preventDefault() to suppress the synthetic click that follows:
// it can arrive after the send has already marked the session as generating, and the
// click handler would then treat it as a Stop press and abort the fresh generation.
// The listener sits on both the button and `.actions-right`, so the bubbled second call
// must be a no-op — hence state is reset on the first pass.
const handleSendTouchEnd = (e: TouchEvent) => {
  if (longPressTimer) {
    clearTimeout(longPressTimer);
    longPressTimer = null;
  }

  if (isCircularMenuOpen.value) {
    e.preventDefault();
    tapButtonEl = null;
    if (isAltHovered.value) {
      // If the finger was released over the button, generate with the alternative model!
      triggerAltGen();
    } else {
      // Otherwise just close the menu without any action
      isCircularMenuOpen.value = false;
    }
    return;
  }

  // Normal tap (released before the radial menu activated)
  if (!tapButtonEl) return;
  const btn = tapButtonEl;
  tapButtonEl = null;
  const touch = e.changedTouches[0];
  const releasedOverButton = !!touch && btn.contains(document.elementFromPoint(touch.clientX, touch.clientY));
  if (!releasedOverButton) return;

  e.preventDefault();
  if (chat.isGenerating) {
    if (canSend.value) {
      handleSend(false, 'steer'); // Steer at next logical boundary
    } else {
      stopGeneration(); // Stop
    }
  } else {
    handleSend(false);
  }
};

const handleSendTouchCancel = () => {
  tapButtonEl = null;
  if (longPressTimer) {
    clearTimeout(longPressTimer);
    longPressTimer = null;
  }
  isCircularMenuOpen.value = false;
};

// Close the radial menu and send the message with the alternative model
const triggerAltGen = () => {
  isCircularMenuOpen.value = false;
  handleSend(true); // Send with the alternative model!
};
</script>

<template>
  <div class="controls-row" :class="{ 'has-tts-voice': isCurrentModelAudio }">
    <!-- LEFT SIDE -->
    <div class="actions-left">
      <div class="attachment-menu-container" ref="attachmentMenuRef">
        <BaseButton class="action-icon-btn" @click="toggleAttachmentMenu" title="Attach file or image" :class="{ 'is-active': isAttachmentMenuOpen }">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>
          </svg>
        </BaseButton>

        <Teleport to="body" :disabled="!isMobile">
          <div v-if="isAttachmentMenuOpen" class="dropdown-backdrop" @click.stop="isAttachmentMenuOpen = false" @touchstart.stop.prevent="isAttachmentMenuOpen = false"></div>

          <Transition name="menu-fade" @after-leave="endSwipe">
            <div v-if="isAttachmentMenuOpen" ref="popoverMenuRef" class="popover-menu mobile-bottom-sheet" :style="dropdownTransform">

              <div class="drag-handle-container"
                   @touchstart="onTouchStart"
                   @touchmove="onTouchMove"
                   @touchend="onTouchEnd"
                   @touchcancel="onTouchEnd">
                <div class="drag-handle"></div>
              </div>

              <div class="popover-actions-row">
                <button class="popover-item" @click="handleTakePhoto">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
                    <circle cx="12" cy="13" r="4"></circle>
                  </svg>
                  <span>Camera</span>
                </button>
                <button class="popover-item" @click="handlePhotoGallery">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                    <circle cx="8.5" cy="8.5" r="1.5"></circle>
                    <polyline points="21 15 16 10 5 21"></polyline>
                  </svg>
                  <span>Photo</span>
                </button>
                <button class="popover-item" @click="handleUploadFile">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                    <polyline points="17 8 12 3 7 8"></polyline>
                    <line x1="12" y1="3" x2="12" y2="15"></line>
                  </svg>
                  <span>Files</span>
                </button>
              </div>
            </div>
          </Transition>
        </Teleport>
      </div>

      <BaseButton class="action-icon-btn" @click="handleOpenLinkModal" title="Get YouTube Video Subtitles">
        <Youtube :size="20" />
      </BaseButton>

      <BaseButton class="action-icon-btn mobile-hide" @click="handleOpenCameraModal" title="Take Photo (Continuity Camera)">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
          <circle cx="12" cy="13" r="4"></circle>
        </svg>
      </BaseButton>

      <p v-if="isRecording" class="info-text recording-text">
        <span class="recording-dot"></span> Listening...
      </p>
      <p v-else-if="attachments.length > 0" class="info-text mobile-hide">
        {{ attachments.length }} file{{ attachments.length > 1 ? 's' : '' }} attached
      </p>
    </div>

    <!-- RIGHT SIDE -->
    <div class="actions-right" @touchmove="handleSendTouchMove" @touchend="handleSendTouchEnd" @touchcancel="handleSendTouchCancel">
      <div v-if="isRecording" class="waveform-wrapper">
        <canvas ref="waveformCanvas" class="waveform-canvas"></canvas>
      </div>

      <div class="model-select-wrapper input-model-selector" v-if="!chat.isNotesSession && !isRecording">
        <ModelSelector
            v-model="config.selectedModelId"
            :models="config.sortedModels"
            :is-loading="config.isLoading"
            @refresh="config.refreshModels(true)"
        />
      </div>

      <!-- Voice Selector for Gemini Speech/TTS Models -->
      <div v-if="isCurrentModelAudio && !chat.isNotesSession && !isRecording" class="voice-select-wrapper input-voice-selector">
        <BaseDropdown
            v-model="config.geminiSpeechVoice"
            :options="geminiSpeechVoiceOptions"
            placeholder="Voice"
        />
      </div>

      <BaseButton
          class="action-icon-btn mic-btn"
          :class="{ 'is-recording': isRecording, 'is-transcribing': isTranscribing }"
          @mousedown.prevent
          @click="handleToggleMic"
          :title="isTranscribing ? 'Connecting...' : (isRecording ? 'Stop recording' : 'Voice input (Whisper)')"
      >
        <BaseSpinner v-if="isTranscribing" size="sm" />
        <svg 
            v-else-if="isRecording" 
            width="20" 
            height="20" 
            viewBox="0 0 24 24" 
            fill="currentColor" 
            stroke="none"
            style="transition: all 0.05s ease-out;"
        >
          <rect 
              x="5" 
              y="5" 
              width="14" 
              height="14" 
              rx="2" 
              :transform="`scale(${1 + Math.min(volume * 0.5, 0.35)})`"
              transform-origin="center"
          />
        </svg>
        <Mic v-else :size="20" />
      </BaseButton>

      <div class="send-btn-wrapper">
        <!-- Alternative button (appears on the circle's edge above the send button) -->
        <Transition name="radial-spring">
          <button 
            v-if="isCircularMenuOpen" 
            class="circular-alt-btn"
            :class="{ active: isAltHovered }"
            @click="triggerAltGen"
            @contextmenu.prevent
          >
            <Sparkles :size="14" />
            <span class="btn-lbl">ALT</span>
          </button>
        </Transition>

        <BaseButton
          v-if="chat.isGenerating && canSend && !isDraining"
          class="action-icon-btn queue-secondary-btn"
          @mousedown.prevent
          @click="handleSend(false, 'queue')"
          title="Queue after current response finishes"
        >
          <Plus :size="18" />
        </BaseButton>

        <BaseButton
            class="send-btn"
            :class="{
              'generating': chat.isGenerating && !canSend,
              'steering': chat.isGenerating && canSend && !isDraining,
              'draining': isDraining
            }"
            :disabled="(!canSend && !chat.isGenerating && !isRecording && !isDraining)"
            :title="chat.isGenerating ? (canSend ? 'Stop at safe boundary (after active tool) and send now' : (chat.isSteering ? 'Force stop immediately' : 'Stop generation')) : undefined"
            @click="chat.isGenerating ? (canSend ? handleSend(false, 'steer') : stopGeneration()) : (isMobile ? undefined : handleSend())"
            @touchstart="handleSendTouchStart"
            @touchmove="handleSendTouchMove"
            @touchend="handleSendTouchEnd"
            @touchcancel="handleSendTouchCancel"
            @contextmenu.prevent
        >
          <div v-if="isDraining" class="btn-content">
            <span class="run-text">Run</span>
            <div class="loader-wrapper">
              <BaseSpinner size="sm" />
            </div>
          </div>

          <div v-else-if="chat.isGenerating && !canSend" class="btn-content">
            <span class="run-text">{{ chat.isSteering ? 'Stop…' : 'Stop' }}{{ chat.pendingQueue?.length ? ` (${chat.pendingQueue.length})` : '' }}</span>
            <div class="loader-wrapper">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                <rect x="6" y="6" width="12" height="12" rx="2"/>
              </svg>
            </div>
          </div>

          <div v-else-if="chat.isGenerating && canSend" class="btn-content">
            <span class="run-text">Steer</span>
            <div class="loader-wrapper">
              <CornerDownLeft :size="14" :stroke-width="2.5" />
            </div>
          </div>

          <div v-else class="btn-content">
            <span class="run-text">Run</span>
            <div class="shortcut-keys">
              <span class="key" :class="{ 'mac-key': isMac }">{{ isMac ? '⌘' : 'Ctrl' }}</span>
              <span class="key icon">↵</span>
            </div>
          </div>
        </BaseButton>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
/* Small font fix for the ⌘ glyph so it aligns nicely */
.key.mac-key {
  font-size: 0.75rem !important;
  padding: 0rem 0.25rem !important;
}

.controls-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0;
  min-height: 2.5rem;
  gap: 0.75rem;
  width: 100%;

  @media (max-width: 37.5rem) {
    gap: 0.35rem;

    &.has-tts-voice {
      .actions-left {
        gap: 0.25rem;
      }
    }
  }
}

.dropdown-backdrop {
  position: fixed;
  inset: 0;
  z-index: 99;
  background: transparent;
  cursor: default;

  @media (max-width: 37.5rem) {
    z-index: var(--z-overlay);
    background: transparent;
  }
}

.mobile-hide {
  @media (max-width: 37.5rem) { display: none !important; }
}

.actions-left {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-shrink: 0;

  .attachment-menu-container {
    position: relative;
    display: inline-flex;
  }

  .info-text {
    font-size: 0.75rem;
    color: var(--color-text-muted);
    font-weight: 500;
    margin: 0;
    white-space: nowrap;
  }

  .recording-text {
    color: var(--color-error) !important;
    display: flex;
    align-items: center;
    gap: 0.375rem;
    font-weight: 600;

    @media (max-width: 48rem) {
      display: none;
    }

    .recording-dot {
      width: 0.5rem;
      height: 0.5rem;
      background-color: var(--color-error);
      border-radius: var(--radius-round);
      animation: blink-red 1s infinite;
    }
  }
}

/* Top-level so styles still match when teleported to <body> on mobile */
.popover-menu {
  position: absolute;
  bottom: calc(100% + 0.5rem);
  left: 0;
  background: var(--color-card);
  border: 0.0625rem solid var(--color-border);
  border-radius: var(--radius-lg);
  box-shadow: 0 0.5rem 1.5rem rgba(0, 0, 0, 0.3);
  padding: 0.25rem;
  display: flex;
  flex-direction: column;
  min-width: 10rem;
  z-index: var(--z-dropdown);

  @media (max-width: 37.5rem) {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    width: 100%;
    border-radius: 1.25rem 1.25rem 0 0;
    border: none;
    border-top: 0.0625rem solid var(--color-border);
    padding: 0 1rem 2rem 1rem;
    min-width: unset;
    box-shadow: 0 -0.5rem 2rem rgba(0, 0, 0, 0.5);
    z-index: var(--z-modal);
  }
}

.drag-handle-container {
  display: none;
  @media (max-width: 37.5rem) {
    display: flex;
    justify-content: center;
    padding: 1rem 0;
    cursor: grab;
    touch-action: none;

    .drag-handle {
      width: 2.5rem;
      height: 0.25rem;
      background: var(--color-border);
      border-radius: var(--radius-round);
    }
  }
}

.popover-actions-row {
  display: flex;
  flex-direction: column;
  width: 100%;

  @media (max-width: 37.5rem) {
    flex-direction: row;
    justify-content: center;
    gap: 1rem;
    padding: 0.5rem 0;
  }
}

.popover-item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  padding: 0.5rem 0.75rem;
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
  color: var(--color-text-primary);
  font-size: 0.85rem;
  cursor: pointer;
  transition: var(--transition-ui);

  @media (max-width: 37.5rem) {
    width: 4.5rem;
    height: 4.5rem;
    flex-direction: column;
    padding: 0;
    font-size: 0.75rem;
    color: var(--color-text-secondary);
    border-radius: var(--radius-lg);
    border: 0.0625rem solid var(--color-border);
    background: transparent;
    justify-content: center;
    align-items: center;
    gap: 0.375rem;

    svg { width: 1.25rem; height: 1.25rem; margin: 0; stroke-width: 1.5; color: var(--color-text-muted); }
  }

  &:hover {
    background: var(--color-background-soft);
  }

  svg { color: var(--color-text-muted); }
}

.menu-fade-enter-active { animation: motion-rise-in var(--motion-in) var(--ease-out) var(--motion-lead) both; }
.menu-fade-leave-active { animation: motion-rise-out var(--motion-out) ease-out var(--motion-lead) both; }
@media (max-width: 37.5rem) {
  .menu-fade-enter-active { animation: motion-sheet-in var(--motion-sheet) var(--ease-out) var(--motion-lead) both; }
  .menu-fade-leave-active { animation: motion-sheet-out var(--motion-in) ease-out var(--motion-lead) both; }
}

.actions-right {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  margin-left: auto;
  flex: 1;
  justify-content: flex-end;
  min-width: 0;
  flex-wrap: nowrap; /* Keep tightly on one line on mobile */

  @media (max-width: 37.5rem) {
    gap: 0.25rem;
    flex-shrink: 1;
  }
}

.base-button.action-icon-btn {
  background: transparent !important;
  border: none !important;
  color: var(--color-text-muted) !important;
  padding: 0.5rem !important;
  border-radius: 0.5rem !important;
  width: auto; height: auto;
  transition: var(--transition-ui);

  &:hover:not(:disabled) {
    color: var(--color-text-primary) !important;
    background: var(--color-background-soft) !important;
  }

  &.mic-btn {
    flex-shrink: 0;
    transition: transform 0.05s ease-out, color var(--transition-normal) !important;

    &.is-recording {
      color: var(--color-error) !important;
    }
    &.is-transcribing {
      color: var(--accent-color) !important;
    }
  }

  &.is-active {
    color: var(--color-text-primary) !important;
    background: var(--color-background-soft) !important;
  }
}

@keyframes blink-red {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}

.model-select-wrapper {
  flex: 1;
  max-width: 17.5rem;
  min-width: 0;
  display: flex;
  justify-content: flex-end;

  @media (max-width: 37.5rem) {
    flex: 0 0 auto;
    max-width: none;
  }

  &.input-model-selector {
    @media (max-width: 37.5rem) {
      :deep(.model-label) {
        display: none;
      }
      :deep(.chevron) {
        display: none;
      }
      :deep(.selector-trigger) {
        padding: 0 0.5rem;
        justify-content: center;
        width: 2.25rem;
        height: 2.25rem;
        flex-shrink: 0;
      }
    }
  }

  :deep(.model-selector) {
    width: 100%;
  }

  :deep() {
    .dropdown-menu { top: auto; bottom: calc(100% + 0.5rem); box-shadow: 0 -0.625rem 1.5625rem rgba(0, 0, 0, 0.4); }
    .selector-trigger {
      height: 2.375rem; padding: 0 0.75rem; background: transparent; 
      border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3); 
      border-radius: var(--radius-lg);
      &:hover { background: var(--color-background-soft); border-color: var(--color-text-muted); }
    }
  }
}

.voice-select-wrapper {
  flex: 0 1 auto;
  max-width: 9.5rem;
  min-width: 4.8rem;
  display: flex;
  align-items: center;

  @media (max-width: 37.5rem) {
    max-width: 5.5rem;
    min-width: 4.2rem;
  }

  :deep(.dropdown-trigger) {
    height: 2.25rem;
    padding: 0 0.375rem;
    font-size: 0.72rem;
    border-radius: var(--radius-lg);
    background: transparent;
    border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3);

    .selected-label {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  :deep(.dropdown-menu) {
    top: auto;
    bottom: calc(100% + 0.5rem);
    box-shadow: 0 -0.625rem 1.5625rem rgba(0, 0, 0, 0.4);
    max-height: 18rem;
  }
}

.base-button.send-btn {
  height: 2.375rem !important;
  padding: 0 0.875rem !important;
  border-radius: var(--radius-lg) !important;
  border: 0.0625rem solid var(--color-border) !important;
  background: var(--color-border) !important;
  color: var(--color-text-muted) !important;
  flex-shrink: 0;
  min-width: 5rem;
  justify-content: center;
  user-select: none;
  -webkit-user-select: none;
  -moz-user-select: none;
  -ms-user-select: none;
  -webkit-touch-callout: none;

  @media (max-width: 37.5rem) {
    padding: 0 0.65rem !important;
    min-width: 3.75rem;
  }

  &:not(:disabled):not(.generating) {
    background: var(--vt-c-white-mute) !important;
    border-color: var(--color-run-btn-border) !important;
    color: var(--vt-c-black) !important;
    box-shadow: 0 0.25rem 0.75rem rgba(0, 0, 0, 0.2) !important;

    &:hover { background: var(--vt-c-white) !important; transform: translateY(-0.0625rem); }
  }

  &.generating {
    background: rgba(var(--accent-rgb), 0.1) !important;
    border-color: var(--color-error) !important;
    color: var(--color-error) !important;
    &:hover { background: rgba(var(--accent-rgb), 0.2) !important; }
  }

  &.steering {
    background: var(--accent-color) !important;
    border-color: var(--accent-color) !important;
    color: var(--color-on-accent, #fff) !important;
    &:hover { background: color-mix(in srgb, var(--accent-color) 88%, #fff) !important; transform: translateY(-0.0625rem); }
  }

  &.draining {
    background: var(--vt-c-white-mute) !important;
    border-color: var(--color-run-btn-border) !important;
    color: var(--vt-c-black) !important;
    box-shadow: 0 0.25rem 0.75rem rgba(0, 0, 0, 0.2) !important;
    cursor: wait;
  }

  &:disabled:not(.generating) {
    background: var(--color-card) !important;
    border-color: var(--color-border) !important;
    color: var(--color-text-muted) !important;
    cursor: not-allowed;
  }

  .btn-content { display: flex; align-items: center; gap: 0.5rem; justify-content: center; width: 100%; }
  .run-text { font-weight: 700; font-size: 0.85rem; letter-spacing: 0.0125rem; }
  .loader-wrapper { display: flex; align-items: center; justify-content: center; }

  .shortcut-keys {
    display: flex; align-items: center; gap: 0.25rem; opacity: 0.5;
    @media (max-width: 37.5rem) { display: none !important; }
    .key {
      font-size: 0.65rem; font-family: system-ui, sans-serif; font-weight: 800;
      padding: 0.0625rem 0.25rem; border-radius: var(--radius-sm); background: rgba(0, 0, 0, 0.1); border: 0.0625rem solid rgba(0, 0, 0, 0.1);
      &.icon { font-size: 0.85rem; }
    }
  }
}

.base-button.queue-secondary-btn {
  height: 2.375rem !important;
  width: 2.25rem !important;
  padding: 0 !important;
  border-radius: var(--radius-lg) !important;
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3) !important;
  background: transparent !important;
  color: var(--color-text-secondary) !important;
  flex-shrink: 0;
  justify-content: center;
  align-items: center;

  &:hover {
    color: var(--color-text-primary) !important;
    background: var(--color-background-soft) !important;
    border-color: var(--color-text-muted) !important;
  }
}

/* --- CIRCULAR MENU STYLES --- */
.send-btn-wrapper {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.375rem;
}

.circular-alt-btn {
  position: absolute;
  /* Center it and push it up 16px (1rem) above the top edge of the send button */
  bottom: calc(100% + 1rem); 
  left: calc(50% - 1.25rem);
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 50%;
  background: var(--color-card);
  color: var(--color-text-secondary);
  border: 0.0625rem solid var(--color-border);
  box-shadow: 0 0.25rem 0.75rem rgba(0, 0, 0, 0.2);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  outline: none;
  user-select: none;
  -webkit-user-select: none;
  -moz-user-select: none;
  -ms-user-select: none;
  -webkit-touch-callout: none;
  transition: var(--transition-ui);

  .btn-lbl {
    font-size: 0.55rem;
    font-weight: 800;
    margin-top: 1px;
    font-family: 'Fira Code', monospace;
  }

  /* Active highlighted state when the finger hovers (dragging) over it */
  &.active {
    background: var(--accent-color) !important;
    color: var(--color-on-accent, #fff) !important;
    border-color: var(--accent-color) !important;
    transform: scale(1.25);
    box-shadow: 0 0.375rem 1.125rem rgba(var(--accent-rgb), 0.5) !important;
  }

  &:active {
    transform: scale(0.9);
  }
}

/* Spring entrance animation for the radial button */
.radial-spring-enter-active {
  animation: spring-in 0.22s var(--ease-spring) var(--motion-lead);
}
.radial-spring-leave-active {
  animation: spring-in var(--motion-out) reverse ease-in;
}

@keyframes spring-in {
  0% {
    transform: scale(0.4) translateY(20px);
    opacity: 0;
  }
  100% {
    transform: scale(1) translateY(0);
    opacity: 1;
  }
}

/* --- WAVEFORM STYLING --- */
.waveform-wrapper {
  flex: 1;
  min-width: 0;
  height: 2.375rem;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(var(--color-background-rgb), 0.35);
  border-radius: var(--radius-lg);
  padding: 0 0.75rem;
  overflow: hidden;
  border: 0.0625rem dashed rgba(var(--color-error-rgb), 0.25);
  transition: var(--transition-ui);

  &:hover {
    border-color: rgba(var(--color-error-rgb), 0.45);
    background: rgba(var(--color-background-rgb), 0.55);
  }
}

.waveform-canvas {
  width: 100%;
  height: 100%;
  display: block;
}
</style>