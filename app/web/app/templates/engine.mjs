// Video templates engine: draws one frame of a template at time t on a 1080x1920 canvas.
// A template is a list of shots (the user's photos or videos, full screen or in a frame, with a transition and a
// camera move), a "look" (colour, grain, vignette, light leak, beat shakes) and text layers on top.
// The same function draws the preview and every exported frame. Nothing here calls a server.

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
const mix = (a, b, p) => a + (b - a) * p;
export const ease = {
  out: (x) => 1 - Math.pow(1 - x, 3),
  outQuint: (x) => 1 - Math.pow(1 - x, 5),
  back: (x) => { const c = 1.7; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); },
  inOut: (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
  in: (x) => x * x * x,
};
// Fixed pseudo-random numbers: preview and export look exactly the same.
export const rand = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r || 0, w / 2, h / 2);
  ctx.beginPath();
  if (!r) { ctx.rect(x, y, w, h); return; }
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// ---------- media ----------
// m = { img, w, h } (an <img>, <canvas>, <video>, ImageBitmap or VideoFrame and its size)
function cover(ctx, m, x, y, w, h, zoom = 1, ox = 0, oy = 0, focus = [0.5, 0.5]) {
  if (!m || !m.w || !m.h) return;
  const s = Math.max(w / m.w, h / m.h) * zoom, dw = m.w * s, dh = m.h * s;
  const dx = x + (w - dw) * focus[0] + ox * dw, dy = y + (h - dh) * focus[1] + oy * dh;
  ctx.drawImage(m.img, dx, dy, dw, dh);
}
function placeholder(ctx, x, y, w, h, n) {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, '#2b2d38'); g.addColorStop(1, '#14151b');
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  if (n) {
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.font = `800 ${Math.round(Math.min(w, h) * 0.12)}px ${FONT.sans}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('+ ' + n, x + w / 2, y + h / 2);
  }
}
// Strong blur for backgrounds: a canvas blur filter on a small copy where the browser has one,
// otherwise a few small steps of down- and up-scaling (smooth enough and works everywhere).
let tiny = null, mid = null, filterOk = null;
function blurred(ctx, m, x, y, w, h, darken = 0.35) {
  if (!m) return;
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

// ---------- shots ----------
const TRANS = { cut: 0, flash: 0.3, fade: 0.5, zoom: 0.42, slices: 0.7, whip: 0.36, slide: 0.5, 'slide-up': 0.5, circle: 0.6, drop: 0.75, glitch: 0.35, shake: 0.35, blur: 0.5 };
// When each shot stops being drawn: full-screen shots stay until the next one has fully covered them.
export function timeline(tpl) {
  if (tpl._shots) return tpl._shots;
  const shots = tpl.shots.map((s, i) => ({ ...s, i, tin: s.tin ?? TRANS[s.in || 'cut'] ?? 0 }));
  const full = shots.filter((s) => !s.box);
  for (const s of shots) {
    if (s.box) { s.end = s.until ?? tpl.duration; continue; }
    const next = full.find((n) => n.at > s.at);
    s.end = next ? next.at + next.tin + 0.05 : tpl.duration + 1;
    s.life = (next ? next.at : tpl.duration) - s.at;
  }
  return (tpl._shots = shots);
}
// The local time of each shot's media at time t (what part of a video to show).
export function activeShots(tpl, t) {
  return timeline(tpl).filter((s) => t >= s.at && t < s.end).map((s) => ({ shot: s, local: Math.max(0, (t - s.at) * (s.speed || 1) + (s.from || 0)) }));
}

function moveOf(s, lt) {
  const life = clamp(lt / Math.max(0.5, s.life || 3));
  const k = s.amount ?? 1;
  switch (s.move) {
    case 'out': return { z: 1 + 0.16 * k * (1 - ease.out(life)), x: 0, y: 0 };
    case 'left': return { z: 1.12, x: 0.04 * k * (0.5 - life), y: 0 };
    case 'right': return { z: 1.12, x: -0.04 * k * (0.5 - life), y: 0 };
    case 'up': return { z: 1.12, x: 0, y: 0.04 * k * (0.5 - life) };
    case 'none': return { z: 1, x: 0, y: 0 };
    case 'punch': return { z: 1 + 0.1 * k * Math.pow(1 - clamp(lt / 0.5), 2) + 0.04 * life, x: 0, y: 0 };
    default: return { z: 1 + 0.12 * k * life, x: 0, y: 0 }; // slow push in
  }
}

function drawShot(ctx, s, lt, m, mode, tpl, values) {
  const b = s.box || { x: 0, y: 0, w: W, h: H };
  const p = s.tin ? clamp(lt / s.tin) : 1;
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  const mv = moveOf(s, lt);
  const n = (tpl.slots || []).findIndex((x) => x.id === s.slot) + 1;
  const paint = (c, zoomExtra = 1, ox = 0, oy = 0) => {
    if (s.color) { c.fillStyle = s.color; c.fillRect(b.x, b.y, b.w, b.h); }
    else if (m) cover(c, m, b.x, b.y, b.w, b.h, mv.z * zoomExtra, mv.x + ox, mv.y + oy, s.focus);
    else placeholder(c, b.x, b.y, b.w, b.h, mode === 'edit' ? n : 0);
  };
  ctx.save();
  // Entrance.
  switch (s.in) {
    case 'fade': ctx.globalAlpha *= ease.out(p); break;
    case 'zoom': { const z = mix(1.45, 1, ease.outQuint(p)); ctx.translate(cx, cy); ctx.scale(z, z); ctx.translate(-cx, -cy); break; }
    case 'whip': { const d = s.dir === 'right' ? -1 : 1; ctx.translate(d * b.w * (1 - ease.outQuint(p)), 0); break; }
    case 'slide': ctx.translate(0, -b.h * (1 - ease.outQuint(p))); break;
    case 'slide-up': ctx.translate(0, b.h * (1 - ease.outQuint(p))); break;
    case 'shake': if (p < 1) { const a = 26 * (1 - p); ctx.translate((rand(lt * 97) - 0.5) * a * 2, (rand(lt * 53) - 0.5) * a * 2); } break;
    case 'circle': { const r = Math.hypot(b.w, b.h) * 0.55 * ease.inOut(p); ctx.beginPath(); ctx.arc(cx, cy, Math.max(1, r), 0, Math.PI * 2); ctx.clip(); break; }
    case 'drop': {
      const e = ease.back(p), rot = (s.rotate || 0) * Math.PI / 180;
      ctx.globalAlpha *= clamp(p * 3);
      ctx.translate(cx, cy); ctx.rotate(rot + (1 - e) * 0.5 * (s.rotate >= 0 ? 1 : -1)); const z = mix(1.6, 1, e); ctx.scale(z, z); ctx.translate(-cx, -cy - (1 - e) * 0);
      break;
    }
    default: break;
  }
  if (s.in !== 'drop' && s.rotate) { ctx.translate(cx, cy); ctx.rotate(s.rotate * Math.PI / 180); ctx.translate(-cx, -cy); }
  // Frame (polaroid / white border) and shadow for framed shots.
  if (s.box && s.frame) {
    const f = s.frame === 'polaroid' ? { pad: 26, bottom: 120 } : { pad: s.frame.pad ?? 14, bottom: s.frame.bottom ?? s.frame.pad ?? 14 };
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 50; ctx.shadowOffsetY = 22;
    ctx.fillStyle = '#fbfaf6'; ctx.fillRect(b.x - f.pad, b.y - f.pad, b.w + f.pad * 2, b.h + f.pad + f.bottom); ctx.restore();
    const caption = s.captionKey ? values[s.captionKey] : s.caption;
    if (caption) {
      ctx.save(); ctx.fillStyle = '#2a2622'; ctx.font = `700 ${s.captionSize || 64}px ${FONT.hand}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(caption, cx, b.y + b.h + f.bottom / 2 + 4); ctx.restore();
    }
  } else if (s.box && s.shadow !== false) {
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 60; ctx.shadowOffsetY = 24; ctx.fillStyle = '#000';
    roundRect(ctx, b.x, b.y, b.w, b.h, s.radius || 0); ctx.fill(); ctx.restore();
  }
  ctx.save();
  roundRect(ctx, b.x, b.y, b.w, b.h, s.radius || 0); ctx.clip();
  if (s.in === 'slices' && p < 1) {
    const k = s.slices || 5, sw = b.w / k;
    for (let i = 0; i < k; i++) {
      const q = ease.outQuint(clamp(p * 1.7 - i * 0.14)), dir = i % 2 ? -1 : 1;
      ctx.save(); ctx.beginPath(); ctx.rect(b.x + i * sw - 1, b.y, sw + 2, b.h); ctx.clip();
      ctx.translate(0, dir * b.h * (1 - q)); paint(ctx); ctx.restore();
    }
  } else if (s.in === 'whip' && p < 1) {
    // Motion blur: a few faded copies along the move.
    const d = s.dir === 'right' ? -1 : 1, speed = (1 - ease.outQuint(p));
    paint(ctx);
    ctx.globalAlpha *= 0.35;
    for (let k = 1; k <= 3; k++) { ctx.save(); ctx.translate(d * k * 40 * speed, 0); paint(ctx); ctx.restore(); }
  } else if (s.in === 'glitch' && p < 1) {
    paint(ctx);
    const a = 1 - p;
    ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha *= 0.55 * a;
    ctx.save(); ctx.translate(26 * a, 0); paint(ctx); ctx.restore();
    ctx.save(); ctx.translate(-26 * a, 8 * a); paint(ctx); ctx.restore();
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    for (let i = 0; i < 5; i++) { // torn horizontal bands
      const y = b.y + rand(i + Math.floor(lt * 30)) * b.h, h = 20 + rand(i + 7) * 70;
      ctx.save(); ctx.beginPath(); ctx.rect(b.x, y, b.w, h); ctx.clip(); ctx.translate((rand(i * 3 + Math.floor(lt * 30)) - 0.5) * 160 * a, 0); paint(ctx); ctx.restore();
    }
  } else paint(ctx);
  if (s.compare) drawCompare(ctx, s, lt, b, tpl);
  ctx.restore();
  ctx.restore();
  // White flash on entry.
  if (s.in === 'flash' || s.flash) {
    const f = 1 - clamp(lt / (s.in === 'flash' ? s.tin : 0.25));
    if (f > 0) { ctx.save(); ctx.globalAlpha = f * 0.9; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); ctx.restore(); }
  }
}

// Before/after: the second slot is revealed left to right behind a moving line.
let compareSrc = null;
function drawCompare(ctx, s, lt, b) {
  const c = s.compare, m2 = compareSrc && compareSrc(c.slot, lt);
  const q = ease.inOut(clamp((lt - (c.at || 0)) / (c.dur || 1.4)));
  if (q <= 0) return;
  const x = b.x + b.w * q;
  ctx.save(); ctx.beginPath(); ctx.rect(b.x, b.y, x - b.x, b.h); ctx.clip();
  const mv = moveOf(s, lt);
  if (m2) cover(ctx, m2, b.x, b.y, b.w, b.h, mv.z, mv.x, mv.y); else placeholder(ctx, b.x, b.y, b.w, b.h, 0);
  ctx.restore();
  if (q < 1) {
    ctx.save(); ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 20;
    ctx.fillRect(x - 4, b.y, 8, b.h);
    ctx.beginPath(); ctx.arc(x, b.y + b.h / 2, 46, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#111'; ctx.font = `900 40px ${FONT.sans}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.shadowBlur = 0;
    ctx.fillText('‹ ›', x, b.y + b.h / 2 + 2); ctx.restore();
  }
}

// ---------- look ----------
let grainTiles = null;
function grain(ctx, amount, t) {
  if (!grainTiles) {
    grainTiles = [0, 1, 2].map((k) => {
      const c = document.createElement('canvas'); c.width = c.height = 200;
      const g = c.getContext('2d'), d = g.createImageData(200, 200);
      for (let i = 0; i < d.data.length; i += 4) { const v = rand(i + k * 99991) * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 30; }
      g.putImageData(d, 0, 0); return c;
    });
  }
  ctx.save(); ctx.globalAlpha = amount; ctx.fillStyle = ctx.createPattern(grainTiles[Math.floor(t * 12) % 3], 'repeat'); ctx.fillRect(0, 0, W, H); ctx.restore();
}
function applyLook(ctx, look, t, dur) {
  if (!look) return;
  ctx.save();
  if (look.tint) { ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = look.tint; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'source-over'; }
  if (look.fade) { ctx.fillStyle = `rgba(${look.fadeColor || '30,24,20'},${look.fade})`; ctx.globalCompositeOperation = 'lighten'; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'source-over'; }
  if (look.leak) { // drifting warm light leak
    const x = W * (0.2 + 0.6 * (0.5 + 0.5 * Math.sin(t * 0.7))), y = H * (0.25 + 0.2 * Math.cos(t * 0.5));
    const g = ctx.createRadialGradient(x, y, 0, x, y, W * 0.9);
    g.addColorStop(0, `rgba(255,150,60,${0.35 * look.leak})`); g.addColorStop(0.5, `rgba(255,60,90,${0.12 * look.leak})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'source-over';
  }
  if (look.vignette) {
    const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${look.vignette})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  if (look.shade) { // dark gradient so text stays readable
    for (const [where, a] of Object.entries(look.shade)) {
      const g = where === 'top' ? ctx.createLinearGradient(0, 0, 0, H * 0.4) : ctx.createLinearGradient(0, H, 0, H * 0.55);
      g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
  }
  if (look.bars) { // cinema bars slide in
    const h = look.bars * ease.out(clamp(t / 0.6));
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, h); ctx.fillRect(0, H - h, W, h);
  }
  ctx.restore();
  if (look.grain) grain(ctx, look.grain, t);
}

// ---------- text ----------
function fontOf(l, size) { return `${l.style || ''} ${l.weight || 400} ${size}px ${l.font || FONT.sans}`.trim(); }
function fillStyleOf(ctx, l, y, size) {
  if (l.color === 'gold') {
    const g = ctx.createLinearGradient(0, y - size, 0, y + size * 0.1);
    g.addColorStop(0, '#fff3c4'); g.addColorStop(0.45, '#f2c86b'); g.addColorStop(1, '#b8812e'); return g;
  }
  return l.color || '#fff';
}
function textOf(l, values) {
  let s = l.key ? (values[l.key] ?? '') : (l.text ?? '');
  if (l.upper) s = String(s).toUpperCase();
  return String(s);
}
// Entrance and exit of a text or sticker layer: returns false when it is not visible.
function enter(ctx, l, t, ax, ay) {
  if (t < (l.at || 0)) return false;
  if (l.until != null && t >= l.until + (l.out ? 0.25 : 0)) return false;
  const dur = l.dur || (l.anim === 'impact' ? 0.28 : 0.55);
  const p = clamp((t - (l.at || 0)) / dur);
  let a = 1;
  switch (l.anim) {
    case 'fade': a = ease.out(p); break;
    case 'pop': { a = clamp(p * 3); const s = mix(0.4, 1, ease.back(p)); ctx.translate(ax, ay); ctx.scale(s, s); ctx.translate(-ax, -ay); break; }
    case 'impact': { a = clamp(p * 4); const s = mix(2.4, 1, ease.outQuint(p)); ctx.translate(ax, ay); ctx.scale(s, s); ctx.translate(-ax, -ay); break; }
    case 'rise': a = ease.out(p); ctx.translate(0, 90 * (1 - ease.outQuint(p))); break;
    case 'drop': a = ease.out(p); ctx.translate(0, -90 * (1 - ease.outQuint(p))); break;
    case 'slide-left': a = ease.out(p); ctx.translate(W * 0.6 * (1 - ease.outQuint(p)), 0); break;
    case 'slide-right': a = ease.out(p); ctx.translate(-W * 0.6 * (1 - ease.outQuint(p)), 0); break;
    case 'zoom-out': { a = ease.out(p); const s = mix(1.25, 1, ease.out(p)); ctx.translate(ax, ay); ctx.scale(s, s); ctx.translate(-ax, -ay); break; }
    default: break;
  }
  if (l.until != null && l.out && t > l.until) {
    const q = clamp((t - l.until) / 0.25);
    if (l.out === 'up') ctx.translate(0, -120 * ease.in(q));
    if (l.out === 'zoom') { const s = 1 + 0.6 * q; ctx.translate(ax, ay); ctx.scale(s, s); ctx.translate(-ax, -ay); }
    a *= 1 - q;
  }
  if (l.pulse) { const s = 1 + 0.04 * Math.sin((t - (l.at || 0)) * Math.PI * 2 * l.pulse); ctx.translate(ax, ay); ctx.scale(s, s); ctx.translate(-ax, -ay); }
  ctx.globalAlpha *= a;
  return true;
}

function drawText(ctx, l, t, values) {
  const text = textOf(l, values);
  if (!text) return;
  ctx.save();
  let size = l.size;
  ctx.font = fontOf(l, size);
  const spacing = l.spacing || 0;
  const widthOf = (s) => ctx.measureText(s).width + spacing * Math.max(0, s.length - 1);
  if (l.fit) while (size > 18 && Math.max(...text.split('\n').map(widthOf)) > l.fit) { size -= 4; ctx.font = fontOf(l, size); }
  const rows = text.split('\n'), lh = (l.lineHeight || 1.08) * size;
  const ax = l.x, ay = l.y - size * 0.35 + (rows.length - 1) * lh / 2;
  if (!enter(ctx, l, t, ax, ay)) { ctx.restore(); return; }
  if (l.rotate) { ctx.translate(ax, ay); ctx.rotate(l.rotate * Math.PI / 180); ctx.translate(-ax, -ay); }
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  const p = clamp((t - (l.at || 0)) / (l.dur || 0.55));
  const total = text.length;
  let shown = total;
  if (l.anim === 'type') shown = Math.floor(total * clamp((t - (l.at || 0)) / (l.dur || 1)));
  let counted = 0;
  rows.forEach((row, ri) => {
    const w = widthOf(row), y = l.y + ri * lh;
    const x0 = l.align === 'left' ? l.x : l.align === 'right' ? l.x - w : l.x - w / 2;
    // Highlight box behind the words.
    if (l.box) {
      const bx = l.box, px = bx.padX ?? size * 0.35, py = bx.padY ?? size * 0.18;
      const bw = l.anim === 'wipe' ? (w + px * 2) * ease.outQuint(p) : w + px * 2;
      ctx.save(); ctx.fillStyle = bx.color; if (bx.shadow) { ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8; }
      roundRect(ctx, x0 - px, y - size * 0.82 - py, bw, size * 1.0 + py * 2, bx.radius ?? 12); ctx.fill(); ctx.restore();
      if (l.anim === 'wipe') { ctx.save(); ctx.beginPath(); ctx.rect(x0 - px, y - size * 1.4, bw, size * 2); ctx.clip(); }
    }
    if (l.shadow) { ctx.shadowColor = l.shadow; ctx.shadowBlur = l.shadowBlur ?? 30; ctx.shadowOffsetY = l.shadowY ?? 6; }
    ctx.fillStyle = fillStyleOf(ctx, l, y, size);
    if (l.stroke) { ctx.strokeStyle = l.stroke; ctx.lineWidth = l.strokeWidth || 4; ctx.lineJoin = 'round'; }
    // Draw letter by letter (needed for spacing, the letters animation and typing).
    let x = x0;
    for (let i = 0; i < row.length; i++, counted++) {
      const ch = row[i], cw = ctx.measureText(ch).width;
      if (counted >= shown) break;
      ctx.save();
      if (l.anim === 'letters') {
        const q = ease.outQuint(clamp((t - (l.at || 0) - counted * (l.stagger ?? 0.045)) / 0.45));
        if (q <= 0) { ctx.restore(); x += cw + spacing; continue; }
        ctx.globalAlpha *= clamp(q * 1.5); ctx.translate(0, (1 - q) * size * 0.6);
      }
      if (l.anim === 'write') { // handwriting reveal: letters fade in left to right
        const q = clamp((t - (l.at || 0)) / (l.dur || 1.2) * (total + 4) - counted);
        ctx.globalAlpha *= clamp(q);
      }
      if (l.fill !== false) ctx.fillText(ch, x, y);
      if (l.stroke) { ctx.shadowColor = 'transparent'; ctx.strokeText(ch, x, y); }
      ctx.restore();
      x += cw + spacing;
    }
    if (l.box && l.anim === 'wipe') ctx.restore();
    counted++; // the line break
  });
  ctx.restore();
}

function drawSticker(ctx, l, t) {
  ctx.save();
  const ax = l.x + l.w / 2, ay = l.y + l.h / 2;
  if (!enter(ctx, l, t, ax, ay)) { ctx.restore(); return; }
  if (l.rotate) { ctx.translate(ax, ay); ctx.rotate(l.rotate * Math.PI / 180); ctx.translate(-ax, -ay); }
  if (l.shadow) { ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 12; }
  ctx.fillStyle = l.color || '#fff';
  if (l.shape === 'circle') { ctx.beginPath(); ctx.arc(ax, ay, Math.min(l.w, l.h) / 2, 0, Math.PI * 2); }
  else if (l.shape === 'line') { ctx.fillRect(l.x, l.y, l.w * (l.grow ? ease.outQuint(clamp((t - (l.at || 0)) / 0.6)) : 1), l.h); ctx.restore(); return; }
  else roundRect(ctx, l.x, l.y, l.w, l.h, l.radius || 0);
  if (l.fill !== false) ctx.fill();
  if (l.stroke) { ctx.shadowColor = 'transparent'; ctx.strokeStyle = l.stroke; ctx.lineWidth = l.strokeWidth || 4; ctx.stroke(); }
  ctx.restore();
}

function drawRec(ctx, l, t) {
  if (t < (l.at || 0)) return;
  ctx.save();
  ctx.fillStyle = '#fff'; ctx.font = `700 40px ${FONT.mono}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 8;
  if (Math.floor(t * 2) % 2 === 0) { ctx.fillStyle = '#ff3b30'; ctx.beginPath(); ctx.arc(110, 170, 16, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = '#fff'; ctx.fillText('REC', 140, 172);
  const s = Math.floor(t) + (l.start || 0), tc = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':');
  ctx.textAlign = 'right'; ctx.fillText(tc + ':' + String(Math.floor((t % 1) * 30)).padStart(2, '0'), W - 90, 172);
  // corner marks
  ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 5; const m = 70, k = 70;
  for (const [x, y, dx, dy] of [[m, m + 40, 1, 1], [W - m, m + 40, -1, 1], [m, H - m - 40, 1, -1], [W - m, H - m - 40, -1, -1]]) {
    ctx.beginPath(); ctx.moveTo(x, y + dy * k); ctx.lineTo(x, y); ctx.lineTo(x + dx * k, y); ctx.stroke();
  }
  if (l.label) { ctx.textAlign = 'left'; ctx.font = `700 34px ${FONT.mono}`; ctx.fillText(l.label, 110, H - 150); }
  ctx.restore();
}

function drawParticles(ctx, l, t) {
  if (t < (l.at || 0) || (l.until != null && t > l.until)) return;
  ctx.save();
  const n = l.count || 70;
  for (let i = 0; i < n; i++) {
    if (l.type === 'snow') {
      const speed = 70 + rand(i) * 130, r = 2.5 + rand(i + 9) * 7, x0 = rand(i + 3) * W;
      const y = ((rand(i + 5) * H + t * speed) % (H + 40)) - 20, x = x0 + Math.sin(t * 1.2 + i) * 24;
      ctx.globalAlpha = 0.35 + rand(i + 7) * 0.6; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    } else if (l.type === 'sparkles' || l.type === 'confetti') {
      const top = l.top ?? 0, bottom = l.bottom ?? H;
      const x = rand(i + 21) * W, y0 = top + rand(i + 33) * (bottom - top);
      if (l.type === 'confetti') {
        const local = t - (l.at || 0), y = y0 - H * 0.6 + local * (300 + rand(i) * 400), rot = local * (3 + rand(i + 1) * 6);
        const cols = l.colors || ['#ffd166', '#ef476f', '#06d6a0', '#118ab2', '#ffffff'];
        ctx.save(); ctx.translate(x + Math.sin(local * 2 + i) * 30, y); ctx.rotate(rot); ctx.fillStyle = cols[i % cols.length];
        ctx.fillRect(-9, -5, 18, 10); ctx.restore();
      } else {
        const tw = 0.5 + 0.5 * Math.sin(t * (2 + rand(i) * 3) + i * 1.7), s = (8 + rand(i + 2) * 18) * tw;
        if (s < 1) continue;
        ctx.globalAlpha = 0.35 + 0.65 * tw; ctx.fillStyle = l.color || '#ffe7a3';
        ctx.beginPath(); ctx.moveTo(x, y0 - s); ctx.quadraticCurveTo(x, y0, x + s, y0); ctx.quadraticCurveTo(x, y0, x, y0 + s);
        ctx.quadraticCurveTo(x, y0, x - s, y0); ctx.quadraticCurveTo(x, y0, x, y0 - s); ctx.fill();
      }
    }
  }
  ctx.restore();
}

// ---------- frame ----------
// src(slotId, localSeconds) -> { img, w, h } or null. mode 'edit' marks empty photo places.
export function drawFrame(ctx, tpl, src, values, t, mode = 'export') {
  compareSrc = src;
  ctx.save();
  ctx.fillStyle = tpl.background || '#000'; ctx.fillRect(0, 0, W, H);
  // Beat shakes move the whole picture for a moment.
  let sx = 0, sy = 0, sz = 1;
  for (const b of tpl.beats || []) {
    const d = t - b;
    if (d >= 0 && d < 0.3) { const a = (1 - d / 0.3); sx += (rand(b * 31 + Math.floor(t * 60)) - 0.5) * 36 * a; sy += (rand(b * 17 + Math.floor(t * 60)) - 0.5) * 36 * a; sz += 0.05 * a * a; }
  }
  ctx.translate(W / 2 + sx, H / 2 + sy); ctx.scale(sz, sz); ctx.translate(-W / 2, -H / 2);
  if (tpl.backdrop) blurred(ctx, src(tpl.backdrop.slot, t), -40, -40, W + 80, H + 80, tpl.backdrop.darken ?? 0.35);
  for (const { shot, local } of activeShots(tpl, t)) drawShot(ctx, shot, t - shot.at, shot.slot ? src(shot.slot, local) : null, mode, tpl, values);
  ctx.restore();
  applyLook(ctx, tpl.look, t, tpl.duration);
  for (const l of tpl.layers || []) {
    if (l.type === 'text') drawText(ctx, l, t, values);
    else if (l.type === 'sticker') drawSticker(ctx, l, t);
    else if (l.type === 'rec') drawRec(ctx, l, t);
    else if (l.type === 'snow' || l.type === 'sparkles' || l.type === 'confetti') drawParticles(ctx, l, t);
    else if (l.type === 'flash') { const f = 1 - clamp((t - l.at) / (l.dur || 0.3)); if (t >= l.at && f > 0) { ctx.save(); ctx.globalAlpha = f * (l.alpha ?? 0.9); ctx.fillStyle = l.color || '#fff'; ctx.fillRect(0, 0, W, H); ctx.restore(); } }
  }
  // Soft fade to black at the very end so the video loops nicely.
  const tail = clamp((t - (tpl.duration - 0.3)) / 0.3);
  if (tail > 0 && tpl.fadeOut !== false) { ctx.save(); ctx.globalAlpha = tail; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); ctx.restore(); }
}
