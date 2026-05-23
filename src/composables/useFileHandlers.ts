import { ref, onMounted, onUnmounted } from 'vue';

interface FileHandlersOptions {
    onFilesReceived: (files: FileList | File[]) => void;
    onTextPasted?: (text: string) => void;
    pasteThreshold?: number;
}

export function useFileHandlers(options: FileHandlersOptions) {
    const isDragging = ref(false);
    let dragCounter = 0;
    const THRESHOLD = options.pasteThreshold || 1000;

    // --- DRAG & DROP ---
    const onDragEnter = (e: DragEvent) => {
        e.preventDefault();
        if (e.dataTransfer?.types.includes('Files')) {
            dragCounter++;
            isDragging.value = true;
        }
    };

    const onDragLeave = (e: DragEvent) => {
        e.preventDefault();
        dragCounter--;
        if (dragCounter === 0) {
            isDragging.value = false;
        }
    };

    const onDragOver = (e: DragEvent) => {
        e.preventDefault();
    };

    const onDrop = async (e: DragEvent) => {
        e.preventDefault();
        dragCounter = 0;
        isDragging.value = false;

        const files = e.dataTransfer?.files;
        if (files && files.length > 0) {
            options.onFilesReceived(files);
        }
    };

    // --- PASTE ---
    const handlePaste = (e: ClipboardEvent) => {
        const clipboardData = e.clipboardData;
        if (!clipboardData) return;

        // 1. Сначала проверяем коллекцию files (в ней лежат все скопированные файлы из проводника)
        if (clipboardData.files && clipboardData.files.length > 0) {
            e.preventDefault();
            // Преобразуем FileList в массив, чтобы избежать проблем со ссылками
            const filesArray = Array.from(clipboardData.files);
            options.onFilesReceived(filesArray);
            return;
        }

        // 2. Если в files ничего нет (например, картинка скопирована напрямую из браузера/редактора),
        // проверяем коллекцию items.
        const items = clipboardData.items;
        const filesFromItems: File[] = [];
        for (const item of Array.from(items || [])) {
            if (item.kind === 'file') {
                const file = item.getAsFile();
                if (file) filesFromItems.push(file);
            }
        }

        if (filesFromItems.length > 0) {
            e.preventDefault();
            options.onFilesReceived(filesFromItems);
            return;
        }

        // 3. Если файлов нет вообще, проверяем длинный текст
        const pastedText = clipboardData.getData('text');
        if (pastedText && pastedText.length > THRESHOLD && options.onTextPasted) {
            e.preventDefault();
            options.onTextPasted(pastedText);
        }
    };

    // Автоматическая регистрация глобальных событий Drag&Drop
    // (Paste вешается локально на textarea, поэтому его возвращаем)
    onMounted(() => {
        window.addEventListener('dragenter', onDragEnter);
        window.addEventListener('dragleave', onDragLeave);
        window.addEventListener('dragover', onDragOver);
        window.addEventListener('drop', onDrop);
    });

    onUnmounted(() => {
        window.removeEventListener('dragenter', onDragEnter);
        window.removeEventListener('dragleave', onDragLeave);
        window.removeEventListener('dragover', onDragOver);
        window.removeEventListener('drop', onDrop);
    });

    return {
        isDragging,
        handlePaste // Возвращаем, чтобы повесить на textarea @paste
    };
}