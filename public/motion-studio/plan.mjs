// Motion Studio: shared between the page and the server functions (price, transcript, frame times).

export const MAX_SECONDS = 180;
export const FRAME_EVERY = 4; // one still picture every 4 seconds is sent to Claude
export const MAX_FRAMES = 45;
export const MAX_IMAGES = 3; // the user's own pictures (logo, product, package)
export const MAX_IMAGE_BYTES = 300 * 1024;

// Credits (1 credit = 10⚡ on the site): 4 + 4 per started 15 seconds (80⚡ for 15 s, 120⚡ for 30 s,
// 280⚡ for 1 min). Claude Opus writes a whole custom design (about $0.45–0.60 for 15–40 s), so this keeps
// at least a 30% margin. Even a very short video pays for one full design.
export const motionCost = (seconds) =>
  4 + 4 * Math.max(1, Math.ceil(Math.max(0, Number(seconds) || 0) / 15));

const clip = (s, n) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

// Words from the speech-to-text result → short timed lines for Claude (few tokens, exact times).
export function transcriptLines(words, maxWords = 10) {
  const lines = [];
  let line = null;
  for (const w of Array.isArray(words) ? words : []) {
    const text = clip(Array.isArray(w) ? w[0] : w?.text, 40);
    const start = num(Array.isArray(w) ? w[1] : w?.start, NaN);
    const end = num(Array.isArray(w) ? w[2] : w?.end, NaN);
    if (!text || !Number.isFinite(start)) continue;
    const gap = line ? start - line.end : 0;
    if (!line || line.words.length >= maxWords || gap > 0.7 || /[.!?…]$/.test(line.words[line.words.length - 1])) {
      line = { start, end: Number.isFinite(end) ? end : start, words: [] };
      lines.push(line);
    }
    line.words.push(text);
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

export const wordObjects = (rows) => (Array.isArray(rows) ? rows : []).map((r) => ({ text: String(r[0]), start: Number(r[1]), end: Number(r[2]) }));
