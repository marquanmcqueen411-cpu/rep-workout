// Builds a fake-camera clip (Y4M) of a printed barcode for the e2e scan test.
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { ean13Luma } from '../tests/helpers/ean13.mjs';
const [code = '811620020398', out = '/tmp/rep-barcode.y4m'] = process.argv.slice(2);
const W = 640, H = 480; const img = new Uint8ClampedArray(W * H).fill(70);
const b = ean13Luma(code, { scale: 4, height: 200, quiet: 14 });
const ox = Math.round((W - b.width) / 2), oy = Math.round((H - b.height) / 2);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const bx = x - ox, by = y - oy; if (bx >= 0 && by >= 0 && bx < b.width && by < b.height) img[y * W + x] = b.lum[by * b.width + bx]; }
const pgm = '/tmp/rep-barcode.pgm';
writeFileSync(pgm, Buffer.concat([Buffer.from(`P5\n${W} ${H}\n255\n`), Buffer.from(img)]));
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-loop', '1', '-i', pgm, '-t', '2', '-r', '10', '-pix_fmt', 'yuv420p', out]);
console.log(out);
