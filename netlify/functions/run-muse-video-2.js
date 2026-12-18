// netlify/functions/run-muse-video-2.js
// Launches Muse Video 2 on KIE (model "muse/video-2-0", https://docs.kie.ai/market/muse/video-2-0, checked 2026-12-18).
// A prompt (required) plus optional references: up to 20 images, 5 videos (30 s together) and 5 audio clips, which the
// prompt names as @Image1, @Video1, @Audio1. A video can be restyled or edited that way. 720p, 4-30 s, sound always on.
// Price: public/muse2-pricing.js (30% margin, per output second). KIE's own safety filter (nsfw_checker) stays on.
// The refund amount is written once by this run function as meta.refund_amount; kie-check refunds a failed task.
// Credits are charged only after KIE accepted the task; a refused or crashed start marks the row failed, uncharged.
const MusePricing = require('../../public/muse2-pricing.js');
const KIE_BASE = (process.env.KIE_BASE_URL || 'https://api.kie.ai').replace(/\/+$/, '');
const KIE_KEY = process.env.KIE_API_KEY || '';
const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const SITE_BASE = (process.env.SITE_BASE || 'https://hansora.co').replace(/\/+$/, '');
const CALLBACK_BASE = `${SITE_BASE}/.netlify/functions/kie-check`;
const MODEL = 'muse/video-2-0';
const RATIOS = ['auto', '16:9', '9:16', '1:1', '4:3', '3:4', '21:9'];
const LIMITS = { images: 20, videos: 5, audio: 5 };
const NOT_STARTED = 'This video could not start. Nothing was charged. Please try again.';
const isHttpUrl = (value) => /^https?:\/\//i.test(String(value || ''));
const list = (...values) => values.flatMap((value) => (Array.isArray(value) ? value : [])).map((url) => String(url || '').trim()).filter(Boolean);

function cors() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': '*',
  };
}

const json = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', ...cors() },
  body: JSON.stringify(body),
});

function getHeader(event, key) {
  return event.headers?.[key] || event.headers?.[key.toLowerCase()] || event.headers?.[key.toUpperCase()] || null;
}

function getUID(event, body) {
  const qs = new URLSearchParams(event.queryStringParameters || {});
  return String(getHeader(event, 'x-user-id') || body?.uid || body?.user_id || qs.get('uid') || '').trim();
}

async function verifyAuth(event, uid) {
  const auth = getHeader(event, 'authorization') || '';
  const token = (auth.match(/^Bearer\s+(.+)$/i) || [])[1] || '';
  if (!token) return { ok: false, error: 'missing_auth' };
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return { ok: false, error: 'bad_auth', status: res.status };
  const user = await res.json().catch(() => null);
  const id = user && (user.id || user.user?.id);
  if (!id || String(id) !== String(uid)) return { ok: false, error: 'uid_mismatch' };
  return { ok: true };
}

function extractTaskId(data) {
  if (!data || typeof data !== 'object') return '';
  const direct = [
    data?.data?.taskId,
    data?.taskId,
    data?.result?.taskId,
    data?.data?.task_id,
    data?.task_id,
    data?.id,
  ].map((v) => (v == null ? '' : String(v))).find((v) => v.length > 3);
  if (direct) return direct;
  const seen = new Set();
  const scan = (value) => {
    if (!value || typeof value !== 'object' || seen.has(value)) return '';
    seen.add(value);
    for (const [key, inner] of Object.entries(value)) {
      if (/^(task[_-]?id|request[_-]?id|id)$/i.test(key) && (typeof inner === 'string' || typeof inner === 'number')) {
        const out = String(inner);
        if (out.length > 3) return out;
      }
      const nested = scan(inner);
      if (nested) return nested;
    }
    return '';
  };
  return scan(data);
}

async function fetchGeneration(uid, runId) {
  const url = `${SUPABASE_URL}/rest/v1/user_generations?user_id=eq.${encodeURIComponent(uid)}&meta->>run_id=eq.${encodeURIComponent(runId)}&select=id,meta`;
  const res = await fetch(url, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` } });
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

async function insertGeneration(uid, runId, prompt, meta) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/user_generations`, {
    method: 'POST',
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: JSON.stringify({ user_id: uid, provider: 'Muse Video 2', kind: 'video', prompt, result_url: null, meta }),
  });
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) && rows[0] ? rows[0].id : null;
}

async function patchGeneration(rowId, meta) {
  if (!rowId) return;
  await fetch(`${SUPABASE_URL}/rest/v1/user_generations?id=eq.${encodeURIComponent(rowId)}`, {
    method: 'PATCH',
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify({ meta }),
  });
}

async function debitCredits(uid, cost) {
  const profileUrl = `${SUPABASE_URL}/rest/v1/profiles?user_id=eq.${encodeURIComponent(uid)}&select=credits`;
  const profileRes = await fetch(profileUrl, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` } });
  const rows = await profileRes.json().catch(() => []);
  const current = Number(Array.isArray(rows) && rows[0] ? rows[0].credits : 0);
  if (current < cost) return { ok: false, error: 'not_enough_credits', credits: current };
  const next = Number((current - cost).toFixed(2));
  const updateRes = await fetch(`${SUPABASE_URL}/rest/v1/profiles?user_id=eq.${encodeURIComponent(uid)}`, {
    method: 'PATCH',
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: JSON.stringify({ credits: next }),
  });
  if (!updateRes.ok) return { ok: false, error: 'profile_update_failed', status: updateRes.status };
  return { ok: true, credits: next };
}

async function getCredits(uid) {
  const profileUrl = `${SUPABASE_URL}/rest/v1/profiles?user_id=eq.${encodeURIComponent(uid)}&select=credits`;
  const profileRes = await fetch(profileUrl, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` } });
  const rows = await profileRes.json().catch(() => []);
  return Number(Array.isArray(rows) && rows[0] ? rows[0].credits : 0);
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: cors(), body: '' };
  if (event.httpMethod !== 'POST') return json(405, { ok: false, error: 'method_not_allowed' });

  let rowId = null, metaBase = null, submitted = false;
  try {
    if (!KIE_KEY || !SUPABASE_URL || !SERVICE_KEY) return json(500, { ok: false, error: 'missing_env' });
    const body = JSON.parse(event.body || '{}');
    const uid = getUID(event, body);
    if (!uid) return json(401, { ok: false, error: 'missing_uid' });
    const auth = await verifyAuth(event, uid);
    if (!auth.ok) return json(401, { ok: false, error: auth.error, details: auth });

    let prompt = String(body.prompt || '').trim();
    // A first frame (the ChatGPT app sends one when the user wants the photo animated) becomes @Image1.
    const firstFrame = String(body.first_frame_url || '').trim();
    const images = list(firstFrame ? [firstFrame] : [], body.reference_image_urls ?? body.image_urls);
    const videos = list(body.reference_video_urls ?? body.video_urls);
    const audio = list(body.reference_audio_urls ?? body.audio_urls);
    if (!prompt) return json(400, { ok: false, error: 'missing_prompt', details: 'Enter a prompt for Muse Video 2.' });
    if (firstFrame && !/@Image1\b/.test(prompt)) prompt = `Use @Image1 as the first frame. ${prompt}`;
    if (prompt.length > 32000) return json(400, { ok: false, error: 'prompt_too_long', details: 'Muse Video 2 prompts can be up to 32,000 characters.' });
    if (images.length > LIMITS.images || videos.length > LIMITS.videos || audio.length > LIMITS.audio) {
      return json(400, { ok: false, error: 'too_many_references', details: 'Muse Video 2 takes up to 20 images, 5 videos and 5 audio clips.' });
    }
    if (![...images, ...videos, ...audio].every(isHttpUrl)) return json(400, { ok: false, error: 'invalid_reference_url' });

    let quote;
    try { quote = MusePricing.quote({ duration: Number(body.duration ?? 10), resolution: String(body.resolution || '720p') }); }
    catch (error) { return json(400, { ok: false, error: 'invalid_settings', details: error.message }); }
    if (body.expected_credits != null && Number(body.expected_credits) !== quote.displayedCredits) {
      return json(409, { ok: false, error: 'price_changed', displayed_credits: quote.displayedCredits, need: quote.internalCredits });
    }
    const cost = quote.internalCredits;
    const ratio = RATIOS.includes(String(body.aspect_ratio || body.ratio)) ? String(body.aspect_ratio || body.ratio) : 'auto';

    const runId = String(body.run_id || `${uid}-${Date.now()}`);
    const existing = await fetchGeneration(uid, runId);
    const existingTask = existing?.meta?.task_id || existing?.meta?.taskId || '';
    if (existingTask) return json(200, { ok: true, submitted: true, taskId: existingTask, run_id: runId, already_submitted: true });

    const currentCredits = await getCredits(uid);
    if (currentCredits < cost) return json(402, { ok: false, error: 'not_enough_credits', credits: currentCredits, need: cost });

    metaBase = {
      source: 'kie',
      engine: 'muse-video-2',
      model_id: 'muse-video-2',
      model: MODEL,
      run_id: runId,
      status: 'pending',
      resolution: quote.resolution,
      duration: quote.duration,
      aspect_ratio: ratio,
      reference_image_urls: images,
      reference_video_urls: videos,
      reference_audio_urls: audio,
      refund_amount: cost,
    };
    rowId = existing?.id || await insertGeneration(uid, runId, prompt, metaBase);

    // Only documented fields (KIE refuses unknown ones). The duration is always sent so KIE bills what was quoted.
    const input = {
      prompt,
      ratio,
      resolution: '720p',
      duration: quote.duration,
      ...(images.length ? { reference_images: images } : {}),
      ...(videos.length ? { reference_videos: videos } : {}),
      ...(audio.length ? { reference_audios: audio } : {}),
      nsfw_checker: true,
    };
    const callback = `${CALLBACK_BASE}?uid=${encodeURIComponent(uid)}&run_id=${encodeURIComponent(runId)}`;
    const kieRes = await fetch(`${KIE_BASE}/api/v1/jobs/createTask`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${KIE_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL, input, callBackUrl: callback }),
    });
    const data = await kieRes.json().catch(() => ({}));
    // KIE can answer HTTP 200 with an error code in the body.
    const bodyCode = Number(data?.code);
    const taskId = kieRes.ok && (!Number.isFinite(bodyCode) || bodyCode === 200) ? extractTaskId(data) : '';
    if (!taskId) {
      await patchGeneration(rowId, { ...metaBase, status: 'failed', charged: false, error: NOT_STARTED, error_summary: String(data?.msg || data?.message || `kie_http_${kieRes.status}`).slice(0, 300), provider_response: JSON.stringify(data).slice(0, 1000), failed_at: new Date().toISOString() });
      return json(kieRes.ok ? 502 : (kieRes.status || 502), { ok: false, submitted: false, error: 'kie_create_failed', message: NOT_STARTED, details: data });
    }
    submitted = true;

    const debit = await debitCredits(uid, cost);
    if (!debit.ok) return json(402, { ok: false, error: debit.error, details: debit });

    const meta = {
      ...metaBase,
      status: 'processing',
      task_id: taskId,
      charged: true,
      charged_at: new Date().toISOString(),
      charged_cost: cost,
      debited: cost,
      refund_amount: cost,
    };
    await patchGeneration(rowId, meta);
    return json(201, { ok: true, submitted: true, taskId, id: taskId, run_id: runId, row_id: rowId, debited: cost, credits: debit.credits });
  } catch (error) {
    if (rowId && metaBase && !submitted) {
      await patchGeneration(rowId, { ...metaBase, status: 'failed', charged: false, error: NOT_STARTED, error_summary: String(error?.message || error).slice(0, 300), failed_at: new Date().toISOString() }).catch(() => null);
    }
    return json(500, { ok: false, error: 'server_error', details: String(error && error.message || error) });
  }
};
