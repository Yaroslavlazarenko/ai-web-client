// src/utils/plainCopy.ts
//
// Deep copy of app data (messages, sessions, attachments) without Vue's reactive proxies.
// Gives the same result as `JSON.parse(JSON.stringify(value))`, but strings are shared
// with the original instead of being written out and read back. Strings are immutable, so
// that is safe, and a message with 25 MB of base64 photos is copied in microseconds.
import { toRaw } from 'vue';

function copy(value: any, key: string): any {
    if (value === null || typeof value !== 'object') {
        if (typeof value === 'number') return Number.isFinite(value) ? value : null;
        // Not representable in JSON: left out of objects, `null` in arrays (see below)
        if (typeof value === 'function' || typeof value === 'symbol') return undefined;
        return value;
    }
    const raw = toRaw(value);
    if (typeof raw.toJSON === 'function') return copy(raw.toJSON(key), key);
    if (Array.isArray(raw)) {
        const result = new Array(raw.length);
        for (let i = 0; i < raw.length; i++) {
            const item = copy(raw[i], String(i));
            result[i] = item === undefined ? null : item;
        }
        return result;
    }
    if (raw instanceof String || raw instanceof Number || raw instanceof Boolean) return raw.valueOf();
    const result: any = {};
    for (const name of Object.keys(raw)) {
        const item = copy(raw[name], name);
        if (item !== undefined) result[name] = item;
    }
    return result;
}

export function plainCopy<T>(value: T): T {
    return copy(value, '');
}
