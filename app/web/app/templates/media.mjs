// Photos and videos in a project: the samples that come with a template, or the user's own files.
// Preview: images are drawn directly and videos play in hidden <video> elements kept in time.
// Export: video frames are read exactly with the device's decoder (Caption Studio's decoder.mjs).
import { openVideo } from '/caption-studio/decoder.mjs';
import { MEDIA_BASE } from './library.mjs';
import { timing, visible, localTime } from './project.mjs';

const isVideoName = (s) => /\.(mp4|m4v|mov|webm)$/i.test(s || '');

function videoElement(url) {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous';
    v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
    v.onloadeddata = () => resolve(v);
    v.onerror = () => reject(Error('This video could not be opened. Please choose another one.'));
    v.src = url;
  });
}
// Big phone photos are scaled down once, so preview and export stay fast and light on memory.
async function imageFrom(blob) {
  const bmp = await createImageBitmap(blob).catch(() => null);
  if (!bmp) throw Error('This photo could not be opened. Please choose another one.');
  const s = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  if (s === 1) return bmp;
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
  return c;
}
// A small picture of the item for the editor's timeline and the pick screen.
export function thumb(item, size = 160) {
  const c = document.createElement('canvas'), el = item.el, w = item.w || 1, h = item.h || 1, s = size / Math.min(w, h);
  c.width = size; c.height = size;
  try { c.getContext('2d').drawImage(el, (size - w * s) / 2, (size - h * s) / 2, w * s, h * s); } catch {}
  return c;
}

export async function fromFile(file) {
  const video = /^video\//.test(file.type) || isVideoName(file.name);
  if (!video) { const el = await imageFrom(file); return { kind: 'image', el, w: el.width, h: el.height, name: file.name }; }
  const url = URL.createObjectURL(file);
  try {
    const el = await videoElement(url);
    return { kind: 'video', el, w: el.videoWidth, h: el.videoHeight, duration: el.duration || 5, file, url, own: true, name: file.name };
  } catch (e) { URL.revokeObjectURL(url); throw e; }
}

const sampleCache = new Map();
export function sample(name) {
  if (!sampleCache.has(name)) sampleCache.set(name, (async () => {
    const url = MEDIA_BASE + name;
    if (!isVideoName(name)) { const blob = await (await fetch(url)).blob(); const el = await imageFrom(blob); return { kind: 'image', el, w: el.width, h: el.height, sample: true, name }; }
    const el = await videoElement(url);
    return { kind: 'video', el, w: el.videoWidth, h: el.videoHeight, duration: el.duration || 5, url, name, sample: true };
  })());
  return sampleCache.get(name);
}
export function release(item) {
  if (item?.own && item.url) { item.el.pause(); item.el.removeAttribute('src'); item.el.load(); URL.revokeObjectURL(item.url); item.url = null; }
}

// Preview source. playing(): videos play along; paused: they are moved to the right frame and onSeeked redraws.
export function previewSource(project, { playing, onSeeked }) {
  return (t) => {
    const tm = timing(project), on = new Set(visible(project, t, tm));
    const busy = new Set();
    // Videos that are not on screen are paused (saves battery).
    project.shots.forEach((s, i) => { if (s.item?.kind === 'video' && !on.has(i) && !s.item.el.paused && !busy.has(s.item)) s.item.el.pause(); });
    return (i) => {
      const it = project.shots[i]?.item;
      if (!it || !on.has(i)) return it?.kind === 'image' ? { img: it.el, w: it.w, h: it.h } : null;
      if (it.kind === 'image') return { img: it.el, w: it.w, h: it.h };
      const v = it.el, want = localTime(project, i, t, tm), live = t >= tm.starts[i] && t < tm.ends[i];
      busy.add(it);
      if (playing() && live) {
        if (v.paused) v.play().catch(() => {});
        if (Math.abs(v.currentTime - want) > 0.35) v.currentTime = want;
      } else {
        if (!v.paused) v.pause();
        if (Math.abs(v.currentTime - want) > 0.05 && !v.seeking) { v.currentTime = want; v.addEventListener('seeked', onSeeked, { once: true }); }
      }
      return v.readyState >= 2 ? { img: v, w: v.videoWidth, h: v.videoHeight } : null;
    };
  };
}
export function pauseAll(project) { for (const s of project?.shots || []) if (s.item?.kind === 'video') s.item.el.pause(); }

// Export source: for each frame, await prepare(t), then draw with the returned media(i).
// A video that is finished but still on screen is kept as a still picture and its decoder is closed.
export function exportSource(project) {
  const tm = timing(project), state = project.shots.map(() => ({ dec: undefined, seeker: null, still: null }));
  const fileOf = async (it) => {
    if (it.file) return it.file;
    const blob = await (await fetch(it.url)).blob();
    return (it.file = new File([blob], it.name || 'sample.mp4', { type: 'video/mp4' }));
  };
  const seek = async (st, it, at) => {
    if (!st.seeker) st.seeker = await videoElement(it.url || URL.createObjectURL(it.file));
    const v = st.seeker;
    if (Math.abs(v.currentTime - at) > 0.001) await new Promise((r) => { const tm2 = setTimeout(r, 3000); v.addEventListener('seeked', () => { clearTimeout(tm2); r(); }, { once: true }); v.currentTime = at; });
    return { img: v, w: v.videoWidth, h: v.videoHeight };
  };
  const frameOf = async (i, it, at) => {
    const st = state[i];
    if (st.still) return st.still;
    if (st.dec === undefined) st.dec = await openVideo({ file: await fileOf(it) }).catch(() => null);
    if (st.dec) {
      try { const f = await st.dec.frame(at); return { img: f, w: f.displayWidth, h: f.displayHeight }; }
      catch { st.dec.close(); st.dec = null; }
    }
    return seek(st, it, at);
  };
  const freeze = (i, m) => {
    const st = state[i], s = Math.min(1, 720 / Math.max(m.w, m.h)), c = document.createElement('canvas');
    c.width = Math.round(m.w * s); c.height = Math.round(m.h * s); c.getContext('2d').drawImage(m.img, 0, 0, c.width, c.height);
    st.still = { img: c, w: c.width, h: c.height };
    st.dec?.close(); st.dec = null;
    if (st.seeker) { st.seeker.removeAttribute('src'); st.seeker.load(); st.seeker = null; }
  };
  return {
    async prepare(t) {
      const got = new Map();
      for (const i of visible(project, t, tm)) {
        const it = project.shots[i].item;
        if (!it) continue;
        if (it.kind === 'image') { got.set(i, { img: it.el, w: it.w, h: it.h }); continue; }
        const m = await frameOf(i, it, localTime(project, i, t, tm));
        if (!state[i].still && t > tm.ends[i] + 0.05) freeze(i, m);
        got.set(i, state[i].still || m);
      }
      return (i) => got.get(i) || null;
    },
    close() {
      for (const st of state) { st.dec?.close(); if (st.seeker) { st.seeker.removeAttribute('src'); st.seeker.load(); } }
    },
  };
}
