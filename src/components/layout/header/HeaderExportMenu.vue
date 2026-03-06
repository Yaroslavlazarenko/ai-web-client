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
          <CheckCircle2 v-else-if="successRole === 'reader'" :size="16" style="color: #4caf50;" />
          <Cloud v-else :size="16" />
          <div class="item-text" :style="successRole === 'reader' ? 'color: #4caf50;' : ''">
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
.toggle-sidebar-btn { background: transparent !important; border: none !important; color: #888 !important; padding: 8px !important; border-radius: 8px !important; width: auto; height: auto; &:hover { background: rgba(255, 255, 255, 0.05) !important; color: #fff !important; } &.active { background: rgba(255, 255, 255, 0.1) !important; color: #fff !important; } }
.export-dropdown-wrapper { position: relative; }
.fade-scale-enter-active, .fade-scale-leave-active { transition: all 0.2s ease; }
.fade-scale-enter-from, .fade-scale-leave-to { opacity: 0; transform: scale(0.95) translateY(-5px); }
.export-menu {
  position: absolute; top: calc(100% + 8px); right: 0; width: 180px; background: #1e1e1e; border: 1px solid #333; border-radius: 12px; box-shadow: 0 10px 25px rgba(0,0,0,0.5); display: flex; flex-direction: column; padding: 6px; z-index: 100;
  .menu-header { font-size: 0.7rem; text-transform: uppercase; color: #666; font-weight: 700; padding: 6px 10px; letter-spacing: 0.5px; }
  .menu-item { display: flex; align-items: center; gap: 10px; background: transparent; border: none; width: 100%; padding: 8px 10px; border-radius: 8px; cursor: pointer; color: #ccc; text-align: left; transition: all 0.2s; &:hover { background: #2a2a2a; color: #fff; } &:disabled { opacity: 0.5; cursor: not-allowed; } .item-text { display: flex; flex-direction: column; span { font-size: 0.85rem; font-weight: 500; } small { font-size: 0.7rem; color: #666; } } }
  .menu-divider { height: 1px; background: #333; margin: 4px 0; }
}
</style>