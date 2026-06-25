// src/utils/tableUtils.ts
//
// Parse and serialize spreadsheet data. Internally a workbook is represented as the
// custom text format "--- Sheet: Name ---" followed by CSV, which is what gets sent
// to the LLM and stored on text-file attachments. These helpers convert between that
// format and the 2-D arrays the table editor/viewer work with.

/** One worksheet: a name plus a rectangular grid of cell strings. */
export interface Sheet {
    sheetName: string;
    rows: string[][];
}

/** Parse raw CSV into a 2-D array, honoring quoted cells and `""` escapes. Empty
 *  rows are dropped. */
export function parseCsv(text: string): string[][] {
    const lines = text.split('\n');
    return lines.map(line => {
        const row: string[] = [];
        let currentCell = '';
        let insideQuotes = false;
        for (let i = 0; i < line.length; i++) {
            const char = line[i];
            if (char === '"' && line[i + 1] === '"') {
                currentCell += '"';
                i++;
            } else if (char === '"') {
                insideQuotes = !insideQuotes;
            } else if (char === ',' && !insideQuotes) {
                row.push(currentCell);
                currentCell = '';
            } else {
                currentCell += char;
            }
        }
        row.push(currentCell);
        return row;
    }).filter(row => row.length > 0 && row.some(cell => cell !== ''));
}

/** Split the "--- Sheet: Name ---" format into {@link Sheet}s (falling back to a
 *  single "Data" sheet for plain CSV), then pad every row to the widest column count
 *  so the table renders as a clean rectangle. */
export function extractSheets(content: string): Sheet[] {
    const sheets: Sheet[] = [];

    // The regex finds a sheet header and captures all its content up to the next sheet or the end of the file
    const regex = /--- Sheet: (.*?) ---([\s\S]*?)(?=\n*--- Sheet:|$)/g;
    let match;
    let found = false;

    while ((match = regex.exec(content)) !== null) {
        found = true;
        const sheetName = match[1].trim();
        const sheetData = match[2].trim();
        sheets.push({ sheetName, rows: parseCsv(sheetData) });
    }

    // If the format doesn't contain "--- Sheet:", it's plain CSV or ordinary text
    if (!found) {
        sheets.push({ sheetName: 'Data', rows: parseCsv(content.trim()) });
    }

    // Pad every row to the widest column count so the table doesn't break visually
    sheets.forEach(sheet => {
        let maxCols = 0;
        sheet.rows.forEach(row => { if (row.length > maxCols) maxCols = row.length; });
        if (maxCols === 0) maxCols = 1;
        if (sheet.rows.length === 0) sheet.rows.push(['']);
        sheet.rows.forEach(row => { while (row.length < maxCols) row.push(''); });
    });

    return sheets;
}

/** Convert a 0-based column index to an Excel-style label (0→A, 25→Z, 26→AA, …). */
export function getColumnLetter(index: number): string {
    let letter = '';
    let temp = index;
    while (temp >= 0) {
        letter = String.fromCharCode((temp % 26) + 65) + letter;
        temp = Math.floor(temp / 26) - 1;
    }
    return letter;
}


/** Serialize sheets back to text for the LLM/storage. Multi-sheet or Excel input is
 *  emitted with "--- Sheet: Name ---" headers; cells are CSV-escaped as needed. */
export function serializeTable(sheets: Sheet[], isExcel: boolean): string {
    let result = '';
    sheets.forEach((sheet, index) => {
        if (isExcel || sheets.length > 1) {
            if (index > 0) result += '\n\n';
            result += `--- Sheet: ${sheet.sheetName} ---\n\n`;
        }
        const csv = sheet.rows.map(row => row.map(cell => {
            const str = String(cell);
            if (str.includes(',') || str.includes('\n') || str.includes('"')) {
                return `"${str.replace(/"/g, '""')}"`;
            }
            return str;
        }).join(',')).join('\n');
        result += csv;
    });
    return result.trim();
}