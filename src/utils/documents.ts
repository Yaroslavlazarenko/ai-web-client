// src/utils/documents.ts
//
// Text and page counts from attached documents. All of this is slow for a large file (a
// spreadsheet of 20,000 rows takes most of a second), so it runs in a worker
// (workers/documents.worker.ts); on the main thread only where workers fail.
import { decodeText } from './textUtils';
import { readZip, unpackFile } from './zip';

export type DocumentTask =
    | { action: 'spreadsheet'; file: File }
    | { action: 'docx'; file: File }
    | { action: 'epub'; file: File }
    | { action: 'pdfPages'; file: File }
    | { action: 'splitPdf'; file: File; maxSize: number };

export interface DocumentResult {
    text?: string;
    pageCount?: number;
    parts?: Uint8Array<ArrayBuffer>[];
}

/** Every sheet as CSV (ideal for an LLM). */
async function spreadsheetText(file: File): Promise<string> {
    const arrayBuffer = await file.arrayBuffer();
    const { read, utils } = await import('xlsx');
    // Without `raw`, dates and numbers in a CSV file are rewritten (007 becomes 7)
    const workbook = file.name.toLowerCase().endsWith('.csv')
        ? read(decodeText(arrayBuffer), { type: 'string', raw: true })
        : read(arrayBuffer);
    let text = '';
    workbook.SheetNames.forEach(sheetName => {
        const csvData = utils.sheet_to_csv(workbook.Sheets[sheetName]);
        if (csvData.trim()) text += `\n\n--- Sheet: ${sheetName} ---\n\n${csvData}`;
    });
    return text.trim();
}

/** Naive parsing: the text inside <w:t> tags, paragraphs (<w:p>) split with newlines.
 *  It's not a perfect parser, but it's good enough for an LLM. */
async function docxText(file: File): Promise<string> {
    const document = (await readZip(file)).find(f => f.name === 'word/document.xml');
    if (!document) throw new Error('Invalid docx format: word/document.xml not found');
    return (await unpackFile(document).text())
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
}

/** In EPUB the text lives in HTML/XHTML files. */
async function epubText(file: File): Promise<string> {
    let text = '';
    for (const page of await readZip(file)) {
        if (!/\.x?html$|\.htm$/.test(page.name)) continue;
        const cleanText = (await unpackFile(page).text())
            .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
            .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
            .replace(/<\/?[^>]+(>|$)/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        if (cleanText) text += cleanText + '\n\n';
    }
    return text.trim();
}

async function pdfPageCount(file: File): Promise<number> {
    const { PDFDocument } = await import('pdf-lib');
    return (await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true })).getPageCount();
}

async function splitPdf(file: File, maxSize: number): Promise<Uint8Array<ArrayBuffer>[]> {
    const { PDFDocument } = await import('pdf-lib');
    const srcDoc = await PDFDocument.load(await file.arrayBuffer());
    const pageCount = srcDoc.getPageCount();
    const parts: Uint8Array<ArrayBuffer>[] = [];

    // Estimate how many pages, on average, fit into one part
    let pagesPerPart = Math.max(1, Math.floor(maxSize / (file.size / pageCount)));
    let startPage = 0;
    while (startPage < pageCount) {
        const endPage = Math.min(startPage + pagesPerPart, pageCount);
        const newDoc = await PDFDocument.create();
        const pages = await newDoc.copyPages(srcDoc, Array.from({ length: endPage - startPage }, (_, i) => startPage + i));
        pages.forEach(p => newDoc.addPage(p));
        const bytes = await newDoc.save() as Uint8Array<ArrayBuffer>;

        // If the part is still over the threshold and has more than 1 page, try fewer pages
        if (bytes.length > maxSize && endPage - startPage > 1) {
            pagesPerPart = Math.max(1, Math.floor((endPage - startPage) * 0.8));
            continue;
        }
        parts.push(bytes);
        startPage = endPage;
    }
    return parts;
}

export async function runDocumentTask(task: DocumentTask): Promise<DocumentResult> {
    switch (task.action) {
        case 'spreadsheet': return { text: await spreadsheetText(task.file) };
        case 'docx': return { text: await docxText(task.file) };
        case 'epub': return { text: await epubText(task.file) };
        case 'pdfPages': return { pageCount: await pdfPageCount(task.file) };
        case 'splitPdf': return { parts: await splitPdf(task.file, task.maxSize) };
    }
}
