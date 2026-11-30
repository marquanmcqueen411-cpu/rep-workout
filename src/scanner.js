// Barcode scanning: native BarcodeDetector (Android Chrome) or vendored zxing-js (iPhone Safari, desktop).
// Camera needs HTTPS (GitHub Pages) and a permission prompt; every failure falls back to typing the number.

export const NATIVE_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'];
export const ZXING_SRC = './vendor/zxing.min.js';

export const cleanBarcode = s => String(s ?? '').replace(/\D/g, '');

/** GS1 check digit for EAN-8 / UPC-A / EAN-13 / GTIN-14. Other lengths (UPC-E, Code 128) pass through. */
export function validGtin(code) {
  const c = cleanBarcode(code);
  if (![8, 12, 13, 14].includes(c.length)) return c.length >= 6 && c.length <= 14;
  const d = c.split('').map(Number); const check = d.pop();
  const sum = d.reverse().reduce((s, n, i) => s + n * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

/** Plain-words camera failure for the scan sheet. */
export function cameraError(err, { secure = true, ios = false } = {}) {
  const name = err && err.name;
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
    s.onload = () => (window.ZXing ? resolve(window.ZXing) : reject(new Error('Scanner failed to load')));
    s.onerror = () => { zxingP = null; reject(new Error('Scanner failed to load')); };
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
 * Returns { stop, engine }. Throws the getUserMedia error (caller shows cameraError()).
 */
export async function startScanner(video, { onCode, engine = null, intervalMs = 180 } = {}) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { const e = new Error('No camera API'); e.name = 'NotFoundError'; throw e; }
  const eng = engine || await pickEngine();
  const Z = eng === 'zxing' ? await loadZxing() : null;
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
  video.setAttribute('playsinline', ''); video.muted = true; video.srcObject = stream;
  try { await video.play(); } catch { /* iOS may need the tap that opened the sheet; frames still arrive */ }
  let running = true; let timer = null;
  const stop = () => { running = false; if (timer) clearTimeout(timer); stream.getTracks().forEach(t => t.stop()); try { video.srcObject = null; } catch { } };
  const det = eng === 'native' ? new globalThis.BarcodeDetector({ formats: NATIVE_FORMATS }) : null;
  const decode = Z ? zxingDecoder(Z) : null;
  const canvas = document.createElement('canvas'); const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let last = '';
  const loop = async () => {
    if (!running) return;
    let code = null;
    try {
      if (video.readyState >= 2 && video.videoWidth) {
        if (det) { const r = await det.detect(video); code = r && r[0] && r[0].rawValue; }
        else {
          // centre band of the frame, scaled to ≤ 800 px wide — fast enough on an iPhone
          const vw = video.videoWidth, vh = video.videoHeight;
          const sw = vw, sh = Math.round(vh * 0.6), sx = 0, sy = Math.round((vh - sh) / 2);
          const k = Math.min(1, 800 / sw); canvas.width = Math.round(sw * k); canvas.height = Math.round(sh * k);
          ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
          code = decode(toLuma(img.data, canvas.width, canvas.height), canvas.width, canvas.height);
        }
      }
    } catch { code = null; }
    const c = cleanBarcode(code);
    // native reads are trusted after the check digit; zxing must see the same code twice in a row
    if (c && validGtin(c) && (det || c === last)) { stop(); onCode && onCode(c); return; }
    last = c || last;
    if (running) timer = setTimeout(loop, intervalMs);
  };
  timer = setTimeout(loop, 250);
  return { stop, engine: eng };
}
