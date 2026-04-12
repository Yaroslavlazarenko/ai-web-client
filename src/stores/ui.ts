// src/stores/ui.ts
import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import type { Attachment } from '../types/chat'; // <-- Добавили импорт

export const useUIStore = defineStore('ui', () => {
    // ==========================================
    // 1. ТВОЯ СУЩЕСТВУЮЩАЯ ЛОГИКА САЙДБАРОВ
    // ==========================================
    const LS_LEFT_KEY = 'ui_left_sidebar_open';
    const LS_RIGHT_KEY = 'ui_right_sidebar_open';
    const LS_LEFT_WIDTH = 'ui_left_sidebar_width';
    const LS_RIGHT_WIDTH = 'ui_right_sidebar_width';

    const isMobile = window.innerWidth < 768;

    const getStoredState = (key: string, defaultValue: boolean) => {
        const saved = localStorage.getItem(key);
        if (saved === null) return isMobile ? false : defaultValue;
        return saved === 'true';
    };

    const isPrinting = ref(false);

    const isLeftSidebarOpen = ref(getStoredState(LS_LEFT_KEY, true));
    const isRightSidebarOpen = ref(getStoredState(LS_RIGHT_KEY, true));

    const leftSidebarWidth = ref(Number(localStorage.getItem(LS_LEFT_WIDTH)) || 260);
    const rightSidebarWidth = ref(Number(localStorage.getItem(LS_RIGHT_WIDTH)) || 320);

    watch(isLeftSidebarOpen, (val) => localStorage.setItem(LS_LEFT_KEY, String(val)));
    watch(isRightSidebarOpen, (val) => localStorage.setItem(LS_RIGHT_KEY, String(val)));

    let leftTimeout: ReturnType<typeof setTimeout>;
    watch(leftSidebarWidth, (val) => {
        clearTimeout(leftTimeout);
        leftTimeout = setTimeout(() => localStorage.setItem(LS_LEFT_WIDTH, String(val)), 300);
    });

    let rightTimeout: ReturnType<typeof setTimeout>;
    watch(rightSidebarWidth, (val) => {
        clearTimeout(rightTimeout);
        rightTimeout = setTimeout(() => localStorage.setItem(LS_RIGHT_WIDTH, String(val)), 300);
    });

    function toggleLeft() {
        isLeftSidebarOpen.value = !isLeftSidebarOpen.value;
        if (isLeftSidebarOpen.value && window.innerWidth < 768) {
            isRightSidebarOpen.value = false;
        }
    }

    function toggleRight() {
        isRightSidebarOpen.value = !isRightSidebarOpen.value;
        if (isRightSidebarOpen.value && window.innerWidth < 768) {
            isLeftSidebarOpen.value = false;
        }
    }

    function closeAll() {
        if (window.innerWidth < 768) {
            isLeftSidebarOpen.value = false;
            isRightSidebarOpen.value = false;
        }
    }

    // ==========================================
    // 2. НОВАЯ ЛОГИКА ДЛЯ ГЛОБАЛЬНЫХ МОДАЛОК
    // ==========================================
    const viewingFile = ref<Attachment | null>(null);
    const fullScreenImage = ref<Attachment | null>(null);

    const editingFile = ref<Attachment | null>(null);
    const onFileSave = ref<((content: string, regenerate: boolean) => void) | null>(null);

    const editingImageFile = ref<Attachment | null>(null);
    const onImageSave = ref<((content: string) => void) | null>(null);

    const isLinkModalOpen = ref(false);
    const onLinkAttach = ref<((data: any) => void) | null>(null);

    function viewMedia(file: Attachment) {
        if (file.type === 'image') fullScreenImage.value = file;
        else viewingFile.value = file;
    }

    function openFileEditor(file: Attachment, onSaveCb: (content: string, regenerate: boolean) => void) {
        editingFile.value = file;
        onFileSave.value = onSaveCb;
    }

    function openImageEditor(file: Attachment, onSaveCb: (content: string) => void) {
        editingImageFile.value = file;
        onImageSave.value = onSaveCb;
    }

    function openLinkModal(onAttachCb: (data: any) => void) {
        isLinkModalOpen.value = true;
        onLinkAttach.value = onAttachCb;
    }

    // ==========================================
    // 3. ЭКСПОРТ ВСЕХ ПЕРЕМЕННЫХ И ФУНКЦИЙ
    // ==========================================
    return {
        // UI Layout
        isLeftSidebarOpen,
        isRightSidebarOpen,
        leftSidebarWidth,
        rightSidebarWidth,
        isPrinting,
        toggleLeft,
        toggleRight,
        closeAll,

        // Modals State
        viewingFile,
        fullScreenImage,
        editingFile,
        onFileSave,
        editingImageFile,
        onImageSave,
        isLinkModalOpen,
        onLinkAttach,

        // Modals Actions
        viewMedia,
        openFileEditor,
        openImageEditor,
        openLinkModal
    };
});