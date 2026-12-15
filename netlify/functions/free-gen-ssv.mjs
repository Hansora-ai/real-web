// Google AdMob calls this after a rewarded ad was watched to the end (server-side verification).
// AdMob → the rewarded ad unit → Server-side verification → callback URL:
//   https://hansora.co/.netlify/functions/free-gen-ssv
// The reward is added only when Google's signature is valid (lib/free-gen/ssv.mjs), the ticket (custom_data)
// belongs to this person (user_id), is unused, the ad unit is ours, and the daily limit allows it.
// Answers 200 for every callback Google signed (even when nothing is added), so Google does not retry it;
// 403 for an invalid signature; 500 only when our server failed, so Google retries (up to 5 times).
import { verifyCallback, diagnoseSignature } from '../../lib/free-gen/ssv.mjs';
import { UUID, rpc } from '../../lib/free-gen/server.mjs';

const text = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }, body });

// The query string exactly as Google sent it (order and encoding matter for the signature).
export function rawQueryOf(event = {}) {
  if (typeof event.rawQuery === 'string' && event.rawQuery) return event.rawQuery;
  if (event.rawUrl) { const i = String(event.rawUrl).indexOf('?'); if (i >= 0) return String(event.rawUrl).slice(i + 1); }
  return '';
}

export async function handler(event, deps = {}) {
  if (event.httpMethod !== 'GET') return text(405, 'method not allowed');
  const raw = rawQueryOf(event);
  let checked;
  try { checked = await verifyCallback(raw, deps); }
  catch (error) { console.error('free gen ssv: keys unavailable', { message: error?.message }); return text(500, 'keys unavailable'); }
  if (!checked.ok) {
    // The exact text received is logged only for rejected calls, to find what changed it (Google-signed values only:
    // ids, ad unit, reward, timestamp; never anything secret).
    const diagnosis = checked.reason === 'bad_signature' ? diagnoseSignature(checked.parts, checked.key) : null;
    console.warn('free gen ssv rejected', { reason: checked.reason, raw: raw.slice(0, 1500), raw_url_query: String(event.rawUrl || '').split('?').slice(1).join('?').slice(0, 1500), diagnosis });
    return text(403, 'invalid');
  }

  const p = checked.params;
  const offer = p.get('custom_data') || '';
  const userId = p.get('user_id') || '';
  const transaction = p.get('transaction_id') || '';
  const adUnit = p.get('ad_unit') || '';
  const log = { transaction, adUnit, network: p.get('ad_network') || '' };
  // Signed by Google but not one of our tickets (for example AdMob's own test of the URL): nothing to add.
  if (!UUID.test(offer) || !UUID.test(userId) || !transaction) { console.log('free gen ssv: no ticket', log); return text(200, 'ok'); }
  try {
    const result = await rpc('free_gen_grant', { p_transaction: transaction, p_offer: offer, p_user: userId, p_ad_unit: adUnit, p_ad_network: p.get('ad_network') || null }, deps.request);
    if (!result || !result.ok) console.warn('free gen ssv: not granted', { ...log, reason: result && result.reason });
    else console.log('free gen ssv: granted', { ...log, kind: result.kind, duplicate: !!result.duplicate });
    return text(200, 'ok');
  } catch (error) {
    console.error('free gen ssv failed', { ...log, message: error?.message });
    return text(500, 'error');
  }
}
