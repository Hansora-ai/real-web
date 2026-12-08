// Links each paid generation to the Creem moderation result that cleared it.
//
// Hansora's 60+ generators each charge credits in their own code. Instead of changing every one of them, the Creem
// moderation wrapper (lib/content-safety/creem-moderation.mjs) calls trackSpend() around the generator: for every user
// Creem is switched on for, it measures what the generator charged and records it with the moderation ID in
// creem_spends. creem-credits-sync then debits the user's Creem "generation" wallet with that moderation ID (Creem
// allows the debit up to 24 hours after the screen) and reverses it if the generation is refunded.
//
// Switched by CREEM_CREDITS: "on" for everyone, "test" only for the user IDs in CREEM_TEST_USER_IDS, anything else
// off. Tracking never blocks or fails a generation: any error is logged and the generation runs as usual.
import { authenticateRequest } from '../sales-agent/auth.mjs';
import { getAccount, readCredits, recordSpend, storeConfigured } from './creem-store.mjs';

export function creemCreditsMode() {
  const mode = String(process.env.CREEM_CREDITS || '').trim().toLowerCase();
  return mode === 'on' || mode === 'test' ? mode : 'off';
}
export function testUser(userId) {
  return String(process.env.CREEM_TEST_USER_IDS || '').split(/[\s,]+/).filter(Boolean).includes(String(userId || ''));
}
export function creemCreditsEnabledFor(userId) {
  const mode = creemCreditsMode();
  return mode === 'on' || (mode === 'test' && testUser(userId));
}

async function resolveUserId(event, body) {
  const fromBody = String(body?.uid || body?.user_id || body?.userId || '').trim();
  if (fromBody) return fromBody;
  try { return (await authenticateRequest(event))?.id || ''; } catch { return ''; }
}

function chargedFromResponse(response) {
  try {
    const body = typeof response?.body === 'string' ? JSON.parse(response.body) : null;
    if (body?.already_charged || body?.already) return 0;
    for (const key of ['debited', 'charged_cost', 'charged']) {
      const n = Number(body?.[key]);
      if (Number.isFinite(n) && n > 0) return n;
    }
  } catch { /* not JSON */ }
  return null;
}

// run(): calls the generator and returns its response. deps lets tests replace the database and auth.
export async function trackSpend(run, { event, body, moderationId, tool }, deps = {}) {
  const store = { getAccount, readCredits, recordSpend, ...deps };
  const resolve = deps.resolveUserId || resolveUserId;
  if (creemCreditsMode() === 'off' || !moderationId || !(deps.storeConfigured ?? storeConfigured())) return run();
  let userId = '', account = null, before = null;
  try {
    userId = await resolve(event, body);
    if (userId && creemCreditsEnabledFor(userId)) {
      // A user without a wallet yet is recorded too: creem-credits-sync creates their wallet before the debit.
      account = (await store.getAccount(userId)) || { account_id: null };
      before = await store.readCredits(userId);
    }
  } catch (error) {
    console.error('creem_spend_prepare_failed', JSON.stringify({ tool, message: error?.message }));
  }
  const response = await run();
  if (!account || before == null) return response;
  try {
    const status = Number(response?.statusCode || response?.status || 200);
    if (status >= 400) return response;
    const after = await store.readCredits(userId);
    const delta = after == null ? 0 : Math.round((before - after) * 100) / 100;
    const reported = chargedFromResponse(response);
    const cost = reported === 0 ? 0 : (reported != null && delta > 0 ? Math.min(reported, delta) : delta);
    if (cost > 0) {
      const runId = String(body?.run_id || body?.runId || '').slice(0, 200) || null;
      await store.recordSpend({ moderationId, userId, accountId: account.account_id, cost, tool, runId });
    }
  } catch (error) {
    console.error('creem_spend_record_failed', JSON.stringify({ tool, message: error?.message }));
  }
  return response;
}

// For features that charge in their own code with moderateGeneration() (for example Motion Studio).
export async function recordGenerationSpend({ userId, moderationId, cost, tool, runId }, deps = {}) {
  const store = { getAccount, recordSpend, ...deps };
  if (!moderationId || !(cost > 0) || !creemCreditsEnabledFor(userId) || !(deps.storeConfigured ?? storeConfigured())) return;
  try {
    const account = await store.getAccount(userId);
    await store.recordSpend({ moderationId, userId, accountId: account?.account_id || null, cost, tool, runId });
  } catch (error) {
    console.error('creem_spend_record_failed', JSON.stringify({ tool, message: error?.message }));
  }
}
