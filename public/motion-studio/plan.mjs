// Motion Studio: shared between the page and the server functions.
// Price, the animation plan format Claude must return, and the checks that make a plan safe to draw.

export const MAX_SECONDS = 180;
export const FRAME_EVERY = 4; // one still picture every 4 seconds is sent to Claude
export const MAX_FRAMES = 45;

// Credits (1 credit = 10⚡ on the site). 2 credits per started 15 seconds, at least 2.
// Covers transcription and the Claude call with a margin well above 30% at reAPI prices.
export const motionCost = (seconds) =>
  Math.max(2, Math.ceil(Math.max(0, Number(seconds) || 0) / 15) * 2);

export const TYPES = [
  "title", "keyword", "lower_third", "stat", "list", "emoji", "callout",
  "steps", "quote", "cta", "zoom", "highlight_bar", "flash",
];
export const POSITIONS = [
  "top", "center", "bottom", "left", "right",
  "top-left", "top-right", "bottom-left", "bottom-right",
];
export const ACCENTS = ["violet", "blue", "pink", "green", "orange", "gold", "white"];

// The shape Claude returns (reAPI enforces it as structured output).
export const PLAN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["accent", "elements"],
  properties: {
    accent: { type: "string", enum: ACCENTS },
    elements: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["type", "start", "end", "position", "text", "subtext", "items", "value", "prefix", "suffix", "emoji", "accent"],
        properties: {
          type: { type: "string", enum: TYPES },
          start: { type: "number" },
          end: { type: "number" },
          position: { type: "string", enum: POSITIONS },
          text: { type: "string" },
          subtext: { type: "string" },
          items: { type: "array", items: { type: "string" } },
          value: { type: "number" },
          prefix: { type: "string" },
          suffix: { type: "string" },
          emoji: { type: "string" },
          accent: { type: "string", enum: ACCENTS },
        },
      },
    },
  },
};

const clip = (s, n) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

// Anything Claude returns goes through here before it is stored or drawn.
export function sanitizePlan(raw, duration) {
  const total = Math.max(1, num(duration, 1));
  const plan = raw && typeof raw === "object" ? raw : {};
  const accent = ACCENTS.includes(plan.accent) ? plan.accent : "violet";
  const out = [];
  for (const e of Array.isArray(plan.elements) ? plan.elements : []) {
    if (!e || !TYPES.includes(e.type)) continue;
    let start = Math.max(0, num(e.start));
    let end = Math.min(total, num(e.end, start + 3));
    if (start >= total - 0.2) continue;
    if (end - start < 0.5) end = Math.min(total, start + (e.type === "flash" ? 0.5 : 1.5));
    if (end - start > 30) end = start + 30;
    const element = {
      type: e.type,
      start: Math.round(start * 100) / 100,
      end: Math.round(end * 100) / 100,
      position: POSITIONS.includes(e.position) ? e.position : "center",
      text: clip(e.text, 90),
      subtext: clip(e.subtext, 120),
      items: (Array.isArray(e.items) ? e.items : []).map((x) => clip(x, 60)).filter(Boolean).slice(0, 5),
      value: num(e.value),
      prefix: clip(e.prefix, 6),
      suffix: clip(e.suffix, 10),
      emoji: clip(e.emoji, 8),
      accent: ACCENTS.includes(e.accent) ? e.accent : accent,
    };
    const needsText = ["title", "keyword", "lower_third", "callout", "quote", "cta", "highlight_bar"];
    if (needsText.includes(element.type) && !element.text) continue;
    if ((element.type === "list" || element.type === "steps") && !element.items.length) continue;
    if (element.type === "emoji" && !element.emoji) continue;
    out.push(element);
    if (out.length >= 80) break;
  }
  out.sort((a, b) => a.start - b.start);
  return { accent, elements: out };
}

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
