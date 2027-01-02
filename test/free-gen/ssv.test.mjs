// AdMob server-side verification and the free generations functions (no network, no database).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { verifyCallback, splitSignedQuery, resetKeyCache, KEYS_URL, diagnoseSignature } from '../../lib/free-gen/ssv.mjs';
import { handler as ssvHandler, rawQueryOf } from '../../netlify/functions/free-gen-ssv.mjs';
import { handler as offerHandler } from '../../netlify/functions/free-gen-offer.mjs';
import { handler as statusHandler } from '../../netlify/functions/free-gen-status.mjs';
import { countryOf } from '../../lib/free-gen/server.mjs';

// A key pair like Google's (ECDSA P-256), published the way Google publishes its keys.
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const KEY_ID = '3335741209';
const keysJson = { keys: [{ keyId: Number(KEY_ID), pem: publicKey.export({ type: 'spki', format: 'pem' }), base64: '' }] };
let keyFetches = 0;
const fetchKeys = async (url) => { assert.equal(url, KEYS_URL); keyFetches++; return { ok: true, json: async () => keysJson }; };
const webSafe = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const OFFER = '0b8a6c1e-2f3d-4a5b-9c7d-112233445566';
const USER = '9f1e2d3c-4b5a-4968-8776-aabbccddeeff';
function signedQuery({ customData = OFFER, userId = USER, keyId = KEY_ID, transaction = '18fa792de1bca816048293fc71035638', adUnit = 'ca-app-pub-1234/5678' } = {}) {
  const parts = [`ad_network=5450213213286189855`, `ad_unit=${encodeURIComponent(adUnit)}`];
  if (customData != null) parts.push(`custom_data=${encodeURIComponent(customData)}`);
  parts.push('reward_amount=1', 'reward_item=Reward', 'timestamp=1765550000000', `transaction_id=${transaction}`);
  if (userId != null) parts.push(`user_id=${userId}`);
  const message = parts.join('&');
  // Like Google: the signature covers the URL-decoded text; the query is sent encoded.
  const signature = webSafe(sign('sha256', Buffer.from(decodeURIComponent(message.replace(/\+/g, ' '))), { key: privateKey, dsaEncoding: 'der' }));
  return `${message}&signature=${signature}&key_id=${keyId}`;
}

beforeEach(() => { resetKeyCache(); keyFetches = 0; });

test('a query signed with the published key is valid; params decoded after verifying', async () => {
  const r = await verifyCallback(signedQuery(), { fetchImpl: fetchKeys });
  assert.equal(r.ok, true);
  assert.equal(r.params.get('custom_data'), OFFER);
  assert.equal(r.params.get('ad_unit'), 'ca-app-pub-1234/5678');
});

test('any change to the signed part fails', async () => {
  const q = signedQuery().replace('reward_amount=1', 'reward_amount=9');
  const r = await verifyCallback(q, { fetchImpl: fetchKeys });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'bad_signature');
  assert.equal(r.params, undefined);
  const q2 = signedQuery().replace(`user_id=${USER}`, 'user_id=00000000-0000-4000-8000-000000000000');
  assert.equal((await verifyCallback(q2, { fetchImpl: fetchKeys })).ok, false);
});

test('reordered parameters fail (the exact received string is what is signed)', async () => {
  const [msg, tail] = signedQuery().split('&signature=');
  const p = msg.split('&'); [p[0], p[1]] = [p[1], p[0]];
  assert.equal((await verifyCallback(p.join('&') + '&signature=' + tail, { fetchImpl: fetchKeys })).ok, false);
});

test('unknown key id, missing signature, or signature/key_id not last are refused', async () => {
  assert.equal((await verifyCallback(signedQuery({ keyId: '42' }), { fetchImpl: fetchKeys })).reason, 'unknown_key');
  assert.equal((await verifyCallback('ad_unit=x&user_id=y', { fetchImpl: fetchKeys })).reason, 'bad_shape');
  const q = signedQuery();
  const moved = q.replace(/&key_id=\d+$/, '') + '&extra=1&key_id=' + KEY_ID;
  assert.equal(splitSignedQuery(moved), null);
});

test('keys are cached, not fetched for every callback', async () => {
  await verifyCallback(signedQuery(), { fetchImpl: fetchKeys });
  await verifyCallback(signedQuery({ transaction: 'abc' }), { fetchImpl: fetchKeys });
  assert.equal(keyFetches, 1);
});

test('raw query is taken exactly as received', () => {
  assert.equal(rawQueryOf({ rawQuery: 'a=1&b=%2F' }), 'a=1&b=%2F');
  assert.equal(rawQueryOf({ rawUrl: 'https://hansora.co/x?a=1&b=2' }), 'a=1&b=2');
});

const ssv = (query, rpcResult, calls = []) => ssvHandler({ httpMethod: 'GET', rawQuery: query },
  { fetchImpl: fetchKeys, request: async (path, opts) => { calls.push({ path, body: opts.body }); return rpcResult; } });

test('callback: valid signature grants through the database once, answers 200', async () => {
  const calls = [];
  const r = await ssv(signedQuery(), { ok: true, kind: 'image', images_added: 2 }, calls);
  assert.equal(r.statusCode, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/rest/v1/rpc/free_gen_grant');
  assert.deepEqual(calls[0].body, { p_transaction: '18fa792de1bca816048293fc71035638', p_offer: OFFER, p_user: USER, p_ad_unit: 'ca-app-pub-1234/5678', p_ad_network: '5450213213286189855' });
});

test('callback: bad signature → 403 and the database is never called', async () => {
  const calls = [];
  const r = await ssv(signedQuery().replace('reward_amount=1', 'reward_amount=5'), { ok: true }, calls);
  assert.equal(r.statusCode, 403);
  assert.equal(calls.length, 0);
});

test('callback: signed but no ticket (e.g. AdMob URL test) → 200, nothing granted', async () => {
  const calls = [];
  const r = await ssv(signedQuery({ customData: null, userId: null }), { ok: true }, calls);
  assert.equal(r.statusCode, 200);
  assert.equal(calls.length, 0);
});

test('callback: refused by the database (limit, used ticket) still 200 so Google does not retry', async () => {
  const r = await ssv(signedQuery(), { ok: false, reason: 'daily_limit' });
  assert.equal(r.statusCode, 200);
});

test('callback: database down → 500 so Google retries', async () => {
  const r = await ssvHandler({ httpMethod: 'GET', rawQuery: signedQuery() }, { fetchImpl: fetchKeys, request: async () => { throw new Error('down'); } });
  assert.equal(r.statusCode, 500);
});

test('offer: needs sign-in and a valid kind; passes the reason when refused', async () => {
  const noUser = await offerHandler({ httpMethod: 'POST', body: '{"kind":"image"}', headers: {} }, { authenticate: async () => null });
  assert.equal(noUser.statusCode, 401);
  const deps = (result) => ({ authenticate: async () => ({ id: USER }), request: async () => result });
  assert.equal((await offerHandler({ httpMethod: 'POST', body: '{"kind":"coins"}', headers: {} }, deps({}))).statusCode, 400);
  const off = await offerHandler({ httpMethod: 'POST', body: '{"kind":"video"}', headers: {} }, deps({ ok: false, reason: 'off' }));
  assert.equal(off.statusCode, 409); assert.equal(JSON.parse(off.body).error, 'off');
  const ok = await offerHandler({ httpMethod: 'POST', body: '{"kind":"video","platform":"android"}', headers: { 'x-country': 'am' } }, deps({ ok: true, offer: OFFER }));
  assert.deepEqual(JSON.parse(ok.body), { ok: true, offer: OFFER, user_id: USER });
});

test('status: needs sign-in; GET only', async () => {
  assert.equal((await statusHandler({ httpMethod: 'GET', headers: {} }, { authenticate: async () => null })).statusCode, 401);
  assert.equal((await statusHandler({ httpMethod: 'POST', headers: {} }, {})).statusCode, 405);
  const r = await statusHandler({ httpMethod: 'GET', headers: {} }, { authenticate: async () => ({ id: USER }), request: async () => ({ enabled: false, images: 0 }) });
  assert.deepEqual(JSON.parse(r.body), { enabled: false, images: 0 });
});

test('country from Netlify headers', () => {
  assert.equal(countryOf({ headers: { 'x-country': 'am' } }), 'AM');
  assert.equal(countryOf({ headers: { 'x-nf-geo': Buffer.from(JSON.stringify({ country: { code: 'in' } })).toString('base64') } }), 'IN');
  assert.equal(countryOf({ headers: {} }), null);
});

test('a callback shaped exactly like AdMob\'s real one ("free+generation" signed as "free generation") is valid', async () => {
  const signedText = `ad_network=5450213213286189855&ad_unit=1234567890&reward_amount=1&reward_item=free generation&timestamp=1797156777576&transaction_id=123456789&user_id=${USER}&custom_data=${OFFER}`;
  const signature = webSafe(sign('sha256', Buffer.from(signedText), { key: privateKey, dsaEncoding: 'der' }));
  const received = signedText.replace('free generation', 'free+generation') + `&signature=${signature}&key_id=${KEY_ID}`;
  const r = await verifyCallback(received, { fetchImpl: fetchKeys });
  assert.equal(r.ok, true);
  assert.equal(r.params.get('reward_item'), 'free generation');
  assert.equal(r.params.get('custom_data'), OFFER);
  assert.equal(r.params.get('user_id'), USER);
});

test('a signature over the still-encoded text is refused, and the diagnosis says so', async () => {
  const encoded = `ad_network=1&ad_unit=1234567890&reward_amount=1&reward_item=free+generation&timestamp=1&transaction_id=abc`;
  const signature = webSafe(sign('sha256', Buffer.from(encoded), { key: privateKey, dsaEncoding: 'der' }));
  const r = await verifyCallback(`${encoded}&signature=${signature}&key_id=${KEY_ID}`, { fetchImpl: fetchKeys });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'bad_signature');
  const d = diagnoseSignature(r.parts, r.key).matches;
  assert.ok(d.includes('raw'));
  assert.ok(!d.includes('decoded'));
  const res = await ssvHandler({ httpMethod: 'GET', rawQuery: `${encoded}&signature=${signature}&key_id=${KEY_ID}` }, { fetchImpl: fetchKeys, request: async () => { throw new Error('must not reach the database'); } });
  assert.equal(res.statusCode, 403);
});

test('re-encoding a genuine callback cannot hide or change what Google signed', async () => {
  // "%26" decodes to "&": the signed text is the same, but a raw-string parser would see different parameters.
  const signedText = `ad_network=1&ad_unit=1234567890&custom_data=${OFFER}&reward_amount=1&reward_item=x&timestamp=1&transaction_id=t1&user_id=${USER}`;
  const signature = webSafe(sign('sha256', Buffer.from(signedText), { key: privateKey, dsaEncoding: 'der' }));
  const tampered = signedText.replace('&user_id=', '%26user_id=') + `&signature=${signature}&key_id=${KEY_ID}`;
  const r = await verifyCallback(tampered, { fetchImpl: fetchKeys });
  assert.equal(r.ok, true);
  assert.equal(r.params.get('user_id'), USER); // read from the signed text, not the raw string
  // A repeated name is never accepted.
  const dupText = `ad_unit=1&user_id=${USER}&user_id=00000000-0000-4000-8000-000000000000&transaction_id=t`;
  const dupSig = webSafe(sign('sha256', Buffer.from(dupText), { key: privateKey, dsaEncoding: 'der' }));
  assert.equal((await verifyCallback(`${dupText}&signature=${dupSig}&key_id=${KEY_ID}`, { fetchImpl: fetchKeys })).ok, false);
});

test('the key is never wrapped in an options object: Cloudflare refuses a KeyObject there and every ad reward was lost', async () => {
  const { readFile } = await import('node:fs/promises');
  const code = await readFile(new URL('../../lib/free-gen/ssv.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(code, /dsaEncoding/);
});
