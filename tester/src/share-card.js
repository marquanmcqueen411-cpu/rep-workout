// v2.10.0: a shareable workout summary image (Hevy/Strong-style), drawn on a canvas. No network, no accounts.
export function drawSummaryCard(sm, { brand = 'FORGE' } = {}) {
  const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#17171b'); bg.addColorStop(1, '#0d0d0f'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const acc = g.createLinearGradient(0, 0, W, 0); acc.addColorStop(0, '#ff7a3d'); acc.addColorStop(1, '#ff2d1a'); g.fillStyle = acc; g.fillRect(0, 0, W, 14);
  const F = (w, s) => `${w} ${s}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  g.fillStyle = '#ff7a3d'; g.font = F(900, 44); g.fillText(brand, 72, 120);
  g.fillStyle = '#9a9aa3'; g.font = F(700, 34); g.fillText(String(sm.date || ''), 72, 180);
  g.fillStyle = '#fff'; g.font = F(900, 88); g.fillText(fit(g, sm.name || 'Workout', W - 144), 72, 290);
  const stats = [['SETS', sm.sets], ['VOLUME LB', fmt(sm.volume)], ['MINUTES', sm.mins ?? '—']];
  stats.forEach(([k, v], i) => { const x = 72 + i * 320; g.fillStyle = '#1f1f25'; round(g, x, 340, 296, 170, 28); g.fill();
    g.fillStyle = '#9a9aa3'; g.font = F(800, 26); g.fillText(k, x + 30, 392); g.fillStyle = '#fff'; g.font = F(900, 56); g.fillText(fit(g, String(v), 240), x + 30, 470); });
  let y = 600;
  g.fillStyle = '#9a9aa3'; g.font = F(800, 28); g.fillText('TOP SETS', 72, y); y += 30;
  for (const l of (sm.lifts || []).slice(0, 6)) {
    y += 82; g.fillStyle = '#2a2a31'; g.fillRect(72, y - 58, W - 144, 2);
    g.fillStyle = '#fff'; g.font = F(800, 40); g.fillText(fit(g, l.name, 600), 72, y);
    g.fillStyle = '#ff7a3d'; g.font = F(900, 40); const tx = String(l.top || ''); g.fillText(tx, W - 72 - g.measureText(tx).width, y);
  }
  if (sm.prs && sm.prs.length) { y += 100; g.fillStyle = 'rgba(48,209,88,.16)'; round(g, 72, y - 60, W - 144, 96, 24); g.fill();
    g.fillStyle = '#30d158'; g.font = F(900, 40); g.fillText(`🏆 ${sm.prs.length} new PR${sm.prs.length > 1 ? 's' : ''}`, 104, y); }
  g.fillStyle = '#55555e'; g.font = F(700, 28); g.fillText('Logged with Forge', 72, H - 72);
  return c;
}
const fmt = n => Number(n || 0).toLocaleString('en-US');
function fit(g, s, max) { let t = String(s); while (t.length > 3 && g.measureText(t).width > max) t = t.slice(0, -2); return t === String(s) ? t : t.trimEnd() + '…'; }
function round(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

/** Share the PNG with the phone's share sheet, or download it. Returns 'shared' | 'downloaded' | 'cancelled'. */
export async function shareSummaryImage(sm) {
  const c = drawSummaryCard(sm);
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  const name = `forge-${String(sm.date || 'workout').replace(/[^\w-]+/g, '-')}.png`;
  const file = typeof File !== 'undefined' ? new File([blob], name, { type: 'image/png' }) : null;
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Forge workout' }); return 'shared'; } catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return 'downloaded';
}
