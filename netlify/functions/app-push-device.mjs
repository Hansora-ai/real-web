// The phone app registers its notification address here after sign-in, and removes it after sign-out.
import { authenticateRequest } from '../../lib/sales-agent/auth.mjs';
import { supabaseRequest } from '../../lib/automation/db.mjs';

const HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (statusCode, body) => ({ statusCode, headers: HEADERS, body: JSON.stringify(body) });

export async function handlePushDevice(event, { auth = authenticateRequest, request = supabaseRequest } = {}) {
  if (event.httpMethod === 'OPTIONS') return json(204, {});
  if (event.httpMethod !== 'POST') return json(405, { error: 'method_not_allowed' });
  let body; try { body = JSON.parse(event.body || '{}') || {}; } catch { return json(400, { error: 'invalid_json' }); }
  const token = String(body.token || '');
  if (!/^[\w:.-]{20,4096}$/.test(token)) return json(400, { error: 'invalid_token' });
  try {
    // Signing out: knowing the phone's own long secret address is enough to forget it.
    if (body.remove === true) {
      await request(`/rest/v1/app_push_devices?token=eq.${encodeURIComponent(token)}`, { method: 'DELETE' });
      return json(200, { ok: true });
    }
    const user = await auth(event);
    if (!user) return json(401, { error: 'authentication_required' });
    await request('/rest/v1/rpc/app_push_register', { method: 'POST', body: { p_user: user.id, p_token: token, p_platform: body.platform === 'ios' ? 'ios' : 'android' } });
    return json(200, { ok: true });
  } catch (error) {
    if (error?.status === 401) return json(401, { error: 'authentication_required' });
    console.error('push device failed', error?.message);
    return json(500, { error: 'push_device_failed' });
  }
}
export const handler = (event) => handlePushDevice(event);
