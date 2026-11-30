// Tiny EAN-13 / UPC-A bar encoder for tests (UPC-A = EAN-13 with a leading 0).
const L = ['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
const G = ['0100111','0110011','0011011','0100001','0011101','0111001','0000101','0010001','0001001','0010111'];
const R = ['1110010','1100110','1101100','1000010','1011100','1001110','1010000','1000100','1001000','1110100'];
const PARITY = ['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
/** 95 modules ('0'/'1') for a 13-digit EAN (or 12-digit UPC-A). */
export function ean13Modules(code) {
  let c = String(code).replace(/\D/g, '');
  if (c.length === 12) c = '0' + c;
  if (c.length !== 13) throw new Error('need 12 or 13 digits');
  const d = c.split('').map(Number); const par = PARITY[d[0]];
  let s = '101';
  for (let i = 1; i <= 6; i++) s += (par[i - 1] === 'L' ? L : G)[d[i]];
  s += '01010';
  for (let i = 7; i <= 12; i++) s += R[d[i]];
  return s + '101';
}
/** Grayscale luminance image (white quiet zone) — width = (95 + 2*quiet) * scale. */
export function ean13Luma(code, { scale = 3, height = 120, quiet = 12 } = {}) {
  const mods = ean13Modules(code); const W = (mods.length + quiet * 2) * scale; const H = height;
  const lum = new Uint8ClampedArray(W * H).fill(255);
  for (let y = 10; y < H - 10; y++) for (let i = 0; i < mods.length; i++) if (mods[i] === '1') for (let k = 0; k < scale; k++) lum[y * W + (quiet + i) * scale + k] = 0;
  return { lum, width: W, height: H };
}
