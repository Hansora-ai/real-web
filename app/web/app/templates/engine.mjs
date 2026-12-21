// Video templates drawing kit: fonts, easing, photo frames, paper, text and effects on a 1080x1920 canvas.
// The designs in library.mjs draw every frame with these helpers; preview and export use the same code.
// Nothing here calls a server.

export const W = 1080, H = 1920, FPS = 30;

const FONT_FILES = [
  ['HS Sans', 'montserrat-latin-600-normal.woff2', '600', 'normal'],
  ['HS Sans', 'montserrat-latin-800-normal.woff2', '800', 'normal'],
  ['HS Sans', 'montserrat-latin-900-normal.woff2', '900', 'normal'],
  ['HS Sans', 'montserrat-latin-900-italic.woff2', '900', 'italic'],
  ['HS Condensed', 'bebas-neue-latin-400-normal.woff2', '400', 'normal'],
  ['HS Impact', 'anton-latin-400-normal.woff2', '400', 'normal'],
  ['HS Elegant', 'great-vibes-latin-400-normal.woff2', '400', 'normal'],
  ['HS Hand', 'caveat-latin-700-normal.woff2', '700', 'normal'],
  ['HS Serif', 'playfair-display-latin-700-normal.woff2', '700', 'normal'],
  ['HS Serif', 'playfair-display-latin-400-italic.woff2', '400', 'italic'],
  ['HS Mono', 'courier-prime-latin-400-normal.woff2', '400', 'normal'],
  ['HS Mono', 'courier-prime-latin-700-normal.woff2', '700', 'normal'],
];
export const FONT = {
  sans: '"HS Sans", Arial, sans-serif', condensed: '"HS Condensed", Impact, sans-serif', impact: '"HS Impact", Impact, sans-serif',
  elegant: '"HS Elegant", cursive', hand: '"HS Hand", cursive', serif: '"HS Serif", Georgia, serif', mono: '"HS Mono", monospace',
};
let fontsReady = null;
export function loadFonts(base = '/app/templates/fonts/') {
  if (!fontsReady) fontsReady = Promise.all(FONT_FILES.map(async ([family, file, weight, style]) => {
    try { const face = new FontFace(family, `url(${base}${file})`, { weight, style }); await face.load(); document.fonts.add(face); } catch {}
  }));
  return fontsReady;
}

export const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
export const mix = (a, b, p) => a + (b - a) * p;
// Progress of t between a and b (0..1).
export const span = (t, a, b) => clamp((t - a) / Math.max(1e-6, b - a));
export const ease = {
  out: (x) => 1 - Math.pow(1 - x, 3),
  outQuint: (x) => 1 - Math.pow(1 - x, 5),
  back: (x) => { const c = 1.7; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); },
  inOut: (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
  in: (x) => x * x * x,
  spring: (x) => (x >= 1 ? 1 : 1 - Math.cos(x * Math.PI * 2.5) * Math.exp(-6 * x)),
};
// Fixed pseudo-random numbers: preview and export look exactly the same.
export const rand = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export function roundRect(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r || 0, w / 2, h / 2));
  ctx.beginPath();
  if (!r) { ctx.rect(x, y, w, h); return; }
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
// Rotate / scale the drawing around a point.
export function around(ctx, x, y, rot = 0, scale = 1) {
  ctx.translate(x, y); if (rot) ctx.rotate(rot * Math.PI / 180); if (scale !== 1) ctx.scale(scale, scale); ctx.translate(-x, -y);
}

// ---------- media ----------
// m = { img, w, h, n } (an <img>, <canvas>, <video>, ImageBitmap or VideoFrame, its size, and its place number)
export function cover(ctx, m, x, y, w, h, zoom = 1, fx = 0.5, fy = 0.5) {
  if (!m || !m.img || !m.w || !m.h) return placeholder(ctx, x, y, w, h, m?.n);
  const s = Math.max(w / m.w, h / m.h) * zoom, dw = m.w * s, dh = m.h * s;
  ctx.drawImage(m.img, x + (w - dw) * fx, y + (h - dh) * fy, dw, dh);
}
export function placeholder(ctx, x, y, w, h, n) {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, '#3a3d4a'); g.addColorStop(1, '#1c1d24');
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  if (n) {
    ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.font = `800 ${Math.round(Math.min(w, h) * 0.16)}px ${FONT.sans}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(n), x + w / 2, y + h / 2);
  }
}
// A photo or video in a frame. o: zoom, fx, fy, radius, border (white edge), bottom (polaroid edge), color (edge colour),
// shadow (0..1), rot (degrees, around the centre), scale, alpha.
export function photo(ctx, m, x, y, w, h, o = {}) {
  if (o.alpha === 0 || w <= 0 || h <= 0) return;
  ctx.save();
  if (o.alpha != null) ctx.globalAlpha *= o.alpha;
  around(ctx, x + w / 2, y + h / 2, o.rot || 0, o.scale ?? 1);
  const b = o.border || 0, bottom = o.bottom ?? b;
  if (b || o.shadow) {
    ctx.save();
    if (o.shadow) { ctx.shadowColor = `rgba(0,0,0,${0.35 * o.shadow})`; ctx.shadowBlur = 50 * o.shadow; ctx.shadowOffsetY = 18 * o.shadow; }
    ctx.fillStyle = o.color || '#fff';
    roundRect(ctx, x - b, y - b, w + b * 2, h + b + bottom, (o.radius || 0) + (b ? 4 : 0)); ctx.fill();
    ctx.restore();
  }
  roundRect(ctx, x, y, w, h, o.radius || 0); ctx.clip();
  cover(ctx, m, x, y, w, h, o.zoom || 1, o.fx ?? 0.5, o.fy ?? 0.5);
  if (o.dim) { ctx.fillStyle = `rgba(0,0,0,${o.dim})`; ctx.fillRect(x, y, w, h); }
  ctx.restore();
}
// Slow push-in for a shot: 1 at its start, a little bigger at its end.
export const push = (p, amount = 0.08) => 1 + amount * clamp(p, 0, 1.4);

// Strong blur for backgrounds (canvas filter where available, otherwise down- and up-scaling).
let tiny = null, mid = null, filterOk = null;
export function blurred(ctx, m, x, y, w, h, darken = 0.35) {
  if (!m || !m.img) { ctx.fillStyle = '#111'; ctx.fillRect(x, y, w, h); return; }
  if (!tiny) {
    tiny = document.createElement('canvas'); tiny.width = 36; tiny.height = 64;
    mid = document.createElement('canvas'); mid.width = 144; mid.height = 256;
    const probe = mid.getContext('2d'); probe.filter = 'blur(2px)'; filterOk = probe.filter === 'blur(2px)';
  }
  const g = mid.getContext('2d');
  g.clearRect(0, 0, 144, 256);
  if (filterOk) { g.filter = 'blur(9px)'; cover(g, m, -20, -20, 184, 296, 1.1); g.filter = 'none'; }
  else {
    const t = tiny.getContext('2d'); t.clearRect(0, 0, 36, 64); cover(t, m, 0, 0, 36, 64, 1.1);
    g.imageSmoothingQuality = 'high'; g.drawImage(tiny, 0, 0, 144, 256);
  }
  ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(mid, x, y, w, h);
  ctx.fillStyle = `rgba(0,0,0,${darken})`; ctx.fillRect(x, y, w, h); ctx.restore();
}

// ---------- surfaces ----------
const tiles = {};
function noiseTile(key, alpha, fibers) {
  if (tiles[key]) return tiles[key];
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'), d = g.createImageData(256, 256);
  for (let i = 0; i < d.data.length; i += 4) { const v = rand(i * 0.37 + alpha * 1000) > 0.5 ? 255 : 0; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = rand(i + 7) * alpha * 255; }
  g.putImageData(d, 0, 0);
  if (fibers) {
    g.strokeStyle = 'rgba(90,70,40,.10)'; g.lineWidth = 1;
    for (let k = 0; k < 40; k++) { const x = rand(k + 3) * 256, y = rand(k + 11) * 256; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 10, y + 8, x + 18 + rand(k) * 20, y + rand(k + 5) * 10 - 5); g.stroke(); }
  }
  return (tiles[key] = c);
}
// Paper: a flat colour with fine grain (and fibres for kraft paper).
export function paper(ctx, color, { grain = 0.08, fibers = false, x = 0, y = 0, w = W, h = H } = {}) {
  ctx.save();
  ctx.fillStyle = color; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = ctx.createPattern(noiseTile('p' + grain + fibers, grain, fibers), 'repeat'); ctx.fillRect(x, y, w, h);
  ctx.restore();
}
// Moving film grain over the whole frame.
export function grain(ctx, amount, t) {
  const tile = noiseTile('g' + Math.floor(t * 12) % 3, 0.12 + (Math.floor(t * 12) % 3) * 0.001, false);
  ctx.save(); ctx.globalAlpha = amount; ctx.fillStyle = ctx.createPattern(tile, 'repeat');
  ctx.translate(rand(Math.floor(t * 12)) * 256, rand(Math.floor(t * 12) + 1) * 256);
  ctx.fillRect(-256, -256, W + 512, H + 512); ctx.restore();
}
export function vignette(ctx, a = 0.5) {
  const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.28, W / 2, H / 2, H * 0.75);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${a})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}
export function shade(ctx, top = 0, bottom = 0) {
  if (top) { const g = ctx.createLinearGradient(0, 0, 0, H * 0.4); g.addColorStop(0, `rgba(0,0,0,${top})`); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H * 0.4); }
  if (bottom) { const g = ctx.createLinearGradient(0, H, 0, H * 0.55); g.addColorStop(0, `rgba(0,0,0,${bottom})`); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, H * 0.55, W, H * 0.45); }
}
// A piece of semi-transparent tape.
export function tape(ctx, x, y, w, h, rot = 0, color = 'rgba(244,236,214,.82)') {
  ctx.save(); around(ctx, x, y, rot);
  ctx.fillStyle = color; ctx.shadowColor = 'rgba(0,0,0,.12)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
  ctx.beginPath(); ctx.moveTo(x - w / 2, y - h / 2);
  for (let i = 0; i <= 6; i++) ctx.lineTo(x + w / 2 + (i % 2 ? 5 : -3), y - h / 2 + (h * i) / 6);
  for (let i = 6; i >= 0; i--) ctx.lineTo(x - w / 2 + (i % 2 ? -5 : 3), y - h / 2 + (h * i) / 6);
  ctx.closePath(); ctx.fill(); ctx.restore();
}

// ---------- text ----------
// o: font, size, weight, style, color, align, spacing (px between letters), alpha, shadow, fit (max width), rot, upper
export function text(ctx, s, x, y, o = {}) {
  s = String(s ?? ''); if (o.upper) s = s.toUpperCase();
  if (!s) return 0;
  ctx.save();
  if (o.alpha != null) ctx.globalAlpha *= o.alpha;
  let size = o.size || 60;
  const font = () => `${o.style || ''} ${o.weight || 400} ${size}px ${o.font || FONT.sans}`.trim();
  ctx.font = font();
  const sp = o.spacing || 0, widthOf = (r) => ctx.measureText(r).width + sp * Math.max(0, r.length - 1);
  const rows = s.split('\n');
  if (o.fit) while (size > 16 && Math.max(...rows.map(widthOf)) > o.fit) { size -= 3; ctx.font = font(); }
  const lh = (o.lineHeight || 1.1) * size;
  if (o.rot) around(ctx, x, y, o.rot);
  if (o.shadow) { ctx.shadowColor = o.shadow === true ? 'rgba(0,0,0,.45)' : o.shadow; ctx.shadowBlur = o.blur ?? 24; ctx.shadowOffsetY = 4; }
  ctx.fillStyle = o.color || '#fff'; ctx.textBaseline = o.base || 'alphabetic';
  let widest = 0;
  rows.forEach((row, ri) => {
    const w = widthOf(row), yy = y + ri * lh; widest = Math.max(widest, w);
    let xx = o.align === 'left' ? x : o.align === 'right' ? x - w : x - w / 2;
    if (!sp) { ctx.textAlign = 'left'; ctx.fillText(row, xx, yy); return; }
    for (const ch of row) { ctx.textAlign = 'left'; ctx.fillText(ch, xx, yy); xx += ctx.measureText(ch).width + sp; }
  });
  ctx.restore();
  return widest;
}
// Text that appears letter by letter (p 0..1): each letter fades and rises in.
export function reveal(ctx, s, x, y, p, o = {}) {
  s = String(s ?? ''); if (o.upper) s = s.toUpperCase();
  if (!s || p <= 0) return;
  ctx.save();
  const size = o.size || 60;
  ctx.font = `${o.style || ''} ${o.weight || 400} ${size}px ${o.font || FONT.sans}`.trim();
  let sz = size;
  const sp = o.spacing || 0, widthOf = (r) => ctx.measureText(r).width + sp * Math.max(0, r.length - 1);
  if (o.fit) while (sz > 16 && Math.max(...s.split('\n').map(widthOf)) > o.fit) { sz -= 3; ctx.font = `${o.style || ''} ${o.weight || 400} ${sz}px ${o.font || FONT.sans}`.trim(); }
  if (o.shadow) { ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 4; }
  ctx.fillStyle = o.color || '#fff'; ctx.textAlign = 'left';
  const rows = s.split('\n'), lh = (o.lineHeight || 1.1) * sz, total = s.length;
  let k = 0;
  rows.forEach((row, ri) => {
    const w = widthOf(row); let xx = o.align === 'left' ? x : o.align === 'right' ? x - w : x - w / 2;
    for (const ch of row) {
      const st = o.stagger ?? 0.3, q = ease.outQuint(clamp(p * ((total - 1) * st + 1) - k * st));
      const cw = ctx.measureText(ch).width;
      if (q > 0) {
        ctx.save(); ctx.globalAlpha *= clamp(q * 1.4);
        ctx.translate(0, (1 - q) * sz * 0.5);
        ctx.fillText(ch, xx, y + ri * lh); ctx.restore();
      }
      xx += cw + sp; k++;
    }
    k++;
  });
  ctx.restore();
}
// Typed text: how much of s shows at p (0..1), with a blinking cursor while typing.
export const typed = (s, p, t = 0) => { s = String(s ?? ''); const n = Math.round(s.length * clamp(p)); return s.slice(0, n) + (p > 0 && p < 1 && Math.floor(t * 4) % 2 === 0 ? '|' : ''); };

// A hand-drawn line under or around words (p draws it from start to end).
export function scribble(ctx, x1, y1, x2, y2, p, color = '#fff', width = 6) {
  if (p <= 0) return;
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
  ctx.beginPath(); const n = 40;
  for (let i = 0; i <= n * p; i++) { const q = i / n, x = mix(x1, x2, q), y = mix(y1, y2, q) + Math.sin(q * 9) * 5; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
  ctx.stroke(); ctx.restore();
}

// ---------- particles ----------
export function snow(ctx, t, count = 80, alpha = 1) {
  ctx.save(); ctx.fillStyle = '#fff';
  for (let i = 0; i < count; i++) {
    const speed = 60 + rand(i) * 120, r = 2.5 + rand(i + 9) * 6, x0 = rand(i + 3) * W;
    const y = ((rand(i + 5) * H + t * speed) % (H + 40)) - 20, x = x0 + Math.sin(t * 1.1 + i) * 22;
    ctx.globalAlpha = alpha * (0.3 + rand(i + 7) * 0.6); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
export function sparkle(ctx, x, y, s, color = '#fff') {
  ctx.save(); ctx.fillStyle = color; ctx.beginPath();
  ctx.moveTo(x, y - s); ctx.quadraticCurveTo(x, y, x + s, y); ctx.quadraticCurveTo(x, y, x, y + s);
  ctx.quadraticCurveTo(x, y, x - s, y); ctx.quadraticCurveTo(x, y, x, y - s); ctx.fill(); ctx.restore();
}

// ---------- jigsaw ----------
// Path of one jigsaw piece at (x, y, w, h). edges: [top, right, bottom, left], each 0 (flat), 1 (tab out) or -1 (tab in).
export function piecePath(ctx, x, y, w, h, edges) {
  const side = (x0, y0, x1, y1, e, nx, ny) => {
    const len = Math.hypot(x1 - x0, y1 - y0), dx = (x1 - x0) / len, dy = (y1 - y0) / len, k = Math.min(w, h) * 0.22 * e;
    const P = (a, b) => [x0 + dx * len * a + nx * k * b, y0 + dy * len * a + ny * k * b];
    if (!e) { ctx.lineTo(x1, y1); return; }
    ctx.lineTo(...P(0.36, 0));
    ctx.bezierCurveTo(...P(0.42, 0.25), ...P(0.3, 0.95), ...P(0.5, 0.95));
    ctx.bezierCurveTo(...P(0.7, 0.95), ...P(0.58, 0.25), ...P(0.64, 0));
    ctx.lineTo(x1, y1);
  };
  ctx.beginPath(); ctx.moveTo(x, y);
  side(x, y, x + w, y, edges[0], 0, -1);
  side(x + w, y, x + w, y + h, edges[1], 1, 0);
  side(x + w, y + h, x, y + h, edges[2], 0, 1);
  side(x, y + h, x, y, edges[3], -1, 0);
  ctx.closePath();
}
