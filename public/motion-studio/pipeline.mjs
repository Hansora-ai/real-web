// Motion Studio steps that need a browser: listening to the video (ElevenLabs, with a single-use token) and
// the still pictures + the speaker's head. Shared by the page (app.mjs) and the background render page
// (render-job.mjs), so both make exactly the same run.
import { frameTimes } from "./plan.mjs";
import { faceDetector, findHead, awayRanges } from "./face.mjs";

export async function transcribe(token, file) {
  const body = new FormData();
  body.append("file", file);
  body.append("model_id", "scribe_v2");
  body.append("timestamps_granularity", "word");
  const r = await fetch(`https://api.elevenlabs.io/v1/speech-to-text?token=${encodeURIComponent(token)}`, { method: "POST", body, signal: AbortSignal.timeout(600000) });
  if (!r.ok) throw Error(`transcription ${r.status}`);
  const result = await r.json();
  const words = (result.words || []).filter((w) => w.type === "word" && String(w.text || "").trim()).map((w) => [String(w.text).trim(), Number(w.start), Number(w.end)]);
  return { words, language: result.language_code || "" };
}

// Still pictures for Claude (every few seconds), the speaker's head (about every second) and the stretches where
// the speaker looks away from the camera (good places for full-screen scenes).
export async function stills(job) {
  const detector = await faceDetector();
  const v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto"; v.crossOrigin = "anonymous"; v.src = job.url;
  await new Promise((resolve, reject) => { v.onloadeddata = resolve; v.onerror = reject; });
  const scale = Math.min(1, 640 / Math.max(job.width, job.height));
  const c = document.createElement("canvas"); c.width = Math.round(job.width * scale); c.height = Math.round(job.height * scale);
  const cx = c.getContext("2d"), out = [], face = [], looks = [];
  const pictures = new Set(frameTimes(job.duration));
  const times = new Set(pictures);
  if (detector) for (let at = 0.2, step = Math.max(0.5, Math.min(1, job.duration / 120)); at < job.duration; at += step) times.add(Math.round(at * 10) / 10);
  for (const at of [...times].sort((a, b) => a - b)) {
    await new Promise((resolve) => { const done = () => { clearTimeout(timer); v.removeEventListener("seeked", done); resolve(); }; const timer = setTimeout(done, 4000); v.addEventListener("seeked", done); v.currentTime = at; });
    cx.drawImage(v, 0, 0, c.width, c.height);
    if (pictures.has(at)) out.push({ t: at, data: c.toDataURL("image/jpeg", 0.72).split(",")[1] });
    const head = findHead(detector, c);
    if (head) face.push([at, ...head]);
    if (detector) looks.push([at, !head || head.turned]);
  }
  v.removeAttribute("src"); v.load();
  return { frames: out, face: face.filter((_, i) => i % Math.ceil(face.length / 240) === 0), away: awayRanges(looks, job.duration) };
}
