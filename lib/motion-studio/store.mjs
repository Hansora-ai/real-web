// Motion Studio runs live in user_generations (kind "text", meta.source "motion-studio"), like the
// video prompt builder. Credits are charged once when a run starts and refunded once if it fails.
const SUPABASE_URL = String(process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE || "";
const BUCKET = process.env.MOTION_STUDIO_BUCKET || process.env.KIE_HISTORY_BUCKET || "generation-history";
export const SOURCE = "motion-studio";

export const configured = () => Boolean(SUPABASE_URL && SERVICE_KEY);
const headers = (extra = {}) => ({ apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, ...extra });
const fail = (message, status = 502) => Object.assign(Error(message), { status });

async function rest(path, { method = "GET", body, prefer } = {}) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: headers({ ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...(prefer ? { Prefer: prefer } : {}) }),
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw fail(`database ${response.status}`);
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

export async function readCredits(uid) {
  const rows = await rest(`profiles?select=credits&user_id=eq.${encodeURIComponent(uid)}`);
  const credits = Number(rows?.[0]?.credits || 0);
  return Number.isFinite(credits) ? credits : 0;
}

// Change the balance only if it is still the one just read, so two requests cannot spend the same credits.
async function changeCredits(uid, delta) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const current = await readCredits(uid);
    if (delta < 0 && current < -delta) return { ok: false, credits: current };
    const next = Math.round((current + delta) * 100) / 100;
    const rows = await rest(`profiles?user_id=eq.${encodeURIComponent(uid)}&credits=eq.${current}`, { method: "PATCH", body: { credits: next }, prefer: "return=representation" });
    if (Array.isArray(rows) && rows.length) return { ok: true, credits: next };
  }
  throw fail("Your balance changed. Please try again.", 409);
}
export const debit = (uid, cost) => changeCredits(uid, -cost);
export const giveBack = (uid, amount) => changeCredits(uid, amount);

// A background run (ChatGPT) ends as a real MP4, so it is stored as a video: { kind: "video", provider: "Motion Studio" }.
// source: another tool that uses these run helpers (the Video Editor uses "video-editor").
export async function createRun(uid, runId, meta, prompt, { kind = "text", provider = "Claude Opus 5.5", source = SOURCE } = {}) {
  const rows = await rest("user_generations", {
    method: "POST", prefer: "return=representation",
    body: { user_id: uid, provider, kind, prompt: prompt || "Motion Studio", result_url: null, meta: { source, run_id: runId, ...meta } },
  });
  return rows?.[0] || null;
}

export async function findRun(uid, runId) {
  const rows = await rest(`user_generations?user_id=eq.${encodeURIComponent(uid)}&meta->>source=eq.${SOURCE}&meta->>run_id=eq.${encodeURIComponent(runId)}&select=id,user_id,created_at,meta&limit=1`);
  return rows?.[0] || null;
}
export async function getRun(id, source = SOURCE) {
  const rows = await rest(`user_generations?id=eq.${encodeURIComponent(id)}&meta->>source=eq.${source}&select=id,user_id,created_at,meta&limit=1`);
  return rows?.[0] || null;
}

// Moves a run from one status to the next only if it is still in the expected status (a claim).
export async function moveRun(row, fromStatus, patch) {
  const meta = { ...row.meta, ...patch };
  const rows = await rest(`user_generations?id=eq.${encodeURIComponent(row.id)}&meta->>status=eq.${encodeURIComponent(fromStatus)}`, { method: "PATCH", body: { meta }, prefer: "return=representation" });
  return rows?.[0] || null;
}

// Gives the credits back once. The status change to "failed" is the claim, so a retry cannot pay twice.
export async function failAndRefund(row, fromStatus, reason) {
  const claimed = await moveRun(row, fromStatus, { status: "failed", error: String(reason || "failed").slice(0, 300), failed_at: new Date().toISOString() });
  if (!claimed) return { refunded: false };
  const amount = Number(row.meta?.cost) || 0;
  if (amount <= 0) return { refunded: false };
  try {
    await changeCredits(row.user_id, amount);
    await moveRun(claimed, "failed", { refunded: true, refund_amount: amount, refunded_at: new Date().toISOString() });
    return { refunded: true, amount };
  } catch (error) {
    console.error("motion-studio refund failed", { id: row.id, message: error?.message });
    return { refunded: false };
  }
}

// Runs that were cancelled and refunded today, to stop free transcriptions through repeated cancels.
export async function cancelledToday(uid) {
  const since = new Date(Date.now() - 864e5).toISOString();
  const rows = await rest(`user_generations?user_id=eq.${encodeURIComponent(uid)}&meta->>source=eq.${SOURCE}&meta->>cancelled=eq.true&created_at=gte.${since}&select=id`);
  return Array.isArray(rows) ? rows.length : 0;
}

export const uploadFrame = (uid, runId, index, bytes) => uploadFile(uid, runId, `${String(index).padStart(2, "0")}.jpg`, bytes, "image/jpeg");

const objectPath = (uid, runId, name) => ["motion-studio", uid, runId, name].map(encodeURIComponent).join("/");
export const publicUrl = (uid, runId, name) => `${SUPABASE_URL}/storage/v1/object/public/${encodeURIComponent(BUCKET)}/${objectPath(uid, runId, name)}`;

export async function uploadFile(uid, runId, name, bytes, type) {
  const response = await fetch(`${SUPABASE_URL}/storage/v1/object/${encodeURIComponent(BUCKET)}/${objectPath(uid, runId, name)}`, {
    method: "POST", headers: headers({ "Content-Type": type, "x-upsert": "true" }), body: bytes, signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw fail("Could not save the video frames.");
  return publicUrl(uid, runId, name);
}

// A one-time link the browser uses to upload the original video itself (too big to pass through a function),
// so a result can be watched again later, also on another device.
export async function signUpload(uid, runId, name) {
  const response = await fetch(`${SUPABASE_URL}/storage/v1/object/upload/sign/${encodeURIComponent(BUCKET)}/${objectPath(uid, runId, name)}`, {
    method: "POST", headers: headers({ "Content-Type": "application/json", "x-upsert": "true" }), body: "{}", signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw fail(`sign upload ${response.status}`);
  const data = await response.json().catch(() => ({}));
  const url = String(data.url || data.signedURL || data.signedUrl || "");
  if (!url) throw fail("sign upload: no url");
  if (/^https?:/i.test(url)) return url;
  return `${SUPABASE_URL}/storage/v1${url.replace(/^\/storage\/v1/, "")}`;
}

// The user's latest runs for the history on the page (without the code, which is loaded when one is opened).
export async function listRuns(uid, limit = 12) {
  const select = [
    "created_at", "run_id:meta->>run_id", "status:meta->>status", "duration:meta->duration", "width:meta->width", "height:meta->height",
    "thumb:meta->frames->0->>url", "video_url:meta->>video_url", "refunded:meta->refunded", "planned_at:meta->>planned_at", "designing_at:meta->>designing_at",
    "prompt:meta->>user_prompt", "options:meta->options", "captions:meta->captions",
  ].join(",");
  const rows = await rest(`user_generations?user_id=eq.${encodeURIComponent(uid)}&meta->>source=eq.${SOURCE}&or=(meta->>cancelled.is.null,meta->>cancelled.neq.true)&select=${select}&order=created_at.desc&limit=${limit}`);
  return Array.isArray(rows) ? rows : [];
}

// The finished MP4 of a background run: the row gets its result link (the run's status moves to "done").
export async function finishRun(row, fromStatus, resultUrl, patch = {}) {
  const meta = { ...row.meta, ...patch, status: "done", result_url: resultUrl };
  const rows = await rest(`user_generations?id=eq.${encodeURIComponent(row.id)}&meta->>status=eq.${encodeURIComponent(fromStatus)}`, { method: "PATCH", body: { meta, result_url: resultUrl }, prefer: "return=representation" });
  return rows?.[0] || null;
}
