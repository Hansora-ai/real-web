// The video templates. Each one is a design that draws a frame from the user's shots (photos or videos, in the
// order and length set in the editor) and its texts. Sample media was made with Hansora for the gallery previews.
// Fields of a template:
//   min/max: how many clips it takes (always equal: every template takes an exact number); samples: the clips shown in the preview; shot: seconds per clip;
//   intro/outro: seconds before the first clip and after the last; keep: which clips stay on screen (project.mjs);
//   fields: the texts the user can change; draw(ctx, f): one frame (f comes from project.mjs frameInfo).
import {
  W, H, FONT, clamp, mix, span, ease, rand, roundRect, around, cover, photo, push, blurred, paper, grain, vignette, shade,
  tape, text, reveal, typed, scribble, snow, sparkle, piecePath,
} from './engine.mjs';

// Sample clips, music and gallery previews are served by hansora.co (not inside the app, to keep the download small).
// The site sends Access-Control-Allow-Origin: *, so the clips can be drawn into the export canvas.
export const MEDIA_BASE = 'https://hansora.co/templates-media/';

// Warm light drifting over the picture.
function leak(ctx, t, a = 1) {
  const x = W * (0.2 + 0.6 * (0.5 + 0.5 * Math.sin(t * 0.6))), y = H * (0.2 + 0.25 * Math.cos(t * 0.45));
  const g = ctx.createRadialGradient(x, y, 0, x, y, W * 0.95);
  g.addColorStop(0, `rgba(255,150,70,${0.3 * a})`); g.addColorStop(0.5, `rgba(255,70,90,${0.1 * a})`); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore();
}
const last = (f) => clamp(f.cur, 0, f.n - 1);
function pill(ctx, label, x, y, o = {}) {
  ctx.save(); ctx.font = `800 ${o.size || 40}px ${FONT.sans}`;
  const w = ctx.measureText(label).width + (o.pad || 70) * 2, h = (o.size || 40) * 2.2;
  ctx.fillStyle = o.bg || '#111'; roundRect(ctx, x - w / 2, y - h / 2, w, h, h / 2); ctx.fill();
  ctx.fillStyle = o.color || '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, x, y + 2);
  ctx.restore();
}
// Media cut out by big letters (an offscreen canvas, reused).
let maskCanvas = null;
function mediaInText(ctx, m, word, cx, cy, size, scale, zoom) {
  if (!maskCanvas) { maskCanvas = document.createElement('canvas'); maskCanvas.width = W; maskCanvas.height = H; }
  const g = maskCanvas.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, W, H);
  cover(g, m, 0, 0, W, H, zoom);
  g.globalCompositeOperation = 'destination-in';
  g.translate(cx, cy); g.scale(scale, scale); g.translate(-cx, -cy);
  g.font = `400 ${size}px ${FONT.impact}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#000';
  g.fillText(word, cx, cy);
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over';
  ctx.drawImage(maskCanvas, 0, 0);
}
function fitSize(ctx, s, font, weight, max, start) {
  let size = start; ctx.save();
  for (; size > 40; size -= 6) { ctx.font = `${weight} ${size}px ${font}`; if (ctx.measureText(s).width <= max) break; }
  ctx.restore(); return size;
}

export const TEMPLATES = [
  // 1 ─ Photos fly in big, then settle into a numbered grid on paper.
  {
    id: 'monthly-dump', name: 'Monthly dump', category: 'Recap', music: 'golden-hour.mp3',
    min: 9, max: 9, shot: 0.9, intro: 0.7, outro: 1.9, keep: 'past',
    samples: ['cappuccino.jpg', 'snowstreet.jpg', 'candles.jpg', 'market.jpg', 'cheers.jpg', 'socks.jpg', 'taxi.jpg', 'skates.jpg', 'tree.jpg'],
    fields: [{ key: 'left', label: 'Top left', value: '// my december' }, { key: 'right', label: 'Top right', value: 'moments' }, { key: 'end', label: 'Ending', value: 'see you next month' }],
    draw(ctx, f) {
      paper(ctx, '#f1ede6');
      const out = ease.inOut(span(f.t, f.outroAt, f.outroAt + 0.8));
      const rows = Math.ceil(f.n / 3), cw = 296, ch = 296, gx = 24, gy = 84;
      const gw = 3 * cw + 2 * gx, x0 = (W - gw) / 2, gh = rows * ch + (rows - 1) * gy, y0 = (H - gh) / 2 + 30;
      ctx.save(); around(ctx, W / 2, y0, 0, 1 - 0.1 * out); ctx.translate(0, -50 * out);
      text(ctx, typed(f.v.left, span(f.t, 0.05, 0.6)), x0, y0 - 70, { font: FONT.mono, size: 34, color: '#2b2722', align: 'left' });
      text(ctx, typed(f.v.right, span(f.t, 0.3, 0.7)), x0 + gw, y0 - 70, { font: FONT.mono, size: 34, color: '#2b2722', align: 'right' });
      for (let i = 0; i < f.n; i++) {
        const c = i % 3, r = Math.floor(i / 3), cx = x0 + c * (cw + gx), cy = y0 + r * (ch + gy);
        const lt = f.lt(i);
        if (lt < 0) { ctx.fillStyle = 'rgba(60,50,40,.06)'; ctx.fillRect(cx, cy, cw, ch); continue; }
        const big = Math.min(0.55, f.dur(i) * 0.5), q = ease.inOut(span(lt, big, big + 0.45));
        const bw = 860, bh = 1146, bx = (W - bw) / 2, by = (H - bh) / 2;
        const inn = ease.out(span(lt, 0, 0.2));
        photo(ctx, f.m(i), mix(bx, cx, q), mix(by, cy, q), mix(bw, cw, q), mix(bh, ch, q),
          { radius: mix(18, 4, q), shadow: 1 - q * 0.85, alpha: inn, scale: mix(1.06, 1, inn), zoom: push(f.p(i), 0.06) });
        text(ctx, `( ${i + 1} )`, cx + cw / 2, cy + ch + 46, { font: FONT.mono, size: 28, color: '#5b534a', alpha: q });
      }
      ctx.restore();
      reveal(ctx, f.v.end, W / 2, H - 130, span(f.t, f.outroAt + 0.3, f.outroAt + 1.1), { font: FONT.serif, style: 'italic', size: 62, color: '#2b2722', fit: 960 });
      grain(ctx, 0.25, f.t);
    },
  },

  // 2 ─ A film strip rolls through the clips.
  {
    id: 'film-roll', name: 'Film roll', category: 'Vlog', music: 'slow-sunday.mp3',
    min: 6, max: 6, shot: 1.3, intro: 0.8, outro: 1.6, keep: 'window',
    samples: ['miami.mp4', 'beach.jpg', 'van.jpg', 'rooftop.jpg', 'mountain.jpg', 'festival.jpg'],
    fields: [{ key: 'title', label: 'Title', value: 'in moments' }, { key: 'date', label: 'Date', value: 'SUMMER 2026' }],
    draw(ctx, f) {
      ctx.fillStyle = '#0c0b0a'; ctx.fillRect(0, 0, W, H);
      const P = 600, FW = 660, FH = 520, cy = H / 2 + 60;
      let pos;
      if (f.cur < 0) pos = -1.4 + 1.4 * ease.outQuint(f.introP);
      else if (f.cur >= f.n) pos = f.n - 1;
      else pos = f.cur + (f.cur < f.n - 1 ? ease.inOut(span(f.lt(f.cur), f.dur(f.cur) - 0.35, f.dur(f.cur))) : 0);
      ctx.save(); around(ctx, W / 2, cy, -3);
      ctx.fillStyle = '#1b1612'; ctx.fillRect(W / 2 - 400, -200, 800, H + 400);
      const off = ((pos * P) % 70 + 70) % 70;
      ctx.fillStyle = '#0c0b0a';
      for (let y = -200 - off; y < H + 200; y += 70) { roundRect(ctx, W / 2 - 382, y, 34, 44, 7); ctx.fill(); roundRect(ctx, W / 2 + 348, y, 34, 44, 7); ctx.fill(); }
      for (let k = Math.floor(pos) - 2; k <= Math.ceil(pos) + 2; k++) {
        const y = cy + (k - pos) * P - FH / 2;
        if (k < 0 || k >= f.n) { ctx.fillStyle = '#120f0c'; ctx.fillRect(W / 2 - FW / 2, y, FW, FH); continue; }
        const near = 1 - clamp(Math.abs(k - pos));
        photo(ctx, f.m(k), W / 2 - FW / 2, y, FW, FH, { zoom: push(f.p(k), 0.07), dim: 0.55 * (1 - near) });
        text(ctx, `▸ ${k + 1}A`, W / 2 - 330, y - 22, { font: FONT.mono, weight: 700, size: 24, color: '#e8892a', align: 'left' });
        text(ctx, 'HS 400', W / 2 + 330, y - 22, { font: FONT.mono, weight: 700, size: 24, color: '#e8892a', align: 'right' });
      }
      ctx.restore();
      leak(ctx, f.t, 0.9);
      reveal(ctx, f.v.title, W / 2, 250, span(f.t, 0.2, 1.4), { font: FONT.elegant, size: 150, color: '#fff', shadow: true, fit: 980 });
      text(ctx, f.v.date, W / 2, H - 150, { font: FONT.mono, weight: 700, size: 36, spacing: 10, color: '#f2e6d0', alpha: span(f.t, 0.5, 1) });
      grain(ctx, 0.5, f.t); vignette(ctx, 0.55);
    },
  },

  // 3 ─ Polaroids drop onto kraft paper with tape.
  {
    id: 'scrapbook', name: 'Scrapbook', category: 'Lifestyle', music: 'slow-sunday.mp3',
    min: 5, max: 5, shot: 1.1, intro: 0.7, outro: 1.8, keep: 'past',
    samples: ['family.jpg', 'birthday.jpg', 'puppy.jpg', 'beach.jpg', 'cheers.jpg'],
    fields: [{ key: 'title', label: 'Title', value: 'best days ever' }, { key: 'note', label: 'Note on the first photo', value: 'summer 26 ♡' }],
    draw(ctx, f) {
      paper(ctx, '#d6c19c', { grain: 0.12, fibers: true });
      const pw = 600, ph = 680;
      for (let k = 0; k < f.n; k++) {
        const lt = f.lt(k); if (lt < 0) continue;
        const q = span(lt, 0, 0.5), e = ease.back(q);
        const cx = W / 2 + (rand(k * 3 + 1) - 0.5) * 300, cy = H / 2 + 80 + (rand(k * 5 + 2) - 0.5) * 380, rot = (rand(k * 7 + 4) - 0.5) * 16;
        ctx.save(); around(ctx, cx, cy, rot + (1 - e) * 8, mix(1.35, 1, e)); ctx.globalAlpha = clamp(q * 3);
        photo(ctx, f.m(k), cx - pw / 2, cy - ph / 2, pw, ph, { border: 26, bottom: 130, color: '#fbfaf6', shadow: mix(1.8, 0.8, e), zoom: push(f.p(k), 0.05) });
        if (k === 0) text(ctx, f.v.note, cx, cy + ph / 2 + 92, { font: FONT.hand, weight: 700, size: 62, color: '#333' });
        tape(ctx, cx + (rand(k) - 0.5) * 120, cy - ph / 2 - 26, 190, 54, (rand(k + 2) - 0.5) * 20);
        ctx.restore();
      }
      reveal(ctx, f.v.title, W / 2, 250, span(f.t, 0.1, 1.0), { font: FONT.hand, weight: 700, size: 130, color: '#2a2218', fit: 980 });
      scribble(ctx, W / 2 - 280, 292, W / 2 + 280, 286, span(f.t, 0.8, 1.4), '#b5452f', 8);
      const end = span(f.t, f.outroAt, f.outroAt + 0.6);
      for (let k = 0; k < 6; k++) { const s = (14 + rand(k) * 16) * ease.back(span(end, k * 0.08, k * 0.08 + 0.5)); if (s > 0.5) sparkle(ctx, 120 + rand(k + 9) * 840, 120 + rand(k + 3) * 260, s, '#fff7e0'); }
      grain(ctx, 0.2, f.t);
    },
  },

  // 4 ─ Each clip assembles from jigsaw pieces.
  {
    id: 'puzzle', name: 'Puzzle reveal', category: 'Trends', music: 'no-limits.mp3',
    min: 4, max: 4, shot: 1.8, videoBoost: 1.1, intro: 0.5, outro: 0.9, keep: 'window',
    samples: ['rooftop.jpg', 'mountain.jpg', 'beach.jpg', 'van.jpg'],
    fields: [{ key: 'title', label: 'Title', value: 'PIECES OF SUMMER' }],
    draw(ctx, f) {
      paper(ctx, '#ecebe6');
      const X = 90, Y = 330, CW = 900, CH = 1200, C = 3, R = 4, pw = CW / C, ph = CH / R;
      const edge = (r, c, horiz) => (rand(r * 17 + c * 5 + (horiz ? 101 : 0)) > 0.5 ? 1 : -1);
      ctx.save(); around(ctx, W / 2, Y + CH / 2, 0, 1 - 0.04 * ease.inOut(f.outroP));
      ctx.fillStyle = 'rgba(0,0,0,.06)'; roundRect(ctx, X, Y, CW, CH, 6); ctx.fill();
      const cur = last(f);
      if (cur > 0) photo(ctx, f.m(cur - 1), X, Y, CW, CH, { zoom: push(f.p(cur - 1), 0.05) });
      const m = f.m(cur), lt = Math.max(0, f.lt(cur));
      const seam = span(lt, 1.05, 1.4);
      if (seam >= 1) photo(ctx, m, X, Y, CW, CH, { zoom: push(f.p(cur), 0.05) });
      else for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
        const k = r * C + c, d = rand(k + cur * 13) * 0.45, q = ease.outQuint(span(lt, d, d + 0.6));
        if (q <= 0) continue;
        const ang = rand(k + 5 + cur) * Math.PI * 2, dist = (1 - q) * 900;
        const px = X + c * pw, py = Y + r * ph;
        const edges = [r ? -edge(r - 1, c, false) : 0, c < C - 1 ? edge(r, c, true) : 0, r < R - 1 ? edge(r, c, false) : 0, c ? -edge(r, c - 1, true) : 0];
        ctx.save();
        ctx.translate(Math.cos(ang) * dist, Math.sin(ang) * dist); around(ctx, px + pw / 2, py + ph / 2, (1 - q) * (rand(k + 9) - 0.5) * 120);
        ctx.globalAlpha = clamp(q * 2.5);
        piecePath(ctx, px, py, pw, ph, edges);
        if (q < 1) { ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 30 * (1 - q); ctx.shadowOffsetY = 14 * (1 - q); ctx.fillStyle = '#ddd'; ctx.fill(); ctx.restore(); }
        ctx.save(); ctx.clip(); cover(ctx, m, X, Y, CW, CH, push(f.p(cur), 0.05)); ctx.restore();
        ctx.strokeStyle = `rgba(255,255,255,${0.7 * (1 - seam)})`; ctx.lineWidth = 3; ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
      reveal(ctx, f.v.title, W / 2, 230, span(f.t, 0, 0.8), { weight: 800, size: 58, spacing: 6, color: '#1d1d1f', fit: 960 });
      text(ctx, `( ${String(cur + 1).padStart(2, '0')} / ${String(f.n).padStart(2, '0')} )`, W / 2, 1650, { font: FONT.mono, size: 34, color: '#55524c' });
    },
  },

  // 5 ─ The product repeats in a 3x3 mosaic, merges into one, then ends on an arch card with the price.
  {
    id: 'product-mosaic', name: 'Product mosaic', category: 'Sell products', music: 'velvet.mp3',
    min: 4, max: 4, shot: 1.4, intro: 1.7, outro: 2.2, keep: 'window', outroAll: true,
    samples: ['perfume.mp4', 'perfume.jpg', 'serum.jpg', 'candle.jpg'],
    fields: [{ key: 'brand', label: 'Brand', value: 'LUMÉ' }, { key: 'line', label: 'Line', value: 'eau de parfum' }, { key: 'price', label: 'Price', value: '$49' }, { key: 'cta', label: 'Button', value: 'Shop now' }],
    draw(ctx, f) {
      const bg = '#e9e1d6';
      if (f.cur < 0) {
        paper(ctx, bg);
        const merge = ease.inOut(span(f.t, 1.05, f.intro));
        const gap = mix(14, 0, merge), mx = mix(36, 0, merge), my = mix(110, 0, merge);
        const tw = (W - mx * 2 - gap * 2) / 3, th = (H - my * 2 - gap * 2) / 3;
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
          const q = ease.back(span(f.t, (r + c) * 0.07, (r + c) * 0.07 + 0.5));
          if (q <= 0) continue;
          const x = mx + c * (tw + gap), y = my + r * (th + gap);
          ctx.save(); around(ctx, x + tw / 2, y + th / 2, 0, mix(0.6, 1, q)); ctx.globalAlpha = clamp(q * 2);
          ctx.beginPath(); ctx.rect(x, y, tw, th); ctx.clip();
          cover(ctx, f.m(0), x, y, tw, th, 1.05);                                       // the same product in every tile
          if (merge > 0) { ctx.globalAlpha *= merge; cover(ctx, f.m(0), 0, 0, W, H, 1.02); } // ...that becomes one picture
          ctx.restore();
        }
        return;
      }
      if (f.cur < f.n) {
        const i = f.cur, lt = f.lt(i);
        if (i > 0 && lt < 0.4) photo(ctx, f.m(i - 1), 0, 0, W, H, { zoom: push(f.p(i - 1)) });
        const q = i > 0 ? ease.outQuint(span(lt, 0, 0.4)) : 1;
        ctx.save(); ctx.beginPath(); ctx.rect(0, H * (1 - q), W, H * q); ctx.clip();
        photo(ctx, f.m(i), 0, 0, W, H, { zoom: push(f.p(i)) * (i === 0 ? 1.02 : 1) }); ctx.restore();
        shade(ctx, 0.45, 0.25);
        text(ctx, f.v.brand, W / 2, 260, { font: FONT.serif, weight: 700, size: 130, spacing: 22, color: '#fff', shadow: true, fit: 960, alpha: span(f.t, f.intro, f.intro + 0.4) });
        text(ctx, f.v.line, W / 2, 340, { font: FONT.serif, style: 'italic', size: 52, color: '#fff', shadow: true, alpha: span(f.t, f.intro + 0.2, f.intro + 0.6) });
        grain(ctx, 0.15, f.t);
        return;
      }
      paper(ctx, bg); // ending card
      const q = ease.outQuint(span(f.t, f.outroAt, f.outroAt + 0.7));
      const aw = 640, ah = 900, ax = (W - aw) / 2, ay = 230 + (1 - q) * 300;
      ctx.save(); ctx.globalAlpha = clamp(q * 1.5);
      ctx.beginPath(); ctx.moveTo(ax, ay + ah); ctx.lineTo(ax, ay + aw / 2); ctx.arc(ax + aw / 2, ay + aw / 2, aw / 2, Math.PI, 0); ctx.lineTo(ax + aw, ay + ah); ctx.closePath();
      ctx.save(); ctx.shadowColor = 'rgba(80,50,20,.25)'; ctx.shadowBlur = 50; ctx.shadowOffsetY = 20; ctx.fillStyle = '#d8cbb8'; ctx.fill(); ctx.restore();
      ctx.clip(); cover(ctx, f.m(0), ax, ay, aw, ah, 1.05 + 0.05 * f.outroP); ctx.restore();
      reveal(ctx, f.v.brand, W / 2, 1290, span(f.t, f.outroAt + 0.3, f.outroAt + 1.0), { font: FONT.serif, weight: 700, size: 110, spacing: 18, color: '#2b241c', fit: 960 });
      text(ctx, f.v.price, W / 2, 1450, { weight: 800, size: 96, color: '#2b241c', alpha: span(f.t, f.outroAt + 0.6, f.outroAt + 0.9) });
      const pq = ease.back(span(f.t, f.outroAt + 0.8, f.outroAt + 1.3));
      if (pq > 0) { ctx.save(); around(ctx, W / 2, 1600, 0, pq); pill(ctx, f.v.cta + '  →', W / 2, 1600, { size: 40, bg: '#2b241c', color: '#f4ede2' }); ctx.restore(); }
    },
  },

  // 6 ─ A search bar types a wish, image results pop in, the first one fills the screen.
  {
    id: 'search', name: 'Search results', category: 'Sell products', music: 'golden-hour.mp3',
    min: 4, max: 4, shot: 0.55, videoBoost: 1, intro: 2.4, outro: 2.3, keep: 'always',
    samples: ['perfume.jpg', 'candle.jpg', 'serum.jpg', 'perfume.mp4'],
    fields: [{ key: 'brand', label: 'Brand', value: 'Maison Lumé' }, { key: 'query', label: 'Search text', value: 'i want to smell like heaven' }, { key: 'end', label: 'Ending', value: 'Found it.' }],
    draw(ctx, f) {
      paper(ctx, '#fbfaf8', { grain: 0.04 });
      const up = 430 * (1 - ease.inOut(span(f.t, 1.9, 2.4)));     // the search starts in the middle, then moves up for the results
      ctx.save(); ctx.translate(0, up);
      text(ctx, f.v.brand, W / 2, 330, { font: FONT.serif, weight: 700, size: 80, color: '#111', fit: 900, alpha: span(f.t, 0, 0.4) });
      const bq = ease.outQuint(span(f.t, 0.2, 0.6));
      ctx.save(); ctx.globalAlpha = bq; ctx.strokeStyle = '#1b1b1b'; ctx.lineWidth = 3; roundRect(ctx, 90, 410, 900, 120, 60); ctx.stroke();
      ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(915, 462, 20, 0, Math.PI * 2); ctx.moveTo(930, 477); ctx.lineTo(948, 495); ctx.stroke(); ctx.restore();
      text(ctx, typed(f.v.query, span(f.t, 0.6, 1.9), f.t), 140, 486, { weight: 600, size: 40, color: '#222', align: 'left', fit: 720, alpha: bq });
      ctx.restore();
      const tabs = ['All', 'Videos', 'Images', 'News', 'Maps'], ta = span(f.t, 1.95, 2.3);
      tabs.forEach((s, k) => {
        const x = 130 + k * 190;
        text(ctx, s, x, 630, { weight: 600, size: 32, color: s === 'Images' ? '#111' : '#8a8a8a', alpha: ta });
        if (s === 'Images') { ctx.fillStyle = `rgba(17,17,17,${ta})`; ctx.fillRect(x - 55, 650, 110, 5); }
      });
      const three = f.n > 4, cols = three ? 3 : 2, cw = three ? 280 : 430, ch = three ? 380 : 520, gap = 30;
      const gx = (W - cols * cw - (cols - 1) * gap) / 2, gy = 720;
      const grow = ease.inOut(span(f.t, f.outroAt + 0.1, f.outroAt + 0.8));
      for (let k = f.n - 1; k >= 0; k--) {
        const q = ease.back(span(f.lt(k), 0, 0.4));
        if (q <= 0) continue;
        let x = gx + (k % cols) * (cw + gap), y = gy + Math.floor(k / cols) * (ch + gap), w = cw, h = ch;
        if (k === 0 && grow > 0) { x = mix(x, 0, grow); y = mix(y, 0, grow); w = mix(w, W, grow); h = mix(h, H, grow); }
        photo(ctx, f.m(k), x, y, w, h, { radius: k === 0 ? mix(26, 0, grow) : 26, scale: mix(0.7, 1, q), alpha: clamp(q * 2), shadow: 0.3 });
      }
      if (grow > 0) {
        shade(ctx, 0, 0.6 * grow);
        reveal(ctx, f.v.end, W / 2, H - 260, span(f.t, f.outroAt + 0.8, f.outroAt + 1.5), { font: FONT.serif, style: 'italic', size: 120, color: '#fff', shadow: true, fit: 960 });
        text(ctx, f.v.brand, W / 2, H - 160, { weight: 600, size: 38, spacing: 6, color: '#fff', upper: true, alpha: span(f.t, f.outroAt + 1.3, f.outroAt + 1.7), fit: 900 });
      }
    },
  },

  // 7 ─ Magazine page: a big hero picture, a strip of all the looks, bold collection text.
  {
    id: 'editorial', name: 'Editorial', category: 'Fashion', music: 'velvet.mp3',
    min: 4, max: 4, shot: 1.2, intro: 0.6, outro: 1.3, keep: 'always',
    samples: ['trench.jpg', 'coat.jpg', 'blackcoat.jpg', 'sneakers.jpg'],
    fields: [{ key: 'brand', label: 'Brand', value: 'atelier nord' }, { key: 'top', label: 'Title', value: 'ESSENTIALS COLLECTION' }, { key: 'sub', label: 'Subtitle', value: 'AUTUMN 2026' }],
    draw(ctx, f) {
      paper(ctx, '#f3f1ec', { grain: 0.05 });
      const HH = 1150, cur = last(f);
      const hero = (i, clipTop = 0) => { ctx.save(); ctx.beginPath(); ctx.rect(0, clipTop, W, HH - clipTop); ctx.clip(); cover(ctx, f.m(i), 0, 0, W, HH, push(f.p(i), 0.07), 0.5, 0.3); ctx.restore(); };
      const lt = f.lt(cur);
      if (cur > 0 && lt < 0.45) hero(cur - 1);
      hero(cur, cur > 0 ? HH * (1 - ease.outQuint(span(lt, 0, 0.45))) : HH * (1 - ease.outQuint(span(f.t, 0, 0.6))));
      const g = ctx.createLinearGradient(0, 0, 0, 320); g.addColorStop(0, 'rgba(0,0,0,.35)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, 320);
      text(ctx, f.v.brand, W / 2, 130, { font: FONT.serif, style: 'italic', size: 58, color: '#fff', shadow: 'rgba(0,0,0,.35)', alpha: span(f.t, 0.3, 0.7) });
      const tw = 300, th = 400, gap = 24, step = tw + gap;
      const target = W / 2 - (cur * step + tw / 2);
      const prev = cur > 0 ? W / 2 - ((cur - 1) * step + tw / 2) : target;
      const ox = mix(prev, target, ease.inOut(span(lt, 0, 0.45)));
      for (let k = 0; k < f.n; k++) {
        const x = ox + k * step, y = 1190 + (1 - ease.outQuint(span(f.t, 0.15 + k * 0.06, 0.65 + k * 0.06))) * 500;
        if (x > W || x + tw < 0) continue;
        photo(ctx, f.m(k), x, y, tw, th, { dim: k === cur ? 0 : 0.12 });
        if (k === cur) { ctx.fillStyle = '#111'; ctx.fillRect(x, y + th + 12, tw * ease.out(span(lt, 0, 0.4)), 6); }
      }
      reveal(ctx, f.v.top, W / 2, 1705, span(f.t, 0.3, 1.1), { weight: 800, size: 50, spacing: 3, color: '#111', fit: 980 });
      reveal(ctx, f.v.sub, W / 2, 1770, span(f.t, 0.6, 1.3), { weight: 600, size: 34, spacing: 8, color: '#111' });
    },
  },

  // 8 ─ Photos step down the page diagonally, three at a time; ends on the cafe's name.
  {
    id: 'cafe-steps', name: 'Coffee steps', category: 'Food', music: 'slow-sunday.mp3',
    min: 6, max: 6, shot: 0.9, intro: 0.4, outro: 2.0, keep: 'past',
    samples: ['latte.jpg', 'croissant.jpg', 'barista.jpg', 'cafe.mp4', 'cappuccino.jpg', 'flatlay.jpg'],
    fields: [{ key: 'tag', label: 'Small label', value: '( our mornings )' }, { key: 'name', label: 'Name', value: 'Cafe Aurora' }, { key: 'line', label: 'Line', value: 'freshly made every morning' }, { key: 'hours', label: 'Hours', value: 'OPEN DAILY 8 — 18' }],
    draw(ctx, f) {
      paper(ctx, '#fdfbf7', { grain: 0.05 });
      const spots = [{ x: 0, y: 150, w: 430, h: 570 }, { x: 325, y: 685, w: 430, h: 570 }, { x: 650, y: 1220, w: 430, h: 570 }];
      const end = ease.inOut(span(f.t, f.outroAt, f.outroAt + 0.6));
      const page = Math.floor(last(f) / 3);
      for (let k = 0; k < f.n; k++) {
        const lt = f.lt(k); if (lt < 0) continue;
        const pg = Math.floor(k / 3);
        if (pg < page - 1 || pg > page) continue;
        let dy = 0;
        if (pg < page) { const q = ease.inOut(span(f.lt(page * 3), 0, 0.5)); if (q >= 1) continue; dy = -H * q; }
        const s = spots[k % 3], q = ease.outQuint(span(lt, 0, 0.55));
        ctx.save(); ctx.translate(0, dy - end * 200); ctx.globalAlpha = 1 - end;
        ctx.beginPath(); ctx.rect(k % 3 !== 2 ? s.x : s.x + s.w * (1 - q), s.y, s.w * q, s.h); ctx.clip();
        cover(ctx, f.m(k), s.x, s.y, s.w, s.h, mix(1.18, 1, q) * push(f.p(k), 0.05));
        ctx.restore();
      }
      text(ctx, f.v.tag, 490, 290, { font: FONT.mono, size: 34, color: '#3b2f26', align: 'left', alpha: span(f.t, 0.1, 0.5) * (1 - end) });
      if (end > 0) {
        const q = ease.back(span(f.t, f.outroAt + 0.3, f.outroAt + 0.9));
        if (q > 0) { ctx.save(); around(ctx, W / 2, 640, 0, q); photo(ctx, f.m(0), W / 2 - 230, 410, 460, 460, { radius: 230, shadow: 0.6 }); ctx.restore(); }
        reveal(ctx, f.v.name, W / 2, 1060, span(f.t, f.outroAt + 0.6, f.outroAt + 1.3), { font: FONT.serif, weight: 700, size: 112, color: '#2a1f17', fit: 980 });
        text(ctx, f.v.line, W / 2, 1150, { font: FONT.serif, style: 'italic', size: 50, color: '#5a4636', alpha: span(f.t, f.outroAt + 1.0, f.outroAt + 1.4), fit: 960 });
        text(ctx, f.v.hours, W / 2, 1290, { font: FONT.mono, weight: 700, size: 34, spacing: 6, color: '#2a1f17', alpha: span(f.t, f.outroAt + 1.2, f.outroAt + 1.6) });
      }
    },
  },

  // 9 ─ A phone lock screen with an alarm, then the day plays on the phone.
  {
    id: 'morning-phone', name: 'Morning routine', category: 'Vlog', music: 'slow-sunday.mp3',
    min: 4, max: 4, shot: 1.3, intro: 1.8, outro: 1.6, keep: 'window',
    samples: ['bedroom2.jpg', 'cafe.mp4', 'latte.jpg', 'flatlay.jpg'],
    fields: [{ key: 'time', label: 'Clock', value: '07:00' }, { key: 'date', label: 'Date', value: 'Monday, 21 December' }, { key: 'note', label: 'Alarm text', value: 'good morning, slow down' }, { key: 'end', label: 'Ending', value: 'slow mornings' }],
    draw(ctx, f) {
      const cur = last(f);
      blurred(ctx, f.m(f.cur < 0 ? 0 : cur), -60, -60, W + 120, H + 120, 0.45);
      const X = 210, Y = 290, PW = 660, PH = 1340, R = 96, B = 16;
      const iq = ease.outQuint(span(f.t, 0, 0.9));
      ctx.save(); around(ctx, W / 2, Y + PH / 2, mix(-6, 0, iq), mix(0.9, 1, iq) * (1 - 0.04 * ease.inOut(f.outroP)));
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 80; ctx.shadowOffsetY = 30; ctx.fillStyle = '#0a0a0a'; roundRect(ctx, X, Y, PW, PH, R); ctx.fill(); ctx.restore();
      ctx.strokeStyle = '#3a3a3c'; ctx.lineWidth = 4; roundRect(ctx, X + 2, Y + 2, PW - 4, PH - 4, R - 2); ctx.stroke();
      const sx = X + B, sy = Y + B, sw = PW - 2 * B, sh = PH - 2 * B;
      ctx.save(); roundRect(ctx, sx, sy, sw, sh, R - B); ctx.clip();
      const lock = () => {
        cover(ctx, f.m(0), sx, sy, sw, sh, 1.08); ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(sx, sy, sw, sh);
        text(ctx, f.v.date, W / 2, sy + 190, { weight: 600, size: 34, color: '#fff', fit: sw - 60 });
        text(ctx, f.v.time, W / 2, sy + 380, { weight: 600, size: 200, color: '#fff', fit: sw - 60 });
        const nq = ease.back(span(f.t, 0.7, 1.1));
        if (nq > 0) {
          ctx.save(); around(ctx, W / 2, sy + sh - 260, 0, mix(0.7, 1, nq)); ctx.globalAlpha = clamp(nq * 2);
          ctx.fillStyle = 'rgba(245,245,247,.88)'; roundRect(ctx, sx + 30, sy + sh - 330, sw - 60, 140, 34); ctx.fill();
          ctx.fillStyle = '#ff9f0a'; roundRect(ctx, sx + 56, sy + sh - 300, 80, 80, 20); ctx.fill();
          text(ctx, 'ALARM', sx + 160, sy + sh - 280, { weight: 800, size: 24, color: '#6b6b70', align: 'left' });
          text(ctx, f.v.note, sx + 160, sy + sh - 232, { weight: 600, size: 34, color: '#111', align: 'left', fit: sw - 220 });
          ctx.restore();
        }
      };
      if (f.cur < 0) lock();
      else {
        const lt = f.lt(cur), q = ease.inOut(span(lt, 0, 0.45));
        if (q < 1) { ctx.save(); ctx.translate(0, -sh * q); if (cur > 0) cover(ctx, f.m(cur - 1), sx, sy, sw, sh, push(f.p(cur - 1), 0.06)); else lock(); ctx.restore(); }
        cover(ctx, f.m(cur), sx, sy + sh * (1 - q), sw, sh, push(f.p(cur), 0.06));
      }
      ctx.fillStyle = '#000'; roundRect(ctx, W / 2 - 90, sy + 26, 180, 52, 26); ctx.fill();
      ctx.restore(); ctx.restore();
      reveal(ctx, f.v.end, W / 2, H - 150, span(f.t, f.outroAt + 0.2, f.outroAt + 1.0), { font: FONT.serif, style: 'italic', size: 84, color: '#fff', shadow: true, fit: 980 });
      grain(ctx, 0.2, f.t);
    },
  },

  // 10 ─ A whole year scattered on black, one photo after another.
  {
    id: 'my-year', name: 'My year', category: 'Recap', music: 'golden-hour.mp3',
    min: 10, max: 10, shot: 0.55, videoBoost: 1.6, intro: 0.8, outro: 2.2, keep: 'past',
    samples: ['beach.jpg', 'mountain.jpg', 'van.jpg', 'rooftop.jpg', 'festival.jpg', 'puppy.jpg', 'birthday.jpg', 'cheers.jpg', 'skates.jpg', 'taxi.jpg'],
    fields: [{ key: 'a', label: 'First line', value: 'My year' }, { key: 'b', label: 'Second line', value: 'in moments' }],
    draw(ctx, f) {
      ctx.fillStyle = '#060606'; ctx.fillRect(0, 0, W, H);
      const spots = [
        [70, 170, 300, 400], [690, 1450, 330, 250], [720, 200, 300, 400], [60, 1110, 280, 370], [470, 480, 260, 340], [130, 1540, 250, 320],
        [420, 90, 250, 330], [780, 960, 250, 300], [140, 620, 230, 300], [400, 1230, 240, 310], [800, 660, 220, 290], [450, 1620, 200, 250],
        [880, 1720, 170, 160], [400, 760, 150, 140],
      ];
      ctx.save(); around(ctx, W / 2, H / 2, 0, 1 + 0.05 * span(f.t, 0, f.T));
      for (let k = 0; k < f.n; k++) {
        const lt = f.lt(k); if (lt < 0) continue;
        const [x, y, w, h] = spots[k % spots.length], q = ease.outQuint(span(lt, 0, 0.35));
        photo(ctx, f.m(k), x, y, w, h, { scale: mix(1.3, 1, q), alpha: clamp(q * 2), zoom: push(f.p(k), 0.08), dim: 0.25 * f.outroP });
      }
      ctx.restore();
      reveal(ctx, f.v.a, 440, 1000, span(f.t, 0.1, 0.8), { weight: 600, size: 84, color: '#fff', align: 'left', shadow: true });
      reveal(ctx, f.v.b, 1020, 1390, span(f.t, 0.4, 1.2), { font: FONT.elegant, size: 120, color: '#fff', align: 'right', shadow: true });
      grain(ctx, 0.3, f.t);
    },
  },

  // 11 ─ A green Christmas card with a window, falling snow and twinkling lights.
  {
    id: 'christmas-card', name: 'Christmas card', category: 'Holidays', music: 'snow-lights.mp3',
    min: 4, max: 4, shot: 1.6, intro: 0.7, outro: 1.6, keep: 'window',
    samples: ['christmas.mp4', 'tree.jpg', 'market.jpg', 'family.jpg'],
    fields: [{ key: 'title', label: 'Title', value: 'Merry Christmas' }, { key: 'from', label: 'From', value: 'love, the Millers' }],
    draw(ctx, f) {
      const g = ctx.createRadialGradient(W / 2, H / 2, 100, W / 2, H / 2, H * 0.75);
      g.addColorStop(0, '#3c6b59'); g.addColorStop(1, '#1f3d33'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      paper(ctx, 'rgba(0,0,0,0)', { grain: 0.06 });
      for (let k = 0; k < 34; k++) {
        const x = rand(k + 1) * W, y = rand(k + 50) * H; if (x > 100 && x < 980 && y > 330 && y < 1610) continue;
        const tw = 0.5 + 0.5 * Math.sin(f.t * (2 + rand(k) * 3) + k);
        if (k % 3) { ctx.fillStyle = `rgba(255,214,120,${0.4 + 0.6 * tw})`; ctx.beginPath(); ctx.arc(x, y, 5 + rand(k + 3) * 6, 0, Math.PI * 2); ctx.fill(); }
        else sparkle(ctx, x, y, (10 + rand(k) * 12) * tw, '#fff6dc');
      }
      const X = 130, Y = 370, CW = 820, CH = 1220, iq = ease.outQuint(span(f.t, 0, 0.7));
      ctx.save(); around(ctx, W / 2, Y + CH / 2, 0, mix(0.88, 1, iq)); ctx.globalAlpha = iq;
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 60; ctx.shadowOffsetY = 24; ctx.fillStyle = '#f6efe1'; roundRect(ctx, X - 12, Y - 12, CW + 24, CH + 24, 82); ctx.fill(); ctx.restore();
      ctx.save(); roundRect(ctx, X, Y, CW, CH, 70); ctx.clip();
      const cur = last(f), lt = f.lt(cur);
      if (cur > 0 && lt < 0.6) cover(ctx, f.m(cur - 1), X, Y, CW, CH, push(f.p(cur - 1), 0.06));
      ctx.globalAlpha = cur > 0 ? ease.inOut(span(lt, 0, 0.6)) : 1;
      cover(ctx, f.m(cur), X, Y, CW, CH, push(f.p(cur), 0.06));
      ctx.restore(); ctx.restore();
      snow(ctx, f.t, 70, 0.9);
      reveal(ctx, f.v.title, W / 2, 285, span(f.t, 0.2, 1.3), { font: FONT.elegant, size: 150, color: '#fff6df', shadow: true, fit: 1000 });
      text(ctx, f.v.from, W / 2, 1735, { font: FONT.hand, weight: 700, size: 70, color: '#f6efe1', alpha: span(f.t, 0.8, 1.3), fit: 960 });
    },
  },

  // 12 ─ The clip plays inside giant letters, the letters grow until it fills the screen, ends on the offer.
  {
    id: 'big-sale', name: 'Big sale', category: 'Sell products', music: 'no-limits.mp3',
    min: 4, max: 4, shot: 1.0, intro: 1.9, outro: 2.0, keep: 'window',
    samples: ['blackcoat.jpg', 'sneakers.jpg', 'trench.jpg', 'coat.jpg'],
    fields: [{ key: 'word', label: 'Big word', value: 'SALE' }, { key: 'kicker', label: 'Small line', value: 'BLACK FRIDAY WEEK' }, { key: 'offer', label: 'Offer', value: '-30%' }, { key: 'line', label: 'Line', value: 'on everything' }, { key: 'cta', label: 'Button', value: 'Shop now' }],
    draw(ctx, f) {
      if (f.cur < 0) {
        paper(ctx, '#efeee9');
        const word = String(f.v.word || 'SALE').toUpperCase(), size = fitSize(ctx, word, FONT.impact, 400, 1000, 760);
        const grow = ease.in(span(f.t, 1.15, f.intro)), sc = mix(0.94, 1, ease.outQuint(span(f.t, 0, 0.6))) * (1 + grow * 24);
        text(ctx, f.v.kicker, W / 2, 560 - grow * 400, { weight: 800, size: 40, spacing: 8, color: '#111', alpha: span(f.t, 0.3, 0.7) * (1 - grow), fit: 980 });
        mediaInText(ctx, f.m(0), word, W / 2, H / 2 + 40, size, sc, push(span(f.t, 0, f.intro), 0.12));
        if (grow > 0.6) { ctx.save(); ctx.globalAlpha = span(grow, 0.6, 1); cover(ctx, f.m(0), 0, 0, W, H, 1.12); ctx.restore(); }
        return;
      }
      if (f.cur < f.n) {
        const i = f.cur, lt = f.lt(i);
        photo(ctx, f.m(i), 0, 0, W, H, { zoom: (i === 0 ? 1.12 : mix(1.18, 1.08, ease.outQuint(span(lt, 0, 0.3)))) - 0.04 * f.p(i) });
        if (i > 0) { const fl = 1 - span(lt, 0, 0.15); if (fl > 0) { ctx.fillStyle = `rgba(255,255,255,${0.8 * fl})`; ctx.fillRect(0, 0, W, H); } }
        shade(ctx, 0, 0.5);
        text(ctx, f.v.kicker, W / 2, H - 170, { weight: 800, size: 40, spacing: 8, color: '#fff', fit: 980 });
        return;
      }
      ctx.fillStyle = '#0b0b0b'; ctx.fillRect(0, 0, W, H);
      const q = ease.back(span(f.t, f.outroAt, f.outroAt + 0.5));
      ctx.save(); around(ctx, W / 2, 900, 0, mix(1.6, 1, q)); ctx.globalAlpha = clamp(q * 2);
      text(ctx, f.v.offer, W / 2, 1010, { font: FONT.impact, size: 380, color: '#fff', fit: 1000 }); ctx.restore();
      reveal(ctx, f.v.line, W / 2, 1150, span(f.t, f.outroAt + 0.4, f.outroAt + 1.0), { weight: 600, size: 58, color: '#fff', fit: 960 });
      const pq = ease.back(span(f.t, f.outroAt + 0.8, f.outroAt + 1.2));
      if (pq > 0) { ctx.save(); around(ctx, W / 2, 1360, 0, pq); pill(ctx, f.v.cta + '  →', W / 2, 1360, { size: 42, bg: '#fff', color: '#111' }); ctx.restore(); }
    },
  },
];

export const byId = (id) => TEMPLATES.find((t) => t.id === id);
export const CATEGORIES = ['All', ...new Set(TEMPLATES.map((t) => t.category))];
export const clipsLabel = (t) => `${t.max} clips`;

// Draws one frame (preview and export). f comes from project.mjs frameInfo.
export function drawFrame(ctx, tpl, f) {
  ctx.save();
  tpl.draw(ctx, f);
  ctx.restore();
  const tail = clamp((f.t - (f.T - 0.3)) / 0.3);
  if (tail > 0) { ctx.save(); ctx.globalAlpha = tail; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); ctx.restore(); }
}
