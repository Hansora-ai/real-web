// Video templates (phone app): unlock ONE template export with credits (30⚡ = 3 stored credits).
// The video is made on the phone, but it is made from the person's photos and videos, so (CLAUDE.md) it goes through
// the Creem Moderation API before anything is charged, plus the OpenAI check of a frame of every clip (fail closed;
// Creem only reads text). Then the credits are charged and the spend is recorded for the Creem credit wallet.
import { authenticateRequest } from '../../lib/sales-agent/auth.mjs';
import { json } from '../../lib/free-gen/server.mjs';
import { moderateFreeGeneration } from '../../lib/free-gen/moderation.mjs';
import { moderateGeneration } from '../../lib/content-safety/creem-moderation.mjs';
import { recordGenerationSpend } from '../../lib/payments/creem-spend.mjs';
import { configured, readCredits, debit } from '../../lib/motion-studio/store.mjs';
import { readTemplateInput, screeningText, MAX_FRAMES, TEMPLATE_CREDITS } from '../../lib/templates/unlock.mjs';

const recent = new Map();
const NOT_ENOUGH = `Not enough credits. A template video costs ${TEMPLATE_CREDITS * 10}⚡.`;

export async function handler(event, overrides = {}) {
  if (event.httpMethod === 'OPTIONS') return json(204, {});
  if (event.httpMethod !== 'POST') return json(405, { error: 'method_not_allowed' });
  const deps = { authenticate: authenticateRequest, creem: (input) => moderateGeneration(input), frames: moderateFreeGeneration, configured, readCredits, debit, recordSpend: recordGenerationSpend, now: () => Date.now() };
  for (const key of Object.keys(deps)) if (overrides && overrides[key] !== undefined) deps[key] = overrides[key];
  try {
    const user = await deps.authenticate(event);
    if (!user) return json(401, { error: 'authentication_required' });
    let body; try { body = JSON.parse(event.body || '{}'); } catch (_) { return json(400, { error: 'invalid_json' }); }
    const input = readTemplateInput(body);
    if (input.error) return json(400, { error: input.error });
    // One unlock at a time per person (a double tap must not charge twice).
    const now = deps.now(), last = recent.get(user.id) || 0;
    if (now - last < 5000) return json(429, { error: 'too_fast', message: 'Please wait a few seconds and try again.' });
    recent.set(user.id, now);
    if (!deps.configured()) return json(503, { error: 'not_available', message: 'Templates are not available right now.' });

    // Creem Moderation API first, then the frames. Anything but "allow" / a clean answer = nothing is charged.
    const screened = await deps.creem({ text: screeningText(input), userId: user.id, runId: input.runId, tool: 'video-template' });
    if (!screened.ok) return json(screened.status, screened.body);
    const frames = await deps.frames({ prompt: input.text, imageUrls: input.frames, maxImages: MAX_FRAMES });
    if (!frames.ok) return json(frames.status, { error: frames.status === 422 ? 'blocked' : 'check_unavailable', message: frames.message });

    if ((await deps.readCredits(user.id)) < TEMPLATE_CREDITS) return json(402, { error: 'not_enough_credits', message: NOT_ENOUGH });
    const charged = await deps.debit(user.id, TEMPLATE_CREDITS);
    if (!charged.ok) return json(402, { error: 'not_enough_credits', message: NOT_ENOUGH });
    // Creem Customer Credits: the spend is debited from the user's Creem wallet with this moderation ID.
    await deps.recordSpend({ userId: user.id, moderationId: screened.moderationId, cost: TEMPLATE_CREDITS, tool: 'video-template', runId: input.runId });
    return json(200, { ok: true, run_id: input.runId, cost: TEMPLATE_CREDITS, credits: charged.credits });
  } catch (error) {
    console.error('template unlock failed', { message: error?.message });
    return json(500, { error: 'template_unlock_failed', message: 'Could not unlock the template. Nothing was charged, please try again.' });
  }
}
