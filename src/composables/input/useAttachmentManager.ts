import { ref, provide, nextTick, type Ref } from 'vue';
import type { Attachment } from '../../types/chat';
import JSZip from 'jszip';
import { read, utils } from 'xlsx';
import { useAttachmentActions } from './useAttachmentActions';
import { useAuthStore } from '../../stores/auth';
import { useConfigStore } from '../../stores/config';
import { useSessionStore } from '../../stores/sessions';
import { useMcpStore } from '../../stores/mcp';
import { generateUploadUrl, uploadFileToGCS } from '../../api/gcs';
import { countTokens } from '../../api/gemini';
import { PDFDocument } from 'pdf-lib';
import { base64ToBlob } from '../../utils/gcsUtils';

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

                // Сохраняем оригинальный фулл-сайз Base64 для локального скачивания/просмотра, если бакет выключен
                const reader = new FileReader();
                reader.onloadend = () => {
                    const originalBase64 = (reader.result as string).split(',')[1];
                    
                    let newName = file.name;
                    if (newName.includes('image') || newName.includes('pasted')) {
                        newName = `pasted_img_${Date.now()}.jpg`;
                    } else {
                        newName = newName.replace(/\.[^/.]+$/, "") + ".jpg";
                    }

                    resolve({
                        id: crypto.randomUUID(),
                        name: newName,
                        content: base64String, // Сжатая версия
                        originalContent: originalBase64, // Оригинальная версия для отображения
                        type: 'image',
                        mimeType: 'image/jpeg',
                        url: dataUrl
                    });
                };
                reader.readAsDataURL(file);
            };

            img.onerror = () => {
                URL.revokeObjectURL(objectUrl);
                reject(new Error('Failed to load image'));
            };

            img.src = objectUrl;
        });
    };

    const getPdfPageCount = async (file: File): Promise<number> => {
        // Защита от OOM: не парсим PDF больше 10MB для подсчета страниц.
        // 20MB PDF может занимать до 500-800MB в JS Heap из-за AST объектов.
        if (file.size > 10 * 1024 * 1024) return 1; 
        try {
            const arrayBuffer = await file.arrayBuffer();
            const pdfDoc = await PDFDocument.load(arrayBuffer, { ignoreEncryption: true });
            return pdfDoc.getPageCount();
        } catch (e) {
            console.warn('Failed to parse PDF page count, defaulting to 1', e);
            return 1;
        }
    };

    const processPdfFile = async (file: File): Promise<Attachment> => {
        // Мы выносим загрузку pdfDoc в отдельную функцию, чтобы как только 
        // она отработает, сборщик мусора (GC) мог очистить память от тяжелого AST
        // и ArrayBuffer ДО того, как мы начнем кодировать весь файл в Base64.
        const pageCount = await getPdfPageCount(file);

        // Даем браузеру паузу на удаление мусора (GC), чтобы избежать пика потребления RAM на мобилках.
        await new Promise(resolve => setTimeout(resolve, 50));

        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (event) => {
                const base64String = (event.target?.result as string).split(',')[1];
                resolve({
                    id: crypto.randomUUID(),
                    name: file.name,
                    content: base64String,
                    type: 'pdf',
                    mimeType: 'application/pdf',
                    pageCount
                });
            };
            reader.onerror = () => reject(new Error('Failed to read PDF file'));
            reader.readAsDataURL(file);
        });
    };

    const getMediaDuration = (file: File): Promise<number> => {
        return new Promise((resolve) => {
            if (!file.type.startsWith('video/') && !file.type.startsWith('audio/')) {
                return resolve(0);
            }
            const el = document.createElement(file.type.startsWith('video/') ? 'video' : 'audio');
            const url = URL.createObjectURL(file);
            el.onloadedmetadata = () => {
                resolve(Math.ceil(el.duration));
                URL.revokeObjectURL(url);
            };
            el.onerror = () => {
                resolve(0);
                URL.revokeObjectURL(url);
            };
            el.src = url;
        });
    };

    // Для больших бинарных файлов (видео, аудио, архивы)
    const processBinaryFile = async (file: File, shouldUseGcs: boolean): Promise<Attachment> => {
        // Всегда читаем в base64 для локального сохранения и возможности восстановления
        const content: string = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const res = e.target?.result as string;
                resolve(res.split(',')[1]);
            };
            reader.readAsDataURL(file);
        });

        const durationSeconds = await getMediaDuration(file);

        return {
            id: crypto.randomUUID(),
            name: file.name,
            content: content,
            type: 'sandbox-link',
            mimeType: file.type || 'application/octet-stream',
            durationSeconds
        };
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

    // --- ПАРСЕР DOCX (.docx) ---
    const processDocxFile = async (file: File): Promise<Attachment> => {
        try {
            const zip = new JSZip();
            const loadedZip = await zip.loadAsync(file);
            let extractedText = '';

            const documentXml = loadedZip.files['word/document.xml'];
            if (documentXml) {
                const xmlContent = await documentXml.async('string');
                // Простейший парсинг: берем текст внутри тегов <w:t>, разделяя <w:p> переводами строки
                // Это не идеальный парсер, но достаточный для LLM
                extractedText = xmlContent
                    .replace(/<w:p[^>]*>/g, '\n\n') // Абзацы
                    .replace(/<w:tab\/>/g, '\t')    // Табуляция
                    .replace(/<w:t[^>]*>/g, '')     // Открывающие теги текста
                    .replace(/<[^>]+>/g, '')        // Все остальные теги удаляем
                    .replace(/&lt;/g, '<')
                    .replace(/&gt;/g, '>')
                    .replace(/&amp;/g, '&')
                    .replace(/&quot;/g, '"')
                    .replace(/&apos;/g, "'")
                    .trim();
            } else {
                throw new Error("Invalid docx format: word/document.xml not found");
            }

            return {
                id: crypto.randomUUID(),
                name: file.name,
                content: extractedText.trim(),
                type: 'text-file' // Отдаем как текст
            };
        } catch (e) {
            console.error("DOCX parse error:", e);
            throw new Error(`Failed to parse DOCX file ${file.name}`);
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

    const auth = useAuthStore();
    const config = useConfigStore();
    const sessionStore = useSessionStore();
    const mcp = useMcpStore();
    
    const splitPdf = async (file: File): Promise<File[]> => {
        const MAX_PDF_SIZE = 14.5 * 1024 * 1024; // 14.5 MB для запаса
        if (file.size <= 15 * 1024 * 1024) return [file];

        console.log(`Splitting large PDF (${(file.size / 1024 / 1024).toFixed(2)} MB)...`);
        
        try {
            const arrayBuffer = await file.arrayBuffer();
            const srcDoc = await PDFDocument.load(arrayBuffer);
            const pageCount = srcDoc.getPageCount();
            const resultFiles: File[] = [];
            
            // Оценка: сколько страниц в среднем в 14МБ
            const sizePerPage = file.size / pageCount;
            let pagesPerChunk = Math.floor(MAX_PDF_SIZE / sizePerPage);
            if (pagesPerChunk < 1) pagesPerChunk = 1;

            let startPage = 0;
            while (startPage < pageCount) {
                const endPage = Math.min(startPage + pagesPerChunk, pageCount);
                
                const newDoc = await PDFDocument.create();
                const pages = await newDoc.copyPages(srcDoc, Array.from({length: endPage - startPage}, (_, i) => startPage + i));
                pages.forEach(p => newDoc.addPage(p));
                
                const pdfBytes = await newDoc.save();
                
                // Если кусок всё еще больше порога и в нем больше 1 страницы, пробуем меньше страниц
                if (pdfBytes.length > MAX_PDF_SIZE && (endPage - startPage) > 1) {
                    pagesPerChunk = Math.max(1, Math.floor((endPage - startPage) * 0.8));
                    continue; 
                }

                const chunkName = file.name.replace(/\.[^/.]+$/, "") + `_part${resultFiles.length + 1}.pdf`;
                resultFiles.push(new File([pdfBytes as any], chunkName, { type: 'application/pdf' }));
                
                startPage = endPage;
                // Сбрасываем оценку для следующего куска (можно оптимизировать, но так надежнее)
            }
            
            return resultFiles;
        } catch (e) {
            console.error("PDF splitting failed:", e);
            return [file]; // Если не вышло — возвращаем оригинал
        }
    };

    const addFiles = async (files: FileList | File[]) => {
        const API_BASE = import.meta.env.VITE_YT_API_BASE_URL || 'http://localhost:8000';

        // Проверяем размер текущей сессии
        let currentSessionSize = sessionStore.currentSession?.sizeBytes || 0;

        // Предварительно обрабатываем список файлов (нарезка PDF)
        const processedFiles: File[] = [];
        for (const file of Array.from(files)) {
            const name = file.name.toLowerCase();
            if ((file.type === 'application/pdf' || name.endsWith('.pdf')) && file.size > 15 * 1024 * 1024) {
                const chunks = await splitPdf(file);
                processedFiles.push(...chunks);
            } else {
                processedFiles.push(file);
            }
        }

        for (const file of processedFiles) {
            const name = file.name.toLowerCase();
            const isImage = file.type.startsWith('image/');
            const isPdf = file.type === 'application/pdf' || name.endsWith('.pdf');
            
            // Если включен режим Sandbox (rawDocumentMode), мы отправляем docx и xlsx без парсинга (как бинарные)
            const isStrictExcel = /\.(xlsx|xlsm|xlsb|xls|ods)$/.test(name);
            const isDocx = name.endsWith('.docx');
            
            const isExcel = !config.rawDocumentMode && (isStrictExcel || name.endsWith('.csv'));
            const isEpub = name.endsWith('.epub');
            
            // Если это документ, но rawDocumentMode = true, считаем его бинарным (чтобы загрузить в облако как link)
            const isForcedBinary = config.rawDocumentMode && (isStrictExcel || isDocx);
            
            const isBinary = isForcedBinary || file.type.startsWith('video/') || 
                             file.type.startsWith('audio/') || 
                             /\.(mp4|avi|mov|mp3|wav|ogg|zip|rar|7z|tar|gz|exe|dll|bin|iso|dmg|apk|msi|deb|rpm|7z)$/.test(name) ||
                             (file.size > 2 * 1024 * 1024 && !isImage && !isPdf && !isExcel && !isEpub); // Любой большой файл не-текст

            currentSessionSize += file.size;
            
            // Автоматически переключаемся на GCS для ВСЕХ не-текстовых файлов (если включено в настройках)
            // Игнорируем лимиты по размеру (ранее был порог 4.4МБ)
            const shouldUseGcs = config.useGcsBucket && (isImage || isPdf || isBinary);

            try {
                const maxSize = (isPdf || isImage) ? 50 * 1024 * 1024 : 100 * 1024 * 1024;
                if (file.size > maxSize) {
                    throw new Error(`File size limit exceeded. Max size for this file is ${maxSize / (1024 * 1024)}MB.`);
                }

                const placeholderId = crypto.randomUUID();
                let placeholderType: any = 'text-file';
                if (isImage) placeholderType = 'image';
                else if (isPdf) placeholderType = 'pdf';
                else if (isBinary) placeholderType = 'link';
                
                const placeholder: Attachment = {
                    id: placeholderId,
                    name: file.name,
                    content: '',
                    type: placeholderType,
                    uploadStatus: 'uploading',
                    sizeBytes: file.size
                };
                
                attachments.value.push(placeholder);
                
                // Захватываем прокси элемента, чтобы мы могли его обновить, даже если массив будет очищен при отправке сообщения
                const reactiveItem = attachments.value[attachments.value.length - 1];

                // Асинхронно обрабатываем и загружаем файл, не блокируя UI
                const uploadPromise = (async () => {
                    try {
                        let attachment: Attachment;

                        if (isImage) {
                            attachment = await processImageFile(file);
                        } else if (isPdf) {
                            attachment = await processPdfFile(file);
                        } else if (isExcel) {
                            attachment = await processXlsxFile(file);
                        } else if (isDocx && !isForcedBinary) {
                            attachment = await processDocxFile(file);
                        } else if (isEpub) {
                            attachment = await processEpubFile(file);
                        } else if (isBinary) {
                            attachment = await processBinaryFile(file, shouldUseGcs);
                        } else {
                            attachment = await processTextFile(file);
                        }

                        // Обновляем захваченный элемент напрямую
                        Object.assign(reactiveItem, attachment, { 
                            id: placeholderId, 
                            uploadStatus: 'uploading',
                            sizeBytes: file.size
                        });

                        const isWordDoc = file.name?.toLowerCase().endsWith('.docx') || file.name?.toLowerCase().endsWith('.doc');

                        // ВАЖНО: Прямая загрузка в Google Cloud Storage для Gemini
                        if (shouldUseGcs && (['image', 'pdf', 'link', 'sandbox-link'].includes(attachment.type) || isWordDoc)) {
                            try {
                                let fileToUpload = file;
                                let contentType = file.type || 'application/octet-stream';

                                // Устанавливаем правильный MIME-тип для Office файлов, если он пустой
                                if (!contentType) {
                                    if (file.name.toLowerCase().endsWith('.docx')) {
                                        contentType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
                                    } else if (file.name.toLowerCase().endsWith('.doc')) {
                                        contentType = 'application/msword';
                                    }
                                }

                                let fileSize = file.size;
                                
                                if (attachment.type === 'image' && attachment.content) {
                                    // Загружаем в бакет ОПТИМИЗИРОВАННУЮ версию для модели (1080p)
                                    const optBlob = base64ToBlob(attachment.content, attachment.mimeType || 'image/jpeg');
                                    fileToUpload = new File([optBlob], attachment.name, { type: attachment.mimeType || 'image/jpeg' });
                                    contentType = fileToUpload.type;
                                    fileSize = fileToUpload.size;
                                }

                                const uniqueFilename = `${Date.now()}_${attachment.name || file.name}`;
                                
                                const gcsData = await generateUploadUrl(
                                    auth.apiKey,
                                    API_BASE,
                                    uniqueFilename,
                                    fileSize,
                                    contentType
                                );

                                await uploadFileToGCS(fileToUpload, gcsData.upload_url);
                                
                                reactiveItem.gcsUri = gcsData.external_url;
                                console.log(`File uploaded to GCS: ${gcsData.external_url}`);
                            } catch (gcsErr: any) {
                                console.warn(`GCS Upload failed for ${file.name}:`, gcsErr);
                                if (gcsErr.message && gcsErr.message.includes('2 ГБ')) {
                                    alert(gcsErr.message);
                                }
                            }
                        }

                        reactiveItem.uploadStatus = 'ready';
                        
                        // Подсчитываем точные токены для нового файла через API в фоне (один раз на загрузку)
                        if (auth.apiKey && config.selectedModelId) {
                            let finalApiKey = auth.apiKey;
                            let finalBaseUrl = auth.baseUrl;
                            let finalModelId = config.selectedModelId;
                            let providerType = 'gemini';
                            const customHeaders: Record<string, string> = {};

                            if (config.selectedModelId && config.selectedModelId.includes('::')) {
                                const [providerId, rawModelName] = config.selectedModelId.split('::');
                                const provider = config.customProviders.find(p => p.id === providerId);
                                if (provider) {
                                    finalApiKey = provider.apiKey;
                                    finalBaseUrl = provider.baseUrl;
                                    finalModelId = rawModelName;
                                    providerType = provider.type;
                                    
                                    if (provider.customHeaders) {
                                        try {
                                            const parsed = JSON.parse(provider.customHeaders);
                                            Object.assign(customHeaders, parsed);
                                        } catch (e) {
                                            console.error("Failed to parse provider custom headers:", e);
                                        }
                                    }
                                }
                            }

                            // Для маленьких текстовых файлов доверяем локальной быстрой эвристике без запросов к сети
                            if (attachment.type === 'text-file') {
                                let charsPerToken = 4.0;
                                const isTableOrCode = attachment.name && /\.(xlsx|xlsm|csv|json|md|html|xml|yaml|yml|js|ts|py|go|rs|java|cpp|c|h|css|scss)$/i.test(attachment.name);
                                
                                if (isTableOrCode) {
                                    charsPerToken = /[а-яА-Я]/.test((attachment.content || '').slice(0, 1000)) ? 2.95 : 3.2;
                                } else if (/[а-яА-Я]/.test((attachment.content || '').slice(0, 1000))) {
                                    charsPerToken = 4.85;
                                }
                                
                                const estimatedTokens = Math.ceil((attachment.content?.length || 0) / charsPerToken);
                                
                                if (estimatedTokens < 5000) {
                                    reactiveItem.tokenCount = estimatedTokens;
                                    return;
                                }
                            }

                            // Для OpenAI-совместимых моделей используем исключительно локальный подсчет без запросов к API
                            if (providerType === 'openai') {
                                if (attachment.type === 'text-file') {
                                    reactiveItem.tokenCount = Math.ceil((attachment.content?.length || 0) / 4.0);
                                } else {
                                    reactiveItem.tokenCount = 0; // Для картинок, видео, аудио на OpenAI используем 0 по дефолту
                                }
                                // Принудительно вызываем обновление токенов инпута, чтобы обновился счетчик на экране
                                import('../../stores/chat').then(m => {
                                    const chat = m.useChatStore();
                                    chat.updatePromptTokens(chat.promptText || '', attachments.value);
                                });
                                return;
                            }

                            // Для картинок, PDF, видео, аудио и больших текстов делаем один точный запрос к API в фоне
                            countTokens(finalApiKey, finalBaseUrl, finalModelId, [], undefined, [reactiveItem], undefined, Object.keys(customHeaders).length > 0 ? customHeaders : undefined)
                                .then(tokens => {
                                    if (tokens > 0) {
                                        reactiveItem.tokenCount = tokens;
                                        // Принудительно вызываем обновление токенов инпута, чтобы обновился счетчик на экране
                                        import('../../stores/chat').then(m => {
                                            const chat = m.useChatStore();
                                            chat.updatePromptTokens(chat.promptText || '', attachments.value);
                                        });
                                    }
                                })
                                .catch(e => {
                                    console.warn(`API prompt token count failed for ${attachment.name}, using fallback:`, e);
                                    if (attachment.type === 'text-file') {
                                        reactiveItem.tokenCount = Math.ceil((attachment.content?.length || 0) / 4.0);
                                    } else {
                                        reactiveItem.tokenCount = 0;
                                    }
                                });
                        }
                    } catch (err: any) {
                        console.error('Error processing file async:', err);
                        reactiveItem.uploadStatus = 'error';
                        alert(err.message || `Error loading file: ${file.name}`);
                        throw err;
                    }
                })();
                
                reactiveItem.uploadPromise = uploadPromise;
            } catch (err: any) {
                console.error('Error initiating file upload:', err);
                alert(err.message || `Error loading file: ${file.name}`);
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