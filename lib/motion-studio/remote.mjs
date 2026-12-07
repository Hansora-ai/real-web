// Motion Studio with no user browser (ChatGPT): the render server (render-server/, Google Cloud Run) runs the
// website's own Motion Studio code in a headless Chrome. Hansora keeps every secret and every credit step:
//   start (MCP)  → moderation, price from the measured length, charge once, run row "preparing"
//   prepare      → render server listens (single-use ElevenLabs token) and takes the still pictures + head track
//   design       → the existing background worker (Claude) writes the animation code ("designed")
//   render       → render server paints it onto the video and uploads the MP4 to a single-use link ("done")
// Any failure gives the credits back once (failAndRefund).
import crypto from "node:crypto";
import { MAX_SECONDS, MAX_FRAMES, MAX_IMAGES, motionCost, transcriptLines, compactWords, faceTrack, cleanOptions, DEFAULT_OPTIONS } from "../../public/motion-studio/plan.mjs";
import { readCredits, debit, giveBack, createRun, getRun, moveRun, failAndRefund, uploadFrame, uploadFile, signUpload, publicUrl, finishRun, configured } from "./store.mjs";
import { createCaptionToken, elevenLabsKey } from "../caption-studio/elevenlabs.mjs";
import { moderateGeneration } from "../content-safety/creem-moderation.mjs";
import { recordGenerationSpend } from "../payments/creem-spend.mjs";

export const RENDER_URL = () => String(process.env.MOTION_RENDER_URL || "").replace(/\/+$/, "");
const RENDER_SECRET = () => process.env.MOTION_RENDER_SECRET || "";
export const remoteConfigured = () => Boolean(RENDER_URL() && RENDER_SECRET() && configured());
// The page the render server opens: this deploy's own site (a preview calls its own preview).
export const SITE = () => String(process.env.DEPLOY_URL || process.env.URL || process.env.SITE_BASE || "https://hansora.co").replace(/\/+$/, "");
// Only files Hansora itself stores may be given to the render server (no other hosts).
const OWN_FILE = /^https:\/\/qmaealblegvcwodlmeht\.supabase\.co\/storage\/v1\/object\/public\//;
export const ownFile = (url) => OWN_FILE.test(String(url || ""));
export const MAX_FRAME_BYTES = 450 * 1024;
const MAX_REMOTE_IMAGE_BYTES = 8 * 1024 * 1024; // pictures from ChatGPT are not shrunk by a browser first

export async function renderServer(kind, args, { timeoutMs = 14 * 60 * 1000, fetchImpl = fetch } = {}) {
  const response = await fetchImpl(`${RENDER_URL()}/${kind}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${RENDER_SECRET()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ origin: SITE(), args }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.ok) throw Object.assign(Error(data.error || `render server ${response.status}`), { status: response.status });
  return data.result;
}

// The video's real length and size, measured by the render server (the price depends on the length).
export const measureVideo = (videoUrl) => renderServer("prepare", { video_url: videoUrl, measure_only: true }, { timeoutMs: 60000 });

export const priceFor = (seconds) => motionCost(seconds); // stored credits (the site shows ×10)

export async function startBackground(step, rowId, { fetchImpl = fetch } = {}) {
  try {
    const response = await fetchImpl(`${SITE()}/.netlify/functions/motion-studio-remote-background`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ step, row_id: rowId }), signal: AbortSignal.timeout(6000),
    });
    return response.ok || response.status === 202;
  } catch { return false; }
}

// Called by the ChatGPT app once the user pressed Apply. Returns { ok, run_id, cost, credits } or { ok:false, error, ... }.
export async function startRemoteRun({ userId, videoUrl, prompt = "", options = {}, captions = true, imageUrls = [], runPrefix = "" }) {
  if (!remoteConfigured()) return { ok: false, error: "motion_unavailable" };
  if (!ownFile(videoUrl)) return { ok: false, error: "video_missing" };
  const note = String(prompt || "").trim().slice(0, 1500);
  const screened = await moderateGeneration({ text: note || "Add motion-graphics animations to the uploaded talking video.", userId, tool: "motion-studio" });
  if (!screened.ok) return { ok: false, error: "moderation_blocked", moderation: screened.body };
  let info;
  try { info = await measureVideo(videoUrl); } catch { return { ok: false, error: "video_unreadable" }; }
  const seconds = Number(info?.duration);
  if (!(seconds > 0)) return { ok: false, error: "video_unreadable" };
  if (seconds > MAX_SECONDS + 1) return { ok: false, error: "too_long", seconds };
  const cost = priceFor(seconds);
  if ((await readCredits(userId)) < cost) return { ok: false, error: "insufficient_credits", cost, seconds };
  const charged = await debit(userId, cost);
  if (!charged.ok) return { ok: false, error: "insufficient_credits", cost, seconds };
  const runId = `${runPrefix || userId}-mcp-motion-${crypto.randomUUID()}`;
  const meta = {
    status: "preparing", remote: true, cost, charged: true, debited: cost, model_id: "motion-studio", media_type: "video",
    video_url: videoUrl, seconds: Math.round(seconds * 10) / 10, duration: Math.round(seconds * 100) / 100, width: info.width, height: info.height,
    user_prompt: note, captions: captions !== false, options: cleanOptions({ ...DEFAULT_OPTIONS, ...options }, seconds),
    image_urls: imageUrls.filter(ownFile).slice(0, MAX_IMAGES), started_at: new Date().toISOString(),
    ...(screened.moderationId ? { creem_moderation_id: screened.moderationId } : {}),
  };
  const row = await createRun(userId, runId, meta, note || "Motion Studio", { kind: "video", provider: "Motion Studio" }).catch(() => null);
  if (!row) {
    await giveBack(userId, cost).catch((error) => console.error("motion remote give back failed", { message: error?.message }));
    return { ok: false, error: "start_failed" };
  }
  await recordGenerationSpend({ userId, moderationId: screened.moderationId, cost, tool: "motion-studio", runId });
  if (!(await startBackground("prepare", row.id))) {
    await failAndRefund(row, "preparing", "worker_unavailable");
    return { ok: false, error: "busy", refunded: true };
  }
  return { ok: true, run_id: runId, cost, credits: charged.credits, seconds };
}

// A picture's size from its first bytes (PNG, JPEG, WebP), so the design knows its shape.
export function imageSize(b) {
  try {
    if (b[0] === 0x89 && b[1] === 0x50) return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
    if (b.toString("latin1", 0, 4) === "RIFF") {
      const kind = b.toString("latin1", 12, 16);
      if (kind === "VP8X") return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
      if (kind === "VP8 ") return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
      if (kind === "VP8L") { const v = b.readUInt32LE(21); return { width: (v & 0x3fff) + 1, height: ((v >> 14) & 0x3fff) + 1 }; }
    }
    if (b[0] === 0xff && b[1] === 0xd8) {
      for (let i = 2; i < b.length - 9;) {
        if (b[i] !== 0xff) { i++; continue; }
        const marker = b[i + 1], len = b.readUInt16BE(i + 2);
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
        i += 2 + len;
      }
    }
  } catch {}
  return null;
}

function imageType(b) {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return ["image/png", "png"];
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ["image/jpeg", "jpg"];
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return ["image/webp", "webp"];
  return null;
}

// Step "prepare": listening + pictures on the render server, then the existing worker designs.
export async function prepareStep(rowId, { startWorker }) {
  const found = await getRun(rowId);
  if (!found || found.meta?.status !== "preparing" || !found.meta?.remote) return "nothing to do";
  const row = await moveRun(found, "preparing", { status: "listening", listening_at: new Date().toISOString() });
  if (!row) return "already running";
  const m = row.meta, uid = row.user_id, runId = m.run_id;
  try {
    const { token } = await createCaptionToken({ apiKey: elevenLabsKey() });
    const prepared = await renderServer("prepare", { video_url: m.video_url, speech_token: token });
    const words = compactWords(Array.isArray(prepared.words) ? prepared.words.slice(0, 4000) : []);
    if (!words.length) { await failAndRefund(row, "listening", "no_speech"); return "no speech"; }
    const frames = [];
    for (const [i, f] of (prepared.frames || []).slice(0, MAX_FRAMES).entries()) {
      const bytes = Buffer.from(String(f?.data || ""), "base64");
      if (bytes.length < 500 || bytes.length > MAX_FRAME_BYTES || bytes[0] !== 0xff || bytes[1] !== 0xd8) continue;
      frames.push({ t: Math.round(Number(f.t) * 10) / 10 || 0, url: await uploadFrame(uid, runId, i, bytes) });
    }
    if (!frames.length) throw Error("no_frames");
    const images = [];
    for (const [i, url] of (m.image_urls || []).entries()) {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
        const bytes = Buffer.from(await response.arrayBuffer());
        const type = response.ok && bytes.length >= 100 && bytes.length <= MAX_REMOTE_IMAGE_BYTES ? imageType(bytes) : null;
        const size = type && imageSize(bytes);
        if (type && size && size.width > 0 && size.width <= 8192 && size.height > 0 && size.height <= 8192)
          images.push({ url: await uploadFile(uid, runId, `image-${i + 1}.${type[1]}`, bytes, type[0]), name: `image ${i + 1}`, width: size.width, height: size.height });
      } catch {}
    }
    const duration = Number(prepared.duration) || m.duration;
    const planning = await moveRun(row, "listening", {
      status: "planning", frames, images, words, transcript: transcriptLines(words), face: faceTrack(prepared.face, duration),
      options: cleanOptions({ ...m.options, away: prepared.away }, duration), duration: Math.round(duration * 100) / 100,
      width: Math.round(prepared.width) || m.width, height: Math.round(prepared.height) || m.height, language: String(prepared.language || "").slice(0, 12), planned_at: new Date().toISOString(),
    });
    if (!planning) return "changed";
    if (!(await startWorker(planning.id))) await failAndRefund(planning, "planning", "worker_unavailable");
    return "planning";
  } catch (error) {
    console.error("motion remote prepare failed", { id: row.id, message: error?.message });
    await failAndRefund(row, "listening", `prepare: ${error?.message || "failed"}`).catch(() => {});
    return "failed";
  }
}

// Step "render": the designed run is painted onto the video by the render server; the MP4 becomes the result.
export async function renderStep(rowId) {
  const found = await getRun(rowId);
  if (!found || found.meta?.status !== "designed" || !found.meta?.remote) return "nothing to do";
  const row = await moveRun(found, "designed", { status: "rendering", rendering_at: new Date().toISOString() });
  if (!row) return "already running";
  const m = row.meta;
  try {
    const name = "motion-final.mp4";
    const uploadUrl = await signUpload(row.user_id, m.run_id, name);
    const design = { code: m.code, words: m.words || [], captions: m.captions !== false, face: m.face || [], options: m.options || null, images: (m.images || []).map(({ url, name: n, width, height }) => ({ url, name: n, width, height })) };
    const result = await renderServer("render", { video_url: m.video_url, design, upload_url: uploadUrl });
    const url = publicUrl(row.user_id, m.run_id, name);
    await finishRun(row, "rendering", url, { rendered_bytes: result?.bytes || 0, finished_at: new Date().toISOString() });
    return "done";
  } catch (error) {
    console.error("motion remote render failed", { id: row.id, message: error?.message });
    await failAndRefund(row, "rendering", `render: ${error?.message || "failed"}`).catch(() => {});
    return "failed";
  }
}

// A background run whose step was stopped (a function can't run longer than 15 minutes) is failed and refunded once.
const STUCK = { preparing: 5, listening: 16, planning: 16, designing: 16, designed: 5, rendering: 16 };
export async function refundIfStuck(row) {
  const m = row?.meta || {};
  if (!m.remote || !(m.status in STUCK)) return null;
  const since = Date.parse(m.rendering_at || m.designed_at || m.designing_at || m.planned_at || m.listening_at || m.started_at || row.created_at || "") || 0;
  if (!since || Date.now() - since < STUCK[m.status] * 60 * 1000) return null;
  return failAndRefund(row, m.status, "timed_out");
}
