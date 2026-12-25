<script setup lang="ts">
/**
 * ArtifactViewer — renders an interactive HTML artifact inside a sandboxed iframe.
 * Supports preview/code toggle, fullscreen (teleported to body), and reload.
 * The iframe auto-resizes to fit its content via a ResizeObserver injected into
 * the sandboxed document.
 */
import { ref, computed, onMounted, onUnmounted, Teleport } from 'vue';

const props = defineProps<{
  code: string;
  title: string;
  onStateChange?: (title: string, state: any) => void;
}>();

const tab = ref<'preview' | 'code'>('preview');
const isFullscreen = ref(false);
const iframeHeight = ref(350);
const iframeRef = ref<HTMLIFrameElement | null>(null);
const fullscreenIframeRef = ref<HTMLIFrameElement | null>(null);
const iframeKey = ref(0);

const handleMessage = (e: MessageEvent) => {
  const sourceMatch =
    e.source === iframeRef.value?.contentWindow ||
    e.source === fullscreenIframeRef.value?.contentWindow;
  if (!sourceMatch) return;
  if (e.data?.type === 'ARTIFACT_HEIGHT') {
    iframeHeight.value = Math.max(200, Math.min(e.data.height + 16, 800));
  } else if (e.data?.type === 'ARTIFACT_STATE' && props.onStateChange) {
    props.onStateChange(props.title, e.data.state);
  }
};

onMounted(() => window.addEventListener('message', handleMessage));
onUnmounted(() => window.removeEventListener('message', handleMessage));

/** Script injected into every artifact iframe: auto-height via ResizeObserver
 *  and `window.sendState(data)` bridge for reporting user interactions back. */
const BRIDGE_SCRIPT = `<script>
new ResizeObserver(()=>{window.parent.postMessage({type:'ARTIFACT_HEIGHT',height:document.documentElement.scrollHeight},'*')}).observe(document.body);
window.sendState=function(s){window.parent.postMessage({type:'ARTIFACT_STATE',state:s},'*')};
<\/script>`;

const srcdoc = computed(() => {
  const hasDoctype = /^\s*<!doctype\s/i.test(props.code);
  if (hasDoctype) {
    return props.code.replace(/<\/body>/i, BRIDGE_SCRIPT + '</body>');
  }
  return `<!DOCTYPE html>
<html><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0;font-family:system-ui,-apple-system,sans-serif}</style>
</head><body>
${props.code}
${BRIDGE_SCRIPT}
</body></html>`;
});

const reload = () => { iframeKey.value++; };
const toggleFullscreen = () => { isFullscreen.value = !isFullscreen.value; };

const handleEsc = (e: KeyboardEvent) => {
  if (e.key === 'Escape' && isFullscreen.value) {
    isFullscreen.value = false;
  }
};

onMounted(() => window.addEventListener('keydown', handleEsc));
onUnmounted(() => window.removeEventListener('keydown', handleEsc));
</script>

<template>
  <div class="artifact-viewer">
    <div class="artifact-header">
      <div class="artifact-title">
        <span class="artifact-indicator"></span>
        {{ title }}
      </div>
      <div class="artifact-controls">
        <button class="artifact-btn" @click="tab = tab === 'preview' ? 'code' : 'preview'" :title="tab === 'preview' ? 'Show source code' : 'Show preview'">
          <svg v-if="tab === 'preview'" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="16 18 22 12 16 6"></polyline><polyline points="8 6 2 12 8 18"></polyline>
          </svg>
          <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle>
          </svg>
          <span>{{ tab === 'preview' ? 'Code' : 'Preview' }}</span>
        </button>
        <button class="artifact-btn" @click="reload" title="Reload artifact">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
          </svg>
        </button>
        <button class="artifact-btn" @click="toggleFullscreen" :title="isFullscreen ? 'Exit fullscreen' : 'Fullscreen'">
          <svg v-if="!isFullscreen" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline>
            <line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line>
          </svg>
          <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="4 14 10 14 10 20"></polyline><polyline points="20 10 14 10 14 4"></polyline>
            <line x1="14" y1="10" x2="21" y2="3"></line><line x1="3" y1="21" x2="10" y2="14"></line>
          </svg>
        </button>
      </div>
    </div>
    <div class="artifact-body">
      <iframe
        v-if="tab === 'preview' && !isFullscreen"
        ref="iframeRef"
        :key="iframeKey"
        sandbox="allow-scripts allow-modals allow-popups"
        :srcdoc="srcdoc"
        :style="{ height: `${iframeHeight}px` }"
      />
      <pre v-if="tab === 'code'" class="artifact-source"><code>{{ code }}</code></pre>
    </div>
  </div>

  <!-- Fullscreen overlay teleported to body so it escapes any transform/overflow containers -->
  <Teleport to="body">
    <div v-if="isFullscreen" class="artifact-fullscreen-overlay" @click.self="isFullscreen = false">
      <div class="artifact-fullscreen-container">
        <div class="artifact-header">
          <div class="artifact-title">
            <span class="artifact-indicator"></span>
            {{ title }}
          </div>
          <div class="artifact-controls">
            <button class="artifact-btn" @click="tab = tab === 'preview' ? 'code' : 'preview'" :title="tab === 'preview' ? 'Show source code' : 'Show preview'">
              <svg v-if="tab === 'preview'" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="16 18 22 12 16 6"></polyline><polyline points="8 6 2 12 8 18"></polyline>
              </svg>
              <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle>
              </svg>
              <span>{{ tab === 'preview' ? 'Code' : 'Preview' }}</span>
            </button>
            <button class="artifact-btn" @click="reload" title="Reload artifact">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
              </svg>
            </button>
            <button class="artifact-btn" @click="isFullscreen = false" title="Exit fullscreen">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="4 14 10 14 10 20"></polyline><polyline points="20 10 14 10 14 4"></polyline>
                <line x1="14" y1="10" x2="21" y2="3"></line><line x1="3" y1="21" x2="10" y2="14"></line>
              </svg>
            </button>
          </div>
        </div>
        <div class="artifact-fullscreen-body">
          <iframe
            v-if="tab === 'preview'"
            ref="fullscreenIframeRef"
            :key="'fs-' + iframeKey"
            sandbox="allow-scripts allow-modals allow-popups"
            :srcdoc="srcdoc"
          />
          <pre v-else class="artifact-source"><code>{{ code }}</code></pre>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style lang="scss" scoped>
.artifact-viewer {
  margin: 1.125rem 0;
  border: 0.0625rem solid var(--color-border);
  border-radius: var(--radius-xl);
  overflow: hidden;
  background: var(--color-code-bg);
}

.artifact-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.5rem 1rem;
  background: var(--color-code-header-bg);
  border-bottom: 0.0625rem solid var(--color-border);
  gap: 0.75rem;
}

.artifact-title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--color-text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}

.artifact-indicator {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: var(--color-success);
  flex-shrink: 0;
  animation: artifact-pulse 2s ease-in-out infinite;
}

@keyframes artifact-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.4; }
}

.artifact-controls {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  flex-shrink: 0;
}

.artifact-btn {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  padding: 0.25rem 0.5rem;
  border: 0.0625rem solid var(--color-border);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--color-code-header-text);
  font-size: 0.75rem;
  font-family: system-ui, sans-serif;
  font-weight: 600;
  cursor: pointer;
  transition: var(--transition-ui);
  white-space: nowrap;

  svg {
    flex-shrink: 0;
    stroke: currentColor;
  }

  &:hover {
    background: rgba(var(--accent-rgb), 0.1);
    border-color: var(--accent-color);
    color: var(--color-text-primary);
  }

  &:active {
    transform: scale(0.95);
  }

  span {
    @media (max-width: 30rem) {
      display: none;
    }
  }
}

.artifact-body {
  position: relative;

  iframe {
    width: 100%;
    border: none;
    display: block;
    background: #ffffff;
  }
}

.artifact-source {
  margin: 0;
  padding: 1rem;
  overflow: auto;
  max-height: 31.25rem;
  font-family: 'Fira Code', 'Cascadia Code', monospace;
  font-size: 0.85rem;
  line-height: 1.5;
  color: var(--color-text-secondary);
  background: transparent;

  code {
    background: transparent;
    padding: 0;
  }

  &::-webkit-scrollbar {
    height: 0.375rem;
    width: 0.375rem;
  }

  &::-webkit-scrollbar-thumb {
    background: var(--color-border-hover);
    border-radius: var(--radius-lg);

    &:hover {
      background: var(--color-text-muted);
    }
  }
}

/* --- Fullscreen overlay (teleported to body) --- */
.artifact-fullscreen-overlay {
  position: fixed;
  inset: 0;
  z-index: 99999;
  background: rgba(0, 0, 0, 0.6);
  display: flex;
  align-items: stretch;
  justify-content: stretch;
  padding: 1rem;
}

.artifact-fullscreen-container {
  flex: 1;
  display: flex;
  flex-direction: column;
  background: var(--color-code-bg);
  border: 0.0625rem solid var(--color-border);
  border-radius: var(--radius-xl);
  overflow: hidden;
}

.artifact-fullscreen-body {
  flex: 1;
  min-height: 0;
  position: relative;

  iframe {
    width: 100%;
    height: 100%;
    border: none;
    display: block;
    background: #ffffff;
  }

  .artifact-source {
    height: 100%;
    max-height: none;
  }
}
</style>
