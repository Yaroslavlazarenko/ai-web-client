<!-- src/components/modals/CameraModal.vue -->
<script setup lang="ts">
/**
 * CameraModal — captures one or more photos via getUserMedia (supports macOS
 * Continuity Camera). Shows a live viewfinder with device picker, a gallery of
 * captured shots with per-photo delete, and an "Attach N photos" footer action.
 */
import { ref, computed, watch, nextTick, onUnmounted } from 'vue';
import { useUIStore } from '../../stores/ui';
import BaseModal from '../ui/BaseModal.vue';
import BaseButton from '../ui/BaseButton.vue';
import { X, RotateCw } from 'lucide-vue-next';

const ui = useUIStore();

interface CapturedPhoto {
  id: number;
  dataUrl: string;
  blob: Blob;
}

const videoRef = ref<HTMLVideoElement | null>(null);
const canvasRef = ref<HTMLCanvasElement | null>(null);
const stream = ref<MediaStream | null>(null);
const devices = ref<MediaDeviceInfo[]>([]);
const selectedDeviceId = ref<string>('');
const error = ref<string>('');
const isLoading = ref(false);
const photos = ref<CapturedPhoto[]>([]);
const rotation = ref(0);
let nextId = 0;

const photoCount = computed(() => photos.value.length);

function rotateView() {
  rotation.value = (rotation.value + 90) % 360;
}

const videoTransform = computed(() => {
  const r = rotation.value;
  if (r === 0) return 'none';
  // At 90°/270° the video is taller than wide relative to the 16:9 container,
  // so scale it down by the aspect-ratio ratio (9/16) to fit without overflow.
  const scale = (r === 90 || r === 270) ? 9 / 16 : 1;
  return `rotate(${r}deg) scale(${scale})`;
});

async function loadDevices() {
  try {
    const allDevices = await navigator.mediaDevices.enumerateDevices();
    devices.value = allDevices.filter(d => d.kind === 'videoinput');
    if (devices.value.length > 0 && !selectedDeviceId.value) {
      const label = (d: MediaDeviceInfo) => d.label.toLowerCase();
      const isIphone = (d: MediaDeviceInfo) =>
        (label(d).includes('iphone') || label(d).includes('continuity')) &&
        !label(d).includes('обзор') && !label(d).includes('desk view');
      const iphoneCam = devices.value.find(isIphone);
      selectedDeviceId.value = iphoneCam?.deviceId || devices.value[0].deviceId;
    }
  } catch { /* enumerateDevices may fail before permission */ }
}

async function attachStream() {
  if (!videoRef.value || !stream.value) return;
  videoRef.value.srcObject = stream.value;
  try { await videoRef.value.play(); } catch { /* already playing or disposed */ }
}

watch(videoRef, (el) => {
  if (el && stream.value) attachStream();
});

async function startCamera(deviceId?: string) {
  stopCamera();
  error.value = '';
  isLoading.value = true;

  try {
    // First call without deviceId just to get camera permission so
    // enumerateDevices returns labels. We stop it immediately after.
    if (!deviceId && devices.value.length === 0) {
      const tempStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      tempStream.getTracks().forEach(t => t.stop());
      await loadDevices();
      if (selectedDeviceId.value) {
        deviceId = selectedDeviceId.value;
      }
    }

    const constraints: MediaStreamConstraints = {
      video: deviceId
        ? { deviceId: { exact: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }
        : { width: { ideal: 1920 }, height: { ideal: 1080 } },
      audio: false
    };

    stream.value = await navigator.mediaDevices.getUserMedia(constraints);
    await loadDevices();

    if (!selectedDeviceId.value && stream.value) {
      const track = stream.value.getVideoTracks()[0];
      const settings = track.getSettings();
      if (settings.deviceId) selectedDeviceId.value = settings.deviceId;
    }
  } catch (e: any) {
    if (e.name === 'NotAllowedError') {
      error.value = 'Camera access denied. Please allow camera access in your browser and system settings.';
    } else if (e.name === 'NotFoundError') {
      error.value = 'No camera found. Make sure a camera is connected.';
    } else if (e.name === 'NotReadableError') {
      error.value = 'Camera is in use by another application, or the device is not ready.';
    } else {
      error.value = `Could not access camera: ${e.message}`;
    }
  } finally {
    isLoading.value = false;
    await nextTick();
    await attachStream();
  }
}

function stopCamera() {
  if (stream.value) {
    stream.value.getTracks().forEach(t => t.stop());
    stream.value = null;
  }
  if (videoRef.value) videoRef.value.srcObject = null;
}

function capturePhoto() {
  const video = videoRef.value;
  const canvas = canvasRef.value;
  if (!video || !canvas || !stream.value) return;

  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const r = rotation.value;
  const swapped = r === 90 || r === 270;

  canvas.width = swapped ? vh : vw;
  canvas.height = swapped ? vw : vh;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((r * Math.PI) / 180);
  ctx.drawImage(video, -vw / 2, -vh / 2);
  ctx.restore();

  const dataUrl = canvas.toDataURL('image/jpeg', 0.92);

  canvas.toBlob(blob => {
    if (!blob) return;
    photos.value = [...photos.value, { id: nextId++, dataUrl, blob }];
  }, 'image/jpeg', 0.92);
}

function removePhoto(id: number) {
  photos.value = photos.value.filter(p => p.id !== id);
}

function previewPhoto(photo: CapturedPhoto) {
  ui.fullScreenImage = {
    name: `Photo ${photo.id + 1}`,
    type: 'image',
    mimeType: 'image/jpeg',
    url: photo.dataUrl,
    content: '',
  } as any;
}

function confirmAll() {
  const files = photos.value.map(photo =>
    new File([photo.blob], `camera-${Date.now()}-${photo.id}.jpg`, { type: 'image/jpeg' })
  );
  if (files.length) ui.onCameraCapture?.(files);
  closeModal();
}

function closeModal() {
  stopCamera();
  photos.value = [];
  error.value = '';
  selectedDeviceId.value = '';
  devices.value = [];
  rotation.value = 0;
  nextId = 0;
  ui.isCameraModalOpen = false;
}

async function handleDeviceChange(e: Event) {
  const newId = (e.target as HTMLSelectElement).value;
  selectedDeviceId.value = newId;
  await startCamera(newId);
}

watch(() => ui.isCameraModalOpen, async (open) => {
  if (open) await startCamera();
  else stopCamera();
}, { immediate: true });

navigator.mediaDevices?.addEventListener('devicechange', loadDevices);
onUnmounted(() => {
  stopCamera();
  navigator.mediaDevices?.removeEventListener('devicechange', loadDevices);
});
</script>

<template>
  <BaseModal
    :is-open="ui.isCameraModalOpen"
    max-width="40rem"
    title="Camera"
    @close="closeModal"
    class="camera-modal"
  >
    <template #default>
      <div class="camera-body">
        <!-- Device selector -->
        <div v-if="devices.length > 1" class="device-selector">
          <select :value="selectedDeviceId" @change="handleDeviceChange">
            <option v-for="d in devices" :key="d.deviceId" :value="d.deviceId">
              {{ d.label || `Camera ${devices.indexOf(d) + 1}` }}
            </option>
          </select>
        </div>

        <!-- Viewfinder -->
        <div class="viewfinder">
          <video
            ref="videoRef"
            autoplay playsinline muted
            class="camera-video"
            :style="{ transform: videoTransform }"
          />

          <button
            v-if="stream && !error && !isLoading"
            class="rotate-btn"
            @click="rotateView"
            title="Rotate 90°"
          >
            <RotateCw :size="18" />
          </button>

          <div v-if="error" class="viewfinder-overlay">
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
              <line x1="1" y1="1" x2="23" y2="23" />
            </svg>
            <p>{{ error }}</p>
            <BaseButton variant="secondary" size="sm" @click="startCamera(selectedDeviceId || undefined)">
              Try Again
            </BaseButton>
          </div>

          <div v-else-if="isLoading" class="viewfinder-overlay">
            <div class="spinner"></div>
            <p>Starting camera...</p>
          </div>
        </div>

        <!-- Capture button (centered, below viewfinder) -->
        <div class="capture-row">
          <button
            class="capture-btn"
            @click="capturePhoto"
            :disabled="!stream || isLoading || !!error"
            title="Take Photo"
          >
            <div class="capture-btn-inner" />
          </button>
        </div>

        <!-- Photo gallery -->
        <div v-if="photos.length" class="gallery">
          <div class="gallery-label">{{ photoCount }} photo{{ photoCount > 1 ? 's' : '' }} taken</div>
          <div class="gallery-grid">
            <div v-for="photo in photos" :key="photo.id" class="gallery-item" @click="previewPhoto(photo)">
              <img :src="photo.dataUrl" alt="Captured photo" />
              <button class="gallery-remove" @click.stop="removePhoto(photo.id)" title="Remove photo">
                <X :size="14" />
              </button>
            </div>
          </div>
        </div>

        <canvas ref="canvasRef" class="hidden-canvas" />
      </div>
    </template>

    <template #footer>
      <BaseButton variant="ghost" @click="closeModal">Cancel</BaseButton>
      <BaseButton variant="primary" :disabled="photos.length === 0" @click="confirmAll">
        Attach {{ photoCount || '' }} Photo{{ photoCount !== 1 ? 's' : '' }}
      </BaseButton>
    </template>
  </BaseModal>
</template>

<style scoped lang="scss">
.camera-body {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.device-selector {
  select {
    width: 100%;
    padding: 0.5rem 0.75rem;
    border-radius: 0.5rem;
    border: 0.0625rem solid var(--color-border);
    background: var(--color-input, var(--color-background));
    color: var(--color-text-primary);
    font-size: 0.875rem;
    cursor: pointer;
    outline: none;
    transition: border-color var(--transition-normal);

    &:focus { border-color: var(--accent-color, var(--color-accent)); }
  }
}

.viewfinder {
  position: relative;
  width: 100%;
  border-radius: 0.75rem;
  overflow: hidden;
  background: #000;
  aspect-ratio: 16 / 9;
}

.camera-video {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
  transition: transform var(--transition-normal) var(--ease-out);
}

.rotate-btn {
  position: absolute;
  top: 0.5rem;
  right: 0.5rem;
  width: 2rem;
  height: 2rem;
  border-radius: 50%;
  border: none;
  background: rgba(0, 0, 0, 0.6);
  color: #fff;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  transition: background var(--transition-normal);
  z-index: 1;

  &:hover { background: rgba(0, 0, 0, 0.8); }
}

.viewfinder-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  background: rgba(0, 0, 0, 0.85);
  color: var(--color-text-muted);
  text-align: center;
  padding: 1rem;

  p { margin: 0; font-size: 0.875rem; max-width: 20rem; }
}

.spinner {
  width: 2rem;
  height: 2rem;
  border: 2px solid var(--color-border);
  border-top-color: var(--accent-color, var(--color-accent));
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin { to { transform: rotate(360deg); } }

.capture-row {
  display: flex;
  justify-content: center;
}

.capture-btn {
  width: 3.5rem;
  height: 3.5rem;
  border-radius: 50%;
  border: 3px solid var(--color-text-muted);
  background: transparent;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  transition: border-color var(--transition-normal);

  &:hover:not(:disabled) { border-color: var(--color-text-primary); }
  &:disabled { opacity: 0.35; cursor: not-allowed; }
  &:active:not(:disabled) .capture-btn-inner { transform: scale(0.88); }

  .capture-btn-inner {
    width: 2.625rem;
    height: 2.625rem;
    border-radius: 50%;
    background: var(--color-text-primary);
    transition: transform var(--transition-normal) var(--ease-out);
  }
}

.gallery {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.gallery-label {
  font-size: 0.8rem;
  color: var(--color-text-muted);
  font-weight: 500;
}

.gallery-grid {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.gallery-item {
  position: relative;
  width: 5.5rem;
  height: 5.5rem;
  border-radius: 0.5rem;
  overflow: hidden;
  border: 0.0625rem solid var(--color-border);
  flex-shrink: 0;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  &:hover .gallery-remove { opacity: 1; }
}

.gallery-remove {
  position: absolute;
  top: 0.25rem;
  right: 0.25rem;
  width: 1.25rem;
  height: 1.25rem;
  border-radius: 50%;
  border: none;
  background: rgba(0, 0, 0, 0.7);
  color: #fff;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  opacity: 0;
  transition: opacity var(--transition-normal);
}

.hidden-canvas { display: none; }
</style>
