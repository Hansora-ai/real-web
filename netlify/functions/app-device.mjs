// The app calls this right after signing in: remembers which accounts were used on which phone, and takes back the
// free 20⚡ of a brand-new account when another account was already used on this phone (rules in
// supabase/migrations/20261226150000_new_users_get_20_credits.sql). Existing accounts, purchases and the website are never touched.
// APP_DEVICE_GIFT=off in Netlify stops taking back gifts; phones are still remembered.
import { authenticateRequest } from '../../lib/sales-agent/auth.mjs';
import { json, rpc } from '../../lib/free-gen/server.mjs';
import { deviceHash } from '../../lib/business/app-device.mjs';

export async function handler(event, deps = {}) {
  if (event.httpMethod === 'OPTIONS') return json(204, {});
  if (event.httpMethod !== 'POST') return json(405, { error: 'method_not_allowed' });
  let user = null;
  try { user = await (deps.authenticate || authenticateRequest)(event); } catch (_) {}
  if (!user) return json(401, { error: 'authentication_required' });
  let body; try { body = JSON.parse(event.body || '{}'); } catch (_) { return json(400, { error: 'invalid_json' }); }
  const device = deviceHash(body.device_id);
  if (!device) return json(200, { ok: true, gift: 'kept' });
  const env = deps.env || process.env;
  const limit = String(env.APP_DEVICE_GIFT || 'on').toLowerCase() !== 'off';
  try {
    const result = await rpc('app_device_sign_in', { p_device: device, p_user: user.id, p_limit: limit }, deps.request);
    return json(200, { ok: true, gift: result && result.gift === 'removed' ? 'removed' : 'kept' });
  } catch (error) {
    console.error('app device failed', { message: error?.message });
    return json(200, { ok: true, gift: 'kept' }); // when in doubt, the person keeps the gift
  }
}
