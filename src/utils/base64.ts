// src/utils/base64.ts
//
// File contents as base64. Firefox hands out FileReader results as strings with two bytes per
// character; storing such a string takes it ten times longer than a normal one, on the main
// thread (300 ms instead of 20 for five photos), and twice the memory from then on.

export async function blobToBase64(blob: Blob): Promise<string> {
    const { toBase64 } = Uint8Array.prototype as { toBase64?: (this: Uint8Array) => string };
    if (toBase64) return toBase64.call(new Uint8Array(await blob.arrayBuffer()));

    const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve((reader.result as string) || '');
        reader.onerror = () => reject(reader.error || new Error('Failed to read file'));
        reader.readAsDataURL(blob);
    });
    return compactString(dataUrl.slice(dataUrl.indexOf(',') + 1));
}

/** The same string with one byte per character where possible (for `toDataURL` results). */
export const compactString = (text: string): string => JSON.parse(JSON.stringify(text));
