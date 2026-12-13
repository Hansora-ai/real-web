// Google AdMob rewarded ads: server-side verification (SSV) of the reward callback.
// Docs: https://developers.google.com/admob/android/ssv (same for iOS).
//  - The signed message is the raw query string from the start up to, NOT including, "&signature=".
//    It is used exactly as received (still URL-encoded, same order).
//  - The last two parameters are always signature and key_id, in that order.
//  - Signature: ECDSA with SHA-256, DER encoded, sent as URL-safe base64.
//  - Public keys: https://gstatic.com/admob/reward/verifier-keys.json ({"keys":[{"keyId","pem","base64"}]}),
//    cached for at most 24 hours (Google rotates them).
import { createPublicKey, verify } from 'node:crypto';

export const KEYS_URL = 'https://gstatic.com/admob/reward/verifier-keys.json';
const KEYS_MAX_AGE_MS = 12 * 60 * 60 * 1000; // well under Google's 24-hour limit
const UNKNOWN_KEY_REFETCH_MS = 60 * 1000;     // a new key id: fetch the list again, at most once a minute

let cache = { at: 0, keys: new Map(), lastForced: 0 };
export function resetKeyCache() { cache = { at: 0, keys: new Map(), lastForced: 0 }; }

export function parseKeys(json) {
  const keys = new Map();
  for (const k of (json && Array.isArray(json.keys)) ? json.keys : []) {
    if (k == null || k.keyId == null || !k.pem) continue;
    try { keys.set(String(k.keyId), createPublicKey(String(k.pem))); } catch (_) { /* skip a bad entry */ }
  }
  return keys;
}

async function loadKeys(fetchImpl, now) {
  const response = await fetchImpl(KEYS_URL, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`admob_keys_http_${response.status}`);
  const keys = parseKeys(await response.json());
  if (!keys.size) throw new Error('admob_keys_empty');
  cache = { at: now, keys, lastForced: cache.lastForced };
}

export async function getKey(keyId, { fetchImpl = fetch, now = Date.now() } = {}) {
  if (!cache.keys.size || now - cache.at > KEYS_MAX_AGE_MS) await loadKeys(fetchImpl, now);
  let key = cache.keys.get(String(keyId));
  if (!key && now - cache.lastForced > UNKNOWN_KEY_REFETCH_MS) {
    cache.lastForced = now;
    await loadKeys(fetchImpl, now);
    key = cache.keys.get(String(keyId));
  }
  return key || null;
}

// Splits the raw query string into the signed message, the signature and the key id.
// Returns null when it does not have the shape Google sends.
export function splitSignedQuery(rawQuery) {
  const raw = String(rawQuery || '').replace(/^\?/, '');
  const at = raw.lastIndexOf('&signature=');
  if (at <= 0) return null;
  const message = raw.slice(0, at);
  const tail = new URLSearchParams(raw.slice(at + 1));
  const names = [...tail.keys()];
  if (names.length !== 2 || names[0] !== 'signature' || names[1] !== 'key_id') return null;
  const signature = tail.get('signature') || '';
  const keyId = tail.get('key_id') || '';
  if (!signature || !/^\d+$/.test(keyId)) return null;
  return { message, signature, keyId, params: new URLSearchParams(message) };
}

export function decodeSignature(value) {
  const b64 = String(value).replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(b64 + '='.repeat((4 - (b64.length % 4)) % 4), 'base64');
}

// { ok: true, params } only when Google's signature is valid for this exact query string.
export async function verifyCallback(rawQuery, deps = {}) {
  const parts = splitSignedQuery(rawQuery);
  if (!parts) return { ok: false, reason: 'bad_shape' };
  const key = await getKey(parts.keyId, deps);
  if (!key) return { ok: false, reason: 'unknown_key' };
  let valid = false;
  try {
    valid = verify('sha256', Buffer.from(parts.message, 'utf8'), { key, dsaEncoding: 'der' }, decodeSignature(parts.signature));
  } catch (_) { valid = false; }
  return valid ? { ok: true, params: parts.params } : { ok: false, reason: 'bad_signature', parts, key };
}

// Diagnosis only (never used to accept a callback): when Google's signature does not match, which nearby version
// of the text would it match? Tells us how the query string was changed on its way to this function.
export function diagnoseSignature(parts, key) {
  const sig = decodeSignature(parts.signature);
  const tries = {
    decoded: () => decodeURIComponent(parts.message.replace(/\+/g, ' ')),
    decoded_keep_plus: () => decodeURIComponent(parts.message),
    reencoded: () => new URLSearchParams(parts.message).toString(),
    no_empty: () => parts.message.split('&').filter((kv) => !/=$/.test(kv)).join('&')
  };
  const matches = [];
  for (const [name, make] of Object.entries(tries)) {
    try { if (verify('sha256', Buffer.from(make(), 'utf8'), { key, dsaEncoding: 'der' }, sig)) matches.push(name); } catch (_) {}
  }
  return { matches, signature_bytes: sig.length, signature_first_byte: sig[0] };
}
