// Motion Studio, step 2: receives the transcript and the still frames, stores the frames as public
// images (reAPI only accepts image links), and starts the background designer.
// The same endpoint cancels a run before planning (transcription failed): credits are given back,
// at most 3 times a day so transcription can't be used for free.
import { authenticateRequest } from "../../lib/sales-agent/auth.mjs";
import { MAX_FRAMES, MAX_SECONDS, MAX_IMAGES, MAX_IMAGE_BYTES, transcriptLines, compactWords, faceTrack, cleanOptions } from "../../public/motion-studio/plan.mjs";
import { configured, findRun, moveRun, failAndRefund, uploadFrame, uploadFile, cancelledToday } from "../../lib/motion-studio/store.mjs";

const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
// The background designer runs on this same deploy (a preview link calls its own preview, not the live site).
const SITE = String(process.env.DEPLOY_URL || process.env.URL || process.env.SITE_BASE || "https://hansora.co").replace(/\/+$/, "");
const MAX_FRAME_BYTES = 450 * 1024;

// The picture type from the file's first bytes (the name or a claimed type is not trusted).
function imageType(b) {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return ["image/png", "png"];
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ["image/jpeg", "jpg"];
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return ["image/webp", "webp"];
  return null;
}

async function startWorker(rowId) {
  try {
    const response = await fetch(`${SITE}/.netlify/functions/motion-studio-worker-background`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ row_id: rowId }), signal: AbortSignal.timeout(6000),
    });
    return response.ok || response.status === 202;
  } catch { return false; }
}

export default async function handler(request) {
  if (request.method !== "POST") return json(405, { error: "Use POST." });
  try {
    const user = await authenticateRequest({ headers: Object.fromEntries(request.headers) });
    if (!user) return json(401, { error: "Sign in to use Motion Studio." });
    if (!configured()) return json(503, { error: "Motion Studio is not available right now." });
    const body = await request.json().catch(() => ({}));
    const runId = String(body.run_id || "");
    if (!/^[0-9a-f-]{36}$/i.test(runId)) return json(400, { error: "Unknown run." });
    const row = await findRun(user.id, runId);
    if (!row) return json(404, { error: "Unknown run." });

    if (body.cancel) {
      if (row.meta?.status !== "transcribing") return json(200, { status: row.meta?.status, refunded: Boolean(row.meta?.refunded) });
      if (Date.now() - new Date(row.created_at).getTime() > 30 * 60 * 1000 || (await cancelledToday(user.id)) >= 3) {
        await moveRun(row, "transcribing", { status: "failed", error: String(body.reason || "cancelled").slice(0, 200) });
        return json(200, { status: "failed", refunded: false });
      }
      const marked = await moveRun(row, "transcribing", { cancelled: true });
      const result = marked ? await failAndRefund(marked, "transcribing", body.reason || "cancelled") : { refunded: false };
      return json(200, { status: "failed", refunded: result.refunded });
    }

    if (row.meta?.status !== "transcribing") return json(409, { error: "This run was already started." });
    const duration = Number(body.duration), width = Math.round(Number(body.width)), height = Math.round(Number(body.height));
    if (!Number.isFinite(duration) || duration <= 0 || duration > Math.min(MAX_SECONDS + 1, (Number(row.meta.seconds) || 0) + 2))
      return json(400, { error: "The video length does not match the price that was paid." });
    if (!(width > 0 && height > 0)) return json(400, { error: "Unknown video size." });
    const frames = (Array.isArray(body.frames) ? body.frames : []).slice(0, MAX_FRAMES);
    if (!frames.length) return json(400, { error: "Could not read the video pictures." });
    const urls = [];
    for (let i = 0; i < frames.length; i++) {
      const bytes = Buffer.from(String(frames[i]?.data || "").replace(/^data:image\/\w+;base64,/, ""), "base64");
      if (bytes.length < 500 || bytes.length > MAX_FRAME_BYTES || bytes[0] !== 0xff || bytes[1] !== 0xd8) return json(400, { error: "Could not read the video pictures." });
      urls.push({ t: Math.round(Number(frames[i].t) * 10) / 10 || 0, url: await uploadFrame(user.id, runId, i, bytes) });
    }
    const images = [];
    for (const [i, item] of (Array.isArray(body.images) ? body.images : []).slice(0, MAX_IMAGES).entries()) {
      const bytes = Buffer.from(String(item?.data || "").replace(/^data:image\/\w+;base64,/, ""), "base64");
      const type = bytes.length >= 100 && bytes.length <= MAX_IMAGE_BYTES ? imageType(bytes) : null;
      const w = Math.round(Number(item?.width)), h = Math.round(Number(item?.height));
      if (!type || !(w > 0 && w <= 4096 && h > 0 && h <= 4096)) return json(400, { error: "One of your images could not be read." });
      images.push({ url: await uploadFile(user.id, runId, `image-${i + 1}.${type[1]}`, bytes, type[0]), name: String(item.name || `image ${i + 1}`).replace(/[^\p{L}\p{N} ._-]/gu, "").slice(0, 60), width: w, height: h });
    }
    const words = compactWords(Array.isArray(body.words) ? body.words.slice(0, 4000) : []);
    const transcript = transcriptLines(words);
    const planning = await moveRun(row, "transcribing", {
      status: "planning", frames: urls, images, transcript, words, captions: body.captions !== false, face: faceTrack(body.face, duration), options: cleanOptions(body.options, duration), duration: Math.round(duration * 100) / 100, width, height,
      language: String(body.language || "").slice(0, 12), planned_at: new Date().toISOString(),
    });
    if (!planning) return json(409, { error: "This run was already started." });
    if (!(await startWorker(planning.id))) {
      const result = await failAndRefund(planning, "planning", "worker_unavailable");
      return json(503, { error: "Motion Studio is busy. Your credits were given back, please try again.", refunded: result.refunded });
    }
    return json(202, { status: "planning" });
  } catch (error) {
    console.error("motion-studio-plan error", { message: error?.message });
    return json(500, { error: "Could not start the design. Please try again." });
  }
}
