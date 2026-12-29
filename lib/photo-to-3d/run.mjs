// Hansora Photo to 3D runs (ChatGPT and hansora.co/photo-to-3d.html). KIE Seed3D 3.0 turns 1 to 6 photos of one object into a 3D model.
//   quote (MCP) → the photos are saved in Hansora's uploads; the user's choices give the exact price; nothing is charged
//   start (MCP) → checked again, Creem moderation, charged once, KIE task started; the run row moves to "processing"
//   save  (photo-to-3d-background, called by KIE's callback, the sweep or a card check) → the model ZIP is unpacked
//          and stored in Hansora's storage → "done". A failed or stuck run gives the credits back once.
import crypto from "node:crypto";
import * as store from "../motion-studio/store.mjs";
import { SITE } from "../motion-studio/remote.mjs";
import kieClient from "../kling4/client.cjs";
import { moderateGeneration } from "../content-safety/creem-moderation.mjs";
import { recordGenerationSpend } from "../payments/creem-spend.mjs";
import { unzip } from "./unzip.mjs";
import { MODEL, SOURCE, MODEL_ID, MODEL_NAME, modelCost, displayCredits, readRef, fileRef, cleanOptions, assignViews, kieInput, describe } from "./options.mjs";

export { SOURCE, MODEL_ID, MODEL_NAME };
const BUCKET = process.env.MOTION_STUDIO_BUCKET || process.env.KIE_HISTORY_BUCKET || "generation-history";
const supabaseUrl = () => String(process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const serviceKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE || "";
const uploadsBucket = () => String(process.env.SUPABASE_BUCKET || "").trim();
export const configured = () => Boolean(supabaseUrl() && serviceKey() && uploadsBucket() && (process.env.KIE_API_KEY || process.env.KIEAI_API_KEY));

const fail = (error, extra = {}) => ({ ok: false, error, ...extra });
export const uploadsPrefix = () => `${supabaseUrl()}/storage/v1/object/public/${encodeURIComponent(uploadsBucket())}/images/user-uploads/`;
const photoUrl = (path) => `${uploadsPrefix()}${path}`;

// Only the server knows this, so only KIE (given the link) and Hansora itself can ask to save a run.
export function runToken(rowId) {
  const key = serviceKey();
  if (!key) throw new Error("not_configured");
  return crypto.createHmac("sha256", key).update(`photo-to-3d-v1:${rowId}`).digest("hex");
}
export function tokenMatches(rowId, token) {
  const a = Buffer.from(String(token || "")), b = Buffer.from(runToken(rowId));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// The photos (already saved in Hansora's uploads by the MCP server) and the choices → { ok, file_ref, credits, ... }.
export function quote({ photoUrls, views, choices }) {
  const sides = assignViews(photoUrls.length, views);
  if (!sides.ok) return fail(sides.error, { photos: photoUrls.length });
  const cleaned = cleanOptions(choices);
  if (!cleaned.ok) return cleaned;
  const prefix = uploadsPrefix();
  const photos = [];
  for (const [i, url] of photoUrls.entries()) {
    if (!String(url).startsWith(prefix)) return fail("photo_not_saved");
    photos.push({ view: sides.views[i], path: String(url).slice(prefix.length) });
  }
  const ref = fileRef(cleaned.options, photos);
  if (!readRef(ref)) return fail("photo_not_saved");
  return { ok: true, file_ref: ref, credits: displayCredits(cleaned.options), options: cleaned.options, summary: describe(cleaned.options), notes: cleaned.notes, views: sides.views };
}

const DEFAULT_DEPS = { store, kie: null, moderate: moderateGeneration, recordSpend: recordGenerationSpend, fetchImpl: (...a) => fetch(...a), now: () => Date.now() };
const deps = (given) => ({ ...DEFAULT_DEPS, kie: kieApi(given.fetchImpl || DEFAULT_DEPS.fetchImpl), ...given });

// channel: "mcp" (ChatGPT) or "web" (the website page); only the run id shows it.
// Starts the model the user agreed to. → { ok, run_id, credits_used, credits } or { ok: false, error, ... }.
export async function start({ userId, ref, credits, runPrefix = "", channel = "mcp" }, given = {}) {
  const d = deps(given);
  if (!configured() && !given.store) return fail("unavailable");
  const parsed = readRef(ref);
  if (!parsed) return fail("file_needed");
  const { options, photos } = parsed;
  const cost = modelCost(options), shown = displayCredits(options);
  if (Number(credits) !== shown) return fail("price_changed", { credits: shown });
  const urls = Object.fromEntries(photos.map((p) => [p.view, photoUrl(p.path)]));
  // The photos must still be there (a missing one would only fail at KIE after the charge).
  for (const url of Object.values(urls)) {
    const head = await d.fetchImpl(url, { method: "HEAD", signal: AbortSignal.timeout(8000) }).catch(() => null);
    if (!head?.ok) return fail("file_needed");
  }
  const count = photos.length;
  const screened = await d.moderate({ text: `Turn the uploaded ${count > 1 ? `${count} photos` : "photo"} of one object into a 3D model with the photo-to-3d tool.`, userId, tool: "photo-to-3d" });
  if (!screened.ok) return fail("moderation_blocked", { moderation: screened.body });
  if ((await d.store.readCredits(userId)) < cost) return fail("insufficient_credits", { credits: shown });
  const charged = await d.store.debit(userId, cost);
  if (!charged.ok) return fail("insufficient_credits", { credits: shown });
  const runId = `${runPrefix || userId}-${channel === "web" ? "web" : "mcp"}-3d-${crypto.randomUUID()}`;
  const meta = {
    status: "queued", cost, charged: true, debited: cost, model_id: MODEL_ID, model_name: MODEL_NAME, media_type: "3d", checker: SOURCE,
    options, file_format: options.file_format, summary: describe(options), photo_url: urls.front, view_urls: urls,
    started_at: new Date(d.now()).toISOString(),
    ...(screened.moderationId ? { creem_moderation_id: screened.moderationId } : {}),
  };
  const row = await d.store.createRun(userId, runId, meta, `Photo to 3D · ${describe(options)}`, { kind: "3d", provider: MODEL_NAME, source: SOURCE }).catch(() => null);
  if (!row) {
    await d.store.giveBack(userId, cost).catch((error) => console.error("photo-to-3d give back failed", { message: error?.message }));
    return fail("start_failed");
  }
  await d.recordSpend({ userId, moderationId: screened.moderationId, cost, tool: "photo-to-3d", runId });
  let taskId;
  try {
    const params = new URLSearchParams({ id: row.id, token: runToken(row.id) });
    taskId = (await d.kie.submit({ model: MODEL, callBackUrl: `${SITE()}/.netlify/functions/photo-to-3d-background?${params}`, input: kieInput(options, urls) })).id;
  } catch (error) {
    if (error?.rejected) {
      await d.store.failAndRefund(row, "queued", `provider_rejected: ${String(error.message || "").slice(0, 200)}`);
      return fail("provider_rejected", { refunded: true });
    }
    // Not known whether KIE took it: the run stays "queued" and the sweep refunds it if no result comes.
    console.error("photo-to-3d submit uncertain", { id: row.id, message: error?.message });
    await d.store.moveRun(row, "queued", { submission_uncertain: true }).catch(() => null);
    return { ok: true, run_id: runId, credits_used: shown, credits: Math.round(charged.credits * 10) };
  }
  await d.store.moveRun(row, "queued", { status: "processing", task_id: taskId, submitted_at: new Date(d.now()).toISOString() });
  return { ok: true, run_id: runId, credits_used: shown, credits: Math.round(charged.credits * 10) };
}

// KIE's createTask and recordInfo.
export function kieApi(fetchImpl = fetch) {
  const base = () => String(process.env.KIE_BASE_URL || "https://api.kie.ai").replace(/\/+$/, "");
  const headers = () => ({ "Content-Type": "application/json", Authorization: `Bearer ${process.env.KIE_API_KEY || process.env.KIEAI_API_KEY || ""}` });
  return {
    submit: (payload) => kieClient.submit(payload),
    async state(taskId) {
      const response = await fetchImpl(`${base()}/api/v1/jobs/recordInfo?taskId=${encodeURIComponent(taskId)}`, { headers: headers(), signal: AbortSignal.timeout(25000) });
      if (!response.ok) return { pending: true };
      const body = await response.json().catch(() => null);
      const data = body?.data;
      if (body?.code !== 200 || data?.taskId !== taskId) return { pending: true };
      if (data.state === "fail") return { failed: true, error: String(data.failMsg || "Generation failed.").slice(0, 300) };
      let result;
      try { result = typeof data.resultJson === "string" ? JSON.parse(data.resultJson) : data.resultJson; } catch { /* still pending */ }
      const urls = (Array.isArray(result?.resultUrls) ? result.resultUrls : []).filter((u) => typeof u === "string" && /^https:\/\//.test(u));
      if (data.state === "success" && urls.length) return { done: true, url: urls[0] };
      return { pending: true };
    },
  };
}

const TYPES = {
  glb: "model/gltf-binary", gltf: "model/gltf+json", usdz: "model/vnd.usdz+zip", stl: "model/stl", obj: "model/obj", mtl: "text/plain",
  fbx: "application/octet-stream", "3mf": "model/3mf", usd: "application/octet-stream", usda: "text/plain", usdc: "application/octet-stream",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", zip: "application/zip", bin: "application/octet-stream",
};
const extOf = (path) => String(path).toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] || "";
const MODEL_EXTS = { glb: ["glb"], usdz: ["usdz"], stl: ["stl"], obj: ["obj"], fbx: ["fbx"], "3mf": ["3mf"], usd: ["usd", "usdc", "usda"] };
// These formats come as a model plus texture images; the user downloads them together as a ZIP.
const MULTI_FILE = new Set(["obj", "fbx", "usd"]);
const MAX_ZIP_BYTES = 400 * 1024 * 1024;

const objectPath = (uid, runId, name) => ["photo-to-3d", uid, runId, ...String(name).split("/")].map(encodeURIComponent).join("/");
const publicUrl = (uid, runId, name) => `${supabaseUrl()}/storage/v1/object/public/${encodeURIComponent(BUCKET)}/${objectPath(uid, runId, name)}`;
async function uploadModelFile(fetchImpl, uid, runId, name, bytes) {
  const response = await fetchImpl(`${supabaseUrl()}/storage/v1/object/${encodeURIComponent(BUCKET)}/${objectPath(uid, runId, name)}`, {
    method: "POST", headers: { apikey: serviceKey(), Authorization: `Bearer ${serviceKey()}`, "Content-Type": TYPES[extOf(name)] || "application/octet-stream", "x-upsert": "true" },
    body: bytes, signal: AbortSignal.timeout(180000),
  });
  if (!response.ok) throw Object.assign(new Error(`upload_${response.status}`), { status: response.status });
  return publicUrl(uid, runId, name);
}

// Unpacks KIE's ZIP and stores the model in Hansora's storage. → { result_url, preview_url, files, bytes }.
export async function storeModel({ fetchImpl, uid, runId, zipUrl, format }) {
  const download = await fetchImpl(zipUrl, { signal: AbortSignal.timeout(8 * 60 * 1000) });
  if (!download.ok) throw new Error(`download_${download.status}`);
  if (Number(download.headers.get("content-length")) > MAX_ZIP_BYTES) throw new Error("zip_too_large");
  const zip = Buffer.from(await download.arrayBuffer());
  if (zip.length > MAX_ZIP_BYTES) throw new Error("zip_too_large");
  // KIE answers with a ZIP; a bare model file is taken as it is.
  const files = zip.readUInt32LE(0) === 0x04034b50 ? unzip(zip) : [{ path: `model.${format === "usd" ? "usdc" : format}`, bytes: zip }];
  const models = files.filter((f) => MODEL_EXTS[format].includes(extOf(f.path))).sort((a, b) => b.bytes.length - a.bytes.length);
  if (!models.length) throw new Error("model_missing");
  const main = models[0];
  const name = `hansora-3d-model.${extOf(main.path)}`;
  if (!MULTI_FILE.has(format) || files.length === 1) {
    const url = await uploadModelFile(fetchImpl, uid, runId, name, main.bytes);
    return { result_url: url, preview_url: url, files: [name], bytes: main.bytes.length };
  }
  // Every file keeps its place next to the model, so the textures load in the preview; the ZIP is the download.
  let previewUrl = "";
  for (const file of files) {
    const url = await uploadModelFile(fetchImpl, uid, runId, `model/${file.path}`, file.bytes);
    if (file === main) previewUrl = url;
  }
  const zipUrlSaved = await uploadModelFile(fetchImpl, uid, runId, "hansora-3d-model.zip", zip);
  return { result_url: zipUrlSaved, preview_url: previewUrl, files: files.map((f) => f.path).slice(0, 50), bytes: zip.length };
}

const SAVE_ATTEMPTS = 3;

// Saves a finished model (background function). Runs once per run: the move to "saving" is the claim.
export async function saveResult(rowId, given = {}) {
  const d = deps(given);
  let row = await d.store.getRun(rowId, SOURCE);
  if (!row || row.meta?.status !== "processing" || !row.meta.task_id) return "skip";
  const state = await d.kie.state(row.meta.task_id);
  if (state.failed) { await d.store.failAndRefund(row, "processing", `provider_failed: ${state.error}`); return "failed"; }
  if (!state.done) return "pending";
  const attempts = (Number(row.meta.save_attempts) || 0) + 1;
  row = await d.store.moveRun(row, "processing", { status: "saving", saving_at: new Date(d.now()).toISOString(), save_attempts: attempts, provider_result_url: state.url });
  if (!row) return "busy";
  try {
    const saved = await storeModel({ fetchImpl: d.fetchImpl, uid: row.user_id, runId: row.meta.run_id, zipUrl: state.url, format: row.meta.file_format });
    await d.store.finishRun(row, "saving", saved.result_url, { preview_url: saved.preview_url, download_url: saved.result_url, files: saved.files, model_bytes: saved.bytes, completed_at: new Date(d.now()).toISOString() });
    return "done";
  } catch (error) {
    console.error("photo-to-3d save failed", { id: row.id, attempts, message: error?.message });
    if (attempts >= SAVE_ATTEMPTS || /model_missing|zip_/.test(String(error?.message))) {
      await d.store.failAndRefund(row, "saving", `save_failed: ${String(error?.message || "").slice(0, 200)}`);
      return "failed";
    }
    await d.store.moveRun(row, "saving", { status: "processing", save_error: String(error?.message || "").slice(0, 200) });
    return "retry";
  }
}

export async function startSave(rowId, { fetchImpl = fetch } = {}) {
  try {
    const response = await fetchImpl(`${SITE()}/.netlify/functions/photo-to-3d-background`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ row_id: rowId, token: runToken(rowId) }), signal: AbortSignal.timeout(6000),
    });
    return response.ok || response.status === 202;
  } catch { return false; }
}

const MINUTE = 60 * 1000;
// A run that waits too long is checked (sweep and card): a finished model is saved, a failed or stuck run is refunded.
export async function checkRun(row, given = {}) {
  const d = deps(given);
  const m = row?.meta || {};
  if (m.source !== SOURCE) return null;
  const since = Date.parse(m.started_at || row.created_at || "") || 0;
  const age = d.now() - since;
  if (m.status === "queued") {
    if (since && age > 30 * MINUTE) return d.store.failAndRefund(row, "queued", "submission_failed");
    return null;
  }
  if (m.status === "saving") {
    if (d.now() - (Date.parse(m.saving_at || "") || 0) < 20 * MINUTE) return null;
    if ((Number(m.save_attempts) || 0) >= SAVE_ATTEMPTS) return d.store.failAndRefund(row, "saving", "save_failed");
    return d.store.moveRun(row, "saving", { status: "processing", save_error: "save_stopped" });
  }
  if (m.status !== "processing" || !m.task_id) return null;
  if (d.now() - (Date.parse(m.checked_at || "") || 0) < 45 * 1000) return null;
  const touched = await d.store.moveRun(row, "processing", { checked_at: new Date(d.now()).toISOString() });
  if (!touched) return null;
  const state = await d.kie.state(m.task_id);
  if (state.failed) return d.store.failAndRefund(touched, "processing", `provider_failed: ${state.error}`);
  if (state.done) return (given.startSave || startSave)(row.id, { fetchImpl: d.fetchImpl });
  if (since && age > 3 * 60 * MINUTE) return d.store.failAndRefund(touched, "processing", "timed_out");
  return null;
}

// Working data the card and ChatGPT don't need.
export const WORK_FIELDS = ["view_urls", "provider_result_url", "save_error", "checked_at", "saving_at", "save_attempts", "submission_uncertain", "files"];
