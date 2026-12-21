// Video templates: choose a template, swap in your photos or videos, change the text, save an MP4 with music.
// Everything runs on the phone.
import { W, H, loadFonts, drawFrame } from '/app/templates/engine.mjs';
import { TEMPLATES, byId, defaults, MEDIA_BASE } from '/app/templates/library.mjs';
import { exportTemplate, cancelExport } from '/app/templates/export.mjs';
import { sample, fromFile, release, previewSource, pauseAll } from '/app/templates/media.mjs';

const $ = (id) => document.getElementById(id);
const ctx = $('canvas').getContext('2d');
ctx.setTransform($('canvas').width / W, 0, 0, $('canvas').height / H, 0, 0);
let tpl = null, items = {}, values = {}, playing = false, startAt = 0, pausedAt = 0, pickSlot = null, resultUrl = null, raf = 0;
const music = new Audio(); music.loop = true; music.preload = 'auto';

// ---------- Gallery ----------
const categories = ['All', ...new Set(TEMPLATES.map((t) => t.category))];
let category = 'All';
function buildGallery() {
  $('chips').replaceChildren(...categories.map((c) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = c; b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(c === category));
    b.addEventListener('click', () => { category = c; buildGallery(); });
    return b;
  }));
  $('grid').replaceChildren(...TEMPLATES.filter((t) => category === 'All' || t.category === category).map((t) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'card'; b.setAttribute('aria-label', t.name);
    const v = document.createElement('video');
    Object.assign(v, { muted: true, loop: true, autoplay: true, playsInline: true, preload: 'metadata', poster: `${MEDIA_BASE}previews/${t.id}.jpg` });
    v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.src = `${MEDIA_BASE}previews/${t.id}.mp4`;
    const len = Object.assign(document.createElement('span'), { className: 'len', textContent: t.duration + 's' });
    const cap = document.createElement('div'); cap.className = 'cap';
    const kinds = t.slots.length === 1 ? '1 clip' : `${t.slots.length} clips`;
    cap.append(Object.assign(document.createElement('span'), { textContent: t.name }), Object.assign(document.createElement('small'), { textContent: `${t.category} · ${kinds}` }));
    b.append(v, len, cap);
    b.addEventListener('click', () => openEditor(t.id));
    return b;
  }));
  // Only previews on screen play (saves battery on long lists).
  const io = new IntersectionObserver((es) => es.forEach((e) => { const v = e.target.querySelector('video'); if (e.isIntersecting) v.play().catch(() => {}); else v.pause(); }), { threshold: 0.2 });
  document.querySelectorAll('.card').forEach((c) => io.observe(c));
}

// ---------- Editor ----------
async function openEditor(id) {
  tpl = byId(id); values = defaults(tpl);
  for (const it of Object.values(items)) release(it);
  items = {};
  $('barTitle').textContent = tpl.name;
  $('fields').replaceChildren(...tpl.fields.map((f) => {
    const label = document.createElement('label'); label.textContent = f.label;
    const multi = f.value.includes('\n');
    const input = document.createElement(multi ? 'textarea' : 'input');
    input.value = f.value; input.maxLength = f.max || 40; if (!multi) input.enterKeyHint = 'done';
    input.addEventListener('input', () => { values[f.key] = input.value; if (!playing) draw(); });
    label.append(input); return label;
  }));
  show('editor'); history.pushState({ v: 'editor' }, '');
  music.src = MEDIA_BASE + tpl.music;
  pausedAt = Math.min(tpl.duration - 0.5, 3);
  renderSlots();
  await Promise.all(tpl.slots.map(async (s) => { items[s.id] = await sample(s.sample).catch(() => null); }));
  renderSlots();
  setPlaying(true, 0);
}
function show(view) {
  for (const v of ['gallery', 'editor', 'result']) $(v).hidden = v !== view;
  window.scrollTo(0, 0);
  if (view === 'gallery') $('barTitle').textContent = 'Video templates';
  document.querySelectorAll('.card video').forEach((v) => (view === 'gallery' ? v.play().catch(() => {}) : v.pause()));
}
function renderSlots() {
  $('slots').replaceChildren(...tpl.slots.map((s) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'slot'; b.setAttribute('aria-label', `Replace ${s.label}`);
    const c = document.createElement('canvas'); c.width = 168; c.height = 298;
    const it = items[s.id];
    if (it) {
      const g = c.getContext('2d'), iw = it.kind === 'video' ? it.el.videoWidth : it.w, ih = it.kind === 'video' ? it.el.videoHeight : it.h;
      const k = Math.max(168 / iw, 298 / ih); try { g.drawImage(it.el, (168 - iw * k) / 2, (298 - ih * k) / 2, iw * k, ih * k); } catch {}
    }
    const tag = Object.assign(document.createElement('span'), { className: 'tag' + (it && !it.sample ? ' mine' : ''), textContent: it && !it.sample ? 'Yours' : 'Sample' });
    b.append(c, tag, Object.assign(document.createElement('small'), { textContent: s.label }));
    b.addEventListener('click', () => { pickSlot = s.id; $('file').value = ''; $('file').click(); });
    return b;
  }));
  const mine = tpl.slots.filter((s) => items[s.id] && !items[s.id].sample).length;
  $('hint').textContent = mine ? `${mine} of ${tpl.slots.length} replaced. Tap a picture to change it.` : 'Tap a picture to replace the sample with yours.';
}

const now = () => (playing ? ((performance.now() - startAt) / 1000) % tpl.duration : pausedAt);
const src = () => previewSource(items, { playing: () => playing, onSeeked: () => { if (!playing) draw(); } });
function draw() {
  if (!tpl) return;
  const t = now();
  drawFrame(ctx, tpl, src(), values, t, 'edit');
  $('scrub').style.width = (100 * t / tpl.duration) + '%';
}
let lastT = 0;
function loop() {
  if (!playing || $('editor').hidden) return;
  const t = now();
  if (t < lastT) { music.currentTime = 0; } // looped
  lastT = t;
  draw();
  raf = requestAnimationFrame(loop);
}
function setPlaying(on, from) {
  cancelAnimationFrame(raf);
  playing = on;
  $('play').textContent = on ? '❚❚' : '▶'; $('play').setAttribute('aria-label', on ? 'Pause preview' : 'Play preview');
  if (on) {
    const t = from ?? pausedAt; startAt = performance.now() - t * 1000; lastT = t;
    music.currentTime = t; music.play().catch(() => {});
    raf = requestAnimationFrame(loop);
  } else {
    pausedAt = now(); music.pause(); pauseAll(items); draw();
  }
}
$('play').addEventListener('click', () => setPlaying(!playing, playing ? undefined : (pausedAt >= tpl.duration - 0.4 ? 0 : pausedAt)));
$('canvas').addEventListener('click', () => setPlaying(!playing));

async function useFiles(files, slots) {
  const was = playing; if (was) setPlaying(false);
  for (let i = 0; i < files.length && i < slots.length; i++) {
    try { const it = await fromFile(files[i]); release(items[slots[i]]); items[slots[i]] = it; }
    catch (e) { alert(e.message || 'This file could not be opened. Please choose another one.'); }
  }
  renderSlots(); setPlaying(true, 0);
}
$('file').addEventListener('change', () => { if ($('file').files[0] && pickSlot) useFiles([$('file').files[0]], [pickSlot]); });
$('addAll').addEventListener('click', () => { $('files').value = ''; $('files').click(); });
$('files').addEventListener('change', () => {
  const samples = tpl.slots.filter((s) => !items[s.id] || items[s.id].sample).map((s) => s.id);
  useFiles([...$('files').files], samples.length ? samples : tpl.slots.map((s) => s.id));
});

// ---------- Export ----------
$('make').addEventListener('click', async () => {
  const samples = tpl.slots.filter((s) => !items[s.id] || items[s.id].sample).length;
  if (samples === tpl.slots.length && !confirm('You have not added your own photos or videos yet. Save the video with the samples?')) return;
  setPlaying(false);
  $('busy').hidden = false; $('bar').style.width = '0%'; $('pct').textContent = '0%';
  try {
    const blob = await exportTemplate(tpl, items, values, (p) => { $('bar').style.width = Math.round(p * 100) + '%'; $('pct').textContent = Math.round(p * 100) + '%'; });
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = URL.createObjectURL(blob);
    $('video').src = resultUrl; $('save').href = resultUrl; $('save').download = `hansora-${tpl.id}.mp4`;
    show('result'); history.pushState({ v: 'result' }, '');
    $('video').play().catch(() => {});
  } catch (e) {
    if (!/cancel/i.test(e.message)) alert(e.message || 'Could not make the video. Please try again.');
  } finally { $('busy').hidden = true; }
});
$('cancel').addEventListener('click', cancelExport);
$('again').addEventListener('click', () => history.back());

// ---------- Back ----------
window.addEventListener('popstate', () => {
  if (!$('result').hidden) { $('video').pause(); show('editor'); $('barTitle').textContent = tpl.name; setPlaying(true, 0); }
  else if (!$('editor').hidden) { setPlaying(false); show('gallery'); }
});
$('back').addEventListener('click', () => {
  if (!$('gallery').hidden) {
    const go = history.length > 1 ? () => history.back() : () => { location.href = '/index.html'; };
    if (window.HansoraLeave) window.HansoraLeave(go, true); else go();
  } else history.back();
});
document.addEventListener('visibilitychange', () => { if (document.hidden && playing) setPlaying(false); });

buildGallery();
await loadFonts();
const start = new URLSearchParams(location.search).get('t');
if (start && byId(start)) openEditor(start);
