// useFileHandlers — unified drag-and-drop and paste handling for files and long text.
// A drag counter prevents false "dragleave" events when hovering child elements; paste
// prefers real files (clipboardData.files/items) and otherwise treats sufficiently long
// pasted text (over a threshold) as a file. Listeners are registered globally and cleaned
// up on unmount.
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

        // 1. First check the files collection (it holds all files copied from the file explorer)
        if (clipboardData.files && clipboardData.files.length > 0) {
            e.preventDefault();
            // Convert the FileList into an array to avoid reference issues
            const filesArray = Array.from(clipboardData.files);
            options.onFilesReceived(filesArray);
            return;
        }

        // 2. If files is empty (e.g. an image copied directly from a browser/editor),
        // check the items collection.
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

        // 3. If there are no files at all, check for long pasted text
        const pastedText = clipboardData.getData('text');
        if (pastedText && pastedText.length > THRESHOLD && options.onTextPasted) {
            e.preventDefault();
            options.onTextPasted(pastedText);
        }
    };

    // Automatically register global Drag&Drop event listeners
    // (Paste is attached locally to the textarea, so we return its handler)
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
        handlePaste // Returned so it can be bound to the textarea via @paste
    };
}