// useAttachmentManager — the multi-format attachment pipeline behind the composer.
// Accepts files / pasted text / links and processes them by type: images are resized to
// max 1920×1080 JPEG with EXIF stripped (compressed + original kept); PDFs over ~15MB are
// split into <14.5MB chunks (model size limit); DOCX/XLSX/EPUB are extracted to text/CSV;
// binaries (audio/video/archives) are kept as base64. Tokens are counted with the fast heuristic
// for small text and a background API call for large/binary files. Exposes a reactive
// `attachments` array (updated in place during async processing to avoid desync), add/remove/
// clear helpers, and a `registerContext` injection used by child preview components.
import { ref, provide, nextTick, type Ref } from 'vue';
import type { Attachment } from '../../types/chat';
import { useAttachmentActions } from './useAttachmentActions';
import { useAuthStore } from '../../stores/auth';
import { useConfigStore } from '../../stores/config';
import { useSessionStore } from '../../stores/sessions';
import { useMcpStore } from '../../stores/mcp';
import { countTokens } from '../../api/gemini';
import { resolveProviderForModel } from '../../utils/modelUtils';
import { safeBtoa } from '../../utils/textUtils';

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

    // CONTEXT REGISTRATION: call this inside the input component's setup()
    const registerContext = (textRef?: Ref<string>, textareaRef?: Ref<HTMLTextAreaElement | null>) => {
        const expandAttachment = async (id: string) => {
            if (!textRef) return;
            const idx = attachments.value.findIndex(a => a.id === id);
            if (idx !== -1) {
                textRef.value += (textRef.value ? '\n\n' : '') + attachments.value[idx].content;
                removeAttachment(id);
                await nextTick();
                if (textareaRef?.value) {
                    textareaRef.value.dispatchEvent(new Event('input')); // trigger a resize
                    textareaRef.value.focus();
                }
            }
        };

        provide('attachmentContext', {
            remove: removeAttachment,
            expand: textRef ? expandAttachment : undefined,
            view: (file: Attachment) => handleView(file, attachments.value),
            edit: (file: Attachment) => handleEdit(file, (newContent) => updateAttachmentContent(file.id, newContent))
        });
    };

    const detectFileMimeType = (file: File): string => {
        if (file.type) return file.type;
        const name = file.name.toLowerCase();
        if (name.endsWith('.pdf')) return 'application/pdf';
        if (name.endsWith('.mp3')) return 'audio/mp3';
        if (name.endsWith('.wav')) return 'audio/wav';
        if (name.endsWith('.ogg')) return 'audio/ogg';
        if (name.endsWith('.m4a')) return 'audio/m4a';
        if (name.endsWith('.aac')) return 'audio/aac';
        if (name.endsWith('.flac')) return 'audio/flac';
        if (name.endsWith('.mp4')) return 'video/mp4';
        if (name.endsWith('.webm')) return 'video/webm';
        if (name.endsWith('.mov')) return 'video/quicktime';
        if (name.endsWith('.avi')) return 'video/x-msvideo';
        if (name.endsWith('.mkv')) return 'video/x-matroska';
        if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
        if (name.endsWith('.png')) return 'image/png';
        if (name.endsWith('.webp')) return 'image/webp';
        if (name.endsWith('.gif')) return 'image/gif';
        if (name.endsWith('.bmp')) return 'image/bmp';
        if (name.endsWith('.svg')) return 'image/svg+xml';
        if (name.endsWith('.heic')) return 'image/heic';
        if (name.endsWith('.heif')) return 'image/heif';
        if (name.endsWith('.docx')) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
        if (name.endsWith('.doc')) return 'application/msword';
        if (name.endsWith('.ppt')) return 'application/vnd.ms-powerpoint';
        if (name.endsWith('.pptx')) return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
        if (name.endsWith('.xlsx')) return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        if (name.endsWith('.xls')) return 'application/vnd.ms-excel';
        if (name.endsWith('.csv')) return 'text/csv';
        if (name.endsWith('.zip')) return 'application/zip';
        if (name.endsWith('.rar')) return 'application/x-rar-compressed';
        if (name.endsWith('.7z')) return 'application/x-7z-compressed';
        if (name.endsWith('.tar')) return 'application/x-tar';
        if (name.endsWith('.gz') || name.endsWith('.tgz')) return 'application/gzip';
        return 'application/octet-stream';
    };

    const processImageFile = (file: File): Promise<Attachment> => {
        return new Promise((resolve, reject) => {
            let settled = false;
            let fallbackStarted = false;
            let objectUrl = '';

            const cleanup = () => {
                if (timer) clearTimeout(timer);
                if (objectUrl) {
                    try { URL.revokeObjectURL(objectUrl); } catch {}
                    objectUrl = '';
                }
            };

            const resolveOnce = (att: Attachment) => {
                if (settled) return;
                settled = true;
                cleanup();
                resolve(att);
            };

            const rejectOnce = (err: Error) => {
                if (settled) return;
                settled = true;
                cleanup();
                reject(err);
            };

            const buildImageName = (ext = '.jpg') => {
                const newName = file.name;
                if (newName.includes('image') || newName.includes('pasted')) {
                    return `pasted_img_${Date.now()}${ext}`;
                }
                return newName.replace(/\.[^/.]+$/, '') + ext;
            };

            const fallbackDirectRead = () => {
                if (settled || fallbackStarted) return;
                fallbackStarted = true;
                if (objectUrl) {
                    try { URL.revokeObjectURL(objectUrl); } catch {}
                    objectUrl = '';
                }

                const reader = new FileReader();
                reader.onload = () => {
                    try {
                        const res = (reader.result as string) || '';
                        const b64 = res.includes(',') ? res.split(',')[1] : res;
                        if (!b64) {
                            rejectOnce(new Error(`Failed to read image: ${file.name}`));
                            return;
                        }
                        const detectedMime = detectFileMimeType(file);
                        const mimeType = detectedMime.startsWith('image/') ? detectedMime : 'image/jpeg';
                        resolveOnce({
                            id: crypto.randomUUID(),
                            name: file.name || buildImageName(),
                            content: b64,
                            originalContent: b64,
                            type: 'image',
                            mimeType
                        });
                    } catch (e: any) {
                        rejectOnce(new Error(`Failed to read image: ${e?.message || file.name}`));
                    }
                };
                reader.onerror = () => rejectOnce(new Error(`Failed to read image: ${file.name}`));
                try {
                    reader.readAsDataURL(file);
                } catch (e: any) {
                    rejectOnce(new Error(`Failed to read image: ${e?.message || file.name}`));
                }
            };

            const timer = setTimeout(() => {
                if (!settled) {
                    console.warn(`[processImageFile] Timed out decoding ${file.name}, falling back to direct FileReader`);
                    fallbackDirectRead();
                }
            }, 15000);

            try {
                objectUrl = URL.createObjectURL(file);
            } catch {
                fallbackDirectRead();
                return;
            }

            const img = new Image();

            img.onload = () => {
                if (settled || fallbackStarted) return;
                try {
                    let { width, height } = img;
                    const MAX_WIDTH = 1920;
                    const MAX_HEIGHT = 1080;

                    // Check whether the image needs to be resized
                    if (width > MAX_WIDTH || height > MAX_HEIGHT) {
                        const widthRatio = MAX_WIDTH / width;
                        const heightRatio = MAX_HEIGHT / height;
                        // Use the smaller ratio so the image fits within 1920x1080
                        const ratio = Math.min(widthRatio, heightRatio);

                        width = Math.max(1, Math.round(width * ratio));
                        height = Math.max(1, Math.round(height * ratio));
                    }

                    const canvas = document.createElement('canvas');
                    canvas.width = width;
                    canvas.height = height;

                    const ctx = canvas.getContext('2d');
                    if (!ctx) {
                        fallbackDirectRead();
                        return;
                    }

                    // Fill the background white (important for transparent PNGs when converting to JPEG)
                    ctx.fillStyle = '#FFFFFF';
                    ctx.fillRect(0, 0, width, height);

                    // Draw the image onto the canvas (THIS AUTOMATICALLY STRIPS ALL METADATA / EXIF)
                    ctx.drawImage(img, 0, 0, width, height);

                    // Export to JPEG at 85% quality (a good balance of size and quality)
                    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
                    const base64String = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
                    if (!base64String) {
                        fallbackDirectRead();
                        return;
                    }

                    const newName = buildImageName('.jpg');

                    if (objectUrl) {
                        try { URL.revokeObjectURL(objectUrl); } catch {}
                        objectUrl = '';
                    }

                    // Skip duplicate full-size Base64 read on very large files (>10MB) to prevent mobile RAM spikes
                    if (file.size > 10 * 1024 * 1024) {
                        resolveOnce({
                            id: crypto.randomUUID(),
                            name: newName,
                            content: base64String,
                            originalContent: base64String,
                            type: 'image',
                            mimeType: 'image/jpeg'
                        });
                        return;
                    }

                    // Keep the original full-size Base64 for local download/viewing when readable
                    const reader = new FileReader();
                    reader.onload = () => {
                        try {
                            const res = (reader.result as string) || '';
                            const originalBase64 = res.includes(',') ? res.split(',')[1] : res;
                            resolveOnce({
                                id: crypto.randomUUID(),
                                name: newName,
                                content: base64String, // Compressed version
                                originalContent: originalBase64 || base64String, // Original version for display
                                type: 'image',
                                mimeType: 'image/jpeg'
                            });
                        } catch {
                            resolveOnce({
                                id: crypto.randomUUID(),
                                name: newName,
                                content: base64String,
                                originalContent: base64String,
                                type: 'image',
                                mimeType: 'image/jpeg'
                            });
                        }
                    };
                    reader.onerror = () => {
                        resolveOnce({
                            id: crypto.randomUUID(),
                            name: newName,
                            content: base64String,
                            originalContent: base64String,
                            type: 'image',
                            mimeType: 'image/jpeg'
                        });
                    };
                    reader.readAsDataURL(file);
                } catch (err) {
                    console.warn('[processImageFile] Canvas processing failed, falling back to direct FileReader:', err);
                    fallbackDirectRead();
                }
            };

            img.onerror = () => {
                console.warn(`[processImageFile] Image decode failed for ${file.name}, falling back to direct FileReader`);
                fallbackDirectRead();
            };

            img.src = objectUrl;
        });
    };

    const getPdfPageCount = async (file: File): Promise<number> => {
        // OOM protection: don't parse PDFs larger than 10MB just to count pages.
        // A 20MB PDF can take up to 500-800MB of JS heap due to its AST objects.
        if (file.size > 10 * 1024 * 1024) return 1;
        try {
            const arrayBuffer = await file.arrayBuffer();
            const { PDFDocument } = await import('pdf-lib');
            const pdfDoc = await PDFDocument.load(arrayBuffer, { ignoreEncryption: true });
            return pdfDoc.getPageCount();
        } catch (e) {
            console.warn('Failed to parse PDF page count, defaulting to 1', e);
            return 1;
        }
    };

    const processPdfFile = async (file: File): Promise<Attachment> => {
        // We load pdfDoc in a separate function so that, once it returns,
        // the garbage collector can reclaim the heavy AST and ArrayBuffer
        // BEFORE we start encoding the whole file to Base64.
        const pageCount = await getPdfPageCount(file);

        // Give the browser a pause to run GC, to avoid a RAM spike on mobile devices.
        await new Promise(resolve => setTimeout(resolve, 50));

        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (event) => {
                try {
                    const res = (event.target?.result as string) || '';
                    const base64String = res.includes(',') ? res.split(',')[1] : res;
                    resolve({
                        id: crypto.randomUUID(),
                        name: file.name,
                        content: base64String,
                        type: 'pdf',
                        mimeType: 'application/pdf',
                        pageCount
                    });
                } catch (err) {
                    reject(err);
                }
            };
            reader.onerror = () => reject(new Error(`Failed to read PDF file: ${file.name}`));
            reader.readAsDataURL(file);
        });
    };

    const getMediaDuration = (file: File): Promise<number> => {
        return new Promise((resolve) => {
            if (!file.type.startsWith('video/') && !file.type.startsWith('audio/')) {
                return resolve(0);
            }
            const timer = setTimeout(() => {
                try { URL.revokeObjectURL(url); } catch {}
                resolve(0);
            }, 3000);
            const el = document.createElement(file.type.startsWith('video/') ? 'video' : 'audio');
            const url = URL.createObjectURL(file);
            el.onloadedmetadata = () => {
                clearTimeout(timer);
                resolve(Math.ceil(el.duration) || 0);
                URL.revokeObjectURL(url);
            };
            el.onerror = () => {
                clearTimeout(timer);
                resolve(0);
                URL.revokeObjectURL(url);
            };
            el.src = url;
        });
    };

    // For large binary files (video, audio, archives)
    const processBinaryFile = async (file: File): Promise<Attachment> => {
        // Always read into base64 for local storage and recoverability
        const content: string = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const res = (e.target?.result as string) || '';
                resolve(res.includes(',') ? res.split(',')[1] : res);
            };
            reader.onerror = () => reject(new Error(`Failed to read binary file: ${file.name}`));
            reader.readAsDataURL(file);
        });

        const durationSeconds = await getMediaDuration(file);
        const mimeType = detectFileMimeType(file);

        return {
            id: crypto.randomUUID(),
            name: file.name,
            content: content,
            type: 'sandbox-link',
            mimeType,
            durationSeconds
        };
    };

    // Plain text and CSV (CSV is also text)
    const processTextFile = async (file: File): Promise<Attachment> => {
        const content = await file.text();
        return {
            id: crypto.randomUUID(),
            name: file.name,
            content: content,
            type: 'text-file'
        };
    };

    // --- EXCEL PARSER (.xlsx) ---
    const processXlsxFile = async (file: File): Promise<Attachment> => {
        try {
            const arrayBuffer = await file.arrayBuffer();
            const { read, utils } = await import('xlsx');
            const workbook = read(arrayBuffer);
            let extractedText = '';

            // Iterate over every sheet and convert it to CSV (ideal for an LLM)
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

    // --- DOCX PARSER (.docx) ---
    const processDocxFile = async (file: File): Promise<Attachment> => {
        try {
            const { default: JSZip } = await import('jszip');
            const zip = new JSZip();
            const loadedZip = await zip.loadAsync(file);
            let extractedText = '';

            const documentXml = loadedZip.files['word/document.xml'];
            if (documentXml) {
                const xmlContent = await documentXml.async('string');
                // Naive parsing: extract the text inside <w:t> tags, splitting paragraphs (<w:p>) with newlines.
                // It's not a perfect parser, but it's good enough for an LLM.
                extractedText = xmlContent
                    .replace(/<w:p[^>]*>/g, '\n\n') // Paragraphs
                    .replace(/<w:tab\/>/g, '\t')    // Tabs
                    .replace(/<w:t[^>]*>/g, '')     // Opening text tags
                    .replace(/<[^>]+>/g, '')        // Strip all remaining tags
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
                type: 'text-file' // Provide it as text
            };
        } catch (e) {
            console.error("DOCX parse error:", e);
            throw new Error(`Failed to parse DOCX file ${file.name}`);
        }
    };

    // --- E-BOOK PARSER (.epub) ---
    const processEpubFile = async (file: File): Promise<Attachment> => {
        try {
            const { default: JSZip } = await import('jszip');
            const zip = new JSZip();
            const loadedZip = await zip.loadAsync(file);
            let extractedText = '';

            // In EPUB the text lives in HTML/XHTML files
            for (const [path, fileData] of Object.entries(loadedZip.files)) {
                if (!fileData.dir && (path.endsWith('.html') || path.endsWith('.xhtml') || path.endsWith('.htm'))) {
                    const htmlContent = await fileData.async('string');
                    // Strip out styles, scripts and HTML tags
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
        const MAX_PDF_SIZE = 14.5 * 1024 * 1024; // 14.5 MB, with some headroom
        if (file.size <= 15 * 1024 * 1024) return [file];

        console.log(`Splitting large PDF (${(file.size / 1024 / 1024).toFixed(2)} MB)...`);
        
        try {
            const arrayBuffer = await file.arrayBuffer();
            const { PDFDocument } = await import('pdf-lib');
            const srcDoc = await PDFDocument.load(arrayBuffer);
            const pageCount = srcDoc.getPageCount();
            const resultFiles: File[] = [];
            
            // Estimate how many pages, on average, fit into ~14MB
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
                
                // If the chunk is still over the threshold and has more than 1 page, try fewer pages
                if (pdfBytes.length > MAX_PDF_SIZE && (endPage - startPage) > 1) {
                    pagesPerChunk = Math.max(1, Math.floor((endPage - startPage) * 0.8));
                    continue; 
                }

                const chunkName = file.name.replace(/\.[^/.]+$/, "") + `_part${resultFiles.length + 1}.pdf`;
                resultFiles.push(new File([pdfBytes as any], chunkName, { type: 'application/pdf' }));
                
                startPage = endPage;
                // Keep the current estimate for the next chunk (could be optimized, but this is more reliable)
            }
            
            return resultFiles;
        } catch (e) {
            console.error("PDF splitting failed:", e);
            return [file]; // If splitting failed, return the original file
        }
    };

    const checkIsBinaryBuffer = async (file: File): Promise<boolean> => {
        try {
            const slice = file.slice(0, 4096);
            const buffer = await slice.arrayBuffer();
            const bytes = new Uint8Array(buffer);
            for (let i = 0; i < bytes.length; i++) {
                if (bytes[i] === 0) return true;
            }
            return false;
        } catch {
            return false;
        }
    };

    const addFiles = async (files: FileList | File[]) => {
        // Track the current session's total size
        let currentSessionSize = sessionStore.currentSession?.sizeBytes || 0;

        // Pre-process the file list (split large PDFs into <14.5MB chunks)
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
            const isImage = file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|heic|heif|svg)$/i.test(name);
            const isPdf = file.type === 'application/pdf' || name.endsWith('.pdf');

            const isStrictExcel = /\.(xlsx|xlsm|xlsb|xls|ods)$/.test(name);
            const isDocx = name.endsWith('.docx');
            const isDoc = /\.(doc|dot)$/.test(name);

            const isExcel = isStrictExcel || name.endsWith('.csv');
            const isEpub = name.endsWith('.epub');

            const isAudio = file.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|aac|flac|wma|opus)$/i.test(name);
            const isVideo = file.type.startsWith('video/') || /\.(mp4|avi|mov|mkv|webm|wmv|flv|3gp)$/i.test(name);
            const isArchive = file.type === 'application/zip' || file.type === 'application/x-rar-compressed' ||
                              /\.(zip|rar|7z|tar|gz|bz2|xz|tgz|7zip|iso|dmg)$/i.test(name);

            let isBinary = isVideo || isAudio || isArchive || isDoc ||
                             /\.(mp4|avi|mov|mkv|webm|wmv|flv|3gp|mp3|wav|ogg|m4a|aac|flac|wma|opus|zip|rar|7z|tar|gz|bz2|xz|tgz|7zip|iso|dmg|apk|exe|dll|bin|msi|deb|rpm|wasm|dat|sqlite|db|so|dylib|doc|dot|ppt|pps|pot)$/i.test(name) ||
                             (file.size > 2 * 1024 * 1024 && !isImage && !isPdf && !isExcel && !isEpub); // Any large non-text file

            if (!isBinary && !isImage && !isPdf && !isExcel && !isDocx && !isEpub) {
                if (await checkIsBinaryBuffer(file)) {
                    isBinary = true;
                }
            }

            currentSessionSize += file.size;

            try {
                const maxDirectSize = 20 * 1024 * 1024; // 20 MB direct API payload limit
                if (file.size > maxDirectSize && !isExcel && !isEpub && !isDocx) {
                    throw new Error(`File size (${(file.size / (1024 * 1024)).toFixed(1)}MB) exceeds direct transfer limit (20MB).`);
                }

                const placeholderId = crypto.randomUUID();
                let placeholderType: any = 'text-file';
                if (isImage) placeholderType = 'image';
                else if (isPdf) placeholderType = 'pdf';
                else if (isBinary) placeholderType = 'sandbox-link';

                const placeholder: Attachment = {
                    id: placeholderId,
                    name: file.name,
                    content: '',
                    type: placeholderType,
                    uploadStatus: 'uploading',
                    sizeBytes: file.size
                };

                attachments.value.push(placeholder);

                // Capture the reactive proxy of the item so we can update it even if the array is cleared when the message is sent
                const reactiveItem = attachments.value[attachments.value.length - 1];

                // Process the file asynchronously without blocking the UI
                const uploadPromise = (async () => {
                    try {
                        let attachment: Attachment;

                        if (isImage) {
                            attachment = await processImageFile(file);
                        } else if (isPdf) {
                            attachment = await processPdfFile(file);
                        } else if (isExcel) {
                            attachment = await processXlsxFile(file);
                        } else if (isDocx) {
                            attachment = await processDocxFile(file);
                        } else if (isEpub) {
                            attachment = await processEpubFile(file);
                        } else if (isBinary) {
                            attachment = await processBinaryFile(file);
                        } else {
                            attachment = await processTextFile(file);
                        }

                        // Update the captured item directly
                        Object.assign(reactiveItem, attachment, {
                            id: placeholderId,
                            uploadStatus: 'ready',
                            sizeBytes: file.size
                        });
                        
                        // Count the exact tokens for the new file via the API in the background (once per upload)
                        const sessionStore = useSessionStore();
                        const targetModelId = sessionStore.currentSession?.model || config.selectedModelId;
                        const resolved = resolveProviderForModel(targetModelId, config.customProviders, auth.apiKey, auth.baseUrl);

                        if (resolved) {
                            let finalApiKey = (resolved.apiKey || auth.apiKey || '').trim();
                            let finalBaseUrl = (resolved.baseUrl || auth.baseUrl || '').trim();
                            let finalModelId = resolved.modelName;
                            let providerType = resolved.providerType;
                            const customHeaders: Record<string, string> = { ...resolved.customHeaders };

                            if (finalApiKey) {
                                customHeaders['x-goog-api-key'] = finalApiKey;
                                customHeaders['x-api-key'] = finalApiKey;
                                customHeaders['Authorization'] = `Bearer ${finalApiKey}`;
                            }

                            // For small text files, trust the fast local heuristic without any network request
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

                            // For OpenAI- and Hermes-compatible models use only the local count, without any API requests
                            if (providerType === 'openai' || providerType === 'hermes') {
                                if (attachment.type === 'text-file') {
                                    reactiveItem.tokenCount = Math.ceil((attachment.content?.length || 0) / 4.0);
                                } else {
                                    reactiveItem.tokenCount = 0; // For images, video and audio default to 0
                                }
                                // Force a prompt-token refresh so the on-screen counter updates
                                import('../../stores/chat').then(m => {
                                    const chat = m.useChatStore();
                                    chat.updatePromptTokens(chat.promptText || '', attachments.value);
                                });
                                return;
                            }

                            const mcp = useMcpStore();
                            if (mcp.isAnyServerEnabled && mcp.mcpHeaderValue && providerType === 'gemini') {
                                customHeaders['x-mcp-servers'] = mcp.mcpHeaderValue;
                                if (mcp.mcpExcludedToolsHeaderValue) {
                                    customHeaders['x-mcp-excluded-tools'] = mcp.mcpExcludedToolsHeaderValue;
                                }

                                const mcpRelayKey = (mcp.customApiKey || mcp.relayApiKey || '').trim();
                                if (mcpRelayKey) {
                                    customHeaders['x-mcp-api-key'] = mcpRelayKey;
                                    customHeaders['x-relay-api-key'] = mcpRelayKey;
                                    customHeaders['x-api-key'] = mcpRelayKey;
                                }

                                const targetBaseUrl = (resolved.baseUrl || (resolved.isCustom ? '' : auth.baseUrl) || 'https://generativelanguage.googleapis.com')
                                    .trim()
                                    .replace(/\/+$/, '');
                                if (targetBaseUrl) {
                                    customHeaders['x-base-url'] = safeBtoa(targetBaseUrl);
                                    customHeaders['x-target-base-url'] = targetBaseUrl;
                                }

                                const targetApiKey = (resolved.apiKey || (resolved.isCustom ? '' : auth.apiKey) || '').trim();
                                if (targetApiKey) {
                                    customHeaders['x-base-api-key'] = targetApiKey;
                                    customHeaders['x-target-api-key'] = targetApiKey;
                                    customHeaders['x-goog-api-key'] = targetApiKey;
                                }

                                const proxyUrl = (mcp.customProxyUrl || mcp.relayUrl || auth.baseUrl || '').trim().replace(/\/+$/, '');
                                if (proxyUrl) {
                                    finalBaseUrl = proxyUrl;
                                }
                            }

                            // For images, PDFs, video, audio and large texts, make a single exact API request in the background
                            countTokens(finalApiKey, finalBaseUrl, finalModelId, [], undefined, [reactiveItem], undefined, Object.keys(customHeaders).length > 0 ? customHeaders : undefined)
                                .then(tokens => {
                                    if (tokens > 0) {
                                        reactiveItem.tokenCount = tokens;
                                        // Force a prompt-token refresh so the on-screen counter updates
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

    /**
     * Create a placeholder text-file attachment with an upload spinner.
     * Returns the attachment id and a resolve/reject pair. Call resolve(text)
     * when the content is ready — the attachment will be filled in-place and
     * `uploadPromise` will settle, unblocking `sendMessage`.
     */
    const addPendingTextFile = (name: string) => {
        let resolveUpload!: () => void;
        let rejectUpload!: (err: any) => void;
        const uploadPromise = new Promise<void>((res, rej) => {
            resolveUpload = res;
            rejectUpload = rej;
        });

        const id = crypto.randomUUID();
        attachments.value.push({
            id,
            name: name.trim() || 'Loading...',
            content: '',
            type: 'text-file',
            uploadStatus: 'uploading',
            uploadPromise
        });

        // Keep a reference to the reactive item so we can mutate it later
        const reactiveItem = attachments.value.find(a => a.id === id)!;

        const resolve = (text: string, finalName?: string) => {
            reactiveItem.content = text;
            if (finalName) reactiveItem.name = finalName.trim();
            reactiveItem.uploadStatus = 'ready';
            delete reactiveItem.uploadPromise;
            resolveUpload();
        };

        const reject = (error?: any) => {
            // Remove the failed attachment from the list
            attachments.value = attachments.value.filter(a => a.id !== id);
            rejectUpload(error);
        };

        return { id, resolve, reject };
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
        addPendingTextFile,
        addLinkAsAttachment,
        removeAttachment,
        updateAttachmentContent,
        clearAttachments,
        registerContext
    };
}