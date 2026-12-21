// Hansora's own video templates (original designs). Sizes are in pixels of a 1080x1920 (9:16) video.
// Each template: photo slots people fill, texts they can change (fields), and layers drawn in order by engine.mjs.

const INK = '#1f1c18', PAPER = '#f2eee6', MUTED = '#7a7266';

function myYear() {
  const layers = [
    { type: 'text', key: 'left', font: '"HS Typewriter", monospace', weight: 400, size: 36, color: INK, x: 70, y: 170, anim: 'fade', at: 0.1 },
    { type: 'text', key: 'right', font: '"HS Typewriter", monospace', weight: 400, size: 36, color: INK, x: 1010, y: 170, align: 'right', anim: 'fade', at: 0.25 },
  ];
  const slots = [];
  const cols = 3, gap = 30, x0 = 70, w = (1080 - x0 * 2 - gap * (cols - 1)) / cols, h = 300, rowH = h + 50, y0 = 235;
  for (let i = 0; i < 12; i++) {
    const c = i % cols, r = Math.floor(i / cols), x = x0 + c * (w + gap), y = y0 + r * rowH, at = 0.5 + i * 0.3;
    slots.push('p' + (i + 1));
    layers.push({ type: 'photo', slot: 'p' + (i + 1), x, y, w, h, radius: 4, anim: 'pop', at, dur: 0.45 });
    layers.push({ type: 'text', text: `( ${i + 1} )`, font: '"HS Typewriter", monospace', size: 26, color: MUTED, x: x + w / 2, y: y + h + 34, align: 'center', anim: 'fade', at: at + 0.15 });
  }
  layers.push(
    { type: 'text', key: 'title', font: '"HS Script", cursive', weight: 700, size: 190, color: INK, x: 540, y: 1770, align: 'center', anim: 'write', at: 4.4, dur: 1.2, fit: 960 },
    { type: 'text', key: 'subtitle', font: '"HS Typewriter", monospace', weight: 400, size: 32, color: MUTED, x: 540, y: 1850, align: 'center', anim: 'type', at: 5.5, dur: 1.1 },
  );
  return {
    id: 'my-year', name: 'My Year', category: 'Recap', duration: 9, background: PAPER, grain: 0.55, camera: 1.03,
    emptyColor: '#dcd5c8', slots, layers,
    fields: [
      { key: 'title', label: 'Title', value: 'My year', max: 18 },
      { key: 'subtitle', label: 'Line under the title', value: '2026 · thank you', max: 34 },
      { key: 'left', label: 'Top left', value: '// my 2026', max: 18 },
      { key: 'right', label: 'Top right', value: 'moments', max: 18 },
    ],
  };
}

function christmas() {
  return {
    id: 'christmas', name: 'Merry Christmas', category: 'Holidays', duration: 8, background: '#173229',
    gradient: [[0, '#2c5546'], [1, '#0f231c']], grain: 0.35, camera: 1.02, emptyColor: '#2b4a3f',
    slots: ['p1'],
    layers: [
      { type: 'sparkles', count: 16, top: 120, bottom: 520, color: '#f4d58d' },
      { type: 'text', key: 'title', font: '"HS Script", cursive', weight: 700, size: 150, color: '#f7efe1', x: 540, y: 390, align: 'center', anim: 'write', at: 0.5, dur: 1.4, fit: 980, shadow: 'rgba(0,0,0,.35)' },
      { type: 'shape', x: 150, y: 520, w: 780, h: 1010, shape: 'arch', color: '#f7efe1', anim: 'fade', at: 0.15, dur: 0.6 },
      { type: 'photo', slot: 'p1', x: 172, y: 542, w: 736, h: 966, shape: 'arch', anim: 'fade', at: 0.3, dur: 0.9 },
      { type: 'text', key: 'subtitle', font: '"HS Serif", serif', style: 'italic', weight: 400, size: 52, color: '#f7efe1', x: 540, y: 1660, align: 'center', anim: 'rise', at: 1.9, dur: 0.8, maxWidth: 900 },
      { type: 'text', key: 'footer', font: '"HS Typewriter", monospace', weight: 400, size: 30, color: '#cfe0d6', x: 540, y: 1790, align: 'center', anim: 'type', at: 2.7, dur: 1, spacing: 2 },
      { type: 'snow', count: 80 },
    ],
    fields: [
      { key: 'title', label: 'Title', value: 'Merry Christmas', max: 20 },
      { key: 'subtitle', label: 'Wish', value: 'from our family to yours', max: 36 },
      { key: 'footer', label: 'Small line', value: '— 2026 —', max: 24 },
    ],
  };
}

function sale() {
  return {
    id: 'sale', name: 'Sale', category: 'Sell products', duration: 7, background: '#efe9df', grain: 0.4, camera: 1.02, emptyColor: '#d8d0c3',
    slots: ['p1'],
    layers: [
      { type: 'text', key: 'big', font: '"HS Display", Impact, sans-serif', size: 330, color: '#141414', x: 540, y: 470, align: 'center', anim: 'stamp', at: 0.1, dur: 0.5, upper: true, fit: 960, spacing: 4 },
      { type: 'photo', slot: 'p1', x: 110, y: 540, w: 860, h: 900, radius: 28, shadow: true, anim: 'rise', at: 0.45, dur: 0.7 },
      { type: 'shape', x: 760, y: 470, w: 270, h: 270, shape: 'circle', color: '#e8412c', anim: 'pop', at: 1.1, dur: 0.5, shadow: true },
      { type: 'text', key: 'badge', font: '"HS Display", Impact, sans-serif', size: 96, color: '#fff', x: 895, y: 640, align: 'center', anim: 'pop', at: 1.2, dur: 0.5, w: 0, h: 0, fit: 230 },
      { type: 'text', key: 'name', font: '"HS Serif", serif', weight: 700, size: 76, color: '#141414', x: 540, y: 1580, align: 'center', anim: 'rise', at: 1.6, dur: 0.6, fit: 940 },
      { type: 'text', key: 'price', font: '"HS Typewriter", monospace', weight: 700, size: 48, color: '#e8412c', x: 540, y: 1665, align: 'center', anim: 'type', at: 2.1, dur: 0.9 },
      { type: 'shape', x: 330, y: 1735, w: 420, h: 84, radius: 42, color: '#141414', anim: 'rise', at: 2.9, dur: 0.5 },
      { type: 'text', key: 'cta', font: '"HS Typewriter", monospace', weight: 700, size: 32, color: '#fff', x: 540, y: 1788, align: 'center', anim: 'rise', at: 3.0, dur: 0.5, fit: 380 },
    ],
    fields: [
      { key: 'big', label: 'Big word', value: 'SALE', max: 8 },
      { key: 'badge', label: 'Discount', value: '-30%', max: 5 },
      { key: 'name', label: 'Product name', value: 'Your product', max: 26 },
      { key: 'price', label: 'Price', value: '$29 instead of $42', max: 26 },
      { key: 'cta', label: 'Button', value: 'Link in bio', max: 16 },
    ],
  };
}

export const TEMPLATES = [myYear(), christmas(), sale()];
export const byId = (id) => TEMPLATES.find((t) => t.id === id);
export const defaults = (tpl) => Object.fromEntries(tpl.fields.map((f) => [f.key, f.value]));
