// Compress built assets once, at the best ratio, instead of on every request.
// nginx serves the .br / .gz files next to the originals (see deploy/nginx.conf).
// Usage: node scripts/precompress.mjs [assets directory]
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const directory = process.argv[2] || 'dist/assets';
const names = await readdir(directory);
const existing = new Set(names);
const sources = names.filter(name => /\.(js|css|svg)$/.test(name) && !(existing.has(`${name}.br`) && existing.has(`${name}.gz`)));

let before = 0;
let after = 0;
await Promise.all(sources.map(async name => {
    const file = join(directory, name);
    const raw = await readFile(file);
    const [br, gz] = await Promise.all([
        promisify(brotliCompress)(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } }),
        promisify(gzip)(raw, { level: 9 })
    ]);
    await Promise.all([writeFile(`${file}.br`, br), writeFile(`${file}.gz`, gz)]);
    before += raw.length;
    after += br.length;
}));
console.log(`precompressed ${sources.length} files: ${(before / 1024).toFixed(0)} KB -> ${(after / 1024).toFixed(0)} KB brotli`);
