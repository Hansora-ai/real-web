// Hansora Video Editor on the render server: ffmpeg does the editing (no browser).
//  - measure: length, size and sound of each clip (read from the link, nothing is downloaded).
//  - analyze: what the AI editor needs to choose the best parts: contact sheets (one picture per second with its
//    time written on it), scene changes, silent stretches and what is said (one ElevenLabs call for all clips).
//  - edit: the edit plan becomes one MP4: parts of the clips (cut, sped up or slowed down, reframed, zoomed,
//    coloured), joined with cuts or transitions, with text, captions and music, uploaded to a single-use link.
// Hansora checks the plan and the links before it sends a job; this file clamps everything again anyway.
import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

export const LIMITS = { clips: 12, segments: 60, texts: 40, outputSeconds: 180, clipBytes: 600 * 1024 * 1024, totalBytes: 1200 * 1024 * 1024, fps: 30 };
// Only real media files are opened: playlists and other formats that can point at other files are refused.
const FORMATS = "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mp3,wav,ogg,aac,flac";
export const ASPECTS = { "9:16": 9 / 16, "16:9": 16 / 9, "1:1": 1, "4:5": 4 / 5 };
export const TRANSITIONS = ["cut", "fade", "fadeblack", "fadewhite", "dissolve", "wipeleft", "wiperight", "slideleft", "slideright", "slideup", "slidedown", "circleopen", "zoomin", "smoothleft", "smoothright"];
export const COLORS = {
  none: "",
  vivid: "eq=saturation=1.25:contrast=1.06",
  warm: "colorbalance=rs=0.06:gs=0.01:bs=-0.06,eq=saturation=1.08",
  cool: "colorbalance=rs=-0.05:bs=0.06,eq=saturation=1.04",
  bright: "eq=brightness=0.05:saturation=1.1",
  cinematic: "eq=contrast=1.08:saturation=0.9,curves=preset=medium_contrast",
  bw: "hue=s=0,eq=contrast=1.1",
};
export const CAPTION_STYLES = ["none", "bold", "box", "minimal"];
// Titles: "pop" (big bold title that pops in, with an accent bar), "card" (title on a rounded dark card), "plain".
export const TEXT_STYLES = ["pop", "card", "plain"];
export const ACCENTS = { yellow: "0AD6FF", white: "FFFFFF", pink: "9E4DFF", blue: "FF9A2E", green: "7ADB3A", orange: "1E8CFF", red: "4A4AFF" }; // BGR

const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const even = (n) => Math.max(2, Math.round(n / 2) * 2);
const r3 = (n) => Math.round(n * 1000) / 1000;
const tail = (s) => String(s || "").trim().split("\n").slice(-4).join(" | ").slice(0, 400);

export function run(bin, args, { cwd, timeoutMs = 30 * 60 * 1000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    child.stdout.on("data", (d) => { if (out.length < 20e6) out += d; });
    child.stderr.on("data", (d) => { err += d; if (err.length > 4e6) err = err.slice(-2e6); });
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.on("error", (e) => { clearTimeout(timer); reject(e); });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve({ out, err });
      else reject(Object.assign(Error(`${bin} failed: ${tail(err)}`), { stderr: err }));
    });
  });
}

// Length, size (as shown, after the phone's rotation), sound and HDR of a file or an https link.
export async function probe(source) {
  const remote = /^https:\/\//i.test(source);
  if (!remote && /^[a-z]+:/i.test(source)) throw Error("bad_source");
  const { out } = await run("ffprobe", ["-v", "error", "-protocol_whitelist", remote ? "https,tls,tcp" : "file", "-format_whitelist", FORMATS,
    "-print_format", "json", "-show_streams", "-show_format", source], { timeoutMs: 60000 });
  const info = JSON.parse(out || "{}");
  const streams = info.streams || [];
  const v = streams.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic);
  const a = streams.find((s) => s.codec_type === "audio");
  const duration = Number(info.format?.duration) || Number(v?.duration) || Number(a?.duration) || 0;
  if (!v) return { duration, width: 0, height: 0, has_audio: Boolean(a), hdr: false, video: false };
  const rotation = Number(v.side_data_list?.find((d) => d.rotation != null)?.rotation ?? v.tags?.rotate ?? 0) || 0;
  const turned = Math.abs(rotation) % 180 === 90;
  return {
    duration, width: turned ? v.height : v.width, height: turned ? v.width : v.height, has_audio: Boolean(a), video: true,
    hdr: ["arib-std-b67", "smpte2084"].includes(v.color_transfer),
  };
}

export async function download(url, file, { fetchImpl = fetch, maxBytes = LIMITS.clipBytes } = {}) {
  if (!/^https:\/\//i.test(String(url || ""))) throw Error("bad_link");
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(10 * 60 * 1000) });
  if (!response.ok || !response.body) throw Error(`download ${response.status}`);
  if (Number(response.headers.get("content-length")) > maxBytes) throw Error("file_too_large");
  let bytes = 0;
  const limit = new Transform({ transform(chunk, _, done) { bytes += chunk.length; done(bytes > maxBytes ? Error("file_too_large") : null, chunk); } });
  await pipeline(Readable.fromWeb(response.body), limit, createWriteStream(file));
  return bytes;
}

// The output frame: the plan's shape with its short edge at 720 or 1080 ("source" keeps the first clip's shape).
export function outputSize(aspect, first, shortEdge = 1080) {
  const ratio = ASPECTS[aspect] || (first?.width && first?.height ? first.width / first.height : 9 / 16);
  const short = shortEdge === 720 ? 720 : 1080;
  return ratio < 1 ? { width: short, height: even(short / ratio) } : { width: even(short * ratio), height: short };
}

// The part of the picture that is kept when the shape changes: the output's shape, centred on the focus point,
// smaller when zoomed in, never outside the picture.
export function cropBox(src, out, { focus_x = 0.5, focus_y = 0.5, zoom = 1 } = {}) {
  const r = out.width / out.height;
  let w = src.width, h = src.height;
  if (w / h > r) w = h * r; else h = w / r;
  w /= zoom; h /= zoom;
  w = Math.min(src.width, even(w)); h = Math.min(src.height, even(h));
  const x = Math.round(Math.min(src.width - w, Math.max(0, focus_x * src.width - w / 2)));
  const y = Math.round(Math.min(src.height - h, Math.max(0, focus_y * src.height - h / 2)));
  return { w, h, x, y };
}

function atempo(speed) {
  const parts = [];
  let s = speed;
  while (s > 2) { parts.push("atempo=2"); s /= 2; }
  while (s < 0.5) { parts.push("atempo=0.5"); s /= 0.5; }
  if (Math.abs(s - 1) > 1e-6) parts.push(`atempo=${r3(s)}`);
  return parts;
}

// The plan as the render server uses it: every number clamped, every part inside its clip.
export function cleanPlan(plan, infos) {
  const p = plan && typeof plan === "object" ? plan : {};
  const segments = [];
  for (const raw of (Array.isArray(p.segments) ? p.segments : []).slice(0, LIMITS.segments)) {
    const clip = Math.trunc(Number(raw?.clip));
    const info = infos[clip];
    if (!info?.video) continue;
    const from = num(raw.from, 0, info.duration, 0);
    const to = num(raw.to, 0, info.duration, info.duration);
    if (to - from < 0.2) continue;
    const zoom = num(raw.zoom, 1, 2.5, 1);
    segments.push({
      clip, from: r3(from), to: r3(to), speed: num(raw.speed, 0.25, 4, 1), zoom, zoom_to: num(raw.zoom_to, 1, 2.5, zoom),
      focus_x: num(raw.focus_x, 0, 1, 0.5), focus_y: num(raw.focus_y, 0, 1, 0.5), fit: raw.fit === "blur" ? "blur" : "crop",
      color: Object.hasOwn(COLORS, raw.color) ? raw.color : "none", volume: num(raw.volume, 0, 2, 1), mute: raw.mute === true, stabilize: raw.stabilize === true,
      transition: TRANSITIONS.includes(raw.transition) ? raw.transition : "cut", transition_seconds: num(raw.transition_seconds, 0.2, 1.5, 0.5),
    });
  }
  if (!segments.length) throw Object.assign(Error("empty_plan"), { status: 400 });
  // A transition can't be longer than half of either part it joins.
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i], next = segments[i + 1];
    if (!next || s.transition === "cut") { s.transition = "cut"; continue; }
    const half = Math.min((s.to - s.from) / s.speed, (next.to - next.from) / next.speed) / 2;
    if (half < 0.2) s.transition = "cut"; else s.transition_seconds = r3(Math.min(s.transition_seconds, half));
  }
  const captions = p.captions && typeof p.captions === "object" ? p.captions : {};
  const music = p.music && typeof p.music === "object" && /^https:\/\//i.test(String(p.music.url || "")) ? p.music : null;
  return {
    aspect: Object.hasOwn(ASPECTS, p.aspect) ? p.aspect : "source", resolution: p.resolution === 720 ? 720 : 1080, segments,
    texts: (Array.isArray(p.texts) ? p.texts : []).slice(0, LIMITS.texts).map((t) => ({
      text: String(t?.text || "").slice(0, 200), start: num(t?.start, 0, LIMITS.outputSeconds, 0), end: num(t?.end, 0, LIMITS.outputSeconds, 0),
      position: ["top", "center", "bottom"].includes(t?.position) ? t.position : "center", size: ["s", "m", "l"].includes(t?.size) ? t.size : "m",
      style: TEXT_STYLES.includes(t?.style) ? t.style : t?.style === "box" ? "card" : "pop",
      color: Object.hasOwn(ACCENTS, t?.color) ? t.color : "yellow",
      subtitle: String(t?.subtitle || "").slice(0, 80),
    })).filter((t) => t.text.trim() && t.end - t.start >= 0.2),
    captions: { style: CAPTION_STYLES.includes(captions.style) ? captions.style : "none", uppercase: captions.uppercase === true, position: ["center", "bottom"].includes(captions.position) ? captions.position : "bottom" },
    music: music ? { url: String(music.url), volume: num(music.volume, 0, 1, 0.25), duck: music.duck !== false } : null,
    fade_out: p.fade_out === true,
  };
}

// Where each part starts in the finished video, and the finished length (a transition overlaps two parts).
// Counted in whole frames, so parts joined end to end stay in sync with their sound.
export function timeline(segments) {
  const fps = LIMITS.fps;
  let end = 0;
  const parts = segments.map((s, i) => {
    const frames = Math.max(6, Math.round(((s.to - s.from) / s.speed) * fps));
    const prev = segments[i - 1];
    const overlap = i > 0 && prev.transition !== "cut" ? Math.round(prev.transition_seconds * fps) : 0;
    const start = end - overlap;
    end = start + frames;
    const fade = s.transition !== "cut" ? Math.round(s.transition_seconds * fps) / fps : s.transition_seconds;
    return { ...s, transition_seconds: fade, start: start / fps, duration: frames / fps };
  });
  return { parts, length: end / fps };
}

// Parts that meet with a plain cut are copied end to end; transitions are drawn only between these runs.
export function runsOf(parts) {
  const runs = [];
  let cur = [];
  parts.forEach((p, i) => {
    cur.push(i);
    if (p.transition !== "cut" || i === parts.length - 1) {
      const last = parts[cur[cur.length - 1]];
      runs.push({ parts: cur, duration: cur.reduce((n, k) => n + parts[k].duration, 0), transition: last.transition, transition_seconds: last.transition_seconds });
      cur = [];
    }
  });
  return runs;
}
const sec = (x) => String(Math.round(x * 1e6) / 1e6);

// What is said, moved to the finished video's time (words of muted parts are left out).
export function mapWords(parts, clipWords) {
  const out = [];
  for (const p of parts) {
    if (p.mute) continue;
    for (const w of clipWords[p.clip] || []) {
      const [text, s, e] = [String(w?.[0] || "").trim(), Number(w?.[1]), Number(w?.[2])];
      if (!text || !(e > s)) continue;
      const middle = (s + e) / 2;
      if (middle < p.from || middle > p.to) continue;
      out.push([text, r3(p.start + (Math.max(s, p.from) - p.from) / p.speed), r3(p.start + (Math.min(e, p.to) - p.from) / p.speed)]);
    }
  }
  return out.sort((a, b) => a[1] - b[1]);
}

const assTime = (t) => {
  const cs = Math.max(0, Math.round(t * 100));
  const h = Math.floor(cs / 360000), m = Math.floor(cs / 6000) % 60, s = Math.floor(cs / 100) % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
};
export const assText = (t) => String(t).replace(/[{}]/g, "").replace(/\\/g, "/").replace(/\r?\n/g, "\\N");

// Caption lines: a few words at a time, a new line after a pause.
export function captionLines(words, style) {
  const maxWords = style === "bold" ? 3 : 6, maxChars = style === "bold" ? 22 : 34;
  const lines = [];
  let line = [];
  for (const w of words) {
    const prev = line[line.length - 1];
    const chars = line.reduce((n, x) => n + x[0].length + 1, 0) + w[0].length;
    // A new line after a pause or at the end of a sentence, so a line never runs into the next sentence.
    if (line.length && (line.length >= maxWords || chars > maxChars || w[1] - prev[2] > 0.6 || /[.!?…]["')\]]*$/.test(prev[0]))) { lines.push(line); line = []; }
    line.push(w);
  }
  if (line.length) lines.push(line);
  return lines;
}

// Fonts shipped with the server (Poppins, SIL Open Font License); other scripts fall back to the Noto fonts.
export const FONTS_DIR = fileURLToPath(new URL("./fonts/", import.meta.url));
const TITLE_FONT = "Poppins ExtraBold", SUB_FONT = "Poppins SemiBold";
// libass sizes a font by its full line height: one em of Poppins is Fontsize / 1.762.
const EM = 1 / 1.762;
// Advance widths (in em) of the printable ASCII characters, measured from the font files, to size cards and bars.
const WIDTHS = {
  [TITLE_FONT]: [0.191,0.423,0.451,0.919,0.661,0.904,0.814,0.243,0.47,0.47,0.548,0.589,0.314,0.578,0.301,0.426,0.657,0.387,0.569,0.61,0.691,0.655,0.635,0.523,0.653,0.606,0.302,0.366,0.524,0.661,0.519,0.538,1.104,0.755,0.671,0.758,0.735,0.548,0.561,0.757,0.743,0.308,0.584,0.726,0.491,0.935,0.765,0.787,0.636,0.788,0.661,0.62,0.604,0.712,0.747,1.076,0.739,0.701,0.613,0.522,0.84,0.521,0.733,0.772,0.307,0.68,0.68,0.607,0.68,0.616,0.373,0.68,0.686,0.308,0.307,0.647,0.308,1.067,0.686,0.636,0.68,0.68,0.447,0.568,0.421,0.686,0.649,0.885,0.628,0.655,0.507,0.492,0.277,0.492,0.674],
  [SUB_FONT]: [0.238,0.354,0.364,0.887,0.654,0.829,0.778,0.195,0.485,0.485,0.518,0.674,0.254,0.583,0.26,0.486,0.646,0.362,0.574,0.599,0.661,0.644,0.64,0.548,0.643,0.626,0.263,0.324,0.584,0.738,0.567,0.538,1.051,0.716,0.643,0.768,0.717,0.532,0.53,0.768,0.717,0.278,0.57,0.663,0.459,0.899,0.735,0.785,0.608,0.787,0.641,0.609,0.577,0.697,0.711,1.024,0.686,0.636,0.576,0.497,0.756,0.496,0.68,0.79,0.271,0.678,0.678,0.602,0.678,0.617,0.345,0.678,0.661,0.278,0.278,0.584,0.278,1.048,0.661,0.638,0.678,0.678,0.404,0.545,0.388,0.661,0.599,0.844,0.54,0.605,0.483,0.508,0.309,0.508,0.592],
};
export const textWidth = (text, font, em) => [...String(text)].reduce((w, ch) => {
  const c = ch.codePointAt(0);
  return w + (c >= 32 && c <= 126 ? WIDTHS[font][c - 32] : c > 0x2e80 ? 1 : 0.64);
}, 0) * em;

// A title in one or two lines that fit the frame (the longest line shortest).
export function titleLines(text, font, em, maxWidth) {
  const words = String(text).trim().split(/\s+/);
  if (words.length < 2 || textWidth(words.join(" "), font, em) <= maxWidth) return [words.join(" ")];
  let best = null;
  for (let i = 1; i < words.length; i++) {
    const pair = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
    const w = Math.max(...pair.map((l) => textWidth(l, font, em)));
    if (!best || w < best.w) best = { pair, w };
  }
  return best.pair;
}

// A rounded rectangle as a libass drawing (w × h, corner r), drawn around its centre with \an5.
export function roundRect(w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  const k = r * 0.4477, n = (x) => Math.round(x * 10) / 10;
  return [`m ${n(r)} 0 l ${n(w - r)} 0 b ${n(w - k)} 0 ${n(w)} ${n(k)} ${n(w)} ${n(r)}`, `l ${n(w)} ${n(h - r)} b ${n(w)} ${n(h - k)} ${n(w - k)} ${n(h)} ${n(w - r)} ${n(h)}`,
    `l ${n(r)} ${n(h)} b ${n(k)} ${n(h)} 0 ${n(h - k)} 0 ${n(h - r)}`, `l 0 ${n(r)} b 0 ${n(k)} ${n(k)} 0 ${n(r)} 0`].join(" ");
}

// One title as subtitle events: a soft shadow, the text (and accent bar or card) with a short entrance animation.
export function titleEvents(t, { width, height, length }) {
  const short = Math.min(width, height);
  const font = t.style === "card" ? SUB_FONT : TITLE_FONT;
  let em = short * { s: 0.05, m: 0.072, l: 0.1 }[t.size] * (t.style === "card" ? 0.85 : 1);
  const maxWidth = width * (t.style === "card" ? 0.78 : 0.86);
  let lines = titleLines(t.text, font, em, maxWidth);
  const widest = () => Math.max(...lines.map((l) => textWidth(l, font, em)));
  if (widest() > maxWidth) { em *= Math.max(0.55, maxWidth / widest()); lines = titleLines(t.text, font, em, maxWidth); }
  const size = Math.round(em / EM), lineH = em * 1.2, textW = Math.min(maxWidth, widest());
  const sub = t.subtitle ? { em: em * 0.42, text: t.subtitle } : null;
  const blockH = lines.length * lineH + (t.style === "pop" ? em * 0.3 : 0) + (sub ? sub.em * 1.6 : 0);
  const cx = Math.round(width / 2);
  const cy = Math.round({ top: height * (height > width ? 0.16 : 0.14) + blockH / 2, center: height / 2, bottom: height * (height > width ? 0.68 : 0.8) - blockH / 2 }[t.position]);
  const from = assTime(t.start), to = assTime(Math.min(length, t.end));
  const accent = ACCENTS[t.color] || ACCENTS.yellow;
  const out = [];
  const ev = (layer, tags, body) => out.push(`Dialogue: ${layer},${from},${to},Title,,0,0,0,,{\\an5${tags}}${body}`);
  const rise = Math.round(em * 0.35), fade = "\\fad(200,250)";
  const textY = cy - blockH / 2 + (lines.length * lineH) / 2;
  const text = lines.map(assText).join("\\N");
  const move = (y, dy = rise, ms = 320) => `\\move(${cx},${Math.round(y + dy)},${cx},${Math.round(y)},0,${ms})`;
  if (t.style === "card") {
    const padX = em * 0.75, padY = em * 0.45, w = textW + padX * 2, h = lines.length * lineH + padY * 2 + (sub ? sub.em * 1.6 : 0);
    const shape = roundRect(w, h, Math.min(h / 2, em * 0.55));
    ev(0, `${move(cy + em * 0.12)}${fade}\\bord0\\shad0\\blur${Math.round(em * 0.35)}\\1c&H000000&\\1a&H80&\\p1`, shape);
    ev(1, `${move(cy)}${fade}\\bord0\\shad0\\1c&H141414&\\1a&H26&\\fscx94\\fscy94\\t(0,320,0.6,\\fscx100\\fscy100)\\p1`, shape);
    ev(3, `${move(cy - (sub ? sub.em * 0.8 : 0))}${fade}\\fn${font}\\fs${size}\\bord0\\shad0\\1c&HFFFFFF&`, text);
    if (sub) ev(3, `${move(cy + (lines.length * lineH) / 2 - sub.em * 0.1, rise, 380)}\\fad(350,250)\\fn${SUB_FONT}\\fs${Math.round(sub.em / EM)}\\bord0\\shad0\\1c&HFFFFFF&\\1a&H30&`, assText(sub.text));
    return out;
  }
  // pop and plain: white text with a soft shadow.
  const pop = t.style === "pop";
  const grow = pop ? "\\fscx86\\fscy86\\t(0,300,0.5,\\fscx100\\fscy100)" : "";
  ev(0, `${move(textY + em * 0.06)}${fade}${grow}\\fn${font}\\fs${size}\\bord${Math.max(1, Math.round(em * 0.06))}\\shad0\\blur${Math.max(3, Math.round(em * 0.28))}\\1c&H000000&\\3c&H000000&\\1a&H40&\\3a&H40&`, text);
  ev(1, `${move(textY)}${fade}${grow}\\fn${font}\\fs${size}\\bord0\\shad0\\1c&HFFFFFF&`, text);
  let y = textY + (lines.length * lineH) / 2;
  if (pop) {
    y += em * 0.25;
    const bar = roundRect(Math.max(em * 1.2, textW * 0.32), em * 0.13, em * 0.065);
    ev(1, `${move(y, rise, 320)}\\fad(200,250)\\bord0\\shad0\\1c&H${accent}&\\fscx0\\t(150,520,0.5,\\fscx100)\\p1`, bar);
    y += em * 0.13;
  }
  if (sub) {
    const sy = y + sub.em * 0.95;
    ev(0, `${move(sy + em * 0.05, rise, 420)}\\alpha&HFF&\\t(200,450,\\alpha&H50&)\\fad(0,250)\\fn${SUB_FONT}\\fs${Math.round(sub.em / EM)}\\bord0\\shad0\\bord${Math.max(1, Math.round(sub.em * 0.08))}\\blur${Math.max(3, Math.round(em * 0.18))}\\1c&H000000&\\3c&H000000&`, assText(sub.text));
    ev(1, `${move(sy, rise, 420)}\\alpha&HFF&\\t(200,450,\\alpha&H00&)\\fad(0,250)\\fn${SUB_FONT}\\fs${Math.round(sub.em / EM)}\\bord0\\shad0\\1c&HFFFFFF&`, assText(sub.text));
  }
  return out;
}

// Text and captions as one subtitle file (drawn by libass), sized for the output frame.
export function buildAss({ texts = [], words = [], captions = { style: "none" }, width, height, length }) {
  const short = Math.min(width, height);
  const fs = (k) => Math.round(short * k);
  // Captions in Poppins ExtraBold (Noto for other scripts); sizes are full line heights.
  const style = (name, size, { box = false, align = 2, marginV = 0, outline, font = TITLE_FONT } = {}) =>
    `Style: ${name},${font},${size},&H00FFFFFF,&H0000FFFF,${box ? "&H40000000" : "&H00000000"},&H80000000,0,0,0,0,100,100,0,0,${box ? 3 : 1},${outline ?? (box ? Math.round(size * 0.18) : Math.max(2, Math.round(size * 0.055)))},${box ? 0 : Math.max(1, Math.round(size * 0.02))},${align},${Math.round(width * 0.06)},${Math.round(width * 0.06)},${marginV},1`;
  const capBottom = Math.round(height * (height > width ? 0.2 : 0.08));
  const lines = [
    "[Script Info]", "ScriptType: v4.00+", `PlayResX: ${width}`, `PlayResY: ${height}`, "WrapStyle: 0", "ScaledBorderAndShadow: yes", "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    style("CapBold", fs(0.125), { marginV: capBottom }),
    style("CapBox", fs(0.085), { box: true, marginV: capBottom, font: SUB_FONT }),
    style("CapMin", fs(0.072), { marginV: capBottom, outline: Math.max(2, fs(0.004)), font: SUB_FONT }),
    style("Title", fs(0.1), { outline: 0 }),
    "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];
  const end = (t) => Math.min(length, t);
  for (const t of texts) {
    if (t.start >= length) continue;
    lines.push(...titleEvents({ style: "pop", size: "m", position: "center", color: "yellow", subtitle: "", ...t, ...(t.style === "box" ? { style: "card" } : {}) }, { width, height, length }));
  }
  const cs = captions.style;
  if (cs && cs !== "none" && words.length) {
    const name = { bold: "CapBold", box: "CapBox", minimal: "CapMin" }[cs];
    const an = captions.position === "center" ? "{\\an5}" : "";
    // Captions without commas and full stops (a cut can leave one behind: "so, beautiful"); ? and ! stay.
    const say = (w) => assText((captions.uppercase ? w[0].toUpperCase() : w[0]).replace(/[,.;:…]+(?=["')\]]*$)/u, ""));
    const groups = captionLines(words, cs);
    groups.forEach((g, gi) => {
      const nextStart = groups[gi + 1]?.[0]?.[1] ?? length;
      const lineEnd = end(Math.min(nextStart, g[g.length - 1][2] + 0.4));
      if (cs !== "bold") { lines.push(`Dialogue: 0,${assTime(g[0][1])},${assTime(lineEnd)},${name},,0,0,0,,${an}${g.map(say).join(" ")}`); return; }
      // Bold: the word being said is yellow.
      g.forEach((w, wi) => {
        const from = w[1], to = wi + 1 < g.length ? g[wi + 1][1] : lineEnd;
        if (to - from < 0.02) return;
        const text = g.map((x, xi) => (xi === wi ? `{\\c&H00E6FF&}${say(x)}{\\c&HFFFFFF&}` : say(x))).join(" ");
        lines.push(`Dialogue: 0,${assTime(from)},${assTime(end(to))},${name},,0,0,0,,${an}${text}`);
      });
    });
  }
  return lines.join("\n") + "\n";
}

const TONEMAP = "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p";

// One part of the plan, drawn at the output size: [v] picture and [a] sound (input 1 is silence for clips without sound).
// The picture before framing: HDR made normal, the part's speed, 30 frames a second.
export const prepChain = (seg, info) => [info.hdr ? TONEMAP : "", `setpts=(PTS-STARTPTS)/${seg.speed}`, `fps=${LIMITS.fps}`].filter(Boolean).join(",");
// Every part's sound fades in and out over 12 ms, so cuts (also inside a sentence) don't click.
export const EDGE_FADE = 0.012;

// stab: the shake measurements of this part (from a first pass), when it is stabilised.
export function segmentGraph(seg, info, out, { stab = "" } = {}) {
  const { width: W, height: H } = out;
  const pre = prepChain(seg, info) + (stab ? `,vidstabtransform=input=${stab}:smoothing=15:optzoom=1:interpol=bicubic` : "");
  const color = COLORS[seg.color] ? `,${COLORS[seg.color]}` : "";
  let video;
  if (seg.fit === "blur" && Math.abs(info.width / info.height - W / H) > 0.01) {
    const bw = even(W / 4), bh = even(H / 4);
    video = `[0:v]${pre},split=2[f0][b0];[b0]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},scale=${bw}:${bh},boxblur=10:2,scale=${W}:${H},eq=brightness=-0.06[bg];`
      + `[f0]scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=lanczos[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2${color},setsar=1,format=yuv420p,tpad=stop_mode=clone:stop_duration=1[v]`;
  } else {
    const zmin = Math.min(seg.zoom, seg.zoom_to);
    const box = cropBox(info, out, { focus_x: seg.focus_x, focus_y: seg.focus_y, zoom: zmin });
    let frame = `crop=${box.w}:${box.h}:${box.x}:${box.y},scale=${W}:${H}:flags=lanczos`;
    if (Math.abs(seg.zoom_to - seg.zoom) > 0.01) {
      // A slow zoom over the whole part, drawn on a picture twice as big so it moves smoothly.
      const frames = Math.max(1, Math.round(((seg.to - seg.from) / seg.speed) * LIMITS.fps));
      const z0 = seg.zoom / zmin, z1 = seg.zoom_to / zmin;
      frame += `,scale=${W * 2}:${H * 2},zoompan=z='${r3(z0)}+(${r3(z1 - z0)})*on/${frames}':x='(iw-iw/zoom)*${seg.focus_x}':y='(ih-ih/zoom)*${seg.focus_y}':d=1:s=${W}x${H}:fps=${LIMITS.fps}`;
    }
    video = `[0:v]${pre},${frame}${color},setsar=1,format=yuv420p,tpad=stop_mode=clone:stop_duration=1[v]`;
  }
  const sound = info.has_audio && !seg.mute
    ? `[0:a]asetpts=PTS-STARTPTS,${[...atempo(seg.speed), "aresample=48000", "aformat=sample_fmts=fltp:channel_layouts=stereo", `volume=${seg.volume}`,
      `afade=t=in:d=${EDGE_FADE}`, `afade=t=out:st=${sec(Math.max(0, (seg.duration ?? (seg.to - seg.from) / seg.speed) - EDGE_FADE))}:d=${EDGE_FADE}`, "apad"].join(",")}[a]`
    : "[1:a]anull[a]";
  return `${video};${sound}`;
}

// The runs joined (with transitions, or cuts), then text/captions, music and a steady loudness.
export function joinGraph(parts, { subtitles = false, music = null, keepAudio = true, fadeOut = false, length }) {
  const g = [];
  parts.forEach((_, i) => g.push(`[${i}:v]settb=AVTB,setpts=PTS-STARTPTS[v${i}]`, `[${i}:a]asetpts=PTS-STARTPTS[a${i}]`));
  let v = "v0", a = "a0", len = parts[0].duration;
  for (let i = 1; i < parts.length; i++) {
    const prev = parts[i - 1];
    if (prev.transition === "cut") {
      g.push(`[${v}][v${i}]concat=n=2:v=1:a=0[vj${i}]`, `[${a}][a${i}]concat=n=2:v=0:a=1[aj${i}]`);
      len += parts[i].duration;
    } else {
      const d = prev.transition_seconds;
      g.push(`[${v}][v${i}]xfade=transition=${prev.transition}:duration=${sec(d)}:offset=${sec(len - d)}[vj${i}]`, `[${a}][a${i}]acrossfade=d=${sec(d)}[aj${i}]`);
      len += parts[i].duration - d;
    }
    v = `vj${i}`; a = `aj${i}`;
  }
  let vf = [subtitles ? `ass=subs.ass:fontsdir=${FONTS_DIR}` : "", fadeOut ? `fade=t=out:st=${r3(Math.max(0, length - 0.6))}:d=0.6` : ""].filter(Boolean).join(",");
  g.push(`[${v}]${vf || "null"}[vout]`);
  let mix = a;
  if (music) {
    const m = parts.length;
    g.push(`[${m}:a]atrim=0:${sec(length)},asetpts=N/SR/TB,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${music.volume},afade=t=in:d=0.5,afade=t=out:st=${r3(Math.max(0, length - 1.5))}:d=1.5[m]`);
    if (!keepAudio) { mix = "m"; }
    else if (music.duck) g.push(`[${a}]asplit=2[o][k]`, "[m][k]sidechaincompress=threshold=0.02:ratio=10:attack=15:release=350[md]", "[o][md]amix=inputs=2:normalize=0:duration=first[mix]");
    else g.push(`[${a}][m]amix=inputs=2:normalize=0:duration=first[mix]`);
    if (keepAudio) mix = "mix";
  }
  // Steady loudness. loudnorm looks 3 s ahead and shifts the last seconds, so it gets silence to finish on.
  g.push(`[${mix}]apad=pad_dur=4,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,atrim=0:${sec(length)}${fadeOut ? `,afade=t=out:st=${r3(Math.max(0, length - 0.6))}:d=0.6` : ""}[aout]`);
  return g.join(";");
}

const inputArgs = (file) => ["-protocol_whitelist", "file", "-format_whitelist", FORMATS, "-i", file];

// The whole edit. clips: [{ url, words? }]; plan: see cleanPlan; upload_url: Hansora's single-use upload link.
export async function renderEdit({ clips, plan, upload_url }, { fetchImpl = fetch, upload = true } = {}) {
  if (!Array.isArray(clips) || !clips.length || clips.length > LIMITS.clips) throw Object.assign(Error("bad_clips"), { status: 400 });
  const dir = await mkdtemp(join(tmpdir(), "edit-"));
  try {
    const infos = [];
    let total = 0;
    for (const [i, c] of clips.entries()) {
      const file = join(dir, `in${i}`);
      total += await download(c.url, file, { fetchImpl });
      if (total > LIMITS.totalBytes) throw Error("files_too_large");
      infos.push({ ...(await probe(file)), file });
    }
    const clean = cleanPlan(plan, infos);
    const firstInfo = infos[clean.segments[0].clip];
    const out = outputSize(clean.aspect, firstInfo, clean.resolution);
    const { parts, length } = timeline(clean.segments);
    if (length > LIMITS.outputSeconds + 0.5) throw Object.assign(Error("too_long"), { status: 400 });
    for (const [i, p] of parts.entries()) {
      const info = infos[p.clip];
      const cut = ["-ss", String(p.from), "-t", String(r3(p.to - p.from)), ...inputArgs(info.file)];
      let stab = "";
      if (p.stabilize) {
        // Shaky footage: first measure the shake of this part, then even it out (with a small zoom so no edges show).
        stab = `stab${i}.trf`;
        await run("ffmpeg", ["-v", "error", "-y", ...cut, "-an", "-vf", `${prepChain(p, info)},vidstabdetect=shakiness=6:accuracy=9:result=${stab}`, "-f", "null", "-"], { cwd: dir });
      }
      await run("ffmpeg", ["-v", "error", "-y", ...cut,
        "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-filter_complex", segmentGraph(p, info, out, { stab }), "-map", "[v]", "-map", "[a]",
        "-t", sec(p.duration), "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-pix_fmt", "yuv420p", "-c:a", "pcm_s16le", `part${i}.mov`], { cwd: dir });
    }
    // The downloaded clips are no longer needed (Cloud Run keeps files in memory).
    for (const info of infos) await rm(info.file, { force: true });
    const words = mapWords(parts, clips.map((c) => (Array.isArray(c.words) ? c.words : [])));
    const ass = buildAss({ texts: clean.texts, words: clean.captions.style === "none" ? [] : words, captions: clean.captions, width: out.width, height: out.height, length });
    const subtitles = clean.texts.length > 0 || (clean.captions.style !== "none" && words.length > 0);
    if (subtitles) await writeFile(join(dir, "subs.ass"), ass);
    const musicInput = [];
    if (clean.music) { await download(clean.music.url, join(dir, "music"), { fetchImpl, maxBytes: 50 * 1024 * 1024 }); musicInput.push("-stream_loop", "-1", ...inputArgs("music")); }
    const keepAudio = parts.some((p) => infos[p.clip].has_audio && !p.mute);
    const runs = runsOf(parts);
    for (const [k, r] of runs.entries()) {
      if (r.parts.length === 1) { r.file = `part${r.parts[0]}.mov`; continue; }
      await writeFile(join(dir, `run${k}.txt`), r.parts.map((i) => `file 'part${i}.mov'`).join("\n") + "\n");
      await run("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-protocol_whitelist", "file", "-i", `run${k}.txt`, "-c", "copy", `run${k}.mov`], { cwd: dir });
      for (const i of r.parts) await rm(join(dir, `part${i}.mov`), { force: true });
      r.file = `run${k}.mov`;
    }
    await run("ffmpeg", ["-v", "error", "-y", ...runs.flatMap((r) => inputArgs(r.file)), ...musicInput,
      "-filter_complex", joinGraph(runs, { subtitles, music: clean.music, keepAudio, fadeOut: clean.fade_out, length }),
      "-map", "[vout]", "-map", "[aout]", "-t", sec(length), "-r", String(LIMITS.fps), "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-profile:v", "high",
      "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "final.mp4"], { cwd: dir });
    for (const r of runs) await rm(join(dir, r.file), { force: true });
    const final = join(dir, "final.mp4");
    const bytes = (await stat(final)).size;
    const result = { bytes, duration: r3(length), width: out.width, height: out.height, words: words.length };
    if (!upload) return { ...result, file: await readFile(final) };
    const put = await fetchImpl(upload_url, { method: "PUT", headers: { "Content-Type": "video/mp4", "x-upsert": "true" }, body: await readFile(final), signal: AbortSignal.timeout(10 * 60 * 1000) });
    if (!put.ok) throw Error(`upload ${put.status}`);
    return result;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

// Clips attached in ChatGPT live behind short-lived links: each is downloaded here, checked to be a real video and
// uploaded to Hansora's storage with a single-use upload link (no storage key lives here). Returns their size.
export async function intakeClips({ clips }, { fetchImpl = fetch } = {}) {
  if (!Array.isArray(clips) || !clips.length || clips.length > LIMITS.clips) throw Object.assign(Error("bad_clips"), { status: 400 });
  const dir = await mkdtemp(join(tmpdir(), "intake-"));
  try {
    const out = [];
    let total = 0;
    for (const [i, c] of clips.entries()) {
      if (!/^https:\/\//i.test(String(c?.upload_url || ""))) throw Object.assign(Error("bad_link"), { status: 400 });
      const file = join(dir, `in${i}`);
      const bytes = await download(String(c?.url || ""), file, { fetchImpl });
      total += bytes;
      if (total > LIMITS.totalBytes) throw Object.assign(Error("files_too_large"), { status: 400 });
      const info = await probe(file).catch(() => null);
      if (!info?.video || !(info.duration > 0)) throw Object.assign(Error(`clip_${i + 1}_not_video`), { status: 400 });
      const put = await fetchImpl(c.upload_url, { method: "PUT", headers: { "Content-Type": "video/mp4", "x-upsert": "true" }, body: await readFile(file), signal: AbortSignal.timeout(10 * 60 * 1000) });
      if (!put.ok) throw Error(`upload ${put.status}`);
      await rm(file, { force: true });
      out.push({ duration: r3(info.duration), width: info.width, height: info.height, has_audio: info.has_audio, bytes });
    }
    return { clips: out };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

// Length, size and sound of each clip, read from the links (for the price, before anything is charged).
export async function measureClips({ clips }) {
  if (!Array.isArray(clips) || !clips.length || clips.length > LIMITS.clips) throw Object.assign(Error("bad_clips"), { status: 400 });
  const out = [];
  for (const c of clips) {
    const url = String(c?.url || "");
    if (!/^https:\/\//i.test(url)) throw Object.assign(Error("bad_link"), { status: 400 });
    const info = await probe(url);
    out.push({ duration: r3(info.duration), width: info.width, height: info.height, has_audio: info.has_audio, video: info.video });
  }
  return { clips: out };
}

const SHEET = { cols: 4, rows: 3, edge: 384 };
async function contactSheets(file, info, dir, i) {
  const scale = info.width >= info.height ? `scale=${SHEET.edge}:-2` : `scale=-2:${SHEET.edge}`;
  await run("ffmpeg", ["-v", "error", "-y", ...inputArgs(file), "-an", "-vf",
    `fps=1,${scale},drawtext=font=Sans:text='%{eif\\:t\\:d}s':x=8:y=8:fontsize=28:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=6,tile=${SHEET.cols}x${SHEET.rows}`,
    "-q:v", "5", `sheet${i}_%03d.jpg`], { cwd: dir });
  const names = (await readdir(dir)).filter((n) => n.startsWith(`sheet${i}_`)).sort();
  const per = SHEET.cols * SHEET.rows;
  return Promise.all(names.map(async (n, k) => ({ from: k * per, to: Math.min(Math.ceil(info.duration), (k + 1) * per) - 1, data: (await readFile(join(dir, n))).toString("base64") })));
}

async function scenesAndSilences(file, info) {
  const { err } = await run("ffmpeg", ["-v", "info", "-hide_banner", ...inputArgs(file), "-an", "-vf", "scale=160:-2,select='gt(scene,0.3)',showinfo", "-f", "null", "-"]);
  const scenes = [...err.matchAll(/Parsed_showinfo.*?pts_time:([\d.]+)/g)].map((m) => r3(Number(m[1]))).slice(0, 200);
  let silences = [];
  if (info.has_audio) {
    const { err: s } = await run("ffmpeg", ["-v", "info", "-hide_banner", ...inputArgs(file), "-vn", "-af", "silencedetect=noise=-35dB:d=0.7", "-f", "null", "-"]);
    const starts = [...s.matchAll(/silence_start: ([\d.]+)/g)].map((m) => Number(m[1]));
    const ends = [...s.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
    silences = starts.map((st, k) => [r3(st), r3(ends[k] ?? info.duration)]).slice(0, 200);
  }
  return { scenes, silences };
}

// Per-second numbers for judging shots, measured on a small copy: blur (higher = blurrier), light (0-100),
// motion (picture change between frames), shake (camera jitter in pixels, steady pans don't count) and sound
// loudness (dB, -90 = silent); plus frozen and black stretches.
export function shakeBySecond(trf, fps) {
  const motion = [];
  for (const line of String(trf).split("\n")) {
    const m = line.match(/^Frame (\d+) \(List \d+ \[(.*)\]\)/);
    if (!m) continue;
    const vecs = [...m[2].matchAll(/\(LM (-?\d+) (-?\d+)/g)].map((x) => [Number(x[1]), Number(x[2])]);
    const med = (k) => { const v = vecs.map((x) => x[k]).sort((a, b) => a - b); return v.length ? v[v.length >> 1] : 0; };
    motion[Number(m[1]) - 1] = [med(0), med(1)];
  }
  const out = [];
  const half = Math.round(fps / 2);
  for (let i = 0; i < motion.length; i++) {
    if (!motion[i]) continue;
    let sx = 0, sy = 0, n = 0;
    for (let k = Math.max(0, i - half); k <= Math.min(motion.length - 1, i + half); k++) if (motion[k]) { sx += motion[k][0]; sy += motion[k][1]; n++; }
    const jitter = Math.hypot(motion[i][0] - sx / n, motion[i][1] - sy / n);
    const sec = Math.floor(i / fps);
    (out[sec] ||= []).push(jitter);
  }
  return out.map((v) => (v?.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : 0));
}

const perSecond = (text, keys) => {
  const rows = [];
  let t = 0;
  for (const line of String(text).split("\n")) {
    const time = line.match(/pts_time:([-\d.]+)/);
    if (time) { t = Math.max(0, Number(time[1])); continue; }
    const eq = line.indexOf("=");
    const key = keys[line.slice(0, eq)];
    if (!key) continue;
    const value = Number(line.slice(eq + 1));
    const row = (rows[Math.floor(t)] ||= {});
    (row[key] ||= []).push(Number.isFinite(value) ? value : -90);
  }
  return rows.map((row) => Object.fromEntries(Object.entries(row || {}).map(([k, v]) => [k, v.reduce((a, b) => a + b, 0) / v.length])));
};
const ranges = (err, startKey, endKey, d) => {
  const starts = [...err.matchAll(new RegExp(`${startKey}:\\s*([\\d.]+)`, "g"))].map((m) => Number(m[1]));
  const ends = [...err.matchAll(new RegExp(`${endKey}:\\s*([\\d.]+)`, "g"))].map((m) => Number(m[1]));
  return starts.map((st, k) => [r3(st), r3(ends[k] ?? d)]).slice(0, 100);
};

export async function shotQuality(file, info, dir, i) {
  const fps = 15;
  const outputs = ["-map", "[q]", "-f", "null", "-", "-map", "[s]", "-f", "null", "-"];
  let graph = `[0:v]fps=${fps},scale=480:-2,split=2[q0][s0];[q0]fps=5,blurdetect=block_width=32:block_height=32,signalstats,freezedetect=n=0.003:d=1,blackdetect=d=0.5:pix_th=0.1,metadata=print:file=q${i}.txt[q];[s0]vidstabdetect=shakiness=6:result=s${i}.trf[s]`;
  if (info.has_audio) {
    graph += `;[0:a]aresample=48000,asetnsamples=n=4800,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=l${i}.txt[l]`;
    outputs.push("-map", "[l]", "-f", "null", "-");
  }
  const { err } = await run("ffmpeg", ["-v", "info", "-hide_banner", ...inputArgs(file), "-filter_complex", graph, ...outputs], { cwd: dir });
  const pictures = perSecond(await readFile(join(dir, `q${i}.txt`), "utf8"), { "lavfi.blur": "blur", "lavfi.signalstats.YAVG": "light", "lavfi.signalstats.YDIF": "motion" });
  const sound = info.has_audio ? perSecond(await readFile(join(dir, `l${i}.txt`), "utf8"), { "lavfi.astats.Overall.RMS_level": "loud" }) : [];
  const shake = shakeBySecond(await readFile(join(dir, `s${i}.trf`), "utf8"), fps);
  const seconds = Math.ceil(info.duration);
  const per_second = [];
  for (let t = 0; t < seconds; t++) {
    const p = pictures[t] || {}, a = sound[t] || {};
    per_second.push({
      t, blur: Math.round((p.blur ?? 0) * 10) / 10, light: Math.round(((p.light ?? 0) / 255) * 100), motion: Math.round((p.motion ?? 0) * 10) / 10,
      shake: shake[t] ?? 0, loud: info.has_audio ? Math.max(-90, Math.round(a.loud ?? -90)) : null,
    });
  }
  return { per_second, frozen: ranges(err, "freeze_start", "freeze_end", info.duration), black: ranges(err, "black_start", "black_end", info.duration) };
}

// All clips' sound in one file (a second of silence between clips), sent once to ElevenLabs; words go back to their clip.
async function transcribeAll(infos, dir, token, fetchImpl) {
  const inputs = [], graph = [], offsets = [];
  let at = 0;
  infos.forEach((info, i) => {
    offsets.push(at);
    const len = r3(info.duration + 1);
    if (info.has_audio) { inputs.push(...inputArgs(info.file)); const k = inputs.filter((x) => x === "-i").length - 1; graph.push(`[${k}:a]aresample=16000,aformat=sample_fmts=s16:channel_layouts=mono,apad=whole_dur=${len},atrim=0:${len}[s${i}]`); }
    else graph.push(`aevalsrc=0:d=${len}:s=16000,aformat=sample_fmts=s16:channel_layouts=mono[s${i}]`);
    at += len;
  });
  graph.push(`${infos.map((_, i) => `[s${i}]`).join("")}concat=n=${infos.length}:v=0:a=1[all]`);
  await run("ffmpeg", ["-v", "error", "-y", ...inputs, "-filter_complex", graph.join(";"), "-map", "[all]", "-c:a", "libmp3lame", "-b:a", "48k", "speech.mp3"], { cwd: dir });
  const body = new FormData();
  body.append("file", new Blob([await readFile(join(dir, "speech.mp3"))], { type: "audio/mpeg" }), "speech.mp3");
  body.append("model_id", "scribe_v2");
  body.append("timestamps_granularity", "word");
  const r = await fetchImpl(`https://api.elevenlabs.io/v1/speech-to-text?token=${encodeURIComponent(token)}`, { method: "POST", body, signal: AbortSignal.timeout(600000) });
  if (!r.ok) throw Error(`transcription ${r.status}`);
  const result = await r.json();
  const words = infos.map(() => []);
  for (const w of result.words || []) {
    if (w.type !== "word" || !String(w.text || "").trim()) continue;
    const s = Number(w.start), e = Number(w.end);
    let i = offsets.length - 1;
    while (i > 0 && s < offsets[i]) i--;
    const d = infos[i].duration;
    const start = r3(s - offsets[i]);
    if (start >= d) continue;
    words[i].push([String(w.text).trim(), start, r3(Math.min(d, e - offsets[i]))]);
  }
  return { words, language: result.language_code || "" };
}

export async function analyzeClips({ clips, speech_token }, { fetchImpl = fetch } = {}) {
  if (!Array.isArray(clips) || !clips.length || clips.length > LIMITS.clips) throw Object.assign(Error("bad_clips"), { status: 400 });
  const dir = await mkdtemp(join(tmpdir(), "analyze-"));
  try {
    const infos = [];
    let total = 0;
    for (const [i, c] of clips.entries()) {
      const file = join(dir, `in${i}`);
      total += await download(c.url, file, { fetchImpl });
      if (total > LIMITS.totalBytes) throw Error("files_too_large");
      const info = await probe(file);
      if (!info.video) throw Object.assign(Error(`clip_${i + 1}_not_video`), { status: 400 });
      infos.push({ ...info, file });
    }
    const speech = speech_token && infos.some((x) => x.has_audio) ? await transcribeAll(infos, dir, speech_token, fetchImpl) : { words: infos.map(() => []), language: "" };
    const out = [];
    for (const [i, info] of infos.entries()) {
      out.push({
        duration: r3(info.duration), width: info.width, height: info.height, has_audio: info.has_audio,
        sheets: await contactSheets(info.file, info, dir, i), ...(await scenesAndSilences(info.file, info)), quality: await shotQuality(info.file, info, dir, i), words: speech.words[i],
      });
    }
    return { clips: out, language: speech.language };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
