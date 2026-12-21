// A project is a template filled with the user's clips: a list of shots (photo or video, how long it shows,
// where a video starts) plus the template's texts. The editor changes the project; preview and export read it.
import { clamp, span } from './engine.mjs';

export const MIN_DUR = 0.4, MAX_PHOTO = 6;

export function maxDur(shot) {
  return shot.item?.kind === 'video' ? Math.max(MIN_DUR, (shot.item.duration || 5) - (shot.from || 0) - 0.05) : MAX_PHOTO;
}
// The automatic edit: each clip gets the template's rhythm, videos a little longer when they are long enough.
export function autoShot(tpl, item, i) {
  const base = Array.isArray(tpl.shot) ? tpl.shot[i % tpl.shot.length] : tpl.shot;
  const s = { item, from: 0, dur: base };
  if (item?.kind === 'video') {
    s.from = item.duration > 3 ? Math.min(0.3, item.duration * 0.05) : 0;
    s.dur = Math.min(base * (tpl.videoBoost ?? 1.4), maxDur(s));
  }
  s.dur = Math.max(MIN_DUR, Math.round(s.dur * 10) / 10);
  return s;
}
export function newProject(tpl, items, values) {
  return {
    tpl, shots: items.map((it, i) => autoShot(tpl, it, i)),
    values: values || Object.fromEntries(tpl.fields.map((f) => [f.key, f.value])),
    music: true,
  };
}

// When each shot starts and ends, and the whole length.
export function timing(p) {
  const tpl = p.tpl, starts = [], ends = [];
  let at = tpl.intro || 0;
  for (const s of p.shots) { starts.push(at); at += s.dur; ends.push(at); }
  const outroAt = at, total = at + (tpl.outro || 0);
  return { intro: tpl.intro || 0, starts, ends, outroAt, total };
}
export const duration = (p) => timing(p).total;

// Which shots are on screen at t (their media is needed). tpl.keep: 'window' (only around their own time),
// 'past' (stay after they appear) or 'always' (shown from the start, e.g. thumbnails).
export function visible(p, t, tm = timing(p)) {
  const keep = p.tpl.keep || 'window', out = [];
  p.shots.forEach((s, i) => {
    const a = tm.starts[i], b = tm.ends[i];
    const on = keep === 'always' || (i === 0 && t < a) || (keep === 'past' ? t >= a - 1 : t >= a - 1 && t <= b + 1) ||
      (p.tpl.outroAll && t >= tm.outroAt - 1);
    if (on) out.push(i);
  });
  return out;
}
// The time inside a video that shot i shows at t (it holds its first frame before and its last frame after).
export function localTime(p, i, t, tm = timing(p)) {
  const s = p.shots[i];
  return (s.from || 0) + clamp(t - tm.starts[i], 0, Math.max(0, s.dur - 0.04));
}

// Everything a design needs to draw the frame at t. media(i) -> { img, w, h } or null.
export function frameInfo(p, t, media, mode = 'export', tm = timing(p)) {
  const n = p.shots.length;
  let cur = -1;
  if (t >= tm.outroAt) cur = n; else for (let i = 0; i < n; i++) if (t >= tm.starts[i]) cur = i;
  return {
    t, T: tm.total, n, cur, mode, v: p.values, intro: tm.intro, outroAt: tm.outroAt,
    start: (i) => tm.starts[i] ?? tm.outroAt, end: (i) => tm.ends[i] ?? tm.outroAt,
    dur: (i) => p.shots[i]?.dur || 1,
    p: (i) => span(t, tm.starts[i], tm.ends[i]),       // 0..1 through shot i
    lt: (i) => t - (tm.starts[i] ?? tm.outroAt),         // seconds since shot i started (negative before)
    introP: span(t, 0, tm.intro || 0.001),
    outroP: span(t, tm.outroAt, tm.total),
    m: (i) => { const it = media(i); return it ? { ...it, n: i + 1 } : { n: i + 1 }; },
  };
}
