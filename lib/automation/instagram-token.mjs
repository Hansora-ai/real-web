// Instagram access tokens last 60 days and Meta does not renew them by itself. Before this existed, every connected
// account silently stopped answering comments and DMs 60 days after connecting (the page still said "Connected").
// Tokens are now renewed by a daily job (automation-instagram-token-refresh) and, as a safety net, right before a
// comment or DM is processed. A token that already expired cannot be renewed: the connection is flagged so the
// owner sees "Reconnect Instagram", and connecting again clears the flag.
import { decryptSecret, encryptSecret } from './crypto.mjs';
import { serviceUpdate, serviceUpsert } from './db.mjs';
import { getInstagramProfile, refreshInstagramToken } from './meta.mjs';

const DAY = 86_400_000;
export const JOB_REFRESH_WITHIN_MS = 20 * DAY; // the daily job renews a token when 20 days or less are left
export const USE_REFRESH_WITHIN_MS = 7 * DAY; // processing renews it when a week or less is left (job missed)
export const TOKEN_EXPIRED_CODE = 'instagram_token_expired';

const defaults = { decryptSecret, encryptSecret, serviceUpdate, serviceUpsert, getInstagramProfile, refreshInstagramToken };

// 'expired', 'due' (renew now), 'ok', or 'unknown' (no expiry saved).
export function tokenState(credential, now = Date.now(), within = JOB_REFRESH_WITHIN_MS) {
  const expiresAt = Date.parse(credential?.expires_at || '');
  if (!Number.isFinite(expiresAt)) return 'unknown';
  if (expiresAt <= now) return 'expired';
  return expiresAt - now <= within ? 'due' : 'ok';
}

const instagramConnections = businessId => `business_id=eq.${encodeURIComponent(businessId)}&channel_type=in.(instagram_dm,instagram_comments)`;

export async function markInstagramTokenExpired(businessId, overrides = {}) {
  const d = { ...defaults, ...overrides };
  console.warn('instagram token expired: the owner must reconnect Instagram', { businessId });
  await d.serviceUpdate('automation_channel_connections', instagramConnections(businessId), { last_error_code: TOKEN_EXPIRED_CODE });
}

export async function renewInstagramToken({ account, credential, now = Date.now() }, overrides = {}) {
  const d = { ...defaults, ...overrides };
  const token = d.decryptSecret(credential);
  let renewed;
  try { renewed = await d.refreshInstagramToken(token); }
  catch (error) {
    // Meta's "invalid token" (190) also answers a token younger than 24 hours, so check the token itself before
    // asking the owner to reconnect.
    if (error?.providerDetails?.code === 190) {
      const alive = await d.getInstagramProfile(token).then(() => true).catch(check => check?.providerStatus >= 500 || !check?.providerStatus);
      if (!alive) { await markInstagramTokenExpired(account.business_id, d); error.tokenInvalid = true; }
    }
    throw error;
  }
  const expiresAt = renewed.expiresIn ? new Date(now + renewed.expiresIn * 1000).toISOString() : null;
  await d.serviceUpsert('automation_provider_credentials', 'provider_resource_id,credential_type', { business_id: account.business_id, provider_resource_id: account.id, credential_type: 'access_token', ...d.encryptSecret(renewed.accessToken), expires_at: expiresAt });
  await d.serviceUpdate('automation_provider_resources', `id=eq.${account.id}`, { safe_config: { ...(account.safe_config || {}), token_expires_at: expiresAt }, last_synced_at: new Date(now).toISOString() });
  await d.serviceUpdate('automation_channel_connections', `${instagramConnections(account.business_id)}&last_error_code=eq.${TOKEN_EXPIRED_CODE}`, { last_error_code: null });
  return { accessToken: renewed.accessToken, expiresAt };
}

// The token to use for a comment or DM right now. Throws instagram_token_expired (and flags the connection) when
// it can no longer work; renews it first when it is close to expiring.
export async function usableInstagramToken({ account, credential, now = Date.now() }, overrides = {}) {
  const d = { ...defaults, ...overrides };
  const state = tokenState(credential, now, USE_REFRESH_WITHIN_MS);
  if (state === 'expired') {
    await markInstagramTokenExpired(account.business_id, d).catch(() => null);
    throw new Error(TOKEN_EXPIRED_CODE);
  }
  if (state !== 'due') return d.decryptSecret(credential);
  try { return (await renewInstagramToken({ account, credential, now }, d)).accessToken; }
  catch (error) {
    console.warn('instagram token renewal before processing failed', { businessId: account.business_id, message: error?.message, provider: error?.providerDetails });
    return d.decryptSecret(credential);
  }
}
