// Content check for free generations (rewarded ads in the phone app). These are not paid on the website, so
// they use OpenAI's free moderation model instead of Creem (owner's decision, Dec 2026). Stricter than the
// website's extra check: it FAILS CLOSED. No key, OpenAI unreachable or an unclear answer means nothing runs.
// Order: the website's word filter (safe-run evaluatePrompt), then omni-moderation on the prompt and on
// every uploaded photo, in parallel. Finished images are checked again by kie-check (result-check.cjs).
import safeRun from '../../netlify/functions/safe-run.cjs';

const MODERATION_URL = 'https://api.openai.com/v1/moderations';
const MODEL = 'omni-moderation-latest';
// Same sexual limits as safe-run: a request with a photo of a person is judged more strictly.
const TEXT_SEXUAL = 0.5;
const TEXT_SEXUAL_WITH_PHOTOS = 0.3;
const PHOTO_SEXUAL = 0.5;
// Any of these flagged by OpenAI blocks the request.
const ALWAYS_BLOCK = ['sexual/minors', 'violence/graphic', 'self-harm', 'self-harm/intent', 'self-harm/instructions',
  'hate/threatening', 'harassment/threatening', 'illicit/violent'];
export const BLOCKED_MESSAGE = 'This request was blocked by our content rules. Nothing was used.';
export const UNAVAILABLE_MESSAGE = 'The content check is not available right now. Nothing was used, please try again.';

function wordFilter(prompt, hasImages) {
  const { evaluatePrompt } = safeRun;
  return evaluatePrompt(prompt, { hasImages });
}

// Returns '' (clean), a category name (blocked) or null (could not be checked).
async function check(input, sexualLimit, fetchImpl, key) {
  try {
    const res = await fetchImpl(MODERATION_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: MODEL, input }),
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) { console.warn('free gen moderation: OpenAI answered', res.status); return null; }
    const result = (await res.json())?.results?.[0];
    const categories = result?.categories;
    const scores = result?.category_scores;
    if (!categories || !scores) return null;
    const hit = ALWAYS_BLOCK.find((name) => categories[name] === true);
    if (hit) return hit;
    const sexual = Number(scores.sexual);
    if (!Number.isFinite(sexual)) return null;
    return sexual >= sexualLimit ? 'sexual' : '';
  } catch (error) {
    console.warn('free gen moderation: OpenAI not reached', error?.name || '');
    return null;
  }
}

// { ok: true } or { ok: false, status, message, category }.
export async function moderateFreeGeneration({ prompt, imageUrls = [], maxImages = 9 }, { fetchImpl = fetch, env = process.env } = {}) {
  const text = String(prompt || '').trim();
  const photos = imageUrls.slice(0, maxImages);
  const decision = wordFilter(text, photos.length > 0);
  if (!decision.allowed) return { ok: false, status: 422, message: BLOCKED_MESSAGE, category: decision.category };
  const key = env.OPENAI_API_KEY || '';
  if (!key) console.warn('free gen moderation: OPENAI_API_KEY is not set');
  if (!key) return { ok: false, status: 503, message: UNAVAILABLE_MESSAGE, category: 'not_configured' };
  const results = await Promise.all([
    text ? check(text.slice(0, 20000), photos.length ? TEXT_SEXUAL_WITH_PHOTOS : TEXT_SEXUAL, fetchImpl, key) : Promise.resolve(''),
    ...photos.map((url) => check([{ type: 'image_url', image_url: { url } }], PHOTO_SEXUAL, fetchImpl, key))
  ]);
  const blocked = results.find((value) => typeof value === 'string' && value);
  if (blocked) return { ok: false, status: 422, message: BLOCKED_MESSAGE, category: blocked };
  if (results.some((value) => value === null)) return { ok: false, status: 503, message: UNAVAILABLE_MESSAGE, category: 'unavailable' };
  return { ok: true };
}
