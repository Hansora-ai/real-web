// Free generations (rewarded ads) in the phone app: what the Free generations page shows for the signed-in person
// (switches, offer numbers, today's ads, earned free images and videos). Reads only.
import { authenticateRequest } from '../../lib/sales-agent/auth.mjs';
import { json, rpc, countryOf } from '../../lib/free-gen/server.mjs';

export async function handler(event, deps = {}) {
  if (event.httpMethod === 'OPTIONS') return json(204, {});
  if (event.httpMethod !== 'GET') return json(405, { error: 'method_not_allowed' });
  try {
    const user = await (deps.authenticate || authenticateRequest)(event);
    if (!user) return json(401, { error: 'authentication_required' });
    const status = await rpc('free_gen_status', { p_user: user.id, p_country: countryOf(event) }, deps.request);
    return json(200, status || {});
  } catch (error) {
    console.error('free gen status failed', { message: error?.message });
    return json(500, { error: 'free_gen_status_failed' });
  }
}
