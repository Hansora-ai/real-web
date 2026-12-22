// Free generations (rewarded ads in the phone app): auto captions paid with 1 watched ad.
// 1 ad = captions for up to 2 minutes of video. Speech to text only (no image or video is made), so no content
// check is needed; website credits are never charged and no Creem spend is recorded.
// Returns one single-use ElevenLabs token per video, like caption-studio-token.
import { authenticateRequest } from '../../lib/sales-agent/auth.mjs';
import { supabaseRequest } from '../../lib/automation/db.mjs';
import { json, rpc, countryOf } from '../../lib/free-gen/server.mjs';
import { createCaptionToken, elevenLabsKey } from '../../lib/caption-studio/elevenlabs.mjs';

export const FREE_CAPTION_SECONDS = 120;
const RUN_ID = /^[A-Za-z0-9_-]{8,64}$/;

export async function handler(event, overrides = {}) {
  if (event.httpMethod === 'OPTIONS') return json(204, {});
  if (event.httpMethod !== 'POST') return json(405, { error: 'method_not_allowed' });
  const deps = { authenticate: authenticateRequest, request: supabaseRequest, token: async () => (await createCaptionToken({ apiKey: elevenLabsKey() })).token };
  for (const key of Object.keys(deps)) if (overrides && overrides[key] !== undefined) deps[key] = overrides[key];
  try {
    const user = await deps.authenticate(event);
    if (!user) return json(401, { error: 'authentication_required' });
    let body; try { body = JSON.parse(event.body || '{}'); } catch (_) { return json(400, { error: 'invalid_json' }); }
    const lengths = (Array.isArray(body.seconds) ? body.seconds : [body.seconds]).map(Number);
    if (!lengths.length || lengths.length > 5 || lengths.some((n) => !Number.isFinite(n) || n <= 0)) return json(400, { error: 'invalid_seconds' });
    if (lengths.reduce((a, b) => a + b, 0) > FREE_CAPTION_SECONDS + 1) return json(400, { error: 'too_long', message: 'Free captions work for videos up to 2 minutes. Use credits for longer videos.' });
    const runId = RUN_ID.test(String(body.run_id || '')) ? String(body.run_id) : `cap-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    const spend = await rpc('free_gen_spend', { p_user: user.id, p_kind: 'captions', p_run: runId, p_country: countryOf(event) }, deps.request);
    if (!spend || !spend.ok) return json(409, { error: (spend && spend.reason) || 'not_available' });
    const tokens = [];
    for (let i = 0; i < lengths.length; i++) tokens.push(await deps.token());
    return json(200, { ok: true, tokens, uses: spend.uses ?? null });
  } catch (error) {
    console.error('free gen captions failed', { message: error?.message });
    return json(500, { error: 'free_gen_captions_failed', message: 'Could not start free captions. Please try again.' });
  }
}
