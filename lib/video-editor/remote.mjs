// Hansora Video Editor runs (ChatGPT). Hansora keeps every secret and every credit step; the render server
// (render-server/edit.mjs, Google Cloud Run) does the video work with ffmpeg:
//   quote  (MCP)  → the attached clips are copied to Hansora's storage ("intake") and measured; the price is shown
//   start  (MCP)  → measured again, Creem moderation, charge once, run row "queued", background started
//   run    (background) → analyze (contact sheets, speech, shot scores) → Claude writes the edit plan → the render
//                  server renders it and uploads the MP4 → "done". Any failure gives the credits back once.
import crypto from "node:crypto";
import { readCredits, debit, giveBack, createRun, getRun, moveRun, failAndRefund, uploadFile, signUpload, publicUrl, finishRun } from "../motion-studio/store.mjs";
import { renderServer, remoteConfigured, ownFile, SITE } from "../motion-studio/remote.mjs";
import { post } from "../motion-studio/claude.mjs";
import { createCaptionToken, elevenLabsKey } from "../caption-studio/elevenlabs.mjs";
import { moderateGeneration } from "../content-safety/creem-moderation.mjs";
import { recordGenerationSpend } from "../payments/creem-spend.mjs";
import { MAX_INPUT_SECONDS, MAX_CLIPS, editCost, SYSTEM_PROMPT, editorContent, parsePlan, toEnginePlan } from "./plan.mjs";

export const SOURCE = "video-editor";
export const MODEL_ID = "video-editor";
export const MODEL_NAME = "Hansora Video Editor";
export const ASPECT_CHOICES = ["auto", "9:16", "16:9", "1:1", "4:5", "source"];
export { remoteConfigured as editorConfigured };

const REF = /^ve1\.([0-9a-f-]{36})\.(\d{1,2})$/;
const batchRun = (batch) => `edit-${batch}`;
const clipName = (i) => `clip-${i + 1}.mp4`;
export const fileRef = (batch, count) => `ve1.${batch}.${count}`;
export function clipUrls(uid, ref) {
  const m = String(ref || "").match(REF);
  const count = m ? Number(m[2]) : 0;
  if (!m || count < 1 || count > MAX_CLIPS) return null;
  return Array.from({ length: count }, (_, i) => publicUrl(uid, batchRun(m[1]), clipName(i)));
}

const fail = (error, extra = {}) => ({ ok: false, error, ...extra });
const round1 = (n) => Math.round(n * 10) / 10;

// The clips attached in ChatGPT → Hansora's storage, measured. Nothing is charged.
export async function quoteEdit({ userId, links }, { render = renderServer } = {}) {
  if (!remoteConfigured()) return fail("editor_unavailable");
  const list = (Array.isArray(links) ? links : []).map((u) => String(u || "")).filter((u) => /^https:\/\//i.test(u));
  if (!list.length) return fail("video_missing");
  if (list.length > MAX_CLIPS) return fail("too_many_clips", { max_clips: MAX_CLIPS });
  const batch = crypto.randomUUID();
  let info;
  try {
    const clips = [];
    for (const [i, url] of list.entries()) clips.push({ url, upload_url: await signUpload(userId, batchRun(batch), clipName(i)) });
    info = await render("intake", { clips }, { timeoutMs: 50000 });
  } catch (error) {
    const message = String(error?.message || "");
    if (/too_large/.test(message)) return fail("files_too_large");
    if (/not_video/.test(message)) return fail("not_video", { clip: Number(message.match(/clip_(\d+)/)?.[1]) || null });
    if (/abort|timeout/i.test(message) || error?.name === "TimeoutError") return fail("intake_slow");
    return fail("video_unreadable");
  }
  const durations = (info?.clips || []).map((c) => Number(c.duration) || 0);
  const seconds = durations.reduce((a, b) => a + b, 0);
  if (durations.length !== list.length || !(seconds > 0)) return fail("video_unreadable");
  if (seconds > MAX_INPUT_SECONDS + 1) return fail("too_long", { seconds: round1(seconds) });
  return { ok: true, file_ref: fileRef(batch, list.length), seconds: round1(seconds), clip_seconds: durations.map(round1), credits: editCost(seconds) * 10 };
}

// Starts the edit the user agreed to. Returns { ok, run_id, credits_used, credits } or { ok:false, error, ... }.
export async function startEdit({ userId, ref, request = "", aspect = "auto", credits, runPrefix = "" }, { render = renderServer, startBackground = startEditBackground } = {}) {
  if (!remoteConfigured()) return fail("editor_unavailable");
  const urls = clipUrls(userId, ref);
  if (!urls || !urls.every(ownFile)) return fail("file_needed");
  let measured;
  try { measured = await render("measure", { clips: urls.map((url) => ({ url })) }, { timeoutMs: 50000 }); } catch { return fail("file_needed"); }
  const seconds = (measured?.clips || []).reduce((a, c) => a + (Number(c.duration) || 0), 0);
  if (!(seconds > 0) || (measured?.clips || []).some((c) => !c.video)) return fail("video_unreadable");
  if (seconds > MAX_INPUT_SECONDS + 1) return fail("too_long", { seconds: round1(seconds) });
  const cost = editCost(seconds);
  if (Number(credits) !== cost * 10) return fail("price_changed", { credits: cost * 10, seconds: round1(seconds) });
  const note = String(request || "").trim().slice(0, 2000);
  const screened = await moderateGeneration({ text: note || "Edit the uploaded videos into one short video.", userId, tool: "video-editor" });
  if (!screened.ok) return fail("moderation_blocked", { moderation: screened.body });
  if ((await readCredits(userId)) < cost) return fail("insufficient_credits", { credits: cost * 10, seconds: round1(seconds) });
  const charged = await debit(userId, cost);
  if (!charged.ok) return fail("insufficient_credits", { credits: cost * 10, seconds: round1(seconds) });
  const runId = `${runPrefix || userId}-mcp-edit-${crypto.randomUUID()}`;
  const meta = {
    status: "queued", remote: true, cost, charged: true, debited: cost, model_id: MODEL_ID, model_name: MODEL_NAME, media_type: "video",
    clip_urls: urls, seconds: round1(seconds), user_prompt: note, aspect: ASPECT_CHOICES.includes(aspect) ? aspect : "auto", started_at: new Date().toISOString(),
    ...(screened.moderationId ? { creem_moderation_id: screened.moderationId } : {}),
  };
  const row = await createRun(userId, runId, meta, note || "Video edit", { kind: "video", provider: MODEL_NAME, source: SOURCE }).catch(() => null);
  if (!row) {
    await giveBack(userId, cost).catch((error) => console.error("video editor give back failed", { message: error?.message }));
    return fail("start_failed");
  }
  await recordGenerationSpend({ userId, moderationId: screened.moderationId, cost, tool: "video-editor", runId });
  if (!(await startBackground(row.id))) {
    await failAndRefund(row, "queued", "worker_unavailable");
    return fail("busy", { refunded: true });
  }
  return { ok: true, run_id: runId, credits_used: cost * 10, credits: Math.round(charged.credits * 10), seconds: round1(seconds) };
}

export async function startEditBackground(rowId, { fetchImpl = fetch } = {}) {
  try {
    const response = await fetchImpl(`${SITE()}/.netlify/functions/video-editor-background`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ row_id: rowId }), signal: AbortSignal.timeout(6000),
    });
    return response.ok || response.status === 202;
  } catch { return false; }
}

// Claude Opus 5.5 writes the plan: reAPI first, then KIE (the same providers as Motion Studio).
const MODEL = "claude-opus-5-5";
const PROVIDERS = [
  { name: "reapi", key: () => process.env.REAPI_API_KEY || process.env.REAPI_KEY || "", url: () => process.env.MOTION_STUDIO_REAPI_URL || "https://api.reapi.ai/v1/messages", headers: (k) => ({ "x-api-key": k }), extra: { stream: true, output_config: { effort: "medium" } } },
  { name: "kie", key: () => process.env.KIE_API_KEY || process.env.KIEAI_API_KEY || "", url: () => process.env.MOTION_STUDIO_KIE_URL || "https://api.kie.ai/claude/v1/messages", headers: (k) => ({ Authorization: `Bearer ${k}` }), extra: { stream: false, thinkingFlag: true } },
];
const textOf = (m) => (Array.isArray(m?.content) ? m.content : []).filter((b) => b?.type === "text").map((b) => b.text).join("");

export async function requestPlan({ clips, request, aspect }, { providers = PROVIDERS, call = post, deadline = Date.now() + 7 * 60 * 1000, log = console } = {}) {
  const errors = [];
  const content = editorContent({ clips, request, aspect });
  for (const p of providers) {
    const key = p.key();
    if (!key) { errors.push(`${p.name}: not configured`); continue; }
    const left = deadline - Date.now();
    if (left < 60000) { errors.push(`${p.name}: no time left`); continue; }
    try {
      const messages = [{ role: "user", content }];
      const ask = (msgs) => call(p.url(), p.headers(key), { model: MODEL, max_tokens: 32000, system: SYSTEM_PROMPT, messages: msgs, ...p.extra }, Math.min(6 * 60 * 1000, deadline - Date.now()));
      let message = await ask(messages);
      if (message?.stop_reason === "refusal") throw Error("refused");
      let answer = parsePlan(textOf(message));
      let result;
      try { result = toEnginePlan(answer, clips, { aspect }); } catch (error) {
        if (deadline - Date.now() < 60000) throw error;
        // One chance to fix a plan that can't be read or used.
        messages.push({ role: "assistant", content: textOf(message) || "(empty)" }, { role: "user", content: `That plan can't be used (${error.message}). Return the complete corrected JSON plan in one \`\`\`json block.` });
        message = await ask(messages);
        answer = parsePlan(textOf(message));
        result = toEnginePlan(answer, clips, { aspect });
      }
      return { ...result, provider: p.name, usage: message?.usage || null };
    } catch (error) {
      errors.push(`${p.name}: ${error?.message || error}`);
      log.warn?.("video editor plan failed", { provider: p.name, message: String(error?.message || error).slice(0, 300) });
    }
  }
  throw Object.assign(Error("All providers failed"), { details: errors });
}

// The whole run in one background function (a background function may run 15 minutes): about 1 minute of
// analysis, 1–4 minutes of planning and 1–4 minutes of rendering for 2 minutes of footage.
export async function runEdit(rowId, deps = {}) {
  const render = deps.render || renderServer;
  const plan = deps.requestPlan || requestPlan;
  const token = deps.speechToken || (async () => (await createCaptionToken({ apiKey: elevenLabsKey() })).token);
  const upload = deps.uploadFile || uploadFile;
  const started = Date.now();
  const found = await getRun(rowId, SOURCE);
  if (!found || found.meta?.status !== "queued") return "nothing to do";
  let row = await moveRun(found, "queued", { status: "analyzing", analyzing_at: new Date().toISOString() });
  if (!row) return "already running";
  const m = row.meta, uid = row.user_id, runId = m.run_id;
  try {
    const analysis = await render("analyze", { clips: m.clip_urls.map((url) => ({ url })), speech_token: await token() }, { timeoutMs: 4 * 60 * 1000 });
    const clips = [];
    for (const [i, c] of (analysis?.clips || []).entries()) {
      const sheets = [];
      for (const [k, s] of (c.sheets || []).slice(0, 12).entries()) {
        const bytes = Buffer.from(String(s.data || ""), "base64");
        if (bytes.length < 500 || bytes[0] !== 0xff || bytes[1] !== 0xd8) continue;
        sheets.push({ from: s.from, to: s.to, url: await upload(uid, runId, `sheet-${i + 1}-${k + 1}.jpg`, bytes, "image/jpeg") });
      }
      clips.push({ duration: c.duration, width: c.width, height: c.height, has_audio: c.has_audio, sheets, words: c.words || [], quality: c.quality || null, scenes: c.scenes || [], silences: c.silences || [] });
    }
    if (clips.length !== m.clip_urls.length) throw Error("analysis incomplete");
    row = await moveRun(row, "analyzing", { status: "planning", planning_at: new Date().toISOString(), language: analysis.language || "", clips_info: clips.map(({ duration, width, height, has_audio }) => ({ duration, width, height, has_audio })) });
    if (!row) return "changed";
    const decided = await plan({ clips, request: m.user_prompt, aspect: m.aspect }, { deadline: started + 9 * 60 * 1000 });
    row = await moveRun(row, "planning", { status: "rendering", rendering_at: new Date().toISOString(), plan: decided.plan, summary: decided.summary, output_seconds: Math.round(decided.length * 10) / 10, resolution: `${decided.plan.resolution}p`, planner: decided.provider, usage: decided.usage });
    if (!row) return "changed";
    const name = "edit-final.mp4";
    const uploadUrl = await signUpload(uid, runId, name);
    const left = 14 * 60 * 1000 - (Date.now() - started);
    if (left < 90 * 1000) throw Error("no time left to render");
    const result = await render("edit", { clips: m.clip_urls.map((url, i) => ({ url, words: clips[i].words })), plan: decided.plan, upload_url: uploadUrl }, { timeoutMs: left });
    await finishRun(row, "rendering", publicUrl(uid, runId, name), { rendered_bytes: result?.bytes || 0, width: result?.width, height: result?.height, duration: result?.duration, finished_at: new Date().toISOString() });
    return "done";
  } catch (error) {
    console.error("video editor run failed", { id: rowId, status: row?.meta?.status, message: error?.message, details: error?.details });
    if (row) await failAndRefund(row, row.meta.status, `${row.meta.status}: ${error?.message || "failed"}`).catch(() => {});
    return "failed";
  }
}

// A run whose background function was stopped is failed and refunded once (checked when the card polls).
export async function refundIfStuck(row) {
  const m = row?.meta || {};
  if (m.source !== SOURCE || !["queued", "analyzing", "planning", "rendering"].includes(m.status)) return null;
  const since = Date.parse(m.started_at || row.created_at || "") || 0;
  const limit = (m.status === "queued" ? 5 : 16) * 60 * 1000;
  if (!since || Date.now() - since < limit) return null;
  return failAndRefund(row, m.status, "timed_out");
}

// Working data the card and ChatGPT don't need.
export const WORK_FIELDS = ["clip_urls", "clips_info", "plan", "usage", "planner"];
