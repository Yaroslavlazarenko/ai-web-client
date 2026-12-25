// src/utils/zip.ts
//
// ZIP archives with the browser's own compression, which is several times faster than doing
// it in JavaScript. An archive is a Blob, which the browser can keep on disk instead of in
// memory. JSZip steps in for archives that this code cannot read.

export interface PackedFile {
    name: string;
    data: Blob | Uint8Array<ArrayBuffer>;
    compressed: boolean;
    crc: number;
    size: number;
}

const byteLength = (data: PackedFile['data']) => data instanceof Blob ? data.size : data.length;

let crcTable: Uint32Array | null = null;
function crc32(bytes: Uint8Array): number {
    crcTable ??= Uint32Array.from({ length: 256 }, (_, n) => {
        for (let bit = 0; bit < 8; bit++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1;
        return n;
    });
    let crc = -1;
    for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xFF] ^ (crc >>> 8);
    return ~crc >>> 0;
}

/** UTF-8 of long texts, a portion at a time. */
function* encode(texts: string[]): Generator<Uint8Array<ArrayBuffer>> {
    const PORTION = 1024 * 1024;
    const encoder = new TextEncoder();
    for (const text of texts) {
        for (let from = 0; from < text.length;) {
            let to = Math.min(text.length, from + PORTION);
            // Both halves of an emoji have to be in the same portion
            if (to < text.length && (text.charCodeAt(to - 1) & 0xFC00) === 0xD800) to++;
            yield encoder.encode(text.slice(from, to));
            from = to;
        }
    }
}

/** Compress one file. The content goes through in portions: neither it nor the result is
 *  ever a Blob, because the browser's store for those can be too small for a whole backup. */
export async function packFile(name: string, content: string[]): Promise<PackedFile> {
    if (typeof CompressionStream === 'undefined') {
        const data = new Uint8Array(await new Response(content.join('')).arrayBuffer());
        return { name, data, compressed: false, crc: crc32(data), size: data.length };
    }
    // A gzip file is what ZIP needs, plus a 10-byte header, and the checksum at the end
    const { readable, writable } = new CompressionStream('gzip');
    const result = new Response(readable).arrayBuffer();
    const writer = writable.getWriter();
    let size = 0;
    for (const portion of encode(content)) {
        size += portion.length;
        await writer.write(portion);
    }
    await writer.close();
    const gzip = new Uint8Array(await result);
    if (gzip[3] !== 0) throw new Error('Unexpected gzip header');
    const crc = new DataView(gzip.buffer).getUint32(gzip.length - 8, true);
    return { name, data: gzip.subarray(10, gzip.length - 8), compressed: true, crc, size };
}

const MAX_SIZE = 0xFFFFFFFF;
const MAX_FILES = 0xFFFF;

/** Put packed files together. */
export function buildZip(files: PackedFile[]): Blob {
    const now = new Date();
    const time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1;
    const date = (now.getFullYear() - 1980) << 9 | (now.getMonth() + 1) << 5 | now.getDate();
    const parts: BlobPart[] = [];
    const directory: BlobPart[] = [];
    let offset = 0;
    let directorySize = 0;

    for (const file of files) {
        const name = new TextEncoder().encode(file.name);
        // The fields that the file's own header and its directory entry have in common
        const common = new DataView(new ArrayBuffer(26));
        common.setUint16(0, 20, true); // version needed
        common.setUint16(2, 0x0800, true); // names are UTF-8
        common.setUint16(4, file.compressed ? 8 : 0, true);
        common.setUint16(6, time, true);
        common.setUint16(8, date, true);
        common.setUint32(10, file.crc, true);
        common.setUint32(14, byteLength(file.data), true);
        common.setUint32(18, file.size, true);
        common.setUint16(22, name.length, true);
        parts.push('PK\x03\x04', common.buffer, name, file.data);

        const entryEnd = new DataView(new ArrayBuffer(14)); // comment, disk, attributes, offset
        entryEnd.setUint32(10, offset, true);
        directory.push('PK\x01\x02', new Uint8Array([20, 0]), common.buffer, entryEnd.buffer, name);
        directorySize += 46 + name.length;
        offset += 30 + name.length + byteLength(file.data);
    }
    if (offset + directorySize > MAX_SIZE || files.length > MAX_FILES || files.some(f => f.size > MAX_SIZE)) {
        throw new Error('The backup is larger than 4 GB, which a ZIP archive cannot hold');
    }

    const end = new DataView(new ArrayBuffer(18));
    end.setUint16(4, files.length, true);
    end.setUint16(6, files.length, true);
    end.setUint32(8, directorySize, true);
    end.setUint32(12, offset, true);
    return new Blob([...parts, ...directory, 'PK\x05\x06', end.buffer], { type: 'application/zip' });
}

/** The content of a packed file. */
export function unpackFile(file: PackedFile): Response {
    const content = new Response(file.data);
    return file.compressed ? new Response(content.body!.pipeThrough(new DecompressionStream('deflate-raw'))) : content;
}

/** The files of an archive, without unpacking them. */
export async function readZip(archive: Blob): Promise<PackedFile[]> {
    try {
        new DecompressionStream('deflate-raw'); // throws in older browsers
        return await readDirectory(archive);
    } catch {
        return readWithJSZip(archive);
    }
}

async function readDirectory(archive: Blob): Promise<PackedFile[]> {
    const read = async (start: number, end: number) => new DataView(await archive.slice(start, end).arrayBuffer());

    // The end record is followed by nothing but a comment of up to 64 KB
    const tail = await read(Math.max(0, archive.size - 22 - MAX_FILES), archive.size);
    let end = tail.byteLength - 22;
    const isEndRecord = () => tail.getUint32(end, true) === 0x06054B50 &&
        tail.getUint16(end + 20, true) === tail.byteLength - end - 22; // the comment's length
    while (end >= 0 && !isEndRecord()) end--;
    if (end < 0) throw new Error('Not a ZIP archive');
    const count = tail.getUint16(end + 10, true);
    const directorySize = tail.getUint32(end + 12, true);
    const directoryStart = tail.getUint32(end + 16, true);
    if (count === MAX_FILES || directoryStart === MAX_SIZE) throw new Error('ZIP64 archive');

    const directory = await read(directoryStart, directoryStart + directorySize);
    const files: PackedFile[] = [];
    let at = 0;
    for (let i = 0; i < count; i++) {
        if (directory.getUint32(at, true) !== 0x02014B50) throw new Error('Damaged ZIP directory');
        const flags = directory.getUint16(at + 8, true);
        const method = directory.getUint16(at + 10, true);
        const crc = directory.getUint32(at + 16, true);
        const packedSize = directory.getUint32(at + 20, true);
        const size = directory.getUint32(at + 24, true);
        const nameLength = directory.getUint16(at + 28, true);
        const start = directory.getUint32(at + 42, true);
        const name = new TextDecoder().decode(new Uint8Array(directory.buffer, at + 46, nameLength));
        at += 46 + nameLength + directory.getUint16(at + 30, true) + directory.getUint16(at + 32, true);
        if (name.endsWith('/')) continue;
        if (flags & 1 || (method !== 0 && method !== 8) || [packedSize, size, start].includes(MAX_SIZE)) {
            throw new Error('Unsupported ZIP entry');
        }
        // The lengths in the file's own header can differ from those in the directory
        const header = await read(start, start + 30);
        const dataStart = start + 30 + header.getUint16(26, true) + header.getUint16(28, true);
        files.push({
            name,
            data: archive.slice(dataStart, dataStart + packedSize),
            compressed: method === 8,
            crc,
            size
        });
    }
    return files;
}

async function readWithJSZip(archive: Blob): Promise<PackedFile[]> {
    const { default: JSZip } = await import('jszip');
    const zip = await JSZip.loadAsync(archive, { createFolders: false });
    const files: PackedFile[] = [];
    for (const entry of Object.values(zip.files)) {
        if (entry.dir) continue;
        const data = await entry.async('uint8array') as Uint8Array<ArrayBuffer>;
        files.push({ name: entry.name, data, compressed: false, crc: 0, size: data.length });
    }
    return files;
}
