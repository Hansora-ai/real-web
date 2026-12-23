// Kid Cartoon in the phone app only (owner's decision, 23 Dec 2026), with the same rules as Lipsync Avatar: only
// credits bought in the app (see app-only.mjs), OpenAI moderation instead of Creem (fail closed: the text and every
// photo are checked before anything is spent), nothing sent to Creem and no Creem spend recorded.
// The website stays refused.
import launcher from '../kie/kid-cartoon-launcher.cjs';
import { moderateFreeGeneration } from '../free-gen/moderation.mjs';
import { appCreditDeps, decide, num } from './app-only.mjs';

const reply = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) });
const refuse = (statusCode, error, extra = {}) => reply(statusCode, { ok: false, submitted: false, error, ...extra });
const shown = (credits) => Math.round(num(credits) * 10 * 100) / 100; // the app shows credits x10

const MESSAGES = {
  app_purchase_required: () => 'Kid Cartoon uses credits bought in the app. Buy any credit pack or plan in the app to use it. Nothing was charged.',
  app_credits_limit: (d) => `Kid Cartoon can only use credits bought in the app. You have ${shown(d.available)}⚡ of them left. Buy more in the app to continue. Nothing was charged.`
};

export async function handleAppKidCartoon(event, overrides = {}) {
  if (event.httpMethod === 'OPTIONS') return reply(200, {});
  if (event.httpMethod !== 'POST') return refuse(405, 'method_not_allowed');
  const headers = event.headers || {};
  if (/^https:\/\/(www\.)?hansora\.co$/i.test(String(headers.origin || headers.Origin || ''))) {
    return refuse(410, 'tool_retired', { message: 'Kid Cartoon is no longer available.' });
  }
  const deps = { ...appCreditDeps(), moderate: moderateFreeGeneration, quoteCost: launcher.quoteCost, submit: launcher.submit, ...overrides };
  let body;
  try { body = JSON.parse(event.body || '{}') || {}; } catch { return refuse(400, 'invalid_json'); }
  const uid = String(body.uid || body.user_id || '').trim();
  const runId = String(body.run_id || '').trim();
  const token = (String(headers.authorization || headers.Authorization || '').match(/^Bearer\s+(.+)$/i) || [])[1] || '';
  if (!uid || !token) return refuse(401, 'missing_auth');
  if (!runId) return refuse(400, 'missing_run_id');
  // The same photos the launcher uses, so every photo that is sent was checked.
  const imageUrls = Array.isArray(body.image_urls) ? body.image_urls.filter(Boolean).map(String).slice(0, 4) : [];
  if (!imageUrls.length) return refuse(400, 'missing_child_photo');
  try {
    if ((await deps.verifyUser(token)) !== uid) return refuse(401, 'auth_mismatch');
    if (await deps.existingRun(uid, runId)) return refuse(409, 'run_exists', { run_id: runId });
    const [payments, generations] = await Promise.all([deps.payments(uid), deps.generations(uid)]);
    const decision = decide({ payments, generations, cost: num(deps.quoteCost(body)) });
    if (!decision.ok) return refuse(402, decision.error, { ...decision, run_id: runId, message: MESSAGES[decision.error](decision) });
    const prompt = [body.prompt, body.short_prompt].filter((v) => typeof v === 'string' && v.trim()).join('\n');
    const check = await deps.moderate({ prompt, imageUrls });
    if (!check.ok) return refuse(check.status || 422, check.status === 503 ? 'MODERATION_UNAVAILABLE' : 'CONTENT_POLICY_BLOCKED', { run_id: runId, message: check.message });
    return await deps.submit({ ...event, body: JSON.stringify({ ...body, uid, run_id: runId, image_urls: imageUrls }) });
  } catch (error) {
    console.error('app_kid_cartoon_failed', error?.message);
    return refuse(503, 'check_failed', { run_id: runId, message: 'Kid Cartoon could not start right now. Please try again.' });
  }
}
