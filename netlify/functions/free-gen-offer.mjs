// Free generations (rewarded ads): a one-time ticket for ONE ad, asked for right before the ad is shown.
// The app passes the ticket to AdMob as server-side verification "custom data" (and the person's id as "user id").
// Nothing is granted here: only Google's signed callback (free-gen-ssv) adds a reward.
import { authenticateRequest } from '../../lib/sales-agent/auth.mjs';
import { json, rpc, countryOf } from '../../lib/free-gen/server.mjs';
import { deviceHash } from '../../lib/business/app-device.mjs';

export async function handler(event, deps = {}) {
  if (event.httpMethod === 'OPTIONS') return json(204, {});
  if (event.httpMethod !== 'POST') return json(405, { error: 'method_not_allowed' });
  try {
    const user = await (deps.authenticate || authenticateRequest)(event);
    if (!user) return json(401, { error: 'authentication_required' });
    let body; try { body = JSON.parse(event.body || '{}'); } catch (_) { return json(400, { error: 'invalid_json' }); }
    const kind = String(body.kind || '');
    // 'use': the general "Watch ad" button (1 ad = 1 use for images, video or templates). 'image'/'video': older app versions.
    if (kind !== 'image' && kind !== 'video' && kind !== 'use') return json(400, { error: 'invalid_kind' });
    const platform = body.platform === 'ios' || body.platform === 'android' ? body.platform : null;
    // The daily number of ads is per phone too, not only per account (several accounts on one phone share it).
    // Older app versions send no phone number; if this check fails, the limit per account still holds.
    const device = deviceHash(body.device_id);
    if (device) {
      const full = await rpc('app_device_ads_full', { p_device: device, p_user: user.id, p_country: countryOf(event) }, deps.request).catch((error) => { console.error('device ad limit failed', { message: error?.message }); return false; });
      if (full === true) return json(409, { error: 'daily_limit' });
    }
    const result = await rpc('free_gen_issue_offer', { p_user: user.id, p_kind: kind, p_country: countryOf(event), p_platform: platform }, deps.request);
    if (!result || !result.ok) return json(409, { error: (result && result.reason) || 'not_available' });
    return json(200, { ok: true, offer: result.offer, user_id: user.id });
  } catch (error) {
    console.error('free gen offer failed', { message: error?.message });
    return json(500, { error: 'free_gen_offer_failed' });
  }
}
