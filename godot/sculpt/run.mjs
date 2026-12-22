/** node sculpt/run.mjs: models the riders into baked/figures.bin (see kit.mjs). */
import { writeFileSync } from 'node:fs';
import { zstdCompressSync } from 'node:zlib';
import { pack } from './kit.mjs';
import { young } from './young.mjs';
import * as g from './grandma.mjs';

const t = Date.now();
const made = { young: young(), grandma: g.grandma() };
for (const [name, m] of Object.entries(made)) console.log(name, m.p.length / 3, 'points', m.i.length / 3, 'triangles');
const bytes = pack(made);
const size = Buffer.alloc(4);
size.writeUInt32LE(bytes.length);
const out = Buffer.concat([size, zstdCompressSync(bytes, { params: { 100: 19 } })]);
writeFileSync(new URL('../baked/figures.bin', import.meta.url), out);
console.log((out.length / 1024).toFixed(0), 'KB', ((Date.now() - t) / 1000).toFixed(1), 's');
