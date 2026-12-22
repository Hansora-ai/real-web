// Free generations (rewarded ads in the phone app): unlock ONE video template export with 1 ad use.
// Order: sign-in -> input checks -> OpenAI check of the on-screen text and a frame of every clip (fail closed,
// lib/free-gen/moderation.mjs) -> take 1 use (free_gen_spend 'template', once per run_id). The video is then made on
// the phone. Website credits are never charged and no Creem spend is recorded (see CLAUDE.md: free generations).
import { authenticateRequest } from '../../lib/sales-agent/auth.mjs';
import { supabaseRequest } from '../../lib/automation/db.mjs';
import { json, rpc, countryOf } from '../../lib/free-gen/server.mjs';
import { moderateFreeGeneration } from '../../lib/free-gen/moderation.mjs';
import { readTemplateInput, MAX_FRAMES, countTemplateUse } from '../../lib/templates/unlock.mjs';

export async function handler(event, overrides = {}) {
  if (event.httpMethod === 'OPTIONS') return json(204, {});
  if (event.httpMethod !== 'POST') return json(405, { error: 'method_not_allowed' });
  const deps = { authenticate: authenticateRequest, request: supabaseRequest, moderate: moderateFreeGeneration };
  for (const key of Object.keys(deps)) if (overrides && overrides[key] !== undefined) deps[key] = overrides[key];
  try {
    const user = await deps.authenticate(event);
    if (!user) return json(401, { error: 'authentication_required' });
    let body; try { body = JSON.parse(event.body || '{}'); } catch (_) { return json(400, { error: 'invalid_json' }); }
    const input = readTemplateInput(body);
    if (input.error) return json(400, { error: input.error });

    // Content check BEFORE the use is taken. No answer from OpenAI = nothing is unlocked.
    const check = await deps.moderate({ prompt: input.text, imageUrls: input.frames, maxImages: MAX_FRAMES });
    if (!check.ok) return json(check.status, { error: check.status === 422 ? 'blocked' : 'check_unavailable', message: check.message });

    const spend = await rpc('free_gen_spend', { p_user: user.id, p_kind: 'template', p_run: input.runId, p_country: countryOf(event) }, deps.request);
    if (!spend || !spend.ok) return json(409, { error: (spend && spend.reason) || 'not_available' });
    if (spend.already !== true) await countTemplateUse(deps.request, input.template);
    return json(200, { ok: true, run_id: input.runId, uses: spend.uses ?? null, already: spend.already === true });
  } catch (error) {
    console.error('free gen template failed', { message: error?.message });
    return json(500, { error: 'free_gen_template_failed' });
  }
}
