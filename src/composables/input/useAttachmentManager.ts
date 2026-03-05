import { ref } from 'vue';
import type { Attachment } from '../../types/chat';
import JSZip from 'jszip'; // <--- ИМПОРТ JSZIP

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

    // --- НОВАЯ ФУНКЦИЯ ДЛЯ DOCX ---
    const processDocxFile = async (file: File): Promise<Attachment> => {
        try {
            const zip = new JSZip();
            const loadedZip = await zip.loadAsync(file);

            // Внутри DOCX весь текст хранится в файле word/document.xml
            const docXml = await loadedZip.file("word/document.xml")?.async("string");

            if (!docXml) {
                throw new Error("Invalid DOCX format");
            }

            // Извлекаем текст из XML-тегов, сохраняя абзацы
            let extractedText = docXml
                .replace(/<w:p[^>]*>/g, '\n\n') // Заменяем теги абзацев на двойной перенос строки
                .replace(/<[^>]+>/g, '')        // Вырезаем все остальные XML теги
                .replace(/&lt;/g, '<')          // Возвращаем спецсимволы
                .replace(/&gt;/g, '>')
                .replace(/&amp;/g, '&')
                .trim();

            return {
                id: crypto.randomUUID(),
                name: file.name,
                content: extractedText, // Отправляем как готовый чистый текст
                type: 'text-file'
            };
        } catch (e) {
            console.error("Failed to parse DOCX:", e);
            throw new Error(`Failed to read document ${file.name}`);
        }
    };

    const addFiles = async (files: FileList | File[]) => {
        const promises: Promise<Attachment>[] = [];

        for (const file of Array.from(files)) {
            if (file.name.endsWith('.doc') || file.type === 'application/msword') {
                // Старый бинарный формат браузеры читать не умеют
                alert(`The older .doc format is not supported. Please open "${file.name}" in Word and save it as a modern .docx file.`);
                continue;
            }

            if (file.type.startsWith('image/')) {
                promises.push(processImageFile(file));
            } else if (file.type === 'application/pdf' || file.name.endsWith('.pdf')) {
                promises.push(processPdfFile(file));
            } else if (file.name.endsWith('.docx') || file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
                // Обрабатываем DOCX
                promises.push(processDocxFile(file));
            } else {
                promises.push(processTextFile(file));
            }
        }

        try {
            const newAttachments = await Promise.all(promises);
            attachments.value = [...attachments.value, ...newAttachments];
        } catch (e: any) {
            alert(e.message);
        }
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