// Motion Studio: shared between the page and the server functions (price, transcript, frame times).

export const MAX_SECONDS = 180;
export const FRAME_EVERY = 4; // one still picture every 4 seconds is sent to Claude
export const MAX_FRAMES = 45;
export const MAX_IMAGES = 3; // the user's own pictures (logo, product, package)
export const MAX_IMAGE_BYTES = 300 * 1024;

// Credits (1 credit = 10⚡, about $0.09 net). One design by Claude Opus costs about $0.35–0.85 on reAPI, mostly
// the answer itself (a similar size for any length); the estimate used here is $0.50 + $0.006 per second, above
// the measured average. The price keeps at least a 30% margin over it: 100⚡ for 15 s, 120⚡ for 37 s, 140⚡ for
// 1 min, 260⚡ for 3 min.
export const motionCost = (seconds) => {
  const s = Math.min(MAX_SECONDS, Math.max(0, Number(seconds) || 0));
  return Math.ceil((0.5 + 0.006 * s) / 0.7 / 0.09 - 1e-9);
};

const clip = (s, n) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

// Words from the speech-to-text result → timed phrases for Claude. Every word carries its number and the
// second it is spoken ("7:price@3.42"), so each animation can start exactly on its word (M.at(7)).
export function transcriptLines(words, maxWords = 10) {
  const lines = [];
  let line = null, index = 0;
  for (const w of Array.isArray(words) ? words : []) {
    const text = clip(Array.isArray(w) ? w[0] : w?.text, 40);
    const start = num(Array.isArray(w) ? w[1] : w?.start, NaN);
    const end = num(Array.isArray(w) ? w[2] : w?.end, NaN);
    if (!text || !Number.isFinite(start)) continue;
    const gap = line ? start - line.end : 0;
    if (!line || line.words.length >= maxWords || gap > 0.7 || /[.!?…]$/.test(line.last)) {
      line = { start, end: Number.isFinite(end) ? end : start, words: [], last: "" };
      lines.push(line);
    }
    line.words.push(`${index++}:${text}@${start.toFixed(2)}`);
    line.last = text;
    line.end = Number.isFinite(end) ? end : line.end;
  }
  return lines.map((l) => `[${l.start.toFixed(1)}–${l.end.toFixed(1)}] ${l.words.join(" ")}`).join("\n");
}

// Times at which a still picture is taken from the video.
export function frameTimes(duration) {
  const total = Math.max(0, num(duration));
  const times = [];
  for (let t = Math.min(0.5, total / 2); t < total && times.length < MAX_FRAMES; t += FRAME_EVERY) times.push(Math.round(t * 10) / 10);
  return times;
}

// Words as compact [text, start, end] rows (stored with the run; Claude's code gets them as M.words).
export function compactWords(words, limit = 4000) {
  const out = [];
  for (const w of Array.isArray(words) ? words : []) {
    const text = clip(Array.isArray(w) ? w[0] : w?.text, 40);
    const start = num(Array.isArray(w) ? w[1] : w?.start, NaN);
    const end = num(Array.isArray(w) ? w[2] : w?.end, NaN);
    if (!text || !Number.isFinite(start)) continue;
    out.push([text, Math.round(start * 100) / 100, Math.round((Number.isFinite(end) ? end : start) * 100) / 100]);
    if (out.length >= limit) break;
  }
  return out;
}

// The measured head positions [[t, cx, cy, w, h], ...] (fractions), cleaned and limited.
export function faceTrack(rows, duration = MAX_SECONDS) {
  const out = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!Array.isArray(r) || r.length < 5) continue;
    const [t, x, y, w, h] = r.slice(0, 5).map(Number);
    if (![t, x, y, w, h].every(Number.isFinite) || t < 0 || t > duration + 1 || w <= 0.01 || h <= 0.01 || w > 1.5 || h > 1.5 || x < -0.5 || x > 1.5 || y < -0.5 || y > 1.5) continue;
    out.push([t, x, y, w, h].map((v) => Math.round(v * 1000) / 1000));
    if (out.length >= 240) break;
  }
  return out.sort((a, b) => a[0] - b[0]);
}

// The user's choices for the design. Unknown values fall back to the defaults.
export const STYLES = ["auto", "minimal", "neon", "luxury", "editorial", "playful", "corporate", "pastel"];
export const SPEAKER_MODES = ["stay", "move"];
export const FULLSCREEN_MODES = ["auto", "times", "off"];
export const DEFAULT_OPTIONS = Object.freeze({ speaker: "stay", fullscreen: "auto", style: "auto", moments: [], away: [] });

// Time ranges [[start, end], ...] in seconds: inside the video, at least 0.5 s long, sorted, not overlapping.
export function timeRanges(rows, duration = MAX_SECONDS, limit = 12) {
  const list = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!Array.isArray(r)) continue;
    let [a, b] = r.slice(0, 2).map(Number);
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    if (b < a) [a, b] = [b, a];
    a = Math.max(0, a); b = Math.min(duration, b);
    if (b - a < 0.5) continue;
    list.push([Math.round(a * 10) / 10, Math.round(b * 10) / 10]);
  }
  list.sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const r of list) {
    const last = out.at(-1);
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else out.push(r);
    if (out.length >= limit) break;
  }
  return out;
}

export function cleanOptions(raw, duration = MAX_SECONDS) {
  const o = raw && typeof raw === "object" ? raw : {};
  const pick = (v, list, d) => (list.includes(v) ? v : d);
  const moments = timeRanges(o.moments, duration);
  let fullscreen = pick(o.fullscreen, FULLSCREEN_MODES, DEFAULT_OPTIONS.fullscreen);
  if (fullscreen === "times" && !moments.length) fullscreen = "auto";
  return {
    speaker: pick(o.speaker, SPEAKER_MODES, DEFAULT_OPTIONS.speaker),
    fullscreen,
    style: pick(o.style, STYLES, DEFAULT_OPTIONS.style),
    moments: fullscreen === "times" ? moments : [],
    away: timeRanges(o.away, duration, 20),
  };
}

export const wordObjects = (rows) => (Array.isArray(rows) ? rows : []).map((r) => ({ text: String(r[0]), start: Number(r[1]), end: Number(r[2]) }));
