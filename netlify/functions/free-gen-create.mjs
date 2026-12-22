// Free generations (rewarded ads in the phone app): start ONE free image or video from the person's free balance.
// Order: sign-in -> input checks -> OpenAI content check (fail closed, lib/free-gen/moderation.mjs) -> take one item
// from the free balance (free_gen_spend, once per run_id) -> history row -> provider. Any failure before the provider
// accepted the job gives the item back. Website credits are never charged here (meta.charged is never set), so
// kie-check can never refund credits for these rows, and no Creem spend is ever recorded.
// Not a run-* function on purpose (see CLAUDE.md: free generations use OpenAI moderation, not Creem).
import { createRequire } from 'node:module';
import { authenticateRequest } from '../../lib/sales-agent/auth.mjs';
import { serviceInsert, serviceUpdate, supabaseRequest, rows } from '../../lib/automation/db.mjs';
import { json, rpc, countryOf } from '../../lib/free-gen/server.mjs';
import { moderateFreeGeneration } from '../../lib/free-gen/moderation.mjs';

const require = createRequire(import.meta.url);
export const RUN_ID = /^[A-Za-z0-9_-]{8,64}$/;
export const RATIOS = new Set(['9:16', '1:1', '16:9', '3:4', '4:3']);
export const MAX_PHOTOS = { image: 4, video: 1 };
const PROVIDER = { image: 'Free image', video: 'Free video' };
const API = { image: 'reapi-image', video: 'aireiter' };
const MODEL = { image: 'muse-image', video: 'muse_video_ext' };

// Photos must be files the person uploaded to our own storage (sign-upload), nothing else.
export function ownStorageUrl(url, supabaseUrl = process.env.SUPABASE_URL) {
  const base = String(supabaseUrl || '').replace(/\/+$/, '');
  if (!/^https:\/\//.test(base) || typeof url !== 'string' || url.length > 1000) return false;
  return url.startsWith(`${base}/storage/v1/object/public/`) && !/[\s"'<>\\]|\.\./.test(url);
}

export function readInput(body, supabaseUrl) {
  const kind = String(body.kind || '');
  if (kind !== 'image' && kind !== 'video') return { error: 'invalid_kind' };
  const prompt = String(body.prompt || '').trim();
  if (!prompt) return { error: 'prompt_required' };
  if (prompt.length > 2000) return { error: 'prompt_too_long' };
  const runId = String(body.run_id || '');
  if (!RUN_ID.test(runId)) return { error: 'invalid_run_id' };
  const imageUrls = Array.isArray(body.image_urls) ? body.image_urls : [];
  if (imageUrls.length > MAX_PHOTOS[kind]) return { error: 'too_many_photos' };
  if (!imageUrls.every((url) => ownStorageUrl(url, supabaseUrl))) return { error: 'invalid_photo' };
  const aspectRatio = RATIOS.has(body.aspect_ratio) ? body.aspect_ratio : null;
  return { kind, prompt, runId, imageUrls, aspectRatio };
}

const defaultDeps = () => ({
  authenticate: authenticateRequest,
  request: supabaseRequest,
  moderate: moderateFreeGeneration,
  insert: serviceInsert,
  update: serviceUpdate,
  submitImage: (payload) => require('../../lib/reapi/client.cjs').submitImage(payload),
  submitVideo: (input) => require('../../lib/free-gen/aireiter.cjs').submit(input)
});

async function findRow(request, userId, runId) {
  const path = `/rest/v1/user_generations?user_id=eq.${encodeURIComponent(userId)}&meta->>run_id=eq.${encodeURIComponent(runId)}&select=id,meta&limit=1`;
  return rows(await request(path))[0] || null;
}

export async function handler(event, overrides = {}) {
  if (event.httpMethod === 'OPTIONS') return json(204, {});
  if (event.httpMethod !== 'POST') return json(405, { error: 'method_not_allowed' });
  // Netlify passes its own context as the 2nd argument: only known test hooks are taken from it.
  const deps = defaultDeps();
  for (const key of ['authenticate', 'request', 'moderate', 'insert', 'update', 'submitImage', 'submitVideo', 'supabaseUrl']) if (overrides && overrides[key] !== undefined) deps[key] = overrides[key];
  let spent = null;
  try {
    const user = await deps.authenticate(event);
    if (!user) return json(401, { error: 'authentication_required' });
    let body; try { body = JSON.parse(event.body || '{}'); } catch (_) { return json(400, { error: 'invalid_json' }); }
    const input = readInput(body, deps.supabaseUrl);
    if (input.error) return json(400, { error: input.error });
    const { kind, prompt, runId, imageUrls, aspectRatio } = input;

    // A repeated tap with the same run_id returns the first one; nothing is spent twice.
    const existing = await findRow(deps.request, user.id, runId);
    if (existing) {
      if (existing.meta?.free_gen !== true) return json(409, { error: 'run_conflict' });
      return json(200, { ok: existing.meta?.status !== 'failed', run_id: runId, row_id: existing.id, already_submitted: true, cost: 0 });
    }

    // Content check BEFORE anything is spent. No answer from OpenAI = nothing runs.
    const check = await deps.moderate({ prompt, imageUrls });
    if (!check.ok) return json(check.status, { error: check.status === 422 ? 'blocked' : 'check_unavailable', message: check.message });

    const spend = await rpc('free_gen_spend', { p_user: user.id, p_kind: kind, p_run: runId, p_country: countryOf(event) }, deps.request);
    if (!spend || !spend.ok) return json(409, { error: (spend && spend.reason) || 'not_available' });
    if (spend.already) return json(409, { error: 'run_conflict' });
    spent = { runId, userId: user.id };

    const meta = { source: 'free-gen', free_gen: true, provider_api: API[kind], model: MODEL[kind], run_id: runId, status: 'pending', refund_amount: 0, ...(aspectRatio ? { aspect_ratio: aspectRatio } : {}), ...(imageUrls.length ? { input_urls: imageUrls } : {}) };
    const row = await deps.insert('user_generations', { user_id: user.id, provider: PROVIDER[kind], kind, prompt, result_url: null, meta });
    if (!row || !row.id) throw new Error('row_not_created');

    let taskId;
    try {
      if (kind === 'image') {
        const payload = { model: 'muse-image', prompt, n: 1 };
        if (aspectRatio) payload.aspect_ratio = aspectRatio;
        if (imageUrls.length) payload.image_urls = imageUrls;
        taskId = (await deps.submitImage(payload)).id;
      } else {
        taskId = (await deps.submitVideo({ runId, prompt, imageUrls, aspectRatio })).id;
      }
    } catch (error) {
      // The provider did not take the job (or we cannot be sure it did): give the item back and close the row.
      await deps.update('user_generations', `id=eq.${encodeURIComponent(row.id)}`, { meta: { ...meta, status: 'failed', failed: true, error: String(error?.message || 'create_failed').slice(0, 300) } }).catch(() => {});
      await rpc('free_gen_refund', { p_run: runId, p_user: user.id }, deps.request);
      spent = null;
      return json(502, { error: 'provider_failed', message: 'This free generation could not start. Nothing was used, please try again.' });
    }
    await deps.update('user_generations', `id=eq.${encodeURIComponent(row.id)}`, { meta: { ...meta, status: 'processing', task_id: taskId } });
    spent = null;
    return json(201, { ok: true, run_id: runId, row_id: row.id, task_id: taskId, cost: 0 });
  } catch (error) {
    console.error('free gen create failed', { message: error?.message });
    if (spent) await rpc('free_gen_refund', { p_run: spent.runId, p_user: spent.userId }, deps.request).catch(() => {});
    return json(500, { error: 'free_gen_create_failed' });
  }
}
