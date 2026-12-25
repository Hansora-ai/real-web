// The first-purchase offer for the signed-in person in the phone app (lib/business/app-offer.mjs).
// GET → what to show; GET ?start=1 (sent by the app's pricing page) starts the 8 hours. Buying is checked again by the
// server when the store reports the payment (revenuecat-webhook).
import { authenticateRequest } from '../../lib/sales-agent/auth.mjs';
import { json } from '../../lib/free-gen/server.mjs';
import { config, db } from '../../lib/business/chatgpt-offer.mjs';
import { appOfferView } from '../../lib/business/app-offer.mjs';

export async function handler(event, deps = {}) {
  if (event.httpMethod === 'OPTIONS') return json(204, {});
  if (event.httpMethod !== 'GET') return json(405, { error: 'method_not_allowed' });
  let user = null;
  try { user = await (deps.authenticate || authenticateRequest)(event); } catch (_) {}
  if (!user) return json(401, { error: 'authentication_required' });
  try {
    const cfg = config(deps.env || process.env);
    const start = String((event.queryStringParameters || {}).start || '') === '1';
    return json(200, await appOfferView({ cfg, store: deps.store || db(cfg), userId: user.id, start }));
  } catch (error) {
    console.error('app offer failed', { message: error?.message });
    return json(200, { show: false }); // the app works without the offer
  }
}
