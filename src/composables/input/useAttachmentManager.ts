import { ref } from 'vue';
import type { Attachment } from '../../types/chat';

export function useAttachmentManager() {
    const attachments = ref<Attachment[]>([]);

    const processImageFile = (file: File): Promise<Attachment> => {
        return new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = (event) => {
                const base64String = (event.target?.result as string).split(',')[1];
                resolve({
                    id: crypto.randomUUID(),
                    name: file.name.includes('image') ? `pasted_img_${Date.now()}.png` : file.name,
                    content: base64String,
                    type: 'image',
                    mimeType: file.type,
                    url: URL.createObjectURL(file)
                });
            };
            reader.readAsDataURL(file);
        });
    };

    const processPdfFile = (file: File): Promise<Attachment> => {
        return new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = (event) => {
                const base64String = (event.target?.result as string).split(',')[1];
                resolve({
                    id: crypto.randomUUID(),
                    name: file.name,
                    content: base64String,
                    type: 'pdf',
                    mimeType: 'application/pdf'
                });
            };
            reader.readAsDataURL(file);
        });
    };

    const processTextFile = async (file: File): Promise<Attachment> => {
        const content = await file.text();
        return {
            id: crypto.randomUUID(),
            name: file.name,
            content: content,
            type: 'text-file'
        };
    };

    const addFiles = async (files: FileList | File[]) => {
        const promises: Promise<Attachment>[] = [];

        for (const file of Array.from(files)) {
            if (file.type.startsWith('image/')) {
                promises.push(processImageFile(file));
            } else if (file.type === 'application/pdf' || file.name.endsWith('.pdf')) {
                // ПДФ отправляем в энкодер
                promises.push(processPdfFile(file));
            } else {
                promises.push(processTextFile(file));
            }
        }

        const newAttachments = await Promise.all(promises);
        attachments.value = [...attachments.value, ...newAttachments];
    };

    const addTextAsFile = (content: string, filenamePrefix = 'pasted_note') => {
        attachments.value.push({
            id: crypto.randomUUID(),
            name: `${filenamePrefix}_${new Date().getMilliseconds()}.txt`,
            content: content,
            type: 'text-file'
        });
    };

    const removeAttachment = (id: string) => {
        attachments.value = attachments.value.filter(a => a.id !== id);
    };

    const updateAttachmentContent = (id: string, newContent: string) => {
        const idx = attachments.value.findIndex(a => a.id === id);
        if (idx !== -1) {
            attachments.value[idx].content = newContent;
        }
    };

    const clearAttachments = () => {
        attachments.value = [];
    };

    return {
        attachments,
        addFiles,
        addTextAsFile,
        removeAttachment,
        updateAttachmentContent,
        clearAttachments
    };
}