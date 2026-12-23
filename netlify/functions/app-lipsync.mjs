// Lipsync Avatar in the phone app only (owner's decision, Dec 2026).
// The website does not sell it: hansora.co credits are sold through Creem, which does not allow face-animation tools.
// So this tool may only spend credits that were bought in the app (Apple / Google Play, through RevenueCat):
//   - no purchase in the app             -> refused, nothing spent ("app_purchase_required")
//   - purchases in the app only           -> the normal balance is spent, as for every other tool
//   - purchases in the app AND the website -> at most what was bought in the app, minus what the
//                                            app-only tools (Lipsync, Kid Cartoon) used ("app_credits_limit"); website credits are never used for it
// Nothing new is stored: it reads the payments table (app purchases have transaction_id "app:...") and the Lipsync
// rows in user_generations. The photo is checked with OpenAI moderation (fail closed), never with Creem, and no Creem
// spend is recorded. Not a run-* function on purpose (run-* functions are moderated by Creem, see CLAUDE.md).
// After these checks the request goes to the existing submitter in run-heygen-avatar.js (charge, HeyGen, refunds).
import heygenAvatar from './run-heygen-avatar.js';
import { moderateFreeGeneration } from '../../lib/free-gen/moderation.mjs';
import { appCreditDeps, appOnlyUsed, decide, num, splitPayments } from '../../lib/app-credits/app-only.mjs';

const reply = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) });
export { decide, splitPayments };
export const lipsyncUsed = appOnlyUsed;

function defaultDeps() {
  return { ...appCreditDeps(), moderate: moderateFreeGeneration, quoteCost: heygenAvatar.quoteCost, submit: heygenAvatar.submit };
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
