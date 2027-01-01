// The signed-in user, for generators that used to take the user ID from the request.
//
// Applied in scripts/build-netlify-functions.mjs in front of everything else, so a request without a valid Hansora
// login never reaches the moderation check, the provider or the credits. The verified ID replaces whatever ID the
// request named. The Unlimited queue has no user login: it proves itself with HANSORA_QUEUE_SECRET.
import { timingSafeEqual } from 'node:crypto';

// Generators without a login check of their own. Everything else named run-* checks the login itself;
// test/netlify/require-login.test.mjs fails for a new one that does neither.
export const LOGIN_REQUIRED = new Set([
  'kie-create', // an old address no page uses any more
  'run-gpt-image-1-5', 'run-gpt-image-2', 'run-gpt-image-2-5', 'run-gpt-image-2-6', 'run-grok-image', 'run-higgsfield', 'run-imagen',
  'run-kling-26', 'run-midjourney', 'run-nano-banana', 'run-nano-banana-2', 'run-nano-banana-2-lite', 'run-nano-banana-pro',
  'run-product-card', 'run-qwen-2', 'run-runway', 'run-seedream-4-5', 'run-seedream-5-lite', 'run-seedream-5-pro', 'run-veo31',
  'run-video-prompt-builder', 'run-wan-2-7-image', 'run-z-image'
]);

const ATTEMPT_TIMEOUTS_MS = [4000, 3000];

const header = (event, name) => {
  const key = Object.keys(event.headers || {}).find(item => item.toLowerCase() === name);
  return key ? String(event.headers[key] || '') : '';
};

function reply(statusCode, error, message) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' },
    body: JSON.stringify({ ok: false, submitted: false, error, message })
  };
}

function fromQueue(event) {
  const secret = Buffer.from(String(process.env.HANSORA_QUEUE_SECRET || ''));
  const sent = Buffer.from(header(event, 'x-hansora-queue-secret'));
  return secret.length > 0 && secret.length === sent.length && timingSafeEqual(secret, sent);
}

// The user ID of a login, '' when the login is not valid. Throws when the login service does not answer.
async function userOf(token, fetchImpl) {
  const base = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!base || !key) throw new Error('login_service_not_configured');
  let lastError;
  for (const timeoutMs of ATTEMPT_TIMEOUTS_MS) {
    try {
      const response = await fetchImpl(`${base}/auth/v1/user`, { headers: { apikey: key, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(timeoutMs) });
      if (response.status >= 500 || response.status === 429) throw new Error(`login_service_${response.status}`);
      if (!response.ok) return '';
      return String((await response.json())?.id || '');
    } catch (error) { lastError = error; }
  }
  throw lastError;
}

export function withRequiredLogin(handler, tool, { fetchImpl = (...args) => fetch(...args) } = {}) {
  return async function signedIn(event, context) {
    if (String(event?.httpMethod || '').toUpperCase() !== 'POST' || fromQueue(event)) return handler(event, context);
    const token = header(event, 'authorization').match(/^Bearer\s+(\S+)$/i)?.[1] || '';
    let uid = '';
    if (token) {
      try { uid = await userOf(token, fetchImpl); } catch (error) {
        console.error('login_check_unavailable', JSON.stringify({ tool, message: error?.message }));
        return reply(503, 'login_check_unavailable', 'We could not check your login. Nothing was charged. Please try again in a moment.');
      }
    }
    if (!uid) {
      console.warn('login_required', JSON.stringify({ tool, token: Boolean(token) }));
      return reply(401, 'sign_in_required', 'Please sign in again. Nothing was charged.');
    }
    let body;
    try { body = JSON.parse(event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : event.body || '{}'); } catch { body = null; }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(400, 'invalid_request', 'Invalid request.');
    const named = [header(event, 'x-user-id'), body.uid, body.user_id, body.userId, event.queryStringParameters?.uid, event.queryStringParameters?.user_id]
      .map(value => String(value || '').trim()).filter(value => value && value !== 'anon');
    if (named.some(value => value !== uid)) {
      console.warn('login_mismatch', JSON.stringify({ tool }));
      return reply(403, 'account_mismatch', 'Please sign in again. Nothing was charged.');
    }
    body.uid = uid;
    for (const key of ['user_id', 'userId']) if (key in body) body[key] = uid;
    const headers = Object.fromEntries(Object.entries(event.headers || {}).filter(([key]) => key.toLowerCase() !== 'x-user-id'));
    return handler({ ...event, headers: { ...headers, 'x-user-id': uid }, body: JSON.stringify(body), isBase64Encoded: false }, context);
  };
}
