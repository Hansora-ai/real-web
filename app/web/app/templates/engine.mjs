// Video templates: draws one frame of a template at time t on a 1080x1920 canvas.
// The same function draws the live preview and every frame of the export, so what people see is what they save.
// Nothing here calls a server: photos stay on the phone.

export const W = 1080, H = 1920, FPS = 30;

const FONT_FILES = [
  ['HS Typewriter', 'courier-prime-latin-400-normal.woff2', '400', 'normal'],
  ['HS Typewriter', 'courier-prime-latin-700-normal.woff2', '700', 'normal'],
  ['HS Script', 'caveat-latin-700-normal.woff2', '700', 'normal'],
  ['HS Serif', 'playfair-display-latin-700-normal.woff2', '700', 'normal'],
  ['HS Serif', 'playfair-display-latin-400-italic.woff2', '400', 'italic'],
  ['HS Display', 'anton-latin-400-normal.woff2', '400', 'normal'],
];
let fontsReady = null;
export function loadFonts(base = '/app/templates/fonts/') {
  if (!fontsReady) fontsReady = Promise.all(FONT_FILES.map(async ([family, file, weight, style]) => {
    const face = new FontFace(family, `url(${base}${file})`, { weight, style });
    await face.load(); document.fonts.add(face);
  })).catch(() => {});
  return fontsReady;
}

const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
const ease = {
  out: (x) => 1 - Math.pow(1 - x, 3),
  back: (x) => { const c = 1.6; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); },
  inOut: (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
};
// 0 before the layer starts, 1 when its entrance is finished.
const progress = (l, t) => clamp((t - (l.at || 0)) / (l.dur || 0.6));

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r || 0, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function shapePath(ctx, l) {
  if (l.shape === 'arch') {
    const r = l.w / 2;
    ctx.beginPath();
    ctx.moveTo(l.x, l.y + l.h); ctx.lineTo(l.x, l.y + r); ctx.arc(l.x + r, l.y + r, r, Math.PI, 0);
    ctx.lineTo(l.x + l.w, l.y + l.h); ctx.closePath();
  } else if (l.shape === 'circle') {
    ctx.beginPath(); ctx.arc(l.x + l.w / 2, l.y + l.h / 2, Math.min(l.w, l.h) / 2, 0, Math.PI * 2);
  } else roundRect(ctx, l.x, l.y, l.w, l.h, l.radius || 0);
}

// Entrance animations: every layer type uses the same set.
function enter(ctx, l, t) {
  const p = progress(l, t);
  if (p <= 0) return false;
  const cx = l.x + (l.w || 0) / 2, cy = l.y + (l.h || 0) / 2;
  let a = 1;
  switch (l.anim) {
    case 'fade': a = ease.out(p); break;
    case 'pop': { a = clamp(p * 2.5); const s = 0.82 + 0.18 * ease.back(p); ctx.translate(cx, cy); ctx.scale(s, s); ctx.translate(-cx, -cy); break; }
    case 'stamp': { a = clamp(p * 2); const s = 1 + 0.35 * (1 - ease.out(p)); ctx.translate(cx, cy); ctx.scale(s, s); ctx.translate(-cx, -cy); break; }
    case 'rise': a = ease.out(p); ctx.translate(0, 70 * (1 - ease.out(p))); break;
    case 'drop': a = ease.out(p); ctx.translate(0, -90 * (1 - ease.out(p))); break;
    case 'slide-left': a = ease.out(p); ctx.translate(140 * (1 - ease.out(p)), 0); break;
    case 'slide-up': ctx.translate(0, (H - l.y) * (1 - ease.out(p))); break;
    default: break; // 'type' and 'write' are handled by the text drawer
  }
  ctx.globalAlpha *= a;
  return true;
}

function drawCover(ctx, img, l, t, duration) {
  const iw = img.naturalWidth || img.videoWidth || img.width, ih = img.naturalHeight || img.videoHeight || img.height;
  if (!iw || !ih) return;
  // Slow Ken Burns zoom while the template plays.
  const z = l.kenburns === false ? 1 : 1 + 0.07 * clamp((t - (l.at || 0)) / Math.max(1, duration - (l.at || 0)));
  const s = Math.max(l.w / iw, l.h / ih) * z, w = iw * s, h = ih * s;
  const fx = l.focus ? l.focus[0] : 0.5, fy = l.focus ? l.focus[1] : 0.5;
  ctx.drawImage(img, l.x + (l.w - w) * fx, l.y + (l.h - h) * fy, w, h);
}

function drawPhoto(ctx, l, t, tpl, media, mode) {
  ctx.save();
  if (!enter(ctx, l, t)) { ctx.restore(); return; }
  if (l.rotate) { const cx = l.x + l.w / 2, cy = l.y + l.h / 2; ctx.translate(cx, cy); ctx.rotate(l.rotate * Math.PI / 180); ctx.translate(-cx, -cy); }
  if (l.frame) { // polaroid / white border
    const f = l.frame;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.22)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 12;
    ctx.fillStyle = f.color || '#fff';
    roundRect(ctx, l.x - f.pad, l.y - f.pad, l.w + f.pad * 2, l.h + f.pad + (f.bottom || f.pad), f.radius || 6); ctx.fill();
    ctx.restore();
  } else if (l.shadow) {
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.28)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 18;
    ctx.fillStyle = '#000'; shapePath(ctx, l); ctx.fill(); ctx.restore();
  }
  ctx.save();
  shapePath(ctx, l); ctx.clip();
  const img = media[l.slot];
  if (img) drawCover(ctx, img, l, t, tpl.duration);
  else {
    ctx.fillStyle = tpl.emptyColor || '#d9d3c7'; ctx.fillRect(l.x, l.y, l.w, l.h);
    if (mode === 'edit') { // where to tap: a "+" and the photo number
      const n = tpl.slots.indexOf(l.slot) + 1, cx = l.x + l.w / 2, cy = l.y + l.h / 2, r = Math.min(l.w, l.h) * 0.16;
      ctx.fillStyle = 'rgba(0,0,0,.28)';
      ctx.fillRect(cx - r, cy - r * 0.12, r * 2, r * 0.24); ctx.fillRect(cx - r * 0.12, cy - r, r * 0.24, r * 2);
      ctx.font = `700 ${Math.round(r * 0.7)}px "HS Typewriter", monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.fillText(String(n), cx, cy + r * 1.3);
    }
  }
  ctx.restore();
  ctx.restore();
}

function lines(ctx, text, max) {
  if (!max) return String(text).split('\n');
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const next = line ? line + ' ' + word : word;
      if (line && ctx.measureText(next).width > max) { out.push(line); line = word; } else line = next;
    }
    out.push(line);
  }
  return out;
}

function drawText(ctx, l, t, values) {
  let text = l.key ? (values[l.key] ?? '') : l.text;
  if (!text) return;
  if (l.upper) text = text.toUpperCase();
  ctx.save();
  if (!enter(ctx, l, t)) { ctx.restore(); return; }
  ctx.font = `${l.style || ''} ${l.weight || 400} ${l.size}px ${l.font}`.trim();
  ctx.fillStyle = l.color || '#111'; ctx.textAlign = l.align || 'left'; ctx.textBaseline = 'alphabetic';
  if (l.spacing && 'letterSpacing' in ctx) ctx.letterSpacing = l.spacing + 'px';
  if (l.shadow) { ctx.shadowColor = l.shadow; ctx.shadowBlur = 24; ctx.shadowOffsetY = 6; }
  // Big words shrink to fit their box instead of running off the screen.
  if (l.fit) { let s = l.size; while (s > 20 && ctx.measureText(text).width > l.fit) { s -= 4; ctx.font = `${l.style || ''} ${l.weight || 400} ${s}px ${l.font}`.trim(); } }
  const rows = lines(ctx, text, l.maxWidth), lh = (l.lineHeight || 1.15) * l.size;
  const p = progress(l, t);
  if (l.anim === 'type') { // typewriter: characters appear one by one
    let left = Math.floor(text.length * clamp(p));
    rows.forEach((row, i) => { const part = row.slice(0, Math.max(0, left)); left -= row.length + 1; if (part) ctx.fillText(part, l.x, l.y + i * lh); });
  } else if (l.anim === 'write') { // handwriting: revealed left to right
    const widths = rows.map((r) => ctx.measureText(r).width), wmax = Math.max(...widths);
    const x0 = l.align === 'center' ? l.x - wmax / 2 : l.align === 'right' ? l.x - wmax : l.x;
    ctx.beginPath(); ctx.rect(x0 - 40, l.y - l.size * 1.4, (wmax + 80) * ease.inOut(p), lh * rows.length + l.size * 1.2); ctx.clip();
    rows.forEach((row, i) => ctx.fillText(row, l.x, l.y + i * lh));
  } else rows.forEach((row, i) => ctx.fillText(row, l.x, l.y + i * lh));
  ctx.restore();
}

function drawShape(ctx, l, t) {
  ctx.save();
  if (!enter(ctx, l, t)) { ctx.restore(); return; }
  if (l.shadow) { ctx.shadowColor = 'rgba(0,0,0,.25)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 10; }
  ctx.fillStyle = l.color; shapePath(ctx, l); ctx.fill();
  if (l.stroke) { ctx.shadowColor = 'transparent'; ctx.strokeStyle = l.stroke; ctx.lineWidth = l.lineWidth || 3; ctx.stroke(); }
  ctx.restore();
}

// Fixed pseudo-random numbers, so the snow and grain look the same in the preview and the export.
function rand(i) { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
function drawSnow(ctx, l, t) {
  ctx.save(); ctx.fillStyle = l.color || '#fff';
  for (let i = 0; i < (l.count || 70); i++) {
    const speed = 90 + rand(i) * 140, r = 3 + rand(i + 9) * 7, x0 = rand(i + 3) * W;
    const y = ((rand(i + 5) * H + t * speed) % (H + 40)) - 20, x = x0 + Math.sin(t * 1.3 + i) * 22;
    ctx.globalAlpha = 0.35 + rand(i + 7) * 0.55; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
function drawSparkles(ctx, l, t) {
  ctx.save(); ctx.fillStyle = l.color || '#ffd98a';
  for (let i = 0; i < (l.count || 18); i++) {
    const x = rand(i + 21) * W, y = (l.top || 0) + rand(i + 33) * ((l.bottom || H) - (l.top || 0));
    const tw = 0.5 + 0.5 * Math.sin(t * (2 + rand(i) * 3) + i * 1.7), s = (6 + rand(i + 2) * 14) * tw;
    if (s < 1) continue;
    ctx.globalAlpha = 0.4 + 0.6 * tw; ctx.beginPath();
    ctx.moveTo(x, y - s); ctx.lineTo(x + s * 0.25, y - s * 0.25); ctx.lineTo(x + s, y); ctx.lineTo(x + s * 0.25, y + s * 0.25);
    ctx.lineTo(x, y + s); ctx.lineTo(x - s * 0.25, y + s * 0.25); ctx.lineTo(x - s, y); ctx.lineTo(x - s * 0.25, y - s * 0.25); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
let grainTile = null;
function drawGrain(ctx, l) {
  if (!grainTile) {
    grainTile = document.createElement('canvas'); grainTile.width = grainTile.height = 180;
    const g = grainTile.getContext('2d'), d = g.createImageData(180, 180);
    for (let i = 0; i < d.data.length; i += 4) { const v = rand(i) * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 22; }
    g.putImageData(d, 0, 0);
  }
  ctx.save(); ctx.globalAlpha = l.amount ?? 0.6; ctx.fillStyle = ctx.createPattern(grainTile, 'repeat'); ctx.fillRect(0, 0, W, H); ctx.restore();
}

// mode: 'edit' shows where to tap for photos; 'export' draws the finished video.
export function drawFrame(ctx, tpl, media, values, t, mode = 'export') {
  ctx.save();
  ctx.fillStyle = tpl.background || '#000'; ctx.fillRect(0, 0, W, H);
  if (tpl.gradient) { const g = ctx.createRadialGradient(W / 2, H * 0.45, 80, W / 2, H / 2, H * 0.75); tpl.gradient.forEach(([at, c]) => g.addColorStop(at, c)); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
  // Gentle camera move over the whole video.
  const cam = tpl.camera ? 1 + (tpl.camera - 1) * ease.inOut(clamp(t / tpl.duration)) : 1;
  ctx.translate(W / 2, H / 2); ctx.scale(cam, cam); ctx.translate(-W / 2, -H / 2);
  for (const l of tpl.layers) {
    if (l.until && t > l.until) continue;
    if (l.type === 'photo') drawPhoto(ctx, l, t, tpl, media, mode);
    else if (l.type === 'text') drawText(ctx, l, t, values);
    else if (l.type === 'shape') drawShape(ctx, l, t);
    else if (l.type === 'snow') drawSnow(ctx, l, t);
    else if (l.type === 'sparkles') drawSparkles(ctx, l, t);
  }
  ctx.restore();
  if (tpl.grain) drawGrain(ctx, { amount: tpl.grain });
  // Fade out at the very end, so the video loops softly.
  const tail = clamp((t - (tpl.duration - 0.35)) / 0.35);
  if (tail > 0 && tpl.fadeOut !== false) { ctx.save(); ctx.globalAlpha = tail * 0.85; ctx.fillStyle = tpl.background || '#000'; ctx.fillRect(0, 0, W, H); ctx.restore(); }
}

// Which photo was tapped in the editor (canvas coordinates 0..W, 0..H).
export function slotAt(tpl, x, y) {
  for (let i = tpl.layers.length - 1; i >= 0; i--) {
    const l = tpl.layers[i];
    if (l.type === 'photo' && x >= l.x && x <= l.x + l.w && y >= l.y && y <= l.y + l.h) return l.slot;
  }
  return null;
}
