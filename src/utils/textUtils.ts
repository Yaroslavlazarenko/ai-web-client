export function stripMarkdown(text: string): string {
    if (!text) return '';

    const placeholders: string[] = [];

    // 1. ЗАЩИТА ФОРМУЛ (PROTECTION STEP)
    // Мы ищем:
    // - Блочные формулы $$ ... $$ (включая многострочные [\s\S])
    // - Строчные формулы $ ... $ (без переноса строки внутри, чтобы не захватить лишнее)
    const protectedText = text.replace(/(\$\$[\s\S]*?\$\$)|(\$[^$\n]+\$)/g, (match) => {
        const id = placeholders.length;
        placeholders.push(match); // Сохраняем оригинал формулы (например "$E=mc^2$")
        return `__MATH_SECRET_${id}__`; // Вставляем временную метку
    });

    // 2. ОЧИСТКА MARKDOWN (STRIPPING STEP)
    // Теперь мы работаем с текстом, где нет опасных символов внутри формул
    let clean = protectedText
        // Удаляем заголовки (# H1, ## H2...)
        .replace(/^#+\s+/gm, '')
        // Удаляем жирный текст (**txt** или __txt__) -> txt
        .replace(/(\*\*|__)(.*?)\1/g, '$2')
        // Удаляем курсив (*txt* или _txt_) -> txt
        // Важно: мы уже спрятали формулы, так что x_i не пострадает
        .replace(/(\*|_)(.*?)\1/g, '$2')
        // Удаляем зачеркнутый текст (~~txt~~) -> txt
        .replace(/~~(.*?)~~/g, '$1')
        // Удаляем ссылки [txt](url) -> txt
        .replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1')
        // Удаляем картинки ![alt](url) -> alt
        .replace(/!\[([^\]]*)\]\([^\)]+\)/g, '$1')
        // Удаляем блоки кода ``` ... ``` -> содержимое
        .replace(/```[\s\S]*?\n([\s\S]*?)\n```/g, '$1')
        // Удаляем инлайн код `txt` -> txt
        .replace(/`([^`]+)`/g, '$1')
        // Удаляем цитирование (> txt)
        .replace(/^>\s+/gm, '')
        // Удаляем маркеры списков (-, *, 1.)
        .replace(/^[\s\t]*[-*+]\s+/gm, '')
        .replace(/^[\s\t]*\d+\.\s+/gm, '')
        // Удаляем горизонтальные линии (---, ***)
        .replace(/^[\s\t]*([*-])\1{2,}\s*$/gm, '');

    // 3. ВОССТАНОВЛЕНИЕ ФОРМУЛ (RESTORATION STEP)
    return clean.replace(/__MATH_SECRET_(\d+)__/g, (_, id) => {
        return placeholders[Number(id)] || '';
    }).trim();
}