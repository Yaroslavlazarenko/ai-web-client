// src/utils/jsonBlob.ts
//
// JSON with photos inside. As one string, 20 MB of base64 is scanned, copied and converted
// to UTF-8 on the main thread, which freezes the page when a chat with photos is sent.
// Here the base64 stays out of the string: the JSON is written with short placeholders, and
// the parts are put together as a Blob.

const LARGE = 32 * 1024;
const NEEDS_NO_ESCAPING = /^[\w+/=:;,.-]*$/; // base64 and data: URLs

/** Placeholders for large strings; see {@link jsonParts} for the simple case. */
export class LargeStrings {
    private readonly held: string[] = [];
    private readonly mark = `@@${crypto.randomUUID()}:`;

    get isEmpty() { return this.held.length === 0; }

    /** A placeholder for a large string; anything else is returned as it is. */
    hold<T>(value: T): T | string {
        return typeof value === 'string' && value.length >= LARGE && NEEDS_NO_ESCAPING.test(value)
            ? `${this.mark}${this.held.push(value) - 1}@@`
            : value;
    }

    /** For `JSON.stringify`. */
    replacer = (_key: string, value: unknown): unknown => this.hold(value);

    /** Whether the JSON text has placeholders from here. */
    isIn(json: string): boolean {
        return json.includes(this.mark);
    }

    /** The JSON text, in parts, with the original strings in place of the placeholders. */
    restore(json: string): string[] {
        const [start, ...rest] = json.split(this.mark);
        const parts = [start];
        for (const piece of rest) {
            const end = piece.indexOf('@@');
            parts.push(this.held[Number(piece.slice(0, end))], piece.slice(end + 2));
        }
        return parts;
    }
}

/** `JSON.stringify(value)` in parts, to be joined. */
export function jsonParts(value: unknown): string[] {
    const large = new LargeStrings();
    return large.restore(JSON.stringify(value, large.replacer));
}

/**
 * Whether the content of a Blob is there. Browsers keep Blobs in a store that depends on the
 * memory and the free disk space; when it is full, reading fails or never ends.
 */
export async function isReadable(blob: Blob, timeout: number): Promise<boolean> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tooLate = new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(false), timeout); });
    const read = blob.slice(-1).arrayBuffer().then(() => true, () => false);
    return Promise.race([read, tooLate]).finally(() => clearTimeout(timer));
}

/**
 * A request body of one or more parts: a Blob if there is a lot of text and room for it.
 * Chrome needs four times as long to send a long string as to put it into a Blob and send that.
 */
export async function toBody(parts: string[]): Promise<string | Blob> {
    if (parts.length > 1 || parts[0].length >= LARGE) {
        const blob = new Blob(parts);
        if (await isReadable(blob, 3000)) return blob;
    }
    return parts.join('');
}

/** `JSON.stringify(value)` as a request body. */
export const jsonBody = (value: unknown): Promise<string | Blob> => toBody(jsonParts(value));
