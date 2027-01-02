// netlify/functions/run-kling-motion-control.js
// Secure KLING Motion Control submit:
// - Credits are checked/deducted ONLY here (service role)
// - Deduct AFTER "Submitted" (after KIE returns taskId), but pre-check prevents free jobs
// - Idempotent charging per (uid + run_id)
// - Requires Supabase session token (prevents calling outside Hansora / uid spoofing)

const KIE_URL = "https://api.kie.ai/api/v1/jobs/createTask";
const API_KEY = process.env.KIE_API_KEY;

const SUPABASE_URL  = process.env.SUPABASE_URL || "";
const SERVICE_KEY   = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

// REST endpoints (service role)
const UG_URL        = SUPABASE_URL ? `${SUPABASE_URL}/rest/v1/user_generations` : "";
const PROFILES_URL  = SUPABASE_URL ? `${SUPABASE_URL}/rest/v1/profiles` : "";

// Your site base for callback (same style as Veo 3)
const SITE_BASE = (process.env.SITE_BASE || "https://hansora.co").replace(/\/+$/,'');
const CALLBACK_BASE = `${SITE_BASE}/.netlify/functions/video-kie-callback`;


exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return ok({});
  if (event.httpMethod !== "POST") return err(405, "Use POST");

  let placeholderId = null, placeholderMeta = null, submittedTaskId = null;
  try {
    if (!SUPABASE_URL || !SERVICE_KEY) return ok({ submitted:false, error:"server_misconfigured" });

    const headers = lowerKeys(event.headers || {});
    const isJson = (headers["content-type"] || "").includes("application/json");
    const body = isJson ? safeJson(event.body) : {};

    const uid = (body.uid || body.user_id || "").toString().trim();
    if (!uid) return ok({ submitted:false, error:"missing_user_id" });

    // Require Supabase session token and verify it matches uid (blocks external calls / uid spoofing)
    const authHeader = (event.headers && (event.headers.authorization || event.headers.Authorization)) || "";
    const token = extractBearer(authHeader);
    if (!token) return ok({ submitted:false, error:"auth_required" });

    const authUser = await getUserFromToken(token).catch(()=>null);
    if (!authUser || !authUser.id) return ok({ submitted:false, error:"invalid_auth" });
    if (String(authUser.id) !== String(uid)) return ok({ submitted:false, error:"uid_mismatch" });

    const promptRaw = (body.prompt || "").toString();
    const prompt = promptRaw.trim();
    const videoUrl = normalizeUrl(body.videoUrl || body.video_url || "");
    const imageUrl = normalizeUrl(body.imageUrl || body.referenceImageUrl || body.fileUrl || "");

    if (!videoUrl) return ok({ submitted:false, error:"missing_videoUrl" });
    if (!imageUrl) return ok({ submitted:false, error:"missing_reference_image" });

    const aspectRatio = normalizeAspect(body.aspectRatio || "16:9");

    const mode = normalizeMode(body.mode || body.resolution || "720p");
    const motionModel = normalizeMotionModel(body.motionModel || body.motion_model || "kling26");
    const claimedSeconds = billedSecondsFromDuration(body.duration_seconds || body.duration || body.seconds);
    if (!claimedSeconds) return ok({ submitted:false, error:"missing_or_invalid_duration" });

    const clientRunId = (body.run_id || "").toString().trim();
    const run_id = clientRunId || `${uid}-${Date.now()}`;

    // Idempotency: if this run_id already has a task_id, return it (and ensure charged once)
    const existing = await findUG(uid, run_id);
    if (existing && existing.meta && existing.meta.task_id) {
      // Ensure charged (exactly once)
      const alreadyCharged = isCharged(existing.meta);
      if (!alreadyCharged) {
        // The price was set from the measured video when this run was submitted.
        const due = Number(existing.meta.charge_cost);
        if (!(due > 0)) return ok({ submitted:false, error:"debit_failed" });
        const debit = await debitCreditsOnce(uid, due, existing.id, existing.meta);
        if (!debit.ok) return ok({ submitted:false, error: debit.error || "debit_failed" });
      }
      return ok({ ok:true, submitted:true, run_id, task_id: existing.meta.task_id, reused:true });
    }

    // The price follows the length measured here, never the length the request names: a request that said "1 second"
    // for a 13 second video paid for 1. Only files in Hansora's own storage can be measured.
    let measured;
    try { measured = await measureSource(videoUrl, uid); }
    catch (e) { return ok({ submitted:false, error: measureMessage(e) }); }
    const billedSeconds = measured.billedSeconds;
    const providerVideo = measured.url;
    const COST = computeCost(motionModel, mode, billedSeconds);
    // Longer than the user was told (beyond rounding): nothing starts and nothing is charged until they see the real price.
    if (billedSeconds > claimedSeconds + 1) {
      const credits = Number((COST * 10).toFixed(2));
      return { ...ok({ submitted:false, error:`This video is ${billedSeconds} seconds long, so the price is ${credits} credits. Nothing was charged. Please choose the video again and retry.`,
        displayed_credits: credits, input_seconds: billedSeconds, need: COST }), statusCode: 409 };
    }

    // Pre-check credits (authoritative) to prevent free provider submissions
    const curCredits = await getCredits(uid);
    if (curCredits < COST) return ok({ submitted:false, error:"insufficient_credits", need:COST, have:curCredits });

       // Results are delivered via the same video-kie-callback → Supabase flow used elsewhere
    const callBackUrl = `${CALLBACK_BASE}?uid=${encodeURIComponent(uid)}&run_id=${encodeURIComponent(run_id)}`;

    // Seed / update placeholder row in user_generations (charged is false until after submit+debit)
    let ugId = existing ? existing.id : null;
    const baseMeta = {
      run_id,
      status: "processing",
      aspect_ratio: aspectRatio,
      mode: mode,
      motion_model: motionModel,
      duration: billedSeconds,
      video_url: videoUrl,
      charged: false,
      charge_cost: COST,
      refund_amount: COST
    };
    ugId = await upsertPlaceholder(uid, prompt || "Kling Motion Control", baseMeta, ugId);
    placeholderId = ugId; placeholderMeta = baseMeta;

    // Build KIE payload (KIE Jobs API)
    const kiePayload = {
      model: motionModel === "kling30" ? "kling-3.0/motion-control" : "kling-2.6/motion-control",
      callBackUrl,
      callbackUrl: callBackUrl,
      webhookUrl: callBackUrl,
      webhook_url: callBackUrl,
      notify_url: callBackUrl,
      input: {
        prompt: prompt || "Kling Motion Control",
        aspect_ratio: aspectRatio,
        mode,
        character_orientation: "image",
        video_urls: [providerVideo],
        input_urls: [imageUrl]
      },
      meta: {
        uid,
        user_id: uid,
        run_id,
        cost: COST
      },
      metadata: {
        uid,
        user_id: uid,
        run_id,
        cost: COST
      }
    };

const resp = await fetch(KIE_URL, {
      method: "POST",
      headers: { "Authorization": `Bearer ${API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(kiePayload)
    });
    const data = await resp.json().catch(()=>({}));

    const taskId = extractTaskId(data);
    submittedTaskId = taskId || null;

    // KIE did not start it: close the row (nothing was charged) so it never hangs on "processing", and keep KIE's reason.
    if (!resp.ok || !taskId) {
      const error = !resp.ok ? `kie_${resp.status}` : "missing_taskId";
      await markNotStarted(ugId, baseMeta, error, data);
      return ok({ submitted:false, error, data });
    }

    // Persist taskId
    try {
      if (ugId) {
        await patchUG(ugId, { meta: { ...baseMeta, task_id: taskId } });
      } else {
        // last resort: patch by query
        const found = await findUG(uid, run_id);
        if (found && found.id) await patchUG(found.id, { meta: { ...baseMeta, task_id: taskId } });
      }
    } catch {}

    // Deduct credits AFTER Submitted (after we have taskId), but idempotent
    const foundForDebit = ugId ? { id: ugId, meta: { ...baseMeta, task_id: taskId } } : await findUG(uid, run_id);
    const debit = await debitCreditsOnce(uid, COST, foundForDebit?.id || null, foundForDebit?.meta || baseMeta);
    if (!debit.ok) {
      // We cannot safely grant a free job. Mark row for support/diagnostics.
      try {
        const idToPatch = foundForDebit?.id || ugId;
        if (idToPatch) await patchUG(idToPatch, { meta: { ...(foundForDebit?.meta || baseMeta), task_id: taskId, status: "payment_failed" } });
      } catch {}
      return ok({ submitted:false, error: debit.error || "payment_failed_after_submit", taskId, run_id });
    }

    return ok({ ok:true, submitted:true, run_id, task_id: taskId, debited: COST });
  } catch (e) {
    if (placeholderId && !submittedTaskId) await markNotStarted(placeholderId, placeholderMeta, String(e && e.message || e), null);
    return ok({ submitted:false, error:String(e) });
  }
};

const MAX_SECONDS = 30;
// Measures the uploaded video (and converts an unusual frame rate, as before).
async function measureSource(url, uid){
  const media = require('../../lib/henshin/server-media.cjs');
  const { seconds, url: normalized } = await media.inspectVideo(url, { maxMB: 200, min: 0.1, max: MAX_SECONDS + 0.5, normalizeFor: uid });
  if (!(seconds > 0)) throw new Error("Could not read stored media.");
  // A few extra milliseconds from the video container are not another second.
  return { billedSeconds: Math.min(MAX_SECONDS, Math.max(1, Math.ceil(seconds - 0.05))), url: normalized || url };
}
function measureMessage(e){
  const message = String(e && e.message || e);
  if (/invalid stored media/i.test(message)) return "Please upload the video to Hansora. Links from other sites are not supported.";
  if (/outside the supported range/i.test(message)) return "Hansora could not use this video. Nothing was charged. Please upload an MP4 or MOV longer than 3 seconds and no more than 30 seconds.";
  if (/exceeds|30 FPS|does not match its content/i.test(message)) return message;
  return "The video could not be read. Nothing was charged. Please upload an MP4 or MOV and try again.";
}

// The video never started (KIE refused it or the request failed before a task existed): nothing was charged.
async function markNotStarted(id, meta, error, details){
  if (!id) return;
  try {
    await patchUG(id, { meta: { ...(meta || {}), status: "failed", failed: true, charged: false,
      error: "This video could not start. Nothing was charged. Please try again.",
      error_summary: String(error || "not_started").slice(0, 200),
      provider_response: details ? JSON.stringify(details).slice(0, 1000) : null,
      failed_at: new Date().toISOString() } });
  } catch {}
}

// ---------- helpers ----------
function ok(obj){ return { statusCode: 200, headers: cors(), body: JSON.stringify(obj) }; }
function err(code, message){ return { statusCode: code, headers: cors(), body: JSON.stringify({ submitted:false, error: message }) }; }
function cors(){ return { "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Methods":"POST,OPTIONS", "Access-Control-Allow-Headers":"Content-Type, Authorization, X-USER-ID" }; }
function safeJson(s){ try{ return JSON.parse(s||"{}"); } catch { return {}; } }
function lowerKeys(h){ const o={}; for (const k in h) o[k.toLowerCase()] = h[k]; return o; }
function normalizeAspect(a){
  a=String(a||"").trim();
  const ok = /^(16:9|9:16|4:3|3:4|1:1|21:9)$/;
  return ok.test(a) ? a : "16:9";
}

function normalizeMode(m){
  m = String(m||"").trim().toLowerCase();
  if (m === "1080p" || m === "1080") return "1080p";
  return "720p";
}
function billedSecondsFromDuration(d){
  const n = Number(d);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(30, Math.max(1, Math.ceil(n)));
}
function normalizeMotionModel(m){
  m = String(m||"").trim().toLowerCase();
  return m === "kling30" || m === "3.0" || m === "kling-3.0" ? "kling30" : "kling26";
}
function computeCost(motionModel, mode, billedSeconds){
  const m = normalizeMode(mode);
  const model = normalizeMotionModel(motionModel);
  const rate = model === "kling30"
    ? (m === "1080p" ? 1.8 : 1.3)
    : (m === "1080p" ? 1.2 : 0.7);
  return Number((Number(billedSeconds) * rate).toFixed(1));
}

function normalizeUrl(u){ try{ const url=new URL(String(u||"")); return url.href; } catch { return ""; } }
function sb(){ return { "apikey": SERVICE_KEY, "Authorization": `Bearer ${SERVICE_KEY}` }; }

function extractBearer(h){
  const s = String(h||"").trim();
  const m = s.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : "";
}

async function getUserFromToken(token){
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    method: "GET",
    headers: { "apikey": SERVICE_KEY, "Authorization": `Bearer ${token}` }
  });
  if (!r.ok) return null;
  return await r.json().catch(()=>null);
}

async function getCredits(uid){
  const q = `?user_id=eq.${encodeURIComponent(uid)}&select=credits`;
  const r = await fetch(PROFILES_URL + q, { headers: sb() });
  const arr = await r.json().catch(()=>[]);
  const credits = Array.isArray(arr) && arr.length ? Number(arr[0].credits || 0) : 0;
  return Number.isFinite(credits) ? credits : 0;
}

async function findUG(uid, run_id){
  if (!UG_URL) return null;
  const q = `?user_id=eq.${encodeURIComponent(uid)}&meta->>run_id=eq.${encodeURIComponent(run_id)}&select=id,meta`;
  const r = await fetch(UG_URL + q, { headers: sb() });
  const arr = await r.json().catch(()=>[]);
  if (Array.isArray(arr) && arr.length) return arr[0];
  return null;
}

function isCharged(meta){
  if (!meta || typeof meta !== "object") return false;
  return meta.charged === true || String(meta.charged) === "true";
}

async function patchUG(id, body){
  await fetch(`${UG_URL}?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { ...sb(), "Content-Type": "application/json", "Prefer": "return=minimal" },
    body: JSON.stringify(body)
  });
}

async function upsertPlaceholder(uid, prompt, meta, existingId){
  if (!UG_URL) return null;
  try {
    const payload = {
      user_id: uid,
      provider: "kling-motion-control",
      kind: "video",
      prompt,
      result_url: null,
      meta
    };

    if (existingId) {
      await patchUG(existingId, { result_url: null, meta });
      return existingId;
    }

    // Check again for existing to avoid duplicates
    const ex = await findUG(uid, meta.run_id);
    if (ex && ex.id) {
      await patchUG(ex.id, { result_url: null, meta });
      return ex.id;
    }

    const r = await fetch(UG_URL, {
      method: "POST",
      headers: { ...sb(), "Content-Type": "application/json", "Prefer": "return=representation" },
      body: JSON.stringify(payload)
    });
    const arr = await r.json().catch(()=>[]);
    if (Array.isArray(arr) && arr.length && arr[0].id) return arr[0].id;

    // If return=representation is disabled, fallback lookup
    const found = await findUG(uid, meta.run_id);
    return found ? found.id : null;
  } catch {
    return null;
  }
}

async function debitCreditsOnce(uid, cost, ugId, ugMeta){
  try {
    // If already charged, do nothing
    const existing = ugId ? { id: ugId, meta: ugMeta } : await findUG(uid, ugMeta?.run_id || "");
    if (existing && isCharged(existing.meta)) return { ok:true, already:true };

    // Read current credits
    const q = `?user_id=eq.${encodeURIComponent(uid)}&select=credits`;
    const r = await fetch(PROFILES_URL + q, { headers: sb() });
    const arr = await r.json().catch(()=>[]);
    const cur = Array.isArray(arr) && arr.length ? Number(arr[0].credits || 0) : 0;
    if (!Number.isFinite(cur) || cur < cost) return { ok:false, error:"insufficient_credits" };

    // Atomic-ish debit: update only if credits still equal 'cur'
    const patchUrl = `${PROFILES_URL}?user_id=eq.${encodeURIComponent(uid)}&credits=eq.${encodeURIComponent(String(cur))}`;
    const pr = await fetch(patchUrl, {
      method: "PATCH",
      headers: { ...sb(), "Content-Type": "application/json", "Prefer": "return=representation" },
      body: JSON.stringify({ credits: Number((cur - cost).toFixed(1)) })
    });
    const updated = await pr.json().catch(()=>[]);
    if (!Array.isArray(updated) || updated.length === 0) return { ok:false, error:"debit_race" };

    // Mark charged in user_generations meta
    const idToPatch = existing?.id || ugId;
    if (idToPatch) {
      const now = new Date().toISOString();
      const nextMeta = { ...(existing?.meta || ugMeta || {}), charged: true, charge_cost: cost, charged_cost: cost, debited: cost, refund_amount: cost, charged_at: now };
      await patchUG(idToPatch, { meta: nextMeta });
    }

    return { ok:true };
  } catch (e) {
    return { ok:false, error:String(e) };
  }
}

function extractTaskId(data){
  if (!data || typeof data !== "object") return "";
  if (data?.data?.taskId)    return String(data.data.taskId);
  if (data?.taskId)          return String(data.taskId);
  if (data?.result?.taskId)  return String(data.result.taskId);
  if (data?.data?.task_id)   return String(data.data.task_id);
  if (data?.task_id)         return String(data.task_id);
  if (data?.result?.task_id) return String(data.result.task_id);
  if (data?.data?.requestId)    return String(data.data.requestId);
  if (data?.requestId)          return String(data.requestId);
  if (data?.result?.requestId)  return String(data.result.requestId);
  if (data?.data?.request_id)   return String(data.data.request_id);
  if (data?.request_id)         return String(data.request_id);
  if (data?.result?.request_id) return String(data.result.request_id);
  if (data?.id && String(data.id).length > 8) return String(data.id);

  const seen = new Set();
  function scan(x){
    if (!x || typeof x !== "object" || seen.has(x)) return "";
    seen.add(x);
    for (const [k,v] of Object.entries(x)){
      if (/^(task[_-]?id|request[_-]?id)$/i.test(k) && (typeof v === "string" || typeof v === "number")) {
        const s = String(v); if (s.length > 3) return s;
      }
      const inner = scan(v);
      if (inner) return inner;
    }
    return "";
  }
  return scan(data) || "";
}
