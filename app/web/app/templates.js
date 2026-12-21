// Video templates: choose a design, add photos, change the text, save an MP4. Everything runs on the phone.
import { W, H, loadFonts, drawFrame, slotAt } from '/app/templates/engine.mjs';
import { TEMPLATES, byId, defaults } from '/app/templates/library.mjs';
import { exportTemplate, cancelExport } from '/app/templates/export.mjs';

const $ = (id) => document.getElementById(id);
let tpl = null, media = {}, values = {}, playing = false, startAt = 0, pickSlot = null, resultUrl = null;
const ctx = $('canvas').getContext('2d');

// ---------- Gallery: every card plays its template with sample colours ----------
const cards = [];
function sampleMedia(t) {
  const out = {}, hues = [18, 200, 140, 330, 40, 260, 170, 0, 90, 220, 300, 60];
  t.slots.forEach((s, i) => {
    const c = document.createElement('canvas'); c.width = 300; c.height = 300;
    const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 300, 300);
    gr.addColorStop(0, `hsl(${hues[i % 12]} 45% 62%)`); gr.addColorStop(1, `hsl(${(hues[i % 12] + 40) % 360} 40% 38%)`);
    g.fillStyle = gr; g.fillRect(0, 0, 300, 300);
    g.fillStyle = 'rgba(255,255,255,.25)'; g.beginPath(); g.arc(210, 90, 46, 0, 7); g.fill();
    out[s] = c;
  });
  return out;
}
function buildGallery() {
  for (const t of TEMPLATES) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'card';
    const c = document.createElement('canvas'); c.width = 270; c.height = 480;
    b.append(c, Object.assign(document.createElement('span'), { textContent: t.name }), Object.assign(document.createElement('small'), { textContent: `${t.category} · ${t.slots.length} photo${t.slots.length > 1 ? 's' : ''} · ${t.duration}s` }));
    b.addEventListener('click', () => openEditor(t.id));
    $('grid').append(b);
    const g = c.getContext('2d'); g.scale(270 / W, 480 / H);
    cards.push({ t, g, media: sampleMedia(t), values: defaults(t) });
  }
  const t0 = performance.now();
  (function loop(now) {
    if (!$('gallery').hidden) for (const k of cards) drawFrame(k.g, k.t, k.media, k.values, ((now - t0) / 1000) % k.t.duration);
    requestAnimationFrame(loop);
  })(t0);
}

// ---------- Editor ----------
function openEditor(id) {
  tpl = byId(id); media = {}; values = defaults(tpl);
  $('barTitle').textContent = tpl.name;
  $('fields').replaceChildren(...tpl.fields.map((f) => {
    const label = document.createElement('label'); label.textContent = f.label;
    const input = document.createElement('input'); input.value = f.value; input.maxLength = f.max || 40; input.enterKeyHint = 'done';
    input.addEventListener('input', () => { values[f.key] = input.value; if (!playing) still(); });
    label.append(input); return label;
  }));
  show('editor'); history.pushState({ v: 'editor' }, ''); updateCount(); still();
}
function show(view) { for (const v of ['gallery', 'editor', 'result']) $(v).hidden = v !== view; window.scrollTo(0, 0); if (view === 'gallery') $('barTitle').textContent = 'Video templates'; }
function still() { drawFrame(ctx, tpl, media, values, tpl.duration - 0.4, 'edit'); }
function updateCount() {
  const n = tpl.slots.filter((s) => media[s]).length;
  $('count').textContent = `${n} of ${tpl.slots.length} photos`;
  $('hint').textContent = n < tpl.slots.length ? 'Tap the grey places to add photos.' : 'Tap a photo to change it.';
}
function setPlaying(on) {
  playing = on; $('play').textContent = on ? '❚❚' : '▶'; $('play').setAttribute('aria-label', on ? 'Pause preview' : 'Play preview');
  if (on) { startAt = performance.now(); requestAnimationFrame(tick); } else still();
}
function tick(now) {
  if (!playing || $('editor').hidden) return;
  drawFrame(ctx, tpl, media, values, ((now - startAt) / 1000) % tpl.duration, 'export');
  requestAnimationFrame(tick);
}
$('play').addEventListener('click', () => setPlaying(!playing));

async function loadImage(file) {
  // Downscale big phone photos once, so preview and export stay fast and light on memory.
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) throw Error('bad');
  const s = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
  if (s === 1) return bmp;
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
  return c;
}
async function useFiles(files, slots) {
  for (let i = 0; i < files.length && i < slots.length; i++) {
    try { media[slots[i]] = await loadImage(files[i]); } catch { alert('This photo could not be opened. Please choose another one.'); }
  }
  updateCount(); if (!playing) still();
}
$('canvas').addEventListener('click', (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  const slot = slotAt(tpl, (e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H);
  if (!slot) return;
  pickSlot = slot; $('file').value = ''; $('file').click();
});
$('file').addEventListener('change', () => { if ($('file').files[0] && pickSlot) useFiles([$('file').files[0]], [pickSlot]); });
$('addAll').addEventListener('click', () => { $('files').value = ''; $('files').click(); });
$('files').addEventListener('change', () => {
  const empty = tpl.slots.filter((s) => !media[s]);
  useFiles([...$('files').files], empty.length ? empty : tpl.slots);
});

// ---------- Export ----------
$('make').addEventListener('click', async () => {
  const missing = tpl.slots.filter((s) => !media[s]).length;
  if (missing && !confirm(`${missing} photo place${missing > 1 ? 's are' : ' is'} still empty. Save the video anyway?`)) return;
  setPlaying(false);
  $('busy').hidden = false; $('bar').style.width = '0%';
  try {
    const blob = await exportTemplate(tpl, media, values, (p) => { $('bar').style.width = Math.round(p * 100) + '%'; });
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = URL.createObjectURL(blob);
    $('video').src = resultUrl; $('save').href = resultUrl;
    $('save').download = `hansora-${tpl.id}.mp4`;
    show('result'); history.pushState({ v: 'result' }, '');
    $('video').play().catch(() => {});
  } catch (e) {
    if (!/cancel/i.test(e.message)) alert(e.message || 'Could not make the video. Please try again.');
  } finally { $('busy').hidden = true; }
});
$('cancel').addEventListener('click', cancelExport);
$('again').addEventListener('click', () => history.back());

// ---------- Back button ----------
window.addEventListener('popstate', () => {
  if (!$('result').hidden) { $('video').pause(); show('editor'); $('barTitle').textContent = tpl.name; still(); }
  else if (!$('editor').hidden) { setPlaying(false); show('gallery'); }
});
$('back').addEventListener('click', () => {
  if (!$('gallery').hidden) {
    const go = history.length > 1 ? () => history.back() : () => { location.href = '/index.html'; };
    if (window.HansoraLeave) window.HansoraLeave(go, true); else go();
  } else history.back();
});

await loadFonts();
buildGallery();
const start = new URLSearchParams(location.search).get('t');
if (start && byId(start)) openEditor(start);
