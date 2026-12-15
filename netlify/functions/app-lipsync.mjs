// Lipsync Avatar in the phone app only (owner's decision, Dec 2026).
// The website does not sell it: hansora.co credits are sold through Creem, which does not allow face-animation tools.
// So this tool may only spend credits that were bought in the app (Apple / Google Play, through RevenueCat):
//   - no purchase in the app             -> refused, nothing spent ("app_purchase_required")
//   - purchases in the app only           -> the normal balance is spent, as for every other tool
//   - purchases in the app AND the website -> at most what was bought in the app, minus what Lipsync already used
//                                            ("app_credits_limit"); website credits are never used for it
// Nothing new is stored: it reads the payments table (app purchases have transaction_id "app:...") and the Lipsync
// rows in user_generations. The photo is checked with OpenAI moderation (fail closed), never with Creem, and no Creem
// spend is recorded. Not a run-* function on purpose (run-* functions are moderated by Creem, see CLAUDE.md).
// After these checks the request goes to the existing submitter in run-heygen-avatar.js (charge, HeyGen, refunds).
import { createRequire } from 'node:module';
import { moderateFreeGeneration } from '../../lib/free-gen/moderation.mjs';

const require = createRequire(import.meta.url);
const LIPSYNC_PROVIDERS = ['heygen-avatar-iv', 'heygen-avatar-iii'];

const reply = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) });
const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const truthy = (value) => value === true || String(value || '').toLowerCase() === 'true';
const round = (value) => Math.round(value * 100) / 100;

// Credits bought in the app and on the website. Only paid (succeeded) rows count.
export function splitPayments(payments) {
  let appCredits = 0; let appCount = 0; let websiteCount = 0;
  for (const row of payments || []) {
    if (String(row?.transaction_id || '').startsWith('app:')) { appCount += 1; appCredits += num(row.credits); } else websiteCount += 1;
  }
  return { appCredits: round(appCredits), appCount, websiteCount };
}

// Credits Lipsync already took or is about to take: charged and not refunded, plus runs still waiting to be charged.
export function lipsyncUsed(generations) {
  let used = 0;
  for (const row of generations || []) {
    const meta = row?.meta || {};
    if (truthy(meta.refunded) || meta.status === 'failed') continue;
    if (truthy(meta.charged)) used += num(meta.charged_cost ?? meta.cost);
    else if (meta.status === 'processing') used += num(meta.cost);
  }
  return round(used);
}

// { ok: true } or { ok: false, error, ... } for a new run that would cost `cost` credits.
export function decide({ payments, generations, cost }) {
  const { appCredits, appCount, websiteCount } = splitPayments(payments);
  if (!appCount) return { ok: false, error: 'app_purchase_required' };
  if (!websiteCount) return { ok: true };
  const available = round(Math.max(0, appCredits - lipsyncUsed(generations)));
  if (cost > available) return { ok: false, error: 'app_credits_limit', available, needed: cost };
  return { ok: true };
}

function defaultDeps() {
  const supabaseUrl = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  const get = async (path) => {
    if (!supabaseUrl || !key) throw new Error('missing_supabase_server_env');
    const res = await fetch(`${supabaseUrl}/rest/v1/${path}`, { headers });
    if (!res.ok) throw new Error(`supabase_${res.status}`);
    return res.json();
  };
  const avatar = require('./run-heygen-avatar.js');
  return {
    async verifyUser(token) {
      if (!supabaseUrl || !key) return '';
      const res = await fetch(`${supabaseUrl}/auth/v1/user`, { headers: { apikey: key, Authorization: `Bearer ${token}` } });
      if (!res.ok) return '';
      const data = await res.json().catch(() => null);
      return data?.id ? String(data.id) : '';
    },
    payments: (uid) => get(`payments?uid=eq.${encodeURIComponent(uid)}&status=eq.succeeded&select=transaction_id,credits&limit=5000`),
    generations: (uid) => get(`user_generations?user_id=eq.${encodeURIComponent(uid)}&provider=in.(${LIPSYNC_PROVIDERS.join(',')})&select=meta&limit=5000`),
    existingRun: async (uid, runId) => {
      const found = await get(`user_generations?user_id=eq.${encodeURIComponent(uid)}&meta->>run_id=eq.${encodeURIComponent(runId)}&select=id&limit=1`);
      return Array.isArray(found) && found.length > 0;
    },
    moderate: moderateFreeGeneration,
    quoteCost: avatar.quoteCost,
    submit: avatar.submit
  };
}

export async function handleAppLipsync(event, overrides = {}) {
  if (event.httpMethod === 'OPTIONS') return reply(200, {});
  if (event.httpMethod !== 'POST') return reply(405, { submitted: false, error: 'Use POST' });
  const deps = { ...defaultDeps(), ...overrides };
  let body;
  try { body = JSON.parse(event.body || '{}'); } catch { return reply(400, { submitted: false, error: 'invalid_json' }); }
  const uid = String(body.uid || body.user_id || '').trim();
  const runId = String(body.run_id || body.runId || '').trim();
  const authz = String(event.headers?.authorization || event.headers?.Authorization || '');
  const token = authz.toLowerCase().startsWith('bearer ') ? authz.slice(7).trim() : '';
  if (!uid || !token) return reply(200, { submitted: false, error: 'missing_auth' });
  if (!runId) return reply(200, { submitted: false, error: 'missing_run_id' });
  try {
    if ((await deps.verifyUser(token)) !== uid) return reply(200, { submitted: false, error: 'auth_mismatch' });
    // New runs only. The submitter would reuse a saved row's inputs, which were not checked here; runs it already
    // accepted are resumed by heygen-check.js, never through this function.
    if (await deps.existingRun(uid, runId)) return reply(200, { submitted: false, error: 'run_exists', run_id: runId });
    const imageUrl = String(body.imageUrl || body.image_url || '').trim();
    const cost = num(deps.quoteCost(body));
    if (!imageUrl) return reply(200, { submitted: false, error: 'missing_image_url', run_id: runId });
    const [payments, generations] = await Promise.all([deps.payments(uid), deps.generations(uid)]);
    const decision = decide({ payments, generations, cost });
    if (!decision.ok) return reply(200, { submitted: false, run_id: runId, ...decision });
    const check = await deps.moderate({ prompt: '', imageUrls: [imageUrl] });
    if (!check.ok) return reply(check.status || 422, { submitted: false, run_id: runId, code: check.status === 503 ? 'MODERATION_UNAVAILABLE' : 'CONTENT_POLICY_BLOCKED', error: check.message });
    return await deps.submit({ ...event, httpMethod: 'POST' });
  } catch (error) {
    console.error('app_lipsync_failed', error?.message);
    return reply(200, { submitted: false, error: 'check_failed', run_id: runId });
  }
}

export const handler = (event) => handleAppLipsync(event);
