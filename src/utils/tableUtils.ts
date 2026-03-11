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

    // Регулярка ищет заголовок листа и захватывает всё содержимое до следующего листа или конца файла
    const regex = /--- Sheet: (.*?) ---([\s\S]*?)(?=\n*--- Sheet:|$)/g;
    let match;
    let found = false;

    while ((match = regex.exec(content)) !== null) {
        found = true;
        const sheetName = match[1].trim();
        const sheetData = match[2].trim();
        sheets.push({ sheetName, rows: parseCsv(sheetData) });
    }

    // Если формат не содержит "--- Sheet:", значит это простой CSV или обычный текст
    if (!found) {
        sheets.push({ sheetName: 'Data', rows: parseCsv(content.trim()) });
    }

    // Выравниваем длину всех строк по максимальной колонке, чтобы таблица не ломалась визуально
    sheets.forEach(sheet => {
        let maxCols = 0;
        sheet.rows.forEach(row => { if (row.length > maxCols) maxCols = row.length; });
        if (maxCols === 0) maxCols = 1;
        if (sheet.rows.length === 0) sheet.rows.push(['']);
        sheet.rows.forEach(row => { while (row.length < maxCols) row.push(''); });
    });

    return sheets;
}

export function getColumnLetter(index: number): string {
    let letter = '';
    let temp = index;
    while (temp >= 0) {
        letter = String.fromCharCode((temp % 26) + 65) + letter;
        temp = Math.floor(temp / 26) - 1;
    }
    return letter;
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