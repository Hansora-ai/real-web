// Hansora Video Editor: the price, what Claude is shown, and Claude's edit plan turned into the render server's
// plan. Claude decides the edit (best takes, cuts, order, framing, text, captions); the render server
// (render-server/edit.mjs) carries it out with ffmpeg.
import { cleanPlan, timeline, ASPECTS, COLORS, TRANSITIONS } from "../../render-server/edit.mjs";

export const MAX_INPUT_SECONDS = 120; // all clips together
export const MAX_CLIPS = 10;
export const MAX_OUTPUT_SECONDS = 180;

// Credits (1 credit = 10⚡, about $0.09 net). Measured on the first real edits (Dec 2026): the plan by Claude Opus
// costs $0.03–0.12 for 5–23 s of footage (4–6k input tokens, 0.6–4.5k output tokens at list price), speech-to-text
// and the render server about $0.01. The estimate used here is $0.08 + $0.0025 per second of footage (above what
// was measured, so a long clip or a retried plan is covered), with a 30% margin:
// 20⚡ for 10 s, 40⚡ for 1 min, 70⚡ for 2 min.
export const editCost = (seconds) => {
  const s = Math.min(MAX_INPUT_SECONDS, Math.max(0, Number(seconds) || 0));
  return Math.ceil((0.08 + 0.0025 * s) / 0.7 / 0.09 - 1e-9);
};

export const SYSTEM_PROMPT = `You are a top video editor — the kind creators hire to turn raw phone footage into tight, watchable Reels, TikToks, Shorts and YouTube videos. You get the user's raw clips and their request, and you decide the edit. A render engine then carries out your plan exactly.

WHAT YOU RECEIVE FOR EACH CLIP
- Contact sheets: one picture per second, left to right and top to bottom, with the second written in the corner.
- The transcript: every word with its start and end second (in that clip).
- Shot scores per second: blur (higher = blurrier; compare with the clip's typical value), light (0-100), motion (how much the picture changes), shake (camera jitter in pixels; above ~4 is shaky, steady pans stay low), loud (sound level in dB; below about -45 is near silence). Also frozen and black stretches, scene changes and silences.

HOW TO EDIT (like a pro)
- Keep only what is good. Raw footage is mostly unusable: from a one-minute clip often only 10-20 seconds survive. That is normal and expected.
- Repeated takes: when the same sentence or idea is said more than once (a restart, a retake, a stumble), keep ONLY the best take — complete, fluent, steady, well lit, good energy, usually the last complete one — and drop the others.
- Inside a take, cut out fillers ("um", "uh", "like", "you know"), false starts, repeated words ("it's so, so good" → "it's so good") and long pauses, by ending one part right after a word and starting the next part right before the next word. Cut on word boundaries: start a part about 0.08 s before the first word's start and end it about 0.12 s after the last word's end. Never cut through a word.
- Shots without speech: keep only the best moments (sharp, steady, interesting), usually 1-3 seconds each, as b-roll between or over the talking. Drop blurry, dark, shaky, frozen or empty seconds (pointing at the floor, pocket shots, black frames).
- If a shot is shaky but worth keeping, set "stabilize": true.
- Order: tell the story clearly — hook first (the strongest line or moment in the first 2 seconds), then the content, then a clean ending. Keep the user's order of ideas unless a better order is obvious.
- Pacing: short-form (Reels/TikTok/Shorts) is fast: parts of 1-4 seconds, no dead air. A slow zoom ("zoom" 1 → "zoom_to" 1.1-1.2) on longer talking parts keeps them alive. Speed up boring walking or setup shots (speed 1.5-3, then "mute": true) if they are needed at all.
- Framing: for vertical output from horizontal footage use "fit": "crop" with "focus_x"/"focus_y" on the subject (the speaker's face, the product), or "fit": "blur" when the whole picture must stay visible. A punch-in ("zoom" 1.15-1.3) on a second take of the same shot hides a jump cut.
- Transitions: mostly plain cuts ("cut"). Use a soft transition ("fade", "dissolve", "slideleft", ...) only between different scenes or places, never inside a sentence.
- Text: a short hook title at the start when it helps (2-6 words), short labels for places, steps or numbers. Never re-type sentences (captions do that). Titles are designed and animated by the engine: "pop" (big bold title that pops in with an accent bar; best for the opening title), "card" (text on a rounded dark card; good for labels, places, steps), "plain" (clean text). An optional short "subtitle" line (a date, a place, "in 3 steps") goes under a pop or card title. Pick one accent "color" for the whole video ("yellow", "white", "pink", "blue", "green", "orange", "red") that suits the footage. Keep titles clear of faces: "top" for talking heads, "center" only over b-roll.
- Captions: for talking videos usually "bold" (word by word, current word highlighted) for short-form, "box" or "minimal" for calmer videos; "none" when there is no speech or the user does not want them.
- Colour: "none" unless a look helps ("vivid", "warm", "cool", "bright", "cinematic", "bw"); use one look for the whole video.
- The user's request overrides all of this (length, style, order, what to keep, format). If they ask for a length, hit it closely. If they ask for something you cannot do (new AI footage, music, animations, removing a person, changing faces), make the best edit you can and say so in "summary".
- Shape: "9:16" for Reels/TikTok/Shorts or when the user says vertical; "16:9" for YouTube/landscape; "1:1" or "4:5" when asked; otherwise "source" (the first clip's shape).

ANSWER FORMAT
Return ONLY one \`\`\`json code block with this object:
{
  "summary": "1-2 short sentences for the user: what you kept, what you cut and why (in the user's language)",
  "aspect": "9:16" | "16:9" | "1:1" | "4:5" | "source",
  "segments": [
    { "clip": 1, "from": 12.42, "to": 15.80, "speed": 1, "zoom": 1, "zoom_to": 1, "focus_x": 0.5, "focus_y": 0.4, "fit": "crop", "color": "none", "stabilize": false, "mute": false, "transition": "cut" }
  ],
  "texts": [ { "segment": 0, "at": 0, "duration": 2.5, "text": "Paris in 24 hours", "subtitle": "My first trip", "position": "top", "size": "l", "style": "pop", "color": "yellow" } ],
  "captions": { "style": "bold", "uppercase": false, "position": "bottom" },
  "fade_out": true
}
- segments play in this order; "clip" is the clip number (1 = first clip); "from"/"to" are seconds in that clip; "transition" joins a part to the NEXT one (ignored on the last part).
- Defaults you may leave out: speed 1, zoom 1, zoom_to = zoom, focus 0.5/0.5, fit "crop", color "none", stabilize false, mute false, transition "cut".
- texts: "segment" is the index in your segments list (0 = first), "at" seconds after that part starts, "duration" how long it shows; position "top" | "center" | "bottom", size "s" | "m" | "l", style "pop" | "card" | "plain", optional "subtitle", "color" as above.
- At most 60 segments and 40 texts; the finished video at most ${MAX_OUTPUT_SECONDS} seconds.`;

const words1 = (w) => `${String(w[0]).replace(/\s+/g, " ")}(${Number(w[1]).toFixed(2)}-${Number(w[2]).toFixed(2)})`;
export function transcriptText(words) {
  if (!words?.length) return "(no speech)";
  const lines = [];
  let line = [];
  for (const w of words) {
    if (line.length && (w[1] - line[line.length - 1][2] > 0.5 || line.length >= 14)) { lines.push(line); line = []; }
    line.push(w);
  }
  if (line.length) lines.push(line);
  return lines.map((l) => l.map(words1).join(" ")).join("\n");
}

const median = (v) => { const s = v.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };
export function qualityText(quality) {
  const rows = quality?.per_second || [];
  if (!rows.length) return "(no scores)";
  const lines = [`typical blur ${median(rows.map((r) => r.blur)).toFixed(1)}`, "sec blur light motion shake loud"];
  for (const r of rows) lines.push(`${r.t} ${r.blur} ${r.light} ${r.motion} ${r.shake} ${r.loud ?? "-"}`);
  if (quality.frozen?.length) lines.push(`frozen: ${quality.frozen.map(([a, b]) => `${a}-${b}`).join(", ")}`);
  if (quality.black?.length) lines.push(`black: ${quality.black.map(([a, b]) => `${a}-${b}`).join(", ")}`);
  return lines.join("\n");
}

// What Claude is shown: per clip its sheets (uploaded pictures), transcript, shot scores; then the request.
export function editorContent({ clips, request, aspect }) {
  const content = [];
  clips.forEach((c, i) => {
    content.push({ type: "text", text: `CLIP ${i + 1}: ${c.duration.toFixed(1)} s, ${c.width}×${c.height} (${c.height > c.width ? "portrait" : c.height === c.width ? "square" : "landscape"}), ${c.has_audio ? "with sound" : "no sound"}.` });
    for (const s of c.sheets || []) {
      content.push({ type: "text", text: `Clip ${i + 1}, seconds ${s.from}-${s.to}:` });
      content.push({ type: "image", source: { type: "url", url: s.url } });
    }
    content.push({ type: "text", text: [
      `Clip ${i + 1} transcript (word(start-end) in seconds):\n${transcriptText(c.words)}`,
      `Clip ${i + 1} shot scores:\n${qualityText(c.quality)}`,
      c.scenes?.length ? `Clip ${i + 1} scene changes at: ${c.scenes.slice(0, 60).join(", ")}` : "",
      c.silences?.length ? `Clip ${i + 1} silences: ${c.silences.slice(0, 60).map(([a, b]) => `${a}-${b}`).join(", ")}` : "",
    ].filter(Boolean).join("\n\n") });
  });
  content.push({ type: "text", text: [
    `The user's request:\n${String(request || "").trim() || "(no special request: make the best short edit of this footage)"}`,
    aspect && aspect !== "auto" ? `The user chose the shape ${aspect}.` : "",
    "Now decide the edit and return the JSON plan.",
  ].filter(Boolean).join("\n\n") });
  return content;
}

export function parsePlan(text) {
  const s = String(text || "");
  const block = s.match(/```(?:json)?\s*\n([\s\S]*?)```/i);
  const raw = (block ? block[1] : s.slice(s.indexOf("{"), s.lastIndexOf("}") + 1)).trim();
  try { return JSON.parse(raw); } catch { return null; }
}

// Claude's plan → the render server's plan (clips counted from 0, text times in the finished video), checked
// with the render server's own rules. Returns { plan, length, summary } or throws.
export function toEnginePlan(answer, clips, { aspect } = {}) {
  if (!answer || typeof answer !== "object" || !Array.isArray(answer.segments)) throw Error("plan_unreadable");
  const infos = clips.map((c) => ({ duration: c.duration, width: c.width, height: c.height, has_audio: c.has_audio, video: true }));
  const segments = answer.segments.map((s) => ({ ...s, clip: Math.trunc(Number(s?.clip)) - 1 }));
  const chosenAspect = aspect && Object.hasOwn(ASPECTS, aspect) ? aspect : answer.aspect;
  // Which of Claude's parts survive the checks, so text anchored to a part stays with it.
  const kept = [];
  segments.forEach((s, i) => { try { if (cleanPlan({ segments: [s] }, infos).segments.length) kept.push(i); } catch {} });
  const draft = cleanPlan({ ...answer, aspect: chosenAspect, segments: kept.map((i) => segments[i]), texts: [], music: null }, infos);
  const { parts, length } = timeline(draft.segments);
  if (length > MAX_OUTPUT_SECONDS + 0.5) throw Error("plan_too_long");
  const texts = (Array.isArray(answer.texts) ? answer.texts : []).map((t) => {
    const part = parts[kept.indexOf(Math.trunc(Number(t?.segment)))];
    if (!part) return null;
    const start = part.start + Math.max(0, Number(t.at) || 0);
    return { text: t.text, start, end: start + Math.min(10, Math.max(0.5, Number(t.duration) || 2)), position: t.position, size: t.size, style: t.style, color: t.color, subtitle: t.subtitle };
  }).filter(Boolean);
  const plan = cleanPlan({ ...answer, aspect: chosenAspect, segments: kept.map((i) => segments[i]), texts, music: null }, infos);
  return { plan, length, summary: String(answer.summary || "").trim().slice(0, 600) };
}

export const KNOWN = { aspects: Object.keys(ASPECTS), colors: Object.keys(COLORS), transitions: TRANSITIONS };
