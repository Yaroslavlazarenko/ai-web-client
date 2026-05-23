<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue';
import { useChatStore } from '../../../stores/chat';
import { useChatExport } from '../../../composables/chat/useChatExport';
import { useChatShare } from '../../../composables/chat/useChatShare';
import BaseButton from '../../ui/BaseButton.vue';
import BaseSpinner from '../../ui/BaseSpinner.vue';
import { FileText, Printer, Cloud, CheckCircle2 } from 'lucide-vue-next';

const chat = useChatStore();
const { handleExport } = useChatExport();
const { isSharing, sharingRole, successRole, handleGetShareLink } = useChatShare();

const showMenu = ref(false);
const menuRef = ref<HTMLElement | null>(null);

const handleClickOutside = (e: MouseEvent) => {
  if (menuRef.value && !menuRef.value.contains(e.target as Node)) showMenu.value = false;
};

onMounted(() => document.addEventListener('click', handleClickOutside));
onUnmounted(() => document.removeEventListener('click', handleClickOutside));

const runExport = (type: 'md' | 'txt' | 'pdf') => {
  handleExport(type);
  showMenu.value = false;
};
</script>

<template>
  <div class="export-dropdown-wrapper" ref="menuRef">
    <BaseButton class="toggle-sidebar-btn" :class="{ 'active': showMenu }" @click="showMenu = !showMenu" title="Share / Export" :disabled="chat.messages.length === 0">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>
    </BaseButton>

    <div v-if="showMenu" class="dropdown-backdrop" @click.stop="showMenu = false" @touchstart.stop.prevent="showMenu = false"></div>

    <Transition name="fade-scale">
      <div v-if="showMenu" class="export-menu">
        <div class="menu-header">Export Chat</div>

        <button class="menu-item" @click="runExport('md')">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
          <div class="item-text"><span>Markdown</span><small>.md file</small></div>
        </button>

        <button class="menu-item" @click="runExport('txt')">
          <FileText :size="16" />
          <div class="item-text"><span>Plain Text</span><small>.txt file</small></div>
        </button>

        <button class="menu-item" @click.stop="() => handleGetShareLink('reader')" :disabled="isSharing">
          <BaseSpinner v-if="sharingRole === 'reader'" size="sm" style="color: var(--accent-color)" />
          <CheckCircle2 v-else-if="successRole === 'reader'" :size="16" style="color: var(--color-success);" />
          <Cloud v-else :size="16" />
          <div class="item-text" :style="successRole === 'reader' ? 'color: var(--color-success);' : ''">
            <span v-if="successRole === 'reader'" style="font-weight: bold;">Copied!</span>
            <span v-else-if="sharingRole === 'reader'">Generating...</span>
            <span v-else>Share Link</span>
            <small v-if="!sharingRole && !successRole">View only</small>
          </div>
        </button>

        <div class="menu-divider"></div>
        <button class="menu-item" @click="runExport('pdf')">
          <Printer :size="16" />
          <div class="item-text"><span>Print / PDF</span><small>Save as PDF</small></div>
        </button>
      </div>
    </Transition>
  </div>
</template>

<style scoped lang="scss">
.toggle-sidebar-btn { background: transparent !important; border: none !important; color: var(--color-text-muted) !important; padding: 0.5rem !important; border-radius: 0.5rem !important; width: auto; height: auto; &:hover { background: var(--color-background-soft) !important; color: var(--color-text-primary) !important; } &.active { background: rgba(var(--accent-rgb), 0.1) !important; color: var(--color-text-primary) !important; } }
.export-dropdown-wrapper { position: relative; }
.dropdown-backdrop { position: fixed; inset: 0; z-index: 99; background: transparent; cursor: default; }
.fade-scale-enter-active, .fade-scale-leave-active { transition: all var(--transition-normal) ease; }
.fade-scale-enter-from, .fade-scale-leave-to { opacity: 0; transform: scale(0.95) translateY(-0.3125rem); }
.export-menu {
  position: absolute; top: calc(100% + 0.5rem); right: 0; width: 11.25rem; background: var(--color-card); border: 0.0625rem solid var(--color-border); border-radius: var(--radius-xl); box-shadow: 0 0.625rem 1.5625rem rgba(0, 0, 0, 0.5); display: flex; flex-direction: column; padding: 0.375rem; z-index: var(--z-dropdown);
  .menu-header { font-size: 0.7rem; text-transform: uppercase; color: var(--color-text-muted); font-weight: 700; padding: 0.375rem 0.625rem; letter-spacing: 0.0313rem; }
  .menu-item { display: flex; align-items: center; gap: 0.625rem; background: transparent; border: none; width: 100%; padding: 0.5rem 0.625rem; border-radius: 0.5rem; cursor: pointer; color: var(--color-text-secondary); text-align: left; transition: all var(--transition-normal); &:hover { background: var(--color-border); color: var(--color-text-primary); } &:disabled { opacity: 0.5; cursor: not-allowed; } .item-text { display: flex; flex-direction: column; span { font-size: 0.85rem; font-weight: 500; } small { font-size: 0.7rem; color: var(--color-text-muted); } } }
  .menu-divider { height: 0.0625rem; background: var(--color-border); margin: 0.25rem 0; }
}
</style>