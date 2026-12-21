// Hansora's own video templates (original designs). Coordinates are pixels of the 1080x1920 (9:16) video.
// slots: the photos or videos people add (each comes with a sample so the template looks real before they add theirs).
// shots: when each slot is on screen and how it comes in. layers: text, stickers and effects on top.
// fields: the texts people can change.
import { FONT as F } from './engine.mjs';

const beat = (bpm, from, n, every = 1) => Array.from({ length: n }, (_, i) => +(from + (i * every * 60) / bpm).toFixed(3));
const T = (o) => ({ type: 'text', ...o });

// ---------- 1. City trip ----------
const trip = {
  id: 'city-trip', name: 'City Trip', category: 'Travel', duration: 9, music: 'golden-hour.mp3',
  slots: [
    { id: 'v1', label: 'Main video', sample: 'miami.mp4' },
    { id: 'p1', label: 'Photo 1', sample: 'van.jpg' },
    { id: 'p2', label: 'Photo 2', sample: 'beach.jpg' },
    { id: 'p3', label: 'Photo 3', sample: 'rooftop.jpg' },
  ],
  shots: [
    { slot: 'v1', at: 0, in: 'zoom', move: 'in' },
    { slot: 'p1', at: 2.54, in: 'whip' },
    { slot: 'p2', at: 3.56, in: 'whip', dir: 'right' },
    { slot: 'p3', at: 4.57, in: 'whip' },
    { slot: 'v1', at: 5.59, in: 'zoom', from: 2.2 },
  ],
  beats: [2.54, 3.56, 4.57, 5.59],
  look: { tint: 'rgba(255,160,70,.35)', grain: 0.45, vignette: 0.45, shade: { top: 0.35, bottom: 0.55 } },
  layers: [
    T({ key: 'year', font: F.sans, weight: 900, size: 64, x: 540, y: 330, align: 'center', anim: 'fade', at: 0.3, spacing: 6, shadow: 'rgba(0,0,0,.4)' }),
    T({ key: 'city', font: F.condensed, size: 430, x: 540, y: 1150, align: 'center', anim: 'letters', at: 0.35, stagger: 0.07, spacing: 10, fit: 1010, upper: true, shadow: 'rgba(0,0,0,.35)', shadowBlur: 40 }),
    T({ key: 'kicker', font: F.mono, weight: 700, size: 46, x: 540, y: 1260, align: 'center', anim: 'type', at: 1.1, dur: 0.9, spacing: 10, upper: true, shadow: 'rgba(0,0,0,.5)' }),
    T({ key: 'end', font: F.elegant, size: 170, x: 540, y: 1640, align: 'center', anim: 'write', at: 6.2, dur: 1.2, shadow: 'rgba(0,0,0,.45)', fit: 980 }),
    T({ key: 'tag', font: F.sans, weight: 600, size: 40, x: 540, y: 1790, align: 'center', anim: 'fade', at: 1.6, color: 'rgba(255,255,255,.9)' }),
  ],
  fields: [
    { key: 'city', label: 'City', value: 'Miami', max: 12 },
    { key: 'year', label: 'Year', value: '2026', max: 10 },
    { key: 'kicker', label: 'Small line', value: 'travel diary', max: 24 },
    { key: 'end', label: 'Ending', value: 'see you soon', max: 20 },
    { key: 'tag', label: 'Your @name', value: '@yourname', max: 24 },
  ],
};

// ---------- 2. Photo dump ----------
const dumpSlots = ['beach.jpg', 'festival.jpg', 'mountain.jpg', 'puppy.jpg', 'rooftop.jpg', 'birthday.jpg', 'flatlay.jpg', 'van.jpg']
  .map((sample, i) => ({ id: 'p' + (i + 1), label: 'Photo ' + (i + 1), sample }));
const dumpTrans = ['flash', 'zoom', 'shake', 'glitch', 'zoom', 'flash', 'shake', 'slices'];
const dumpBeats = beat(118, 0.6, 8);
const grid = (i) => { const c = i % 2, r = Math.floor(i / 2), w = 490, h = 380; return { x: 40 + c * (w + 20), y: 170 + r * (h + 20), w, h }; };
const dump = {
  id: 'photo-dump', name: 'Photo Dump', category: 'Lifestyle', duration: 9, music: 'golden-hour.mp3',
  slots: dumpSlots,
  shots: [
    { color: '#0c0c0f', at: 0 },
    ...dumpSlots.map((s, i) => ({ slot: s.id, at: dumpBeats[i], in: dumpTrans[i], move: i % 2 ? 'out' : 'in' })),
    { color: '#0c0c0f', at: 4.7, in: 'fade', tin: 0.3 },
    ...dumpSlots.map((s, i) => ({ slot: s.id, at: 4.85 + i * 0.09, in: 'drop', rotate: (i % 2 ? 2 : -2), box: grid(i), radius: 14, move: 'none' })),
  ],
  beats: [...dumpBeats, 4.85],
  look: { grain: 0.35, vignette: 0.3 },
  layers: [
    T({ key: 'title', font: F.sans, weight: 900, style: 'italic', size: 190, x: 540, y: 1000, align: 'center', anim: 'impact', at: 0.02, until: 0.5, out: 'zoom', lineHeight: 0.95 }),
    T({ key: 'year', font: F.condensed, size: 120, x: 540, y: 1780, align: 'center', anim: 'fade', at: 0.6, until: 4.6, spacing: 30, shadow: 'rgba(0,0,0,.5)' }),
    T({ key: 'end', font: F.sans, weight: 900, style: 'italic', size: 92, x: 540, y: 1010, align: 'center', anim: 'pop', at: 5.9, color: '#111', box: { color: '#fff', radius: 18, shadow: true } }),
    { type: 'confetti', at: 5.9, count: 60 },
  ],
  fields: [
    { key: 'title', label: 'Title', value: 'photo\ndump', max: 20 },
    { key: 'year', label: 'Small line', value: 'DECEMBER', max: 14 },
    { key: 'end', label: 'Ending', value: "that's a wrap", max: 18 },
  ],
};

// ---------- 3. Year recap ----------
const recapSlots = ['mountain.jpg', 'beach.jpg', 'festival.jpg', 'puppy.jpg', 'birthday.jpg', 'rooftop.jpg']
  .map((sample, i) => ({ id: 'p' + (i + 1), label: 'Photo ' + (i + 1), sample }));
const recapIn = ['slices', 'zoom', 'whip', 'circle', 'slices', 'zoom'];
const months = ['JAN', 'MAR', 'JUN', 'AUG', 'OCT', 'DEC'];
const recapAt = (i) => +(1.5 + i * 1.02).toFixed(2);
const recap = {
  id: 'year-recap', name: 'Year Recap', category: 'Recap', duration: 10, music: 'golden-hour.mp3',
  slots: recapSlots,
  shots: [{ color: '#08080a', at: 0 }, ...recapSlots.map((s, i) => ({ slot: s.id, at: recapAt(i), in: recapIn[i], move: i % 2 ? 'out' : 'in' }))],
  beats: [0.5, 1.0, ...recapSlots.map((_, i) => recapAt(i))],
  look: { grain: 0.4, vignette: 0.5, shade: { bottom: 0.55 }, tint: 'rgba(255,170,90,.2)' },
  layers: [
    ...['3', '2', '1'].map((n, i) => T({ text: n, font: F.impact, size: 720, x: 540, y: 1200, align: 'center', anim: 'impact', at: i * 0.5, until: i * 0.5 + 0.42, out: 'zoom' })),
    { type: 'flash', at: 1.5, dur: 0.35 },
    ...months.map((m, i) => T({ text: m, font: F.mono, weight: 700, size: 72, x: 90, y: 1700, align: 'left', anim: 'wipe', at: recapAt(i) + 0.2, until: (i < 5 ? recapAt(i + 1) : 6.75) - 0.12, out: 'up', color: '#111', spacing: 6, box: { color: '#fff', radius: 8 } })),
    T({ key: 'year', font: F.condensed, size: 560, x: 540, y: 1180, align: 'center', anim: 'letters', at: 6.85, stagger: 0.09, color: 'gold', shadow: 'rgba(0,0,0,.45)', shadowBlur: 50, spacing: 8 }),
    T({ key: 'sub', font: F.elegant, size: 150, x: 540, y: 1400, align: 'center', anim: 'write', at: 7.6, dur: 1.1, shadow: 'rgba(0,0,0,.5)', fit: 980 }),
  ],
  fields: [
    { key: 'year', label: 'Year', value: '2026', max: 6 },
    { key: 'sub', label: 'Line', value: 'what a year', max: 22 },
  ],
};

// ---------- 4. Merry Christmas ----------
const xmas = {
  id: 'christmas', name: 'Merry Christmas', category: 'Holidays', duration: 9, music: 'snow-lights.mp3',
  slots: [{ id: 'v1', label: 'Main video', sample: 'christmas.mp4' }, { id: 'p1', label: 'Photo', sample: 'family.jpg' }],
  shots: [
    { slot: 'v1', at: 0, in: 'fade', tin: 0.8, move: 'in', amount: 0.3, focus: [0.5, 0.7] },
    { slot: 'p1', at: 3.6, in: 'drop', rotate: -5, box: { x: 290, y: 1010, w: 500, h: 540 }, frame: 'polaroid', captionKey: 'caption', captionSize: 62, move: 'in', amount: 0.4 },
  ],
  look: { tint: 'rgba(255,140,60,.35)', leak: 0.8, vignette: 0.55, grain: 0.3, shade: { top: 0.55, bottom: 0.6 } },
  layers: [
    { type: 'sparkles', count: 22, top: 100, bottom: 560, color: '#ffe3a0' },
    T({ key: 'title', font: F.elegant, size: 200, x: 540, y: 300, align: 'center', anim: 'write', at: 0.5, dur: 1.8, color: 'gold', shadow: 'rgba(0,0,0,.45)', lineHeight: 0.9, fit: 1000 }),
    T({ key: 'from', font: F.mono, weight: 700, size: 42, x: 540, y: 1790, align: 'center', anim: 'type', at: 4.6, dur: 1.2, shadow: 'rgba(0,0,0,.6)' }),
    { type: 'snow', count: 90 },
  ],
  fields: [
    { key: 'title', label: 'Title', value: 'Merry\nChristmas', max: 26 },
    { key: 'caption', label: 'Photo caption', value: 'us, 2026', max: 18 },
    { key: 'from', label: 'From', value: 'with love, the Smiths', max: 30 },
  ],
};

// ---------- 5. Happy New Year ----------
const ny = {
  id: 'new-year', name: 'Happy New Year', category: 'Holidays', duration: 8, music: 'no-limits.mp3',
  slots: [{ id: 'v1', label: 'Main video', sample: 'newyear.mp4' }],
  shots: [{ slot: 'v1', at: 0, in: 'cut', move: 'in' }],
  beats: [0.3, 1.0, 1.7, 2.4],
  look: { vignette: 0.55, grain: 0.25, shade: { bottom: 0.45 } },
  layers: [
    ...['3', '2', '1'].map((n, i) => T({ text: n, font: F.impact, size: 760, x: 540, y: 1240, align: 'center', anim: 'impact', at: 0.3 + i * 0.7, until: 0.3 + i * 0.7 + 0.55, out: 'zoom', shadow: 'rgba(0,0,0,.5)' })),
    { type: 'flash', at: 2.4, dur: 0.5 },
    T({ key: 'top', font: F.condensed, size: 150, x: 540, y: 760, align: 'center', anim: 'letters', at: 2.45, stagger: 0.04, spacing: 14, color: 'gold', upper: true, fit: 1000, shadow: 'rgba(0,0,0,.5)' }),
    T({ key: 'year', font: F.impact, size: 430, x: 540, y: 1300, align: 'center', anim: 'impact', at: 2.7, color: 'gold', shadow: 'rgba(255,180,60,.75)', shadowBlur: 70 }),
    T({ key: 'wish', font: F.sans, weight: 600, size: 48, x: 540, y: 1450, align: 'center', anim: 'rise', at: 3.5, shadow: 'rgba(0,0,0,.6)' }),
    { type: 'confetti', at: 2.45, count: 80, colors: ['#ffd166', '#fff3c4', '#f2c86b', '#ffffff'] },
    { type: 'sparkles', at: 2.4, count: 18, top: 300, bottom: 1600, color: '#fff1c1' },
  ],
  fields: [
    { key: 'top', label: 'Title', value: 'Happy New Year', max: 20 },
    { key: 'year', label: 'Year', value: '2027', max: 6 },
    { key: 'wish', label: 'Wish', value: 'cheers to new beginnings', max: 32 },
  ],
};

// ---------- 6. New drop / sale ----------
const product = {
  id: 'new-drop', name: 'New Drop', category: 'Sell products', duration: 8, music: 'velvet.mp3',
  slots: [{ id: 'v1', label: 'Product video or photo', sample: 'perfume.mp4' }],
  shots: [{ slot: 'v1', at: 0, in: 'fade', tin: 0.4, move: 'in', amount: 0.6 }],
  beats: [2.6],
  look: { grain: 0.18, vignette: 0.25 },
  layers: [
    T({ key: 'kicker', font: F.mono, weight: 700, size: 38, x: 540, y: 190, align: 'center', anim: 'type', at: 0.3, dur: 0.8, spacing: 12, upper: true, color: '#3a2f25' }),
    T({ key: 'title', font: F.serif, style: 'italic', weight: 400, size: 136, x: 540, y: 330, align: 'center', anim: 'rise', at: 0.7, color: '#241b14', fit: 980 }),
    { type: 'sticker', x: 110, y: 1370, w: 860, h: 160, color: '#e63946', rotate: -6, anim: 'slide-right', at: 2.6, shadow: true },
    T({ key: 'deal', font: F.impact, size: 104, x: 540, y: 1488, align: 'center', anim: 'slide-right', at: 2.68, rotate: -6, upper: true, fit: 800 }),
    T({ key: 'price', font: F.sans, weight: 900, size: 100, x: 540, y: 1650, align: 'center', anim: 'pop', at: 3.3, color: '#1e1a16' }),
    { type: 'sticker', x: 330, y: 1700, w: 420, h: 104, radius: 52, color: '#111', anim: 'rise', at: 3.9, pulse: 1.1 },
    T({ key: 'cta', font: F.sans, weight: 800, size: 44, x: 540, y: 1768, align: 'center', anim: 'rise', at: 3.95, pulse: 1.1, fit: 380 }),
  ],
  fields: [
    { key: 'title', label: 'Product name', value: 'Golden Hour', max: 18 },
    { key: 'kicker', label: 'Small line', value: 'new collection', max: 24 },
    { key: 'deal', label: 'Offer', value: '-30% this week', max: 18 },
    { key: 'price', label: 'Price', value: '$49', max: 10 },
    { key: 'cta', label: 'Button', value: 'Shop now', max: 16 },
  ],
};

// ---------- 7. Food menu ----------
const dishes = [['v1', 0, 'fade'], ['p1', 3.0, 'slide-up'], ['p2', 5.0, 'slide-up']];
const menu = {
  id: 'food-menu', name: 'Food Menu', category: 'Food', duration: 9, music: 'slow-sunday.mp3',
  slots: [{ id: 'v1', label: 'Dish 1 (video)', sample: 'pasta.mp4' }, { id: 'p1', label: 'Dish 2', sample: 'burger.jpg' }, { id: 'p2', label: 'Dish 3', sample: 'poke.jpg' }],
  shots: [
    ...dishes.map(([slot, at, tin]) => ({ slot, at, in: tin, move: 'in' })),
    { slot: 'v1', at: 7.0, in: 'circle', from: 2.4, move: 'out' },
  ],
  look: { tint: 'rgba(255,150,70,.3)', grain: 0.3, vignette: 0.4, shade: { top: 0.55, bottom: 0.75 } },
  layers: [
    T({ key: 'place', font: F.elegant, size: 130, x: 540, y: 300, align: 'center', anim: 'write', at: 0.2, dur: 1.0, shadow: 'rgba(0,0,0,.5)', fit: 980 }),
    T({ key: 'kicker', font: F.mono, weight: 700, size: 36, x: 540, y: 380, align: 'center', anim: 'type', at: 0.9, dur: 0.7, spacing: 10, upper: true, shadow: 'rgba(0,0,0,.5)' }),
    ...dishes.flatMap(([, at], i) => {
      const until = i < 2 ? dishes[i + 1][1] - 0.15 : 6.85;
      return [
        T({ key: 'dish' + (i + 1), font: F.serif, style: 'italic', weight: 400, size: 96, x: 90, y: 1560, align: 'left', anim: 'rise', at: at + 0.35, until, out: 'up', shadow: 'rgba(0,0,0,.5)', fit: 900 }),
        T({ key: 'price' + (i + 1), font: F.sans, weight: 900, size: 58, x: 116, y: 1680, align: 'left', anim: 'wipe', at: at + 0.6, until, out: 'up', color: '#1a1a1a', box: { color: '#f4c95d', radius: 10 } }),
      ];
    }),
    T({ key: 'cta', font: F.sans, weight: 800, size: 48, x: 540, y: 1700, align: 'center', anim: 'pop', at: 7.4, color: '#111', box: { color: '#fff', radius: 40, padX: 40, padY: 22 } }),
  ],
  fields: [
    { key: 'place', label: 'Place name', value: 'Casa Verde', max: 18 },
    { key: 'kicker', label: 'Small line', value: "today's menu", max: 24 },
    { key: 'dish1', label: 'Dish 1', value: 'Tagliatelle al pomodoro', max: 26 },
    { key: 'price1', label: 'Price 1', value: '$14', max: 8 },
    { key: 'dish2', label: 'Dish 2', value: 'Smash burger', max: 26 },
    { key: 'price2', label: 'Price 2', value: '$12', max: 8 },
    { key: 'dish3', label: 'Dish 3', value: 'Salmon poke', max: 26 },
    { key: 'price3', label: 'Price 3', value: '$13', max: 8 },
    { key: 'cta', label: 'Ending', value: 'Book a table', max: 22 },
  ],
};

// ---------- 8. Before / after ----------
const beforeAfter = {
  id: 'before-after', name: 'Before / After', category: 'Beauty', duration: 8, music: 'velvet.mp3',
  slots: [{ id: 'p1', label: 'Before', sample: 'before.jpg' }, { id: 'p2', label: 'After', sample: 'after.jpg' }],
  shots: [{ slot: 'p1', at: 0, in: 'fade', tin: 0.4, move: 'in', amount: 0.5, compare: { slot: 'p2', at: 2.0, dur: 1.6 } }],
  beats: [3.6],
  look: { grain: 0.2, vignette: 0.35, shade: { top: 0.4, bottom: 0.75 } },
  layers: [
    T({ key: 'before', font: F.sans, weight: 900, size: 56, x: 90, y: 270, align: 'left', anim: 'wipe', at: 0.3, until: 3.2, out: 'up', color: '#111', upper: true, spacing: 4, box: { color: '#fff', radius: 10 } }),
    T({ key: 'after', font: F.sans, weight: 900, size: 56, x: 990, y: 270, align: 'right', anim: 'pop', at: 3.6, color: '#111', upper: true, spacing: 4, box: { color: '#f2c86b', radius: 10 } }),
    { type: 'sparkles', at: 3.6, count: 16, top: 350, bottom: 1300, color: '#ffffff' },
    T({ key: 'salon', font: F.serif, weight: 700, size: 110, x: 540, y: 1590, align: 'center', anim: 'rise', at: 4.1, shadow: 'rgba(0,0,0,.4)', fit: 960 }),
    T({ key: 'service', font: F.mono, weight: 700, size: 40, x: 540, y: 1670, align: 'center', anim: 'type', at: 4.7, dur: 0.9, spacing: 4, upper: true }),
    T({ key: 'cta', font: F.sans, weight: 800, size: 48, x: 540, y: 1800, align: 'center', anim: 'pop', at: 5.4, pulse: 1.1, color: '#111', box: { color: '#fff', radius: 40, padX: 44, padY: 22 } }),
  ],
  fields: [
    { key: 'salon', label: 'Salon name', value: 'Glow Studio', max: 18 },
    { key: 'service', label: 'Service', value: 'balayage · blowout', max: 28 },
    { key: 'before', label: 'Before label', value: 'Before', max: 10 },
    { key: 'after', label: 'After label', value: 'After', max: 10 },
    { key: 'cta', label: 'Button', value: 'Book now', max: 16 },
  ],
};

// ---------- 9. Just listed ----------
const estate = {
  id: 'just-listed', name: 'Just Listed', category: 'Real estate', duration: 10, music: 'velvet.mp3',
  slots: [{ id: 'v1', label: 'Outside (video)', sample: 'villa.mp4' }, { id: 'p1', label: 'Room 1', sample: 'living.jpg' }, { id: 'p2', label: 'Room 2', sample: 'bedroom.jpg' }],
  shots: [
    { slot: 'v1', at: 0, in: 'fade', tin: 0.6, move: 'in', amount: 0.5 },
    { slot: 'p1', at: 3.5, in: 'slices', move: 'left' },
    { slot: 'p2', at: 5.8, in: 'slices', move: 'right' },
    { slot: 'v1', at: 8.0, in: 'zoom', from: 2.6, move: 'out' },
  ],
  beats: [3.5, 5.8, 8.0],
  look: { bars: 130, grain: 0.2, vignette: 0.35, shade: { top: 0.45, bottom: 0.6 } },
  layers: [
    T({ key: 'kicker', font: F.condensed, size: 160, x: 540, y: 440, align: 'center', anim: 'letters', at: 0.4, stagger: 0.05, spacing: 20, upper: true, until: 3.3, out: 'up', shadow: 'rgba(0,0,0,.4)', fit: 980 }),
    { type: 'sticker', shape: 'line', x: 340, y: 480, w: 400, h: 6, color: '#fff', anim: 'fade', at: 0.9, grow: true, until: 3.3, out: 'up' },
    T({ key: 'price', font: F.sans, weight: 900, size: 104, x: 540, y: 1540, align: 'center', anim: 'rise', at: 1.0, until: 3.3, out: 'up', shadow: 'rgba(0,0,0,.45)' }),
    T({ key: 'details', font: F.mono, weight: 700, size: 44, x: 540, y: 1630, align: 'center', anim: 'type', at: 1.6, dur: 0.9, until: 3.3, out: 'up', upper: true }),
    T({ key: 'address', font: F.serif, style: 'italic', weight: 400, size: 60, x: 540, y: 1715, align: 'center', anim: 'fade', at: 2.2, until: 3.3, out: 'up' }),
    T({ key: 'room1', font: F.mono, weight: 700, size: 42, x: 90, y: 1700, align: 'left', anim: 'wipe', at: 3.9, until: 5.6, out: 'up', upper: true, color: '#111', box: { color: '#fff', radius: 6 } }),
    T({ key: 'room2', font: F.mono, weight: 700, size: 42, x: 90, y: 1700, align: 'left', anim: 'wipe', at: 6.2, until: 7.8, out: 'up', upper: true, color: '#111', box: { color: '#fff', radius: 6 } }),
    T({ key: 'agent', font: F.sans, weight: 800, size: 64, x: 540, y: 1000, align: 'center', anim: 'pop', at: 8.3, shadow: 'rgba(0,0,0,.5)', fit: 960 }),
    T({ key: 'cta', font: F.sans, weight: 700, size: 44, x: 540, y: 1110, align: 'center', anim: 'pop', at: 8.6, color: '#111', box: { color: '#fff', radius: 36, padX: 36, padY: 20 } }),
  ],
  fields: [
    { key: 'kicker', label: 'Title', value: 'Just listed', max: 16 },
    { key: 'price', label: 'Price', value: '$2,450,000', max: 14 },
    { key: 'details', label: 'Details', value: '4 bd · 3 ba · pool', max: 28 },
    { key: 'address', label: 'Address', value: 'Palm Avenue, Miami', max: 30 },
    { key: 'room1', label: 'Room 1', value: 'Living room', max: 18 },
    { key: 'room2', label: 'Room 2', value: 'Master suite', max: 18 },
    { key: 'agent', label: 'Agent', value: 'Call Anna · 555 0199', max: 28 },
    { key: 'cta', label: 'Button', value: 'DM for a private tour', max: 26 },
  ],
};

// ---------- 10. No excuses ----------
const fb = [0.4, 0.83, 1.69, 2.12];
const fitness = {
  id: 'no-excuses', name: 'No Excuses', category: 'Fitness', duration: 7, music: 'no-limits.mp3',
  slots: [{ id: 'v1', label: 'Workout video', sample: 'gym.mp4' }],
  shots: [
    { slot: 'v1', at: 0, in: 'zoom', move: 'punch' },
    { slot: 'v1', at: fb[1], in: 'glitch', from: fb[1], move: 'punch' },
    { slot: 'v1', at: fb[2], in: 'glitch', from: fb[2], move: 'punch' },
    { slot: 'v1', at: fb[3], in: 'zoom', from: fb[3], move: 'in' },
  ],
  beats: fb,
  look: { tint: 'rgba(40,90,255,.25)', grain: 0.4, vignette: 0.65, shade: { bottom: 0.55 } },
  layers: [
    T({ key: 'w1', font: F.impact, size: 420, x: 540, y: 1150, align: 'center', anim: 'impact', at: fb[0], until: fb[1] - 0.02, upper: true, fit: 1000, shadow: 'rgba(0,0,0,.5)' }),
    T({ key: 'w2', font: F.impact, size: 300, x: 540, y: 1110, align: 'center', anim: 'impact', at: fb[1], until: fb[2] - 0.02, upper: true, fit: 1000, shadow: 'rgba(0,0,0,.5)' }),
    T({ key: 'w3', font: F.impact, size: 420, x: 540, y: 1150, align: 'center', anim: 'impact', at: fb[2], until: fb[3] - 0.02, upper: true, fit: 1000, shadow: 'rgba(0,0,0,.5)' }),
    T({ key: 'w4', font: F.impact, size: 300, x: 540, y: 1110, align: 'center', anim: 'impact', at: fb[3], until: 3.4, out: 'zoom', upper: true, fit: 1000, color: '#ff2d55', shadow: 'rgba(0,0,0,.5)' }),
    { type: 'flash', at: fb[3], dur: 0.25, color: '#ff2d55', alpha: 0.5 },
    T({ key: 'gym', font: F.condensed, size: 120, x: 540, y: 1520, align: 'center', anim: 'letters', at: 3.6, stagger: 0.04, spacing: 10, upper: true, fit: 980, shadow: 'rgba(0,0,0,.5)' }),
    T({ key: 'cta', font: F.sans, weight: 800, size: 54, x: 540, y: 1660, align: 'center', anim: 'wipe', at: 4.2, box: { color: '#ff2d55', radius: 8 } }),
    T({ key: 'tag', font: F.mono, weight: 700, size: 38, x: 540, y: 1780, align: 'center', anim: 'fade', at: 4.6 }),
  ],
  fields: [
    { key: 'w1', label: 'Word 1', value: 'No', max: 10 }, { key: 'w2', label: 'Word 2', value: 'Excuses', max: 10 },
    { key: 'w3', label: 'Word 3', value: 'Just', max: 10 }, { key: 'w4', label: 'Word 4', value: 'Results', max: 10 },
    { key: 'gym', label: 'Gym name', value: 'Iron House Gym', max: 20 },
    { key: 'cta', label: 'Offer', value: 'First week free', max: 22 },
    { key: 'tag', label: 'Your @name', value: '@ironhouse', max: 22 },
  ],
};

// ---------- 11. Polaroid memories ----------
const pol = [
  { sample: 'beach.jpg', box: { x: 120, y: 230, w: 520, h: 560 }, rotate: -8, cap: 'summer' },
  { sample: 'van.jpg', box: { x: 460, y: 470, w: 500, h: 540 }, rotate: 7, cap: 'road trip' },
  { sample: 'puppy.jpg', box: { x: 110, y: 830, w: 500, h: 540 }, rotate: 5, cap: 'new friend' },
  { sample: 'rooftop.jpg', box: { x: 470, y: 1060, w: 480, h: 520 }, rotate: -6, cap: 'us' },
  { sample: 'festival.jpg', box: { x: 280, y: 640, w: 520, h: 560 }, rotate: -2, cap: 'best night' },
];
const memories = {
  id: 'memories', name: 'Memories', category: 'Lifestyle', duration: 9, music: 'slow-sunday.mp3',
  slots: pol.map((p, i) => ({ id: 'p' + (i + 1), label: 'Photo ' + (i + 1), sample: p.sample })),
  backdrop: { slot: 'p1', darken: 0.3 },
  shots: pol.map((p, i) => ({ slot: 'p' + (i + 1), at: 0.3 + i * 1.0, in: 'drop', rotate: p.rotate, box: p.box, frame: 'polaroid', captionKey: 'c' + (i + 1), move: 'in', amount: 0.3 })),
  beats: pol.map((_, i) => 0.3 + i * 1.0 + 0.45),
  look: { grain: 0.3, vignette: 0.45, leak: 0.5, shade: { bottom: 0.5 } },
  layers: [
    T({ key: 'title', font: F.elegant, size: 190, x: 540, y: 1790, align: 'center', anim: 'write', at: 5.5, dur: 1.4, shadow: 'rgba(0,0,0,.6)', fit: 1000 }),
  ],
  fields: [
    { key: 'title', label: 'Title', value: 'best memories', max: 20 },
    ...pol.map((p, i) => ({ key: 'c' + (i + 1), label: 'Caption ' + (i + 1), value: p.cap, max: 16 })),
  ],
};

// ---------- 12. Slow mornings ----------
const mornings = {
  id: 'slow-mornings', name: 'Slow Mornings', category: 'Vlog', duration: 8, music: 'slow-sunday.mp3',
  slots: [{ id: 'v1', label: 'Main video', sample: 'cafe.mp4' }, { id: 'p1', label: 'Photo', sample: 'flatlay.jpg' }],
  shots: [
    { slot: 'v1', at: 0, in: 'fade', tin: 0.6, move: 'in', amount: 0.5 },
    { slot: 'p1', at: 4.3, in: 'fade', tin: 0.6, move: 'up' },
  ],
  look: { tint: 'rgba(255,170,90,.35)', fade: 0.12, grain: 0.5, vignette: 0.45, shade: { bottom: 0.6 } },
  layers: [
    { type: 'rec', at: 0 },
    T({ key: 'quote', font: F.serif, style: 'italic', weight: 400, size: 106, x: 540, y: 1420, align: 'center', anim: 'letters', at: 0.8, stagger: 0.035, shadow: 'rgba(0,0,0,.55)', lineHeight: 1.1, fit: 980 }),
    T({ key: 'date', font: F.mono, weight: 700, size: 38, x: 540, y: 1640, align: 'center', anim: 'type', at: 2.2, dur: 0.9, spacing: 4, upper: true, shadow: 'rgba(0,0,0,.5)' }),
  ],
  fields: [
    { key: 'quote', label: 'Quote', value: 'slow mornings,\nbig dreams', max: 40 },
    { key: 'date', label: 'Date line', value: 'dec 21 · 07:42 am', max: 26 },
  ],
};

export const TEMPLATES = [trip, dump, recap, ny, xmas, product, menu, beforeAfter, estate, fitness, memories, mornings];
export const byId = (id) => TEMPLATES.find((t) => t.id === id);
export const defaults = (tpl) => Object.fromEntries(tpl.fields.map((f) => [f.key, f.value]));
export const MEDIA_BASE = '/app/templates/media/';
