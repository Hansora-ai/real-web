// Once a day: renews connected Instagram accounts' access tokens before their 60 days run out, so comment and DM
// automations keep working without the owner reconnecting. Expired tokens are flagged for "Reconnect Instagram".
import { first, rows, supabaseRequest } from '../../lib/automation/db.mjs';
import { markInstagramTokenExpired, renewInstagramToken, tokenState } from '../../lib/automation/instagram-token.mjs';
import { isInternalCall, isScheduledRun } from '../../lib/automation/schedule.mjs';

const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) });
const MAX_PER_RUN = 25; // scheduled functions have about 30 seconds

export async function refreshInstagramTokens(overrides = {}) {
  const d = { rows, first, supabaseRequest, renewInstagramToken, markInstagramTokenExpired, now: Date.now(), ...overrides };
  const accounts = d.rows(await d.supabaseRequest('/rest/v1/automation_provider_resources?provider=eq.meta&resource_type=eq.instagram_account&status=eq.active&select=id,business_id,provider_resource_id,safe_config&limit=1000'));
  const results = [];
  for (const account of accounts) {
    if (results.filter(item => item.action === 'renewed' || item.action === 'failed').length >= MAX_PER_RUN) break;
    try {
      const credential = await d.first(`/rest/v1/automation_provider_credentials?provider_resource_id=eq.${account.id}&credential_type=eq.access_token&select=*&limit=1`);
      if (!credential) continue;
      const state = tokenState(credential, d.now);
      if (state === 'ok') continue;
      if (state === 'expired') { await d.markInstagramTokenExpired(account.business_id); results.push({ business_id: account.business_id, action: 'expired' }); continue; }
      const renewed = await d.renewInstagramToken({ account, credential, now: d.now });
      results.push({ business_id: account.business_id, action: 'renewed', expires_at: renewed.expiresAt });
    } catch (error) {
      console.warn('instagram token refresh failed', { businessId: account.business_id, message: error?.message, provider: error?.providerDetails, tokenInvalid: Boolean(error?.tokenInvalid) });
      results.push({ business_id: account.business_id, action: 'failed', error: error?.message });
    }
  }
  return results;
}

export async function handler(event) {
  if (!isScheduledRun(event) && !isInternalCall(event)) return json(401, { error: 'unauthorized' });
  try {
    const results = await refreshInstagramTokens();
    console.log('automation-instagram-token-refresh', JSON.stringify(results));
    return json(200, { ok: true, renewed: results.filter(item => item.action === 'renewed').length, results });
  } catch (error) {
    console.error('automation-instagram-token-refresh error', { message: error?.message });
    return json(500, { error: 'refresh_failed' });
  }
}
