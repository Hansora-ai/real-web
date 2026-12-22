// Video templates, like a mobile video app: pick a template, watch its preview, choose your photos or videos,
// tap Generate and the edit is made for you. Then fine-tune it in the editor (length of each clip, order, replace,
// add or delete clips, change the words, music on or off) and download. Everything runs on the phone.
import { W, H, loadFonts } from '/app/templates/engine.mjs';
import { TEMPLATES, CATEGORIES, byId, MEDIA_BASE, clipsLabel, drawFrame } from '/app/templates/library.mjs';
import { newProject, timing, frameInfo, maxDur, autoShot, MIN_DUR } from '/app/templates/project.mjs';
import { exportProject, cancelExport } from '/app/templates/export.mjs';
import { sample, fromFile, release, previewSource, pauseAll, thumb } from '/app/templates/media.mjs';

const $ = (id) => document.getElementById(id);
const PX = 64; // timeline pixels per second
let tpl = null, picks = [], project = null, sel = -1, adjust = null, resultUrl = null, openEditorAfter = false;
let playing = false, t = 0, playFrom = 0, playClock = 0, raf = 0, src = null;
const music = new Audio(); music.loop = true; music.preload = 'auto';

function toast(msg) {
  const el = $('toast'); el.textContent = msg; el.classList.add('on');
  clearTimeout(toast.tm); toast.tm = setTimeout(() => el.classList.remove('on'), 2600);
}
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ---------- Screens and the back button ----------
const views = ['preview', 'pick', 'loading', 'editor', 'result'];
let stack = [];
function show(name, push = true) {
  for (const v of views) $(v).hidden = v !== name;
  document.body.style.overflow = name ? 'hidden' : '';
  if (push && name) { stack.push(name); history.pushState({ v: name }, ''); }
}
function leave(name) {
  if (name === 'preview') { $('pv').pause(); $('pv').removeAttribute('src'); $('pv').load(); }
  if (name === 'editor') { stopPlay(); }
}
function back() {
  const cur = stack[stack.length - 1];
  if (cur === 'loading' || !$('busy').hidden) return false;
  if (cur === 'editor' && !confirm('Leave the editor? Your edit will be lost.')) return false;
  stack.pop(); leave(cur);
  const prev = stack[stack.length - 1];
  if (cur === 'editor') { project = null; if (prev !== 'pick') clearPicks(); }
  if (cur === 'pick') clearPicks();
  if (prev === 'preview') openPreview(tpl, false);
  else if (prev) show(prev, false);
  else { show(null, false); for (const v of views) $(v).hidden = true; clearPicks(); }
  if (prev === 'pick') renderPicks();
  if (prev === 'editor') draw();
  return true;
}
addEventListener('popstate', () => { if (stack.length && !back()) history.pushState({ v: stack[stack.length - 1] }, ''); });
const goBack = () => { if (stack.length) history.back(); };
$('back').addEventListener('click', () => { if (history.length > 1) history.back(); else location.href = '/app/home.html'; });

// ---------- 1. Gallery ----------
let category = 'All';
const cardObserver = 'IntersectionObserver' in window ? new IntersectionObserver((list) => {
  for (const e of list) { const v = e.target; if (e.isIntersecting) v.play().catch(() => {}); else v.pause(); }
}, { rootMargin: '120px' }) : null;
function buildGallery() {
  $('chips').replaceChildren(...CATEGORIES.map((c) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = c; b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(c === category));
    b.addEventListener('click', () => { category = c; buildGallery(); });
    return b;
  }));
  $('grid').replaceChildren(...TEMPLATES.filter((x) => category === 'All' || x.category === category).map((x) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'card'; b.setAttribute('aria-label', x.name);
    const v = document.createElement('video');
    Object.assign(v, { muted: true, loop: true, playsInline: true, preload: 'metadata', poster: `${MEDIA_BASE}previews/${x.id}.jpg` });
    v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.src = `${MEDIA_BASE}previews/${x.id}.mp4`;
    cardObserver ? cardObserver.observe(v) : v.play().catch(() => {});
    const cap = document.createElement('div'); cap.className = 'cap';
    cap.append(Object.assign(document.createElement('span'), { textContent: x.name }), Object.assign(document.createElement('small'), { textContent: `${clipsLabel(x)} · 1 ad or 20⚡` }));
    b.append(v, cap);
    b.addEventListener('click', () => openPreview(x));
    return b;
  }));
}

// ---------- 2. Preview ----------
function openPreview(x, push = true) {
  tpl = x;
  const v = $('pv');
  v.poster = `${MEDIA_BASE}previews/${x.id}.jpg`; v.src = `${MEDIA_BASE}previews/${x.id}.mp4`;
  v.muted = false; v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
  $('pvSound').textContent = v.muted ? '🔇' : '🔊';
  $('pvCat').textContent = x.category; $('pvName').textContent = x.name;
  $('pvInfo').textContent = `Choose exactly ${x.max} photos or videos`;
  show('preview', push);
}
$('pvClose').addEventListener('click', goBack);
$('pvSound').addEventListener('click', () => { const v = $('pv'); v.muted = !v.muted; $('pvSound').textContent = v.muted ? '🔇' : '🔊'; });
$('useBtn').addEventListener('click', () => { clearPicks(); pickMode = 'start'; $('files').click(); });
$('sampleBtn').addEventListener('click', async () => {
  clearPicks();
  try { picks = await Promise.all(tpl.samples.map(sample)); } catch { toast('The samples could not be loaded. Please try again.'); return; }
  $('pv').pause(); generate();
});

// ---------- 3. Choose clips ----------
let pickMode = 'start';
const MAX_FILE = 400 * 1024 * 1024; // one huge video would run the phone out of memory
function clearPicks() { for (const it of picks) if (!project?.shots.some((s) => s.item === it)) release(it); picks = []; }
async function readFiles(files, limit) {
  const out = [], list = [...files].slice(0, limit);
  if (files.length > limit) toast(`This template takes exactly ${tpl.max} clips. Only the first ${limit} were added.`);
  for (const f of list) {
    if (f.size > MAX_FILE) { toast(`${f.name || 'A file'} is too big (over 400 MB) and was skipped.`); continue; }
    try {
      const it = await fromFile(f);
      if (it.kind === 'video') await new Promise((r) => { const v = it.el; v.addEventListener('seeked', r, { once: true }); v.currentTime = Math.min(0.5, (it.duration || 1) / 3); setTimeout(r, 1500); });
      it.thumb = thumb(it, 240).toDataURL('image/jpeg', 0.7);
      out.push(it);
    } catch (e) { toast(e.message || 'A file could not be opened.'); }
  }
  return out;
}
$('files').addEventListener('change', async (e) => {
  const files = [...(e.target.files || [])]; if (!files.length) return;
  e.target.value = '';
  if (pickMode === 'editor') {
    const room = tpl.max - project.shots.length;
    const added = await readFiles(files, Math.max(0, room));
    for (const it of added) project.shots.push(autoShot(tpl, it, project.shots.length));
    afterEdit(); return;
  }
  const added = await readFiles(files, tpl.max - (pickMode === 'more' ? picks.length : 0));
  if (pickMode === 'start') picks = added; else picks.push(...added);
  if (!picks.length) return;
  $('pv').pause();
  if (stack[stack.length - 1] !== 'pick') show('pick');
  renderPicks();
});
function renderPicks() {
  const n = picks.length, ok = n >= tpl.min;
  $('pickCount').textContent = `${n} / ${tpl.max}`;
  $('pickHint').textContent = ok ? 'Looks good. Tap Generate and the edit is made for you.' : `Add ${tpl.max - n} more (this template takes exactly ${tpl.max}).`;
  $('genBtn').disabled = !ok; $('genBtn').classList.toggle('accent', ok);
  const tiles = picks.map((it, i) => {
    const d = document.createElement('div'); d.className = 'pick-item';
    const img = new Image(); img.src = it.thumb; img.alt = '';
    const rm = Object.assign(document.createElement('button'), { type: 'button', className: 'rm', textContent: '✕' }); rm.setAttribute('aria-label', 'Remove');
    rm.addEventListener('click', () => { release(picks[i]); picks.splice(i, 1); renderPicks(); });
    d.append(img, Object.assign(document.createElement('span'), { className: 'n', textContent: i + 1 }), rm);
    if (it.kind === 'video') d.append(Object.assign(document.createElement('span'), { className: 'vid', textContent: '▶ ' + fmt(it.duration) }));
    return d;
  });
  if (n < tpl.max) {
    const add = document.createElement('button'); add.type = 'button'; add.className = 'pick-add';
    add.innerHTML = '<b>+</b>Add more';
    add.addEventListener('click', () => { pickMode = 'more'; $('files').click(); });
    tiles.push(add);
  }
  $('pickGrid').replaceChildren(...tiles);
}
$('pickBack').addEventListener('click', goBack);
$('genBtn').addEventListener('click', generate);

// ---------- 4. Generate ----------
async function generate() {
  if (picks.length < 1) return;
  show('loading');
  const pics = $('ldPics');
  pics.replaceChildren(...picks.slice(0, 12).map((it) => { const i = new Image(); i.src = it.thumb || thumb(it, 240).toDataURL('image/jpeg', 0.7); return i; }));
  const steps = ['Matching your clips to the beat', 'Placing every shot', 'Adding motion and text', 'Final touches'];
  let k = 0;
  const tick = () => { [...pics.children].forEach((c, j) => c.classList.toggle('on', j === k % pics.children.length)); $('ldText').textContent = steps[Math.min(steps.length - 1, Math.floor(k / 2))]; $('ldBar').style.width = Math.min(100, 12 + k * 12) + '%'; k++; };
  tick(); const timer = setInterval(tick, 320);
  const started = performance.now();
  await loadFonts();
  for (const it of picks) if (!it.thumb) it.thumb = thumb(it, 240).toDataURL('image/jpeg', 0.7);
  project = newProject(tpl, picks.slice());
  music.src = MEDIA_BASE + tpl.music;
  await new Promise((r) => setTimeout(r, Math.max(0, 2300 - (performance.now() - started))));
  clearInterval(timer); $('ldBar').style.width = '100%';
  stack.pop(); // the loading screen is not a back step
  history.replaceState({ v: 'editor' }, '');
  stack.push('editor'); show('editor', false);
  openEditor();
}

// ---------- 5. Editor ----------
const canvas = $('canvas'), ctx = canvas.getContext('2d');
function openEditor() {
  sel = -1; adjust = null; t = 0;
  $('edName').textContent = tpl.name;
  src = previewSource(project, { playing: () => playing, onSeeked: () => { if (!playing) draw(); } });
  buildFields(); renderTimeline(); setTools(); updateMusicLabel();
  draw(); play();
}
function draw() {
  if (!project) return;
  const tm = timing(project);
  ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  drawFrame(ctx, tpl, frameInfo(project, t, src(t), 'edit', tm));
  $('time').textContent = `${fmt(t)} / ${fmt(tm.total)}`;
  $('scrub').value = String(Math.round((t / tm.total) * 1000));
  const head = $('tlIn').querySelector('.tl-head');
  if (head) {
    head.style.left = `calc(50vw + ${t * PX}px)`;
    if (playing) $('tl').scrollLeft = t * PX;
  }
}
function loop(now) {
  if (!playing) return;
  const total = timing(project).total;
  t = playFrom + (now - playClock) / 1000;
  if (t >= total) { playFrom = 0; playClock = now; t = 0; syncMusic(true); }
  draw();
  raf = requestAnimationFrame(loop);
}
function syncMusic(restart) {
  if (!project?.music) { music.pause(); return; }
  if (restart || Math.abs(music.currentTime - t) > 0.25) { try { music.currentTime = t % (music.duration || 9999); } catch {} }
  music.play().catch(() => {});
}
function play() { if (playing || !project) return; playing = true; playFrom = t >= timing(project).total - 0.05 ? 0 : t; playClock = performance.now(); syncMusic(true); $('pp').textContent = '❚❚'; raf = requestAnimationFrame(loop); }
function stopPlay() { playing = false; cancelAnimationFrame(raf); music.pause(); if (project) pauseAll(project); $('pp').textContent = '▶'; }
function seek(to) { stopPlay(); t = Math.max(0, Math.min(timing(project).total - 0.01, to)); draw(); }
$('pp').addEventListener('click', () => (playing ? stopPlay() : play()));
canvas.addEventListener('click', () => (playing ? stopPlay() : play()));
$('scrub').addEventListener('input', (e) => seek((e.target.value / 1000) * timing(project).total));

function renderTimeline() {
  const tm = timing(project), inner = $('tlIn');
  const nodes = [];
  if (tm.intro > 0.05) nodes.push(Object.assign(document.createElement('div'), { className: 'tl-block', textContent: 'Intro', style: `width:${tm.intro * PX - 3}px` }));
  project.shots.forEach((s, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'tl-shot' + (i === sel ? ' sel' : '');
    b.style.width = Math.max(26, s.dur * PX - 3) + 'px';
    b.style.backgroundImage = `url(${s.item.thumb})`;
    b.append(Object.assign(document.createElement('span'), { textContent: s.dur.toFixed(1) + 's' }));
    b.setAttribute('aria-label', `Clip ${i + 1}, ${s.dur.toFixed(1)} seconds`);
    b.addEventListener('click', () => select(i === sel ? -1 : i));
    nodes.push(b);
  });
  if (project.shots.length < tpl.max) {
    const add = Object.assign(document.createElement('button'), { type: 'button', className: 'tl-add', textContent: '+' }); add.setAttribute('aria-label', 'Add clip');
    add.addEventListener('click', addClips); nodes.push(add);
  }
  if (tm.total - tm.outroAt > 0.05) nodes.push(Object.assign(document.createElement('div'), { className: 'tl-block', textContent: 'End', style: `width:${(tm.total - tm.outroAt) * PX - 3}px` }));
  nodes.push(Object.assign(document.createElement('div'), { className: 'tl-head' }));
  inner.replaceChildren(...nodes);
}
function select(i) {
  sel = i; adjust = null; $('adjust').hidden = true;
  if (i >= 0) { const tm = timing(project); seek(tm.starts[i] + 0.02); $('tl').scrollTo({ left: tm.starts[i] * PX, behavior: 'smooth' }); }
  renderTimeline(); setTools();
}
function setTools() {
  const on = sel >= 0;
  $('toolsMain').hidden = on; $('toolsShot').hidden = !on;
  if (on) {
    const s = project.shots[sel], n = project.shots.length;
    $('sStart').disabled = s.item.kind !== 'video';
    $('sLeft').disabled = sel === 0; $('sRight').disabled = sel === n - 1;
    $('sCopy').disabled = n >= tpl.max; $('sDelete').disabled = n <= 1;
  }
  $('tAdd').disabled = project.shots.length >= tpl.max;
}
function afterEdit(keepTime) {
  const total = timing(project).total;
  if (!keepTime) t = Math.min(t, total - 0.01);
  if (sel >= project.shots.length) sel = project.shots.length - 1;
  src = previewSource(project, { playing: () => playing, onSeeked: () => { if (!playing) draw(); } });
  renderTimeline(); setTools(); draw();
}
function showAdjust(kind) {
  const s = project.shots[sel]; adjust = kind;
  const r = $('adjRange');
  if (kind === 'length') { $('adjLabel').textContent = 'Length'; r.min = Math.round(MIN_DUR * 10); r.max = Math.round(maxDur(s) * 10); r.value = Math.round(s.dur * 10); }
  else { $('adjLabel').textContent = 'Starts at'; r.min = 0; r.max = Math.max(0, Math.floor(((s.item.duration || 1) - MIN_DUR) * 10)); r.value = Math.round((s.from || 0) * 10); }
  $('adjVal').textContent = (r.value / 10).toFixed(1) + 's';
  $('adjust').hidden = false;
}
$('adjRange').addEventListener('input', (e) => {
  const s = project.shots[sel], v = e.target.value / 10;
  if (adjust === 'length') s.dur = Math.max(MIN_DUR, Math.min(maxDur(s), v));
  else { s.from = v; s.dur = Math.min(s.dur, maxDur(s)); }
  $('adjVal').textContent = v.toFixed(1) + 's';
  const tm = timing(project); t = tm.starts[sel] + (adjust === 'length' ? Math.max(0, s.dur - 0.05) : 0.02);
  afterEdit(true);
});
$('sLength').addEventListener('click', () => (adjust === 'length' ? ($('adjust').hidden = !$('adjust').hidden) : showAdjust('length')));
$('sStart').addEventListener('click', () => (adjust === 'start' ? ($('adjust').hidden = !$('adjust').hidden) : showAdjust('start')));
const swap = (a, b) => { const s = project.shots; [s[a], s[b]] = [s[b], s[a]]; sel = b; afterEdit(); };
$('sLeft').addEventListener('click', () => sel > 0 && swap(sel, sel - 1));
$('sRight').addEventListener('click', () => sel < project.shots.length - 1 && swap(sel, sel + 1));
$('sCopy').addEventListener('click', () => { if (project.shots.length >= tpl.max) return; project.shots.splice(sel + 1, 0, { ...project.shots[sel] }); sel++; afterEdit(); });
$('sDelete').addEventListener('click', () => {
  if (project.shots.length <= 1) return;
  const [gone] = project.shots.splice(sel, 1);
  if (!project.shots.some((s) => s.item === gone.item)) release(gone.item);
  sel = -1; $('adjust').hidden = true; afterEdit();
});
$('sDone').addEventListener('click', () => select(-1));
$('sReplace').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async (e) => {
  const f = e.target.files?.[0]; e.target.value = '';
  if (!f || sel < 0) return;
  const [it] = await readFiles([f], 1); if (!it) return;
  const old = project.shots[sel], fresh = autoShot(tpl, it, sel);
  project.shots[sel] = { ...fresh, dur: Math.min(old.dur, maxDur(fresh)) };
  if (!project.shots.some((s) => s.item === old.item)) release(old.item);
  afterEdit();
});
function addClips() { if (project.shots.length >= tpl.max) return; pickMode = 'editor'; $('files').click(); }
$('tAdd').addEventListener('click', addClips);
function updateMusicLabel() { $('tMusicL').textContent = project.music ? 'Music on' : 'Music off'; }
$('tMusic').addEventListener('click', () => { project.music = !project.music; updateMusicLabel(); if (playing) syncMusic(true); else music.pause(); });

function buildFields() {
  $('fields').replaceChildren(...tpl.fields.map((f) => {
    const label = document.createElement('label'); label.textContent = f.label;
    const input = document.createElement('input');
    input.value = project.values[f.key] ?? ''; input.maxLength = 60; input.autocomplete = 'off';
    input.addEventListener('input', () => { project.values[f.key] = input.value; if (!playing) draw(); });
    label.append(input); return label;
  }));
}
$('tText').addEventListener('click', () => { stopPlay(); $('textSheet').hidden = false; });
$('textDone').addEventListener('click', () => { $('textSheet').hidden = true; draw(); });
$('edBack').addEventListener('click', goBack);

// ---------- 6. Download ----------
$('dlBtn').addEventListener('click', async () => {
  stopPlay(); $('textSheet').hidden = true;
  if (project.shots.every((s) => s.item.sample) && !confirm('You are still using the sample clips. Save this video anyway?')) return;
  // Unlock once per edit (1 watched ad, or 20⚡ which unlocks the template for good). The server checks a frame of every clip and the text first.
  if (!project.unlocked) {
    const frames = project.shots.slice(0, 12).map((s) => s.item.thumb || thumb(s.item, 240).toDataURL('image/jpeg', 0.7));
    project.runId = project.runId || 'tpl-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
    const ok = await window.HansoraTemplateUnlock.open({ toast, runId: project.runId, template: tpl.id, name: tpl.name, texts: tpl.fields.map((f) => project.values[f.key] || ''), frames });
    if (!ok) { openEditorAfter = false; return; }
    project.unlocked = true;
  }
  $('busy').hidden = false; $('bar').style.width = '0%'; $('pct').textContent = '0%';
  try {
    const blob = await exportProject(project, (p) => { $('bar').style.width = Math.round(p * 100) + '%'; $('pct').textContent = Math.round(p * 100) + '%'; });
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = URL.createObjectURL(blob);
    $('video').src = resultUrl; $('save').href = resultUrl;
    $('save').download = `hansora-${tpl.id}.mp4`;
    show('result');
    if (openEditorAfter) { openEditorAfter = false; $('editMore').click(); return; }
    $('video').play().catch(() => {});
  } catch (e) {
    openEditorAfter = false;
    if (!/cancelled/i.test(e.message)) toast(e.message || 'The video could not be made. Please try again.');
  } finally { $('busy').hidden = true; }
});
$('cancel').addEventListener('click', cancelExport);
// Edit more (editor toolbar): makes the video (same 1 ad or 20⚡ as Export), then opens it in the full editor.
$('tEdit').addEventListener('click', () => { openEditorAfter = true; $('dlBtn').click(); });
// Edit more: the finished video opens in the full editor (Caption Studio) for music, text, captions and trims.
// It is handed over through this phone's IndexedDB; nothing is uploaded.
$('editMore').addEventListener('click', async () => {
  if (!resultUrl) return;
  try {
    const blob = await (await fetch(resultUrl)).blob();
    const file = new File([blob], `hansora-${tpl.id}.mp4`, { type: 'video/mp4' });
    await new Promise((resolve, reject) => {
      const open = indexedDB.open('hansora-handoff', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('files');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => { const tx = open.result.transaction('files', 'readwrite'); tx.objectStore('files').put(file, 'template'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); };
    });
    $('video').pause();
    location.href = '/caption-studio.html?from=template';
  } catch (e) { toast('The editor could not be opened. Save the video and add it in the editor instead.'); }
});
$('resBack').addEventListener('click', goBack);
$('again').addEventListener('click', () => {
  $('video').pause();
  const n = stack.length; stack = []; for (const v of views) $(v).hidden = true;
  clearPicks(); project = null; document.body.style.overflow = '';
  history.go(-n);
});
document.addEventListener('visibilitychange', () => { if (document.hidden) { stopPlay(); $('pv').pause(); } });

// Start: a template can be opened directly with ?t=<id>.
buildGallery();
loadFonts();
const start = byId(new URLSearchParams(location.search).get('t'));
if (start) openPreview(start);
