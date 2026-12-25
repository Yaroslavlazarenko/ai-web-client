// src/utils/jsonBlob.ts
//
// JSON with photos inside. As one string, 20 MB of base64 is scanned, copied and converted
// to UTF-8 on the main thread, which freezes the page when a chat with photos is sent.
// Here the base64 stays out of the string: the JSON is written with short placeholders, and
// the parts are put together as a Blob.

const LARGE = 32 * 1024;
const NEEDS_NO_ESCAPING = /^[\w+/=:;,.-]*$/; // base64 and data: URLs

/** Placeholders for large strings; see {@link jsonBlob} for the simple case. */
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

    /** The JSON text with the original strings in place of the placeholders. */
    restore(json: string): Blob {
        const [start, ...rest] = json.split(this.mark);
        const parts: BlobPart[] = [start];
        for (const piece of rest) {
            const end = piece.indexOf('@@');
            parts.push(this.held[Number(piece.slice(0, end))], piece.slice(end + 2));
        }
        return new Blob(parts, { type: 'application/json' });
    }
}

/** `JSON.stringify(value)` as a Blob. */
export function jsonBlob(value: unknown): Blob {
    const large = new LargeStrings();
    return large.restore(JSON.stringify(value, large.replacer));
}

/** The same for a request body: a plain string unless there is something large in it. */
export function jsonBody(value: unknown): string | Blob {
    const large = new LargeStrings();
    const json = JSON.stringify(value, large.replacer);
    return large.isEmpty ? json : large.restore(json);
}
