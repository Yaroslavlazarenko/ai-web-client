export interface Sheet {
    sheetName: string;
    rows: string[][];
}

// Парсит сырой CSV в двумерный массив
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

// Извлекает листы из нашего кастомного формата "--- Sheet: Name ---"
export function extractSheets(content: string): Sheet[] {
    const sheets: Sheet[] = [];
    const parts = content.split(/--- Sheet: (.*?) ---/).filter(Boolean);

    if (parts.length === 1 && !content.includes('--- Sheet:')) {
        sheets.push({ sheetName: 'Data', rows: parseCsv(parts[0]) });
    } else {
        for (let i = 0; i < parts.length; i += 2) {
            const sheetName = parts[i].trim();
            const sheetData = parts[i + 1] ? parts[i + 1].trim() : '';
            sheets.push({ sheetName, rows: parseCsv(sheetData) });
        }
    }

    // Выравниваем длину всех строк по максимальной колонке
    sheets.forEach(sheet => {
        let maxCols = 0;
        sheet.rows.forEach(row => { if (row.length > maxCols) maxCols = row.length; });
        if (maxCols === 0) maxCols = 1;
        if (sheet.rows.length === 0) sheet.rows.push(['']);
        sheet.rows.forEach(row => { while (row.length < maxCols) row.push(''); });
    });

    return sheets;
}

// Собирает двумерные массивы обратно в строку для LLM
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