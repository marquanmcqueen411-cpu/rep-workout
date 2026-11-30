// Barcode scanning: native BarcodeDetector (Android Chrome) or vendored zxing-js (iPhone Safari, desktop).
// Camera needs HTTPS (GitHub Pages) and a permission prompt; every failure falls back to typing the number.

export const NATIVE_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'];
export const ZXING_SRC = './vendor/zxing.min.js';

export const cleanBarcode = s => String(s ?? '').replace(/\D/g, '');

/** GS1 check digit for EAN-8 / UPC-A / EAN-13 / GTIN-14. Other lengths (UPC-E, Code 128) pass through. */
const gs1Ok = c => { const d = c.split('').map(Number); const check = d.pop(); const sum = d.reverse().reduce((s, n, i) => s + n * (i % 2 === 0 ? 3 : 1), 0); return (10 - (sum % 10)) % 10 === check; };
/** UPC-E (8 digits, number system 0/1) is valid when its expanded UPC-A is. */
function upcEOk(c) {
  if (!/^[01]\d{7}$/.test(c)) return false;
  const [a, b, x, y, z, last] = c.slice(1, 7).split('');
  const body = last <= '2' ? `${a}${b}${last}0000${x}${y}${z}` : last === '3' ? `${a}${b}${x}00000${y}${z}` : last === '4' ? `${a}${b}${x}${y}00000${z}` : `${a}${b}${x}${y}${z}0000${last}`;
  return gs1Ok(c[0] + body + c[7]);
}
export function validGtin(code) {
  const c = cleanBarcode(code);
  if (![8, 12, 13, 14].includes(c.length)) return c.length >= 6 && c.length <= 14;
  return gs1Ok(c) || (c.length === 8 && upcEOk(c));
}

/** Plain-words camera failure for the scan sheet. */
export function cameraError(err, { secure = true, ios = false } = {}) {
  const name = err && err.name;
  if (name === 'ScannerLoadError') return { kind: 'noscanner', text: 'The scanner didn’t load. Check your signal, close and reopen Scan — or type the number below.' };
  if (!secure) return { kind: 'insecure', text: 'The camera needs the secure (https) app link. Type the barcode below.' };
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError')
    return { kind: 'denied', text: ios
      ? 'Camera is blocked. On iPhone: Settings → Apps → Safari → Camera → Allow, then reopen Rep. Or type the barcode below.'
      : 'Camera is blocked. Allow camera for this site in your browser settings, or type the barcode below.' };
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError')
    return { kind: 'nocamera', text: 'No camera found. Type the barcode below.' };
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError')
    return { kind: 'busy', text: 'The camera is busy in another app. Close it and try again, or type the barcode.' };
  return { kind: 'other', text: 'Camera unavailable. Type the barcode below.' };
}

export const isIos = (ua = typeof navigator !== 'undefined' ? navigator.userAgent : '') =>
  /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1);

let zxingP = null;
/** Load the vendored zxing UMD once (≈100 KB gzipped). Cached by the service worker for offline use. */
export function loadZxing(src = ZXING_SRC) {
  if (typeof window !== 'undefined' && window.ZXing) return Promise.resolve(window.ZXing);
  if (zxingP) return zxingP;
  zxingP = new Promise((resolve, reject) => {
    const s = document.createElement('script'); s.src = src; s.async = true;
    const bad = () => { zxingP = null; reject(Object.assign(new Error('Scanner failed to load'), { name: 'ScannerLoadError' })); };
    s.onload = () => (window.ZXing ? resolve(window.ZXing) : bad());
    s.onerror = bad;
    setTimeout(() => { if (!window.ZXing) bad(); }, 20000);
    document.head.appendChild(s);
  });
  return zxingP;
}

/** 'native' when BarcodeDetector can read retail barcodes, else 'zxing'. */
export async function pickEngine(g = typeof globalThis !== 'undefined' ? globalThis : {}) {
  const BD = g.BarcodeDetector;
  if (typeof BD === 'function') {
    try {
      const fm = typeof BD.getSupportedFormats === 'function' ? await BD.getSupportedFormats() : NATIVE_FORMATS;
      if (fm.includes('ean_13') || fm.includes('upc_a')) return 'native';
    } catch { /* fall through */ }
  }
  return 'zxing';
}

/** zxing decoder over a grayscale buffer (Uint8ClampedArray, one byte per pixel). Returns text or null. */
export function zxingDecoder(Z) {
  const reader = new Z.MultiFormatReader();
  const hints = new Map();
  const F = Z.BarcodeFormat;
  hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128]);
  hints.set(Z.DecodeHintType.TRY_HARDER, true);
  reader.setHints(hints);
  return (lum, width, height) => {
    try {
      const bmp = new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.RGBLuminanceSource(lum, width, height)));
      return reader.decode(bmp).getText();
    } catch { return null; } finally { reader.reset(); }
  };
}

/** RGBA ImageData → one-byte luminance. */
export function toLuma(rgba, width, height) {
  const out = new Uint8ClampedArray(width * height);
  for (let i = 0, j = 0; j < out.length; i += 4, j++) out[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
  return out;
}

/**
 * Start the camera into `video` and call onCode(code) once with a checksum-valid barcode.
 * onStatus({ frames, engine, live }) is called about once a second so the sheet can show it's working.
 * Returns { stop, engine, play }. Throws the getUserMedia / scanner-load error (caller shows cameraError()).
 */
export async function startScanner(video, { onCode, onStatus = () => {}, paused = null, engine = null, intervalMs = 150 } = {}) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { const e = new Error('No camera API'); e.name = 'NotFoundError'; throw e; }
  const eng = engine || await pickEngine();
  const Z = eng === 'zxing' ? await loadZxing() : null;
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
  video.setAttribute('playsinline', ''); video.setAttribute('muted', ''); video.setAttribute('autoplay', ''); video.muted = true; video.srcObject = stream;
  try { const tr = stream.getVideoTracks()[0]; const caps = tr.getCapabilities ? tr.getCapabilities() : {}; if (caps.focusMode && caps.focusMode.includes('continuous')) tr.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {}); } catch { /* best effort (Android); iPhone focuses by itself */ }
  const play = () => video.play().catch(() => {});
  await play();
  let running = true; let timer = null; let frames = 0; let lastReport = 0;
  const stop = () => { running = false; if (timer) clearTimeout(timer); stream.getTracks().forEach(t => t.stop()); try { video.srcObject = null; } catch { } };
  const det = eng === 'native' ? new globalThis.BarcodeDetector({ formats: NATIVE_FORMATS }) : null;
  const decode = Z ? zxingDecoder(Z) : null;
  const canvas = document.createElement('canvas'); const ctx = canvas.getContext('2d', { willReadFrequently: true });
  // zxing reads rows, so try three views in turn: the centre band, the whole frame, and the frame turned 90° (barcode held upright)
  const grab = (view) => {
    const vw = video.videoWidth, vh = video.videoHeight;
    if (view === 0) {
      const sh = Math.round(vh * 0.6), sy = Math.round((vh - sh) / 2); const k = Math.min(1, 900 / vw);
      canvas.width = Math.round(vw * k); canvas.height = Math.round(sh * k);
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(video, 0, sy, vw, sh, 0, 0, canvas.width, canvas.height);
    } else {
      const k = Math.min(1, 720 / Math.max(vw, vh)); const w = Math.round(vw * k), h = Math.round(vh * k);
      if (view === 1) { canvas.width = w; canvas.height = h; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(video, 0, 0, w, h); }
      else { canvas.width = h; canvas.height = w; ctx.setTransform(0, 1, -1, 0, h, 0); ctx.drawImage(video, 0, 0, w, h); ctx.setTransform(1, 0, 0, 1, 0, 0); }
    }
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return decode(toLuma(img.data, canvas.width, canvas.height), canvas.width, canvas.height);
  };
  const loop = async () => {
    if (!running) return;
    let code = null; const live = video.readyState >= 2 && video.videoWidth > 0;
    try {
      if (live) {
        if (det) { const r = await det.detect(video); code = r && r[0] && r[0].rawValue; }
        else code = grab(frames % 3);
        frames++;
      } else if (video.paused) play();
    } catch { code = null; }
    const c = cleanBarcode(code);
    if (c && validGtin(c) && !(paused && paused())) { stop(); onCode && onCode(c); return; } // EAN/UPC readers already verify the check digit; paused() = he's typing
    const now = Date.now(); if (now - lastReport > 900) { lastReport = now; try { onStatus({ frames, engine: eng, live }); } catch { } }
    if (running) timer = setTimeout(loop, intervalMs);
  };
  timer = setTimeout(loop, 200);
  return { stop, engine: eng, play };
}
