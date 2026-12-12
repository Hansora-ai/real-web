// Motion Studio, step 1: checks the price, charges the credits once and gives the browser a single-use
// ElevenLabs token so it can transcribe the video directly (the same way Caption Studio does).
import crypto from "node:crypto";
import { authenticateRequest } from "../../lib/sales-agent/auth.mjs";
import { createCaptionToken, elevenLabsKey } from "../../lib/caption-studio/elevenlabs.mjs";
import { MAX_SECONDS, motionCost } from "../../public/motion-studio/plan.mjs";
import { configured, readCredits, debit, giveBack, createRun, signUpload, publicUrl } from "../../lib/motion-studio/store.mjs";
import { moderateGeneration } from "../../lib/content-safety/creem-moderation.mjs";
import { recordGenerationSpend } from "../../lib/payments/creem-spend.mjs";

const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const recent = new Map();

export default async function handler(request) {
  if (request.method !== "POST") return json(405, { error: "Use POST." });
  try {
    const user = await authenticateRequest({ headers: Object.fromEntries(request.headers) });
    if (!user) return json(401, { error: "Sign in to use Motion Studio." });
    const body = await request.json().catch(() => ({}));
    const seconds = Number(body.seconds);
    if (!Number.isFinite(seconds) || seconds <= 0) return json(400, { error: "Upload a video first." });
    if (seconds > MAX_SECONDS + 1) return json(400, { error: `Videos up to ${MAX_SECONDS / 60} minutes are supported.` });
    const prompt = String(body.prompt || "").trim().slice(0, 1500);
    const now = Date.now(), last = recent.get(user.id) || 0;
    if (now - last < 5000) return json(429, { error: "Please wait a few seconds and try again." });
    recent.set(user.id, now);
    if (!configured()) return json(503, { error: "Motion Studio is not available right now." });
    // Creem Moderation API: every video edit is screened before anything is charged or generated.
    const screened = await moderateGeneration({ text: prompt || "Add motion-graphics animations to the uploaded talking video.", userId: user.id, tool: "motion-studio" });
    if (!screened.ok) return json(screened.status, screened.body);
    const cost = motionCost(seconds);
    if ((await readCredits(user.id)) < cost) return json(402, { error: `Not enough credits. This video costs ${cost * 10}⚡.`, cost });
    const { token } = await createCaptionToken({ apiKey: elevenLabsKey() });
    const charged = await debit(user.id, cost);
    if (!charged.ok) return json(402, { error: `Not enough credits. This video costs ${cost * 10}⚡.`, cost });
    const runId = crypto.randomUUID();
    const videoName = `video.${["mp4", "mov", "m4v", "webm"].includes(String(body.ext || "").toLowerCase()) ? String(body.ext).toLowerCase() : "mp4"}`;
    const row = await createRun(user.id, runId, { status: "transcribing", cost, video_url: publicUrl(user.id, runId, videoName), charged: true, ...(screened.moderationId ? { creem_moderation_id: screened.moderationId } : {}), seconds: Math.round(seconds * 10) / 10, user_prompt: prompt, started_at: new Date().toISOString() }, prompt).catch(() => null);
    if (!row) {
      // Could not record the run: give the credits back right away.
      await giveBack(user.id, cost).catch((error) => console.error("motion-studio give back failed", { message: error?.message }));
      return json(502, { error: "Could not start. Your credits were not used, please try again." });
    }
    // Creem Customer Credits: the spend is debited from the user's Creem wallet with this moderation ID.
    await recordGenerationSpend({ userId: user.id, moderationId: screened.moderationId, cost, tool: "motion-studio", runId });
    // The browser uploads the original video here so the result can be watched again later (optional).
    const uploadUrl = await signUpload(user.id, runId, videoName).catch((error) => { console.warn("motion-studio sign upload failed", { message: error?.message }); return ""; });
    return json(200, { run_id: runId, token, cost, credits: charged.credits, upload_url: uploadUrl });
  } catch (error) {
    console.error("motion-studio-start error", { message: error?.message });
    return json(Number(error?.status) >= 400 ? Number(error.status) : 500, { error: error?.status === 409 ? error.message : "Could not start Motion Studio. Please try again." });
  }
}
