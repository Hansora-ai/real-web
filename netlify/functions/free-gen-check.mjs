// Free generations: follow one free image/video until it is finished. The provider check, the safety check of the
// finished image and saving to history are kie-check's (same as every paid generation). This adds only the free
// balance: a failed or blocked result gives the item back (once), a finished one is settled.
import kieCheck from './kie-check.js';
import { authenticateRequest } from '../../lib/sales-agent/auth.mjs';
import { supabaseRequest, serviceUpdate, rows } from '../../lib/automation/db.mjs';
import { json, rpc } from '../../lib/free-gen/server.mjs';
import { RUN_ID } from './free-gen-create.mjs';

// A free job that is still not finished after this long is closed and the item given back.
const GIVE_UP_MINUTES = { image: 20, video: 30 };
const FAILED_MESSAGE = 'This free generation did not work. Nothing was used, please try again.';
const BLOCKED_MESSAGE = 'This result was blocked by our content rules. Nothing was used.';

const defaultDeps = () => ({
  authenticate: authenticateRequest,
  request: supabaseRequest,
  update: serviceUpdate,
  kieCheck: (event) => kieCheck.handler(event),
  now: () => Date.now()
});

async function findRow(request, userId, runId) {
  const path = `/rest/v1/user_generations?user_id=eq.${encodeURIComponent(userId)}&meta->>run_id=eq.${encodeURIComponent(runId)}&select=id,kind,result_url,meta,created_at&limit=1`;
  return rows(await request(path))[0] || null;
}

async function status(request, userId) {
  const s = await rpc('free_gen_status', { p_user: userId, p_country: null }, request).catch(() => null);
  return s ? { images: s.images, videos: s.videos, uses: s.uses || 0, images_per_ad: s.images_per_ad, ads_per_video: s.ads_per_video } : null;
}

// One look at one free job, used by the open page (below) and by free-gen-sweep.mjs, which does it for people who left
// the page. Safe to run twice at the same time: settle and refund happen once in the database.
export async function followFreeGeneration(userId, runId, deps = defaultDeps()) {
  let row = await findRow(deps.request, userId, runId);
  if (!row || row.meta?.free_gen !== true) return { statusCode: 404, body: { error: 'not_found' } };

  if (!row.result_url && String(row.meta?.status || '').toLowerCase() !== 'failed') {
    // Ask the provider first, also when the job is old: it may have finished long ago while nobody was looking.
    const res = await deps.kieCheck({ httpMethod: 'GET', queryStringParameters: { uid: userId, run_id: runId }, headers: {} });
    const body = JSON.parse(res.body || '{}');
    if (body.status === 'pending' || body.status === 'error') {
      const age = (deps.now() - Date.parse(row.created_at)) / 60000;
      if (!(age > (GIVE_UP_MINUTES[row.kind] || 20))) return { body: { status: 'pending' } };
      await deps.update('user_generations', `id=eq.${encodeURIComponent(row.id)}&result_url=is.null`, { meta: { ...row.meta, status: 'failed', failed: true, error: 'timed_out' } });
    }
    row = await findRow(deps.request, userId, runId);
  }

  if (row && row.result_url) {
    await rpc('free_gen_settle', { p_run: runId, p_user: userId }, deps.request);
    const urls = Array.isArray(row.meta?.result_urls) && row.meta.result_urls.length ? row.meta.result_urls : [row.result_url];
    return { body: { status: 'done', kind: row.kind, url: urls[0], urls, balance: await status(deps.request, userId) } };
  }
  if (row && String(row.meta?.status || '').toLowerCase() === 'failed') {
    await rpc('free_gen_refund', { p_run: runId, p_user: userId }, deps.request);
    const blocked = row.meta?.error_code === 'CONTENT_POLICY_BLOCKED';
    return { body: { status: blocked ? 'blocked' : 'failed', message: blocked ? BLOCKED_MESSAGE : FAILED_MESSAGE, balance: await status(deps.request, userId) } };
  }
  return { body: { status: 'pending' } };
}

export async function handler(event, overrides = {}) {
  if (event.httpMethod === 'OPTIONS') return json(204, {});
  if (event.httpMethod !== 'GET') return json(405, { error: 'method_not_allowed' });
  // Netlify passes its own context as the 2nd argument: only known test hooks are taken from it.
  const deps = defaultDeps();
  for (const key of ['authenticate', 'request', 'update', 'kieCheck', 'now']) if (overrides && overrides[key] !== undefined) deps[key] = overrides[key];
  try {
    const user = await deps.authenticate(event);
    if (!user) return json(401, { error: 'authentication_required' });
    const runId = String((event.queryStringParameters || {}).run_id || '');
    if (!RUN_ID.test(runId)) return json(400, { error: 'invalid_run_id' });
    const result = await followFreeGeneration(user.id, runId, deps);
    return json(result.statusCode || 200, result.body);
  } catch (error) {
    console.error('free gen check failed', { message: error?.message });
    return json(200, { status: 'pending' });
  }
}
