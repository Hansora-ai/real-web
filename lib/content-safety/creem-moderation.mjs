// Creem Moderation API in front of every image and video generation.
//
// Creem (merchant of record) requires that every image or video generation is screened by its Moderation API before
// it runs: prompts typed by the user, and generations without user text (upload-only edits, upscaling, templates).
// Only `allow` goes through; `deny` and `flag` are blocked, and if the check fails or times out nothing is generated
// (fail closed). The check runs before the generator's own code, so a blocked request is never charged.
// Docs: https://docs.creem.io/features/moderation.md
//
// The wrapper is applied in scripts/build-netlify-functions.mjs to the generators listed in isModeratedGenerator().
// After an `allow`, it also records what the generator charged with the moderation ID (lib/payments/creem-spend.mjs),
// so the spend can be debited from the user's Creem credit wallet (Creem Customer Credits).
import { trackSpend } from '../payments/creem-spend.mjs';

// Two quick tries (4 s, then 3 s) so a brief Creem hiccup never reaches the user; generators may have only ~10 s.
const ATTEMPT_TIMEOUTS_MS = [4000, 3000];
const MAX_TEXT = 6000;
const PROMPT_KEY = /(?:prompt|instruction|description|caption|scenario|script|text|lyrics|negative|story|idea)/i;
// run-kid-cartoon-seedance-2 is only the old address of the app-only Kid Cartoon: it generates nothing itself and
// forwards to lib/app-credits/kid-cartoon.mjs (app credits only, OpenAI moderation, never Creem).
const NOT_GENERATORS = new Set(['run-audio', 'run-video-prompt-builder', 'run-virality-predictor-background', 'run-kid-cartoon-seedance-2']);

export const BLOCKED_MESSAGE = 'This request was blocked by our content policy. NSFW, sexual, deepfake and harmful content is not allowed. Nothing was charged.';
export const UNAVAILABLE_MESSAGE = 'Our safety check is temporarily unavailable, so nothing was generated or charged. Please try again in a moment.';

// Image and video generators: every run-* function except audio and text-only helpers, plus kie-create.
export function isModeratedGenerator(name) {
  if (name === 'kie-create') return true;
  return /^run-/.test(name) && !NOT_GENERATORS.has(name);
}

function collect(value, key, texts, media, depth) {
  if (depth > 8 || value == null) return;
  if (typeof value === 'string') {
    const s = value.trim();
    if (!s) return;
    if (/^https?:\/\//i.test(s)) { if (media.length < 20) media.push(s); return; }
    if (PROMPT_KEY.test(key) && !/^data:/i.test(s)) texts.push(s);
    return;
  }
  if (Array.isArray(value)) { value.slice(0, 100).forEach(item => collect(item, key, texts, media, depth + 1)); return; }
  if (typeof value === 'object') {
    for (const [childKey, childValue] of Object.entries(value).slice(0, 200)) collect(childValue, childKey, texts, media, depth + 1);
  }
}

// What a generation request asks for: the text to screen, or null when the request is not a generation (a status
// check, an OPTIONS request, an empty body).
export function screeningText(event, tool) {
  if (String(event?.httpMethod || '').toUpperCase() !== 'POST') return null;
  let body;
  try {
    const raw = event.isBase64Encoded ? Buffer.from(String(event.body || ''), 'base64').toString('utf8') : String(event.body || '');
    body = raw ? JSON.parse(raw) : null;
  } catch { return null; }
  if (!body || typeof body !== 'object') return null;
  const texts = [], media = [];
  collect(body, '', texts, media, 0);
  const text = [...new Set(texts)].join('\n').slice(0, MAX_TEXT);
  if (text) return { text, body };
  // No user text (upload-only edits, upscaling): screen the request that drives the generation.
  if (media.length) return { text: `Generate from the uploaded ${media.length > 1 ? 'files' : 'file'} with the ${tool.replace(/^run-/, '')} tool.`, body };
  return null;
}

function reply(statusCode, body) {
  return { statusCode, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Safety': statusCode === 422 ? 'blocked' : 'unavailable' }, body: JSON.stringify(body) };
}

export async function screenPrompt(prompt, externalId, { apiKey = process.env.CREEM_API_KEY, fetchImpl = fetch, timeoutMs = ATTEMPT_TIMEOUTS_MS[0] } = {}) {
  const base = String(apiKey).startsWith('creem_test_') ? 'https://test-api.creem.io' : 'https://api.creem.io';
  const res = await fetchImpl(`${base}/v1/moderation/prompt`, {
    method: 'POST',
    headers: { 'x-api-key': apiKey, 'content-type': 'application/json' },
    body: JSON.stringify({ prompt, ...(externalId ? { external_id: externalId } : {}) }),
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) { const error = new Error(`moderation_http_${res.status}`); error.status = res.status; throw error; }
  const result = await res.json();
  if (!result || !['allow', 'flag', 'deny'].includes(result.decision)) throw new Error('moderation_bad_response');
  return result;
}

// Retries timeouts, network errors and Creem server errors once; a rejected key or bad request is not retried.
async function screenWithRetry(prompt, externalId, options) {
  let lastError;
  for (const timeoutMs of ATTEMPT_TIMEOUTS_MS) {
    try { return await screenPrompt(prompt, externalId, { ...options, timeoutMs }); }
    catch (error) {
      lastError = error;
      if (error?.status && error.status < 500 && error.status !== 429) break;
    }
  }
  throw lastError;
}

export function withCreemModeration(handler, tool, options = {}) {
  return async function moderated(event, context) {
    const apiKey = options.apiKey ?? process.env.CREEM_API_KEY;
    const request = screeningText(event, tool);
    if (!request) return handler(event, context);
    if (!apiKey) {
      // Only happens where the key is not configured (local runs, tests). Production has CREEM_API_KEY.
      console.warn('creem_moderation_skipped_no_key', tool);
      return handler(event, context);
    }
    const uid = String(request.body.uid || request.body.user_id || request.body.userId || '').slice(0, 80);
    const runId = String(request.body.run_id || request.body.runId || '').slice(0, 100);
    const externalId = [uid && `user_${uid}`, runId && `run_${runId}`].filter(Boolean).join(':').slice(0, 200) || `tool_${tool}`;
    let result;
    try {
      result = await screenWithRetry(request.text, externalId, { apiKey, fetchImpl: options.fetchImpl });
    } catch (error) {
      console.error('creem_moderation_unavailable', JSON.stringify({ tool, message: error?.message }));
      return reply(503, { ok: false, submitted: false, code: 'MODERATION_UNAVAILABLE', error: UNAVAILABLE_MESSAGE, message: UNAVAILABLE_MESSAGE });
    }
    console.info('creem_moderation_decision', JSON.stringify({ tool, decision: result.decision, moderation_id: result.id, units: result.usage?.units }));
    if (result.decision !== 'allow') {
      return reply(422, { ok: false, submitted: false, code: 'CONTENT_POLICY_BLOCKED', error: BLOCKED_MESSAGE, message: BLOCKED_MESSAGE, source: 'creem_moderation', category: 'content_policy', moderation_id: result.id });
    }
    // The generator can attach this ID to its credit spend (Creem Customer Credits).
    event.headers = { ...(event.headers || {}), 'x-creem-moderation-id': String(result.id || '') };
    const track = options.trackSpend || trackSpend;
    return track(() => handler(event, context), { event, body: request.body, moderationId: String(result.id || ''), tool });
  };
}

// For generators that are not run-* functions (for example Motion Studio): screen one request and say whether it may
// run. Use it before charging credits. { ok: true, moderationId } or { ok: false, status, body } to return as is.
export async function moderateGeneration({ text, userId = '', runId = '', tool = 'generation' }, options = {}) {
  const apiKey = options.apiKey ?? process.env.CREEM_API_KEY;
  if (!apiKey) { console.warn('creem_moderation_skipped_no_key', tool); return { ok: true, moderationId: '' }; }
  const externalId = [userId && `user_${userId}`, runId && `run_${runId}`].filter(Boolean).join(':').slice(0, 200) || `tool_${tool}`;
  let result;
  try {
    result = await screenWithRetry(String(text || '').slice(0, MAX_TEXT), externalId, { apiKey, fetchImpl: options.fetchImpl });
  } catch (error) {
    console.error('creem_moderation_unavailable', JSON.stringify({ tool, message: error?.message }));
    return { ok: false, status: 503, body: { ok: false, code: 'MODERATION_UNAVAILABLE', error: UNAVAILABLE_MESSAGE, message: UNAVAILABLE_MESSAGE } };
  }
  console.info('creem_moderation_decision', JSON.stringify({ tool, decision: result.decision, moderation_id: result.id, units: result.usage?.units }));
  if (result.decision !== 'allow') return { ok: false, status: 422, body: { ok: false, code: 'CONTENT_POLICY_BLOCKED', error: BLOCKED_MESSAGE, message: BLOCKED_MESSAGE, source: 'creem_moderation', moderation_id: result.id } };
  return { ok: true, moderationId: String(result.id || '') };
}
