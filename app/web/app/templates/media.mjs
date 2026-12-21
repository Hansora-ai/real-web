// Photos and videos used by a template: the samples that come with it, or the user's own files.
// Preview: images are drawn directly and videos play in hidden <video> elements kept in time.
// Export: video frames are read exactly with the device's decoder (Caption Studio's decoder.mjs).
import { openVideo } from '/caption-studio/decoder.mjs';
import { MEDIA_BASE } from './library.mjs';
import { activeShots } from './engine.mjs';

const isVideoName = (s) => /\.(mp4|m4v|mov|webm)$/i.test(s || '');

function videoElement(url) {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.loop = true; v.preload = 'auto'; v.crossOrigin = 'anonymous';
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

export async function fromFile(file) {
  const video = /^video\//.test(file.type) || isVideoName(file.name);
  if (!video) { const el = await imageFrom(file); return { kind: 'image', el, w: el.width, h: el.height }; }
  const url = URL.createObjectURL(file);
  const el = await videoElement(url);
  return { kind: 'video', el, w: el.videoWidth, h: el.videoHeight, duration: el.duration || 5, file, url, own: true };
}

const sampleCache = new Map();
export function sample(name) {
  if (!sampleCache.has(name)) sampleCache.set(name, (async () => {
    const url = MEDIA_BASE + name;
    if (!isVideoName(name)) { const blob = await (await fetch(url)).blob(); const el = await imageFrom(blob); return { kind: 'image', el, w: el.width, h: el.height, sample: true }; }
    const el = await videoElement(url);
    return { kind: 'video', el, w: el.videoWidth, h: el.videoHeight, duration: el.duration || 5, url, name, sample: true };
  })());
  return sampleCache.get(name);
}
export function release(item) {
  if (item?.own && item.url) { item.el.pause(); item.el.removeAttribute('src'); item.el.load(); URL.revokeObjectURL(item.url); }
}

// Preview source. playing: videos play along; paused: they are moved to the right frame and onSeeked redraws.
export function previewSource(items, { playing, onSeeked }) {
  return (slot, local) => {
    const it = items[slot];
    if (!it) return null;
    if (it.kind === 'image') return { img: it.el, w: it.w, h: it.h };
    const v = it.el, want = local % Math.max(0.1, it.duration - 0.05);
    if (playing()) {
      if (v.paused) v.play().catch(() => {});
      if (Math.abs(v.currentTime - want) > 0.35) v.currentTime = want;
    } else {
      if (!v.paused) v.pause();
      if (Math.abs(v.currentTime - want) > 0.04 && !v.seeking) { v.currentTime = want; v.addEventListener('seeked', onSeeked, { once: true }); }
    }
    return v.readyState >= 2 ? { img: v, w: v.videoWidth, h: v.videoHeight } : null;
  };
}
export function pauseAll(items) { for (const it of Object.values(items)) if (it?.kind === 'video') it.el.pause(); }

// Export source: for each frame, await prepare(t), then draw with the returned src.
export function exportSource(tpl, items) {
  const decoders = new Map(), seekers = new Map();
  const fileOf = async (it) => {
    if (it.file) return it.file;
    const blob = await (await fetch(it.url)).blob();
    return (it.file = new File([blob], it.name || 'sample.mp4', { type: 'video/mp4' }));
  };
  const seek = async (it, at) => {
    let v = seekers.get(it);
    if (!v) { v = await videoElement(it.url); seekers.set(it, v); }
    if (Math.abs(v.currentTime - at) > 0.001) await new Promise((r) => { const tm = setTimeout(r, 3000); v.addEventListener('seeked', () => { clearTimeout(tm); r(); }, { once: true }); v.currentTime = at; });
    return { img: v, w: v.videoWidth, h: v.videoHeight };
  };
  const frameOf = async (it, local) => {
    const at = local % Math.max(0.1, it.duration - 0.04);
    if (!decoders.has(it)) decoders.set(it, await openVideo({ file: await fileOf(it) }).catch(() => null));
    const d = decoders.get(it);
    if (d) {
      try { const f = await d.frame(at); return { img: f, w: f.displayWidth, h: f.displayHeight }; }
      catch { d.close(); decoders.set(it, null); }
    }
    return seek(it, at);
  };
  return {
    async prepare(t) {
      const got = {};
      const need = activeShots(tpl, t).map((a) => [a.shot.slot, a.local]);
      if (tpl.backdrop) need.push([tpl.backdrop.slot, t]);
      for (const s of tpl.shots) if (s.compare && t >= s.at) need.push([s.compare.slot, t - s.at]);
      for (const [slot, local] of need) {
        if (!slot || got[slot] !== undefined) continue;
        const it = items[slot];
        got[slot] = !it ? null : it.kind === 'image' ? { img: it.el, w: it.w, h: it.h } : await frameOf(it, local);
      }
      return (slot) => got[slot] || null;
    },
    close() {
      for (const d of decoders.values()) d?.close();
      for (const v of seekers.values()) { v.removeAttribute('src'); v.load(); }
    },
  };
}
