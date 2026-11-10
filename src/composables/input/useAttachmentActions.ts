// useAttachmentActions — thin router from a clicked attachment to the appropriate UI
// modal (image editor for images, text/file editor otherwise), delegating to the ui store.
// src/composables/input/useAttachmentActions.ts
import { useUIStore } from '../../stores/ui';
import type { Attachment } from '../../types/chat';

export function useAttachmentActions() {
    const ui = useUIStore();

    const handleEdit = (file: Attachment, onSave: (content: string, regenerate?: boolean) => void) => {
        if (file.type === 'image') {
            ui.openImageEditor(file, (newContent) => onSave(newContent, false));
        } else {
            ui.openFileEditor(file, (newContent, regenerate) => onSave(newContent, regenerate));
        }
    };

    const handleView = (file: Attachment, gallery?: Attachment[]) => ui.viewMedia(file, gallery);

    return { handleEdit, handleView };
}