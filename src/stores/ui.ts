import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import type { Attachment } from '../types/chat';

export const useUIStore = defineStore('ui', () => {
    // --- СОХРАНЕНИЕ СОСТОЯНИЯ ПАНЕЛЕЙ В LOCALSTORAGE ---
    const savedLeftOpen = localStorage.getItem('gemini_ui_left_open');
    // По умолчанию на мобилках скрываем, на десктопах - читаем из кэша или открываем
    const isLeftSidebarOpen = ref(savedLeftOpen !== null ? savedLeftOpen === 'true' : window.innerWidth >= 768);

    const savedRightOpen = localStorage.getItem('gemini_ui_right_open');
    const isRightSidebarOpen = ref(savedRightOpen === 'true'); // По умолчанию правая панель закрыта

    // Тема оформления
    const isDark = ref(localStorage.getItem('gemini_ui_theme') !== 'false');

    // Также сохраняем кастомную ширину панелей, если юзер её менял ползунком
    const leftSidebarWidth = ref(Number(localStorage.getItem('gemini_ui_left_width')) || 260);
    const rightSidebarWidth = ref(Number(localStorage.getItem('gemini_ui_right_width')) || 320);

    // Автоматическое сохранение при любых изменениях
    watch(isLeftSidebarOpen, (val) => localStorage.setItem('gemini_ui_left_open', String(val)));
    watch(isRightSidebarOpen, (val) => localStorage.setItem('gemini_ui_right_open', String(val)));
    watch(isDark, (val) => {
        localStorage.setItem('gemini_ui_theme', String(val));
        applyTheme(val);
    });
    watch(leftSidebarWidth, (val) => localStorage.setItem('gemini_ui_left_width', String(val)));
    watch(rightSidebarWidth, (val) => localStorage.setItem('gemini_ui_right_width', String(val)));

    function applyTheme(dark: boolean) {
        if (dark) {
            document.documentElement.classList.add('dark-theme');
            document.documentElement.classList.remove('light-theme');
        } else {
            document.documentElement.classList.add('light-theme');
            document.documentElement.classList.remove('dark-theme');
        }
    }

    // Инициализация темы
    applyTheme(isDark.value);

    // --- СТЕЙТЫ ДЛЯ МОДАЛОК ---
    const viewingFile = ref<Attachment | null>(null);
    const fullScreenImage = ref<Attachment | null>(null);
    const editingFile = ref<Attachment | null>(null);
    const editingImageFile = ref<Attachment | null>(null);
    const isLinkModalOpen = ref(false);
    const isChatFilesModalOpen = ref(false);
    const isPrinting = ref(false);
    const errorMessage = ref<string | null>(null);

    // --- КОЛЛБЭКИ ДЛЯ ВОЗВРАТА ДАННЫХ ИЗ МОДАЛОК ---
    const onFileSave = ref<((content: string, regenerate: boolean) => void) | null>(null);
    const onImageSave = ref<((content: string) => void) | null>(null);
    const onLinkAttach = ref<((data: any) => void) | null>(null);

    // --- МЕТОДЫ ОТКРЫТИЯ ---
    const showError = (msg: string) => {
        errorMessage.value = msg;
    };

    const viewMedia = (file: Attachment) => {
        if (file.type === 'image') fullScreenImage.value = file;
        else viewingFile.value = file;
    };

    const openFileEditor = (file: Attachment, onSave: (content: string, regenerate: boolean) => void) => {
        editingFile.value = { ...file }; // Копируем, чтобы не менять оригинал до сейва
        onFileSave.value = onSave;
    };

    const openImageEditor = (file: Attachment, onSave: (content: string) => void) => {
        editingImageFile.value = { ...file };
        onImageSave.value = onSave;
    };

    const openLinkModal = (onAttach: (data: any) => void) => {
        isLinkModalOpen.value = true;
        onLinkAttach.value = onAttach;
    };

    // --- УПРАВЛЕНИЕ ПАНЕЛЯМИ ---
    const toggleLeft = () => { isLeftSidebarOpen.value = !isLeftSidebarOpen.value; };
    const toggleRight = () => { isRightSidebarOpen.value = !isRightSidebarOpen.value; };
    const closeAll = () => { isLeftSidebarOpen.value = false; isRightSidebarOpen.value = false; };

    return {
        // State
        isLeftSidebarOpen, isRightSidebarOpen, isDark,
        leftSidebarWidth, rightSidebarWidth,
        viewingFile, fullScreenImage, editingFile, editingImageFile, isLinkModalOpen, isChatFilesModalOpen, isPrinting, errorMessage,

        // Callbacks
        onFileSave, onImageSave, onLinkAttach,

        // Actions
        showError, viewMedia, openFileEditor, openImageEditor, openLinkModal,
        toggleLeft, toggleRight, closeAll
    };
});