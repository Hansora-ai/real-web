// Video templates (phone app): unlock a template with credits (20⚡ = 2 stored credits). Bought once, the template
// stays unlocked for that person for good (template_unlocks); later exports are not charged again.
// Every export is still made from the person's photos and videos, so (CLAUDE.md) each one goes through the Creem
// Moderation API first, plus the OpenAI check of a frame of every clip (fail closed; Creem only reads text).
// The first time, the credits are charged after both checks and the spend is recorded for the Creem credit wallet.
// { check: true, template } only answers whether the person already owns the template (nothing is checked or charged).
import { authenticateRequest } from '../../lib/sales-agent/auth.mjs';
import { supabaseRequest, serviceInsert, rows } from '../../lib/automation/db.mjs';
import { json } from '../../lib/free-gen/server.mjs';
import { moderateFreeGeneration } from '../../lib/free-gen/moderation.mjs';
import { moderateGeneration } from '../../lib/content-safety/creem-moderation.mjs';
import { recordGenerationSpend } from '../../lib/payments/creem-spend.mjs';
import { configured, readCredits, debit, giveBack } from '../../lib/motion-studio/store.mjs';
import { readTemplateInput, screeningText, MAX_FRAMES, TEMPLATE_CREDITS, countTemplateUse } from '../../lib/templates/unlock.mjs';

const recent = new Map();
const NOT_ENOUGH = `Not enough credits. Unlocking a template costs ${TEMPLATE_CREDITS * 10}⚡.`;
const TEMPLATE_ID = /^[a-z0-9-]{2,40}$/;

async function owns(request, userId, template) {
  const path = `/rest/v1/template_unlocks?user_id=eq.${encodeURIComponent(userId)}&template=eq.${encodeURIComponent(template)}&select=template&limit=1`;
  return rows(await request(path)).length > 0;
}

export async function handler(event, overrides = {}) {
  if (event.httpMethod === 'OPTIONS') return json(204, {});
  if (event.httpMethod !== 'POST') return json(405, { error: 'method_not_allowed' });
  const deps = { authenticate: authenticateRequest, creem: (input) => moderateGeneration(input), frames: moderateFreeGeneration, configured, readCredits, debit, giveBack, recordSpend: recordGenerationSpend, request: supabaseRequest, insert: serviceInsert, now: () => Date.now() };
  for (const key of Object.keys(deps)) if (overrides && overrides[key] !== undefined) deps[key] = overrides[key];
  try {
    const user = await deps.authenticate(event);
    if (!user) return json(401, { error: 'authentication_required' });
    let body; try { body = JSON.parse(event.body || '{}'); } catch (_) { return json(400, { error: 'invalid_json' }); }
    if (body.check === true) {
      const template = String(body.template || '');
      if (!TEMPLATE_ID.test(template)) return json(400, { error: 'invalid_template' });
      return json(200, { owned: await owns(deps.request, user.id, template), cost: TEMPLATE_CREDITS });
    }
    const input = readTemplateInput(body);
    if (input.error) return json(400, { error: input.error });
    // One unlock at a time per person (a double tap must not charge twice).
    const now = deps.now(), last = recent.get(user.id) || 0;
    if (now - last < 5000) return json(429, { error: 'too_fast', message: 'Please wait a few seconds and try again.' });
    recent.set(user.id, now);
    if (!deps.configured()) return json(503, { error: 'not_available', message: 'Templates are not available right now.' });

    // Creem Moderation API first, then the frames. Anything but "allow" / a clean answer = nothing is made or charged.
    const screened = await deps.creem({ text: screeningText(input), userId: user.id, runId: input.runId, tool: 'video-template' });
    if (!screened.ok) return json(screened.status, screened.body);
    const frames = await deps.frames({ prompt: input.text, imageUrls: input.frames, maxImages: MAX_FRAMES });
    if (!frames.ok) return json(frames.status, { error: frames.status === 422 ? 'blocked' : 'check_unavailable', message: frames.message });

    if (await owns(deps.request, user.id, input.template)) {
      await countTemplateUse(deps.request, input.template);
      return json(200, { ok: true, run_id: input.runId, owned: true, cost: 0 });
    }

    if ((await deps.readCredits(user.id)) < TEMPLATE_CREDITS) return json(402, { error: 'not_enough_credits', message: NOT_ENOUGH });
    const charged = await deps.debit(user.id, TEMPLATE_CREDITS);
    if (!charged.ok) return json(402, { error: 'not_enough_credits', message: NOT_ENOUGH });
    const saved = await deps.insert('template_unlocks', { user_id: user.id, template: input.template, run_id: input.runId }).catch(() => null);
    if (!saved) {
      // Could not record the purchase: give the credits back right away.
      await deps.giveBack(user.id, TEMPLATE_CREDITS).catch((error) => console.error('template unlock give back failed', { message: error?.message }));
      return json(502, { error: 'not_saved', message: 'Could not unlock the template. Nothing was charged, please try again.' });
    }
    // Creem Customer Credits: the spend is debited from the user's Creem wallet with this moderation ID.
    await deps.recordSpend({ userId: user.id, moderationId: screened.moderationId, cost: TEMPLATE_CREDITS, tool: 'video-template', runId: input.runId });
    await countTemplateUse(deps.request, input.template);
    return json(200, { ok: true, run_id: input.runId, owned: true, cost: TEMPLATE_CREDITS, credits: charged.credits });
  } catch (error) {
    console.error('template unlock failed', { message: error?.message });
    return json(500, { error: 'template_unlock_failed', message: 'Could not unlock the template. Nothing was charged, please try again.' });
  }
}
