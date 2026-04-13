import { ref, provide, nextTick, type Ref } from 'vue';
import type { Attachment } from '../../types/chat';
import JSZip from 'jszip';
import { read, utils } from 'xlsx';
import { useAttachmentActions } from './useAttachmentActions';

export function useAttachmentManager() {
    const attachments = ref<Attachment[]>([]);
    const { handleEdit, handleView } = useAttachmentActions();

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

    // ФУНКЦИЯ РЕГИСТРАЦИИ КОНТЕКСТА: вызываем ее внутри setup() компонента-инпута
    const registerContext = (textRef?: Ref<string>, textareaRef?: Ref<HTMLTextAreaElement | null>) => {
        const expandAttachment = async (id: string) => {
            if (!textRef) return;
            const idx = attachments.value.findIndex(a => a.id === id);
            if (idx !== -1) {
                textRef.value += (textRef.value ? '\n\n' : '') + attachments.value[idx].content;
                removeAttachment(id);
                await nextTick();
                if (textareaRef?.value) {
                    textareaRef.value.dispatchEvent(new Event('input')); // триггер ресайза
                    textareaRef.value.focus();
                }
            }
        };

        provide('attachmentContext', {
            remove: removeAttachment,
            expand: textRef ? expandAttachment : undefined,
            view: handleView,
            edit: (file: Attachment) => handleEdit(file, (newContent) => updateAttachmentContent(file.id, newContent))
        });
    };

    const processImageFile = (file: File): Promise<Attachment> => {
        return new Promise((resolve, reject) => {
            const img = new Image();
            const objectUrl = URL.createObjectURL(file);

            img.onload = () => {
                URL.revokeObjectURL(objectUrl); // Очищаем память

                let { width, height } = img;
                const MAX_WIDTH = 1920;
                const MAX_HEIGHT = 1080;

                // Проверяем, нужно ли сжимать изображение
                if (width > MAX_WIDTH || height > MAX_HEIGHT) {
                    const widthRatio = MAX_WIDTH / width;
                    const heightRatio = MAX_HEIGHT / height;
                    // Берем минимальный коэффициент, чтобы картинка вписалась в рамки 1920x1080
                    const ratio = Math.min(widthRatio, heightRatio);

                    width = Math.round(width * ratio);
                    height = Math.round(height * ratio);
                }

                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;

                const ctx = canvas.getContext('2d');
                if (!ctx) {
                    reject(new Error('Failed to get canvas context'));
                    return;
                }

                // Заливаем фон белым (важно для PNG с прозрачностью при конвертации в JPEG)
                ctx.fillStyle = '#FFFFFF';
                ctx.fillRect(0, 0, width, height);

                // Отрисовываем картинку на canvas (ЭТО АВТОМАТИЧЕСКИ УДАЛЯЕТ ВСЕ МЕТАДАННЫЕ / EXIF)
                ctx.drawImage(img, 0, 0, width, height);

                // Экспортируем в JPEG с качеством 85% (хороший баланс размера и качества)
                const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
                const base64String = dataUrl.split(',')[1];

                // Формируем новое имя файла с расширением .jpg
                let newName = file.name;
                if (newName.includes('image') || newName.includes('pasted')) {
                    newName = `pasted_img_${Date.now()}.jpg`;
                } else {
                    newName = newName.replace(/\.[^/.]+$/, "") + ".jpg"; // Меняем расширение оригинала на .jpg
                }

                resolve({
                    id: crypto.randomUUID(),
                    name: newName,
                    content: base64String,
                    type: 'image',
                    mimeType: 'image/jpeg',
                    url: dataUrl
                });
            };

            img.onerror = () => {
                URL.revokeObjectURL(objectUrl);
                reject(new Error('Failed to load image'));
            };

            img.src = objectUrl;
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

    // Обычный текст и CSV (он тоже текстовый)
    const processTextFile = async (file: File): Promise<Attachment> => {
        const content = await file.text();
        return {
            id: crypto.randomUUID(),
            name: file.name,
            content: content,
            type: 'text-file'
        };
    };

    // --- ПАРСЕР EXCEL (.xlsx) ---
    const processXlsxFile = async (file: File): Promise<Attachment> => {
        try {
            const arrayBuffer = await file.arrayBuffer();
            const workbook = read(arrayBuffer);
            let extractedText = '';

            // Проходим по всем листам и превращаем их в CSV формат (идеально для LLM)
            workbook.SheetNames.forEach(sheetName => {
                const worksheet = workbook.Sheets[sheetName];
                const csvData = utils.sheet_to_csv(worksheet);
                if (csvData.trim()) {
                    extractedText += `\n\n--- Sheet: ${sheetName} ---\n\n${csvData}`;
                }
            });

            return {
                id: crypto.randomUUID(),
                name: file.name,
                content: extractedText.trim(),
                type: 'text-file'
            };
        } catch (e) {
            console.error("Excel parse error:", e);
            throw new Error(`Failed to parse Excel file ${file.name}`);
        }
    };

    // --- ПАРСЕР КНИГ (.epub) ---
    const processEpubFile = async (file: File): Promise<Attachment> => {
        try {
            const zip = new JSZip();
            const loadedZip = await zip.loadAsync(file);
            let extractedText = '';

            // В EPUB текст лежит в HTML/XHTML файлах
            for (const [path, fileData] of Object.entries(loadedZip.files)) {
                if (!fileData.dir && (path.endsWith('.html') || path.endsWith('.xhtml') || path.endsWith('.htm'))) {
                    const htmlContent = await fileData.async('string');
                    // Вырезаем стили, скрипты и html теги
                    const cleanText = htmlContent
                        .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
                        .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
                        .replace(/<\/?[^>]+(>|$)/g, ' ')
                        .replace(/\s+/g, ' ')
                        .trim();
                    if (cleanText) {
                        extractedText += cleanText + '\n\n';
                    }
                }
            }

            return {
                id: crypto.randomUUID(),
                name: file.name,
                content: extractedText.trim(),
                type: 'text-file'
            };
        } catch (e) {
            console.error("EPUB parse error:", e);
            throw new Error(`Failed to parse EPUB file ${file.name}`);
        }
    };

    const addFiles = async (files: FileList | File[]) => {
        for (const file of Array.from(files)) {
            try {
                let attachment: Attachment;
                const name = file.name.toLowerCase();

                if (file.type.startsWith('image/')) {
                    attachment = await processImageFile(file);
                } else if (file.type === 'application/pdf' || name.endsWith('.pdf')) {
                    attachment = await processPdfFile(file);
                } else if (/\.(xlsx|xlsm|xlsb|xls|ods)$/.test(name)) {
                    attachment = await processXlsxFile(file);
                } else if (name.endsWith('.epub')) {
                    attachment = await processEpubFile(file);
                } else {
                    // Fallback to text for unknown files
                    attachment = await processTextFile(file);
                }
                attachments.value.push(attachment);
            } catch (err) {
                console.error('Error processing file:', err);
                alert(`Error loading file: ${file.name}`);
            }
        }
    };

    const addTextAsFile = (text: string, forceName?: string) => {
        const title = forceName ? forceName : (text.substring(0, 15).replace(/[^a-zA-Z0-9а-яА-Я ]/g, '') || 'Pasted_Text') + '.txt';
        attachments.value.push({
            id: crypto.randomUUID(),
            name: title.trim(),
            content: text,
            type: 'text-file'
        });
    };

    const addLinkAsAttachment = (url: string, mimeType: string) => {
        attachments.value.push({
            id: crypto.randomUUID(),
            name: url,
            content: '',
            type: 'link',
            mimeType: mimeType,
            url: url
        });
    };

    return {
        attachments,
        addFiles,
        addTextAsFile,
        addLinkAsAttachment,
        removeAttachment,
        updateAttachmentContent,
        clearAttachments,
        registerContext
    };
}