import { ref } from 'vue';
import type { Attachment } from '../../types/chat';
import JSZip from 'jszip';
import { read, utils } from 'xlsx'; // <--- НОВАЯ БИБЛИОТЕКА

export function useAttachmentManager() {
    const attachments = ref<Attachment[]>([]);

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
                        .replace(/<[^>]+>/g, ' ')
                        .replace(/&nbsp;/g, ' ')
                        .replace(/\s{2,}/g, ' ') // Убираем лишние пробелы
                        .trim();

                    if (cleanText) {
                        extractedText += `\n\n--- Chapter: ${path.split('/').pop()} ---\n\n${cleanText}`;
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
            throw new Error(`Failed to read E-Book ${file.name}`);
        }
    };

    // --- ПАРСЕР ПРЕЗЕНТАЦИЙ (.pptx) Текст + Картинки ---
    const processPptxFile = async (file: File): Promise<Attachment[]> => {
        try {
            const zip = new JSZip();
            const loadedZip = await zip.loadAsync(file);
            const extractedAttachments: Attachment[] = [];
            let extractedText = '';

            for (const [path, fileData] of Object.entries(loadedZip.files)) {
                // 1. Текст со слайдов
                if (path.startsWith('ppt/slides/slide') && path.endsWith('.xml')) {
                    const xml = await fileData.async('string');
                    // Извлекаем текст, заменяя теги на пробелы
                    const text = xml.replace(/<[^>]+>/g, ' ').replace(/\s{2,}/g, ' ').trim();
                    if (text) {
                        extractedText += `\n\n--- ${path.split('/').pop()?.replace('.xml', '')} ---\n${text}`;
                    }
                }
                // 2. Картинки (графики, фото)
                else if (path.startsWith('ppt/media/') && !fileData.dir) {
                    const ext = path.split('.').pop()?.toLowerCase();
                    if (ext && ['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)) {
                        const base64Content = await fileData.async('base64');
                        let mimeType = 'image/jpeg';
                        if (ext === 'png') mimeType = 'image/png';
                        if (ext === 'gif') mimeType = 'image/gif';
                        if (ext === 'webp') mimeType = 'image/webp';

                        extractedAttachments.push({
                            id: crypto.randomUUID(),
                            name: `[${file.name}] ${path.split('/').pop()}`,
                            content: base64Content,
                            type: 'image',
                            mimeType: mimeType
                        });
                    }
                }
            }

            // Добавляем текст презентации как текстовый файл
            if (extractedText.trim()) {
                extractedAttachments.unshift({
                    id: crypto.randomUUID(),
                    name: file.name,
                    content: extractedText.trim(),
                    type: 'text-file'
                });
            }

            return extractedAttachments;
        } catch (e) {
            console.error("PPTX parse error:", e);
            throw new Error(`Failed to parse presentation ${file.name}`);
        }
    };

    // --- ПАРСЕР WORD (.docx) ---
    const processDocxFile = async (file: File): Promise<Attachment[]> => {
        try {
            const zip = new JSZip();
            const loadedZip = await zip.loadAsync(file);
            const extractedAttachments: Attachment[] = [];

            const docXml = await loadedZip.file("word/document.xml")?.async("string");
            if (docXml) {
                let extractedText = docXml
                    .replace(/<w:p[^>]*>/g, '\n\n')
                    .replace(/<[^>]+>/g, '')
                    .replace(/&lt;/g, '<')
                    .replace(/&gt;/g, '>')
                    .replace(/&amp;/g, '&')
                    .trim();

                extractedAttachments.push({
                    id: crypto.randomUUID(),
                    name: file.name,
                    content: extractedText,
                    type: 'text-file'
                });
            }

            for (const [filename, fileData] of Object.entries(loadedZip.files)) {
                if (filename.startsWith('word/media/') && !fileData.dir) {
                    const ext = filename.split('.').pop()?.toLowerCase();
                    if (ext && ['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)) {
                        const base64Content = await fileData.async('base64');
                        let mimeType = 'image/jpeg';
                        if (ext === 'png') mimeType = 'image/png';
                        if (ext === 'gif') mimeType = 'image/gif';
                        if (ext === 'webp') mimeType = 'image/webp';

                        extractedAttachments.push({
                            id: crypto.randomUUID(),
                            name: `[${file.name}] ${filename.split('/').pop()}`,
                            content: base64Content,
                            type: 'image',
                            mimeType: mimeType
                        });
                    }
                }
            }

            return extractedAttachments;
        } catch (e) {
            console.error("Failed to parse DOCX:", e);
            throw new Error(`Failed to read document ${file.name}`);
        }
    };

    // ГЛАВНЫЙ РОУТЕР ФАЙЛОВ
    const addFiles = async (files: FileList | File[]) => {
        const promises: Promise<Attachment | Attachment[]>[] = [];

        for (const file of Array.from(files)) {
            const name = file.name.toLowerCase();

            if (name.endsWith('.doc') || file.type === 'application/msword') {
                alert(`The older .doc format is not supported. Please save "${file.name}" as .docx`);
                continue;
            }

            if (file.type.startsWith('image/')) {
                promises.push(processImageFile(file));
            } else if (file.type === 'application/pdf' || name.endsWith('.pdf')) {
                promises.push(processPdfFile(file));
            } else if (name.endsWith('.docx')) {
                promises.push(processDocxFile(file));
            } else if (name.endsWith('.pptx')) {
                promises.push(processPptxFile(file)); // PPTX
            } else if (/\.(xlsx|xlsm|xlsb|xls|ods)$/.test(name)) {
                promises.push(processXlsxFile(file)); // EXCEL
            } else if (name.endsWith('.epub')) {
                promises.push(processEpubFile(file)); // EPUB
            } else {
                // Все остальное (txt, md, js, vue, CSV) читаем как текст
                promises.push(processTextFile(file));
            }
        }

        try {
            const results = await Promise.all(promises);
            const newAttachments = results.flat();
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

    const addLinkAsAttachment = (url: string, mimeType: string) => {
        // Пытаемся вытащить имя файла из URL (убираем query параметры)
        let name = url.split('?')[0].split('/').pop() || url;
        if (name.length > 30) name = name.substring(0, 30) + '...';

        attachments.value.push({
            id: crypto.randomUUID(),
            name: name,
            content: url, // Для ссылок контент не нужен, но оставим для совместимости
            type: 'link',
            mimeType: mimeType,
            url: url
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
        addLinkAsAttachment,
        removeAttachment,
        updateAttachmentContent,
        clearAttachments
    };
}