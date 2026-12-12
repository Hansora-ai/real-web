import test from 'node:test';
import assert from 'node:assert/strict';
import { tokenState, usableInstagramToken, renewInstagramToken, TOKEN_EXPIRED_CODE } from '../../lib/automation/instagram-token.mjs';
import { refreshInstagramTokens } from '../../netlify/functions/automation-instagram-token-refresh.mjs';

const DAY = 86_400_000;
const now = Date.parse('2026-12-09T12:00:00Z');
const at = days => new Date(now + days * DAY).toISOString();
const account = { id: 'res-1', business_id: 'biz-1', provider_resource_id: 'ig-1', safe_config: { username: 'shop' } };

function fakes(extra = {}) {
  const updates = [], upserts = [];
  return {
    updates, upserts,
    d: {
      decryptSecret: credential => credential.token,
      encryptSecret: value => ({ encrypted_secret: `enc:${value}` }),
      serviceUpdate: async (table, query, value) => { updates.push({ table, query, value }); return [{}]; },
      serviceUpsert: async (table, conflict, value) => { upserts.push({ table, value }); return value; },
      refreshInstagramToken: async () => ({ accessToken: 'new-token', expiresIn: 60 * 86400 }),
      getInstagramProfile: async () => ({ id: 'ig-1' }),
      ...extra
    }
  };
}

test('token states: expired, due within the window, ok, unknown', () => {
  assert.equal(tokenState({ expires_at: at(-1) }, now), 'expired');
  assert.equal(tokenState({ expires_at: at(10) }, now), 'due');
  assert.equal(tokenState({ expires_at: at(40) }, now), 'ok');
  assert.equal(tokenState({ expires_at: null }, now), 'unknown');
});

test('an expired token flags the Instagram connections and stops processing', async () => {
  const { d, updates } = fakes();
  await assert.rejects(usableInstagramToken({ account, credential: { token: 'old', expires_at: at(-2) }, now }, d), new RegExp(TOKEN_EXPIRED_CODE));
  assert.equal(updates[0].table, 'automation_channel_connections');
  assert.match(updates[0].query, /instagram_dm,instagram_comments/);
  assert.equal(updates[0].value.last_error_code, TOKEN_EXPIRED_CODE);
});

test('a token close to expiry is renewed before use and saved for 60 more days', async () => {
  const { d, upserts, updates } = fakes();
  const token = await usableInstagramToken({ account, credential: { token: 'old', expires_at: at(3) }, now }, d);
  assert.equal(token, 'new-token');
  assert.equal(upserts[0].value.encrypted_secret, 'enc:new-token');
  assert.equal(upserts[0].value.expires_at, at(60));
  assert.ok(updates.some(update => update.table === 'automation_channel_connections' && update.value.last_error_code === null));
});

test('a healthy token is used as is; a failed renewal still uses the current token', async () => {
  const { d, upserts } = fakes({ refreshInstagramToken: async () => { throw new Error('instagram_token_refresh_failed'); } });
  assert.equal(await usableInstagramToken({ account, credential: { token: 'cur', expires_at: at(40) }, now }, d), 'cur');
  assert.equal(await usableInstagramToken({ account, credential: { token: 'cur', expires_at: at(2) }, now }, d), 'cur');
  assert.equal(upserts.length, 0);
});

test('Meta "invalid token" flags reconnect only when the token itself no longer works', async () => {
  const invalid = () => Object.assign(new Error('instagram_token_refresh_failed'), { providerStatus: 400, providerDetails: { code: 190 } });
  const young = fakes({ refreshInstagramToken: async () => { throw invalid(); } });
  await assert.rejects(renewInstagramToken({ account, credential: { token: 't', expires_at: at(59) }, now }, young.d));
  assert.equal(young.updates.length, 0);
  const dead = fakes({ refreshInstagramToken: async () => { throw invalid(); }, getInstagramProfile: async () => { throw Object.assign(new Error('x'), { providerStatus: 400 }); } });
  await assert.rejects(renewInstagramToken({ account, credential: { token: 't', expires_at: at(5) }, now }, dead.d));
  assert.equal(dead.updates[0].value.last_error_code, TOKEN_EXPIRED_CODE);
});

test('the daily job renews due tokens, flags expired ones and skips healthy ones', async () => {
  const credentials = { a: { token: 'a', expires_at: at(10) }, b: { token: 'b', expires_at: at(-1) }, c: { token: 'c', expires_at: at(50) } };
  const renewed = [], expired = [];
  const results = await refreshInstagramTokens({
    now,
    rows: value => value,
    supabaseRequest: async () => [{ id: 'a', business_id: 'A' }, { id: 'b', business_id: 'B' }, { id: 'c', business_id: 'C' }],
    first: async path => credentials[/provider_resource_id=eq\.(\w)/.exec(path)[1]],
    renewInstagramToken: async ({ account }) => { renewed.push(account.id); return { expiresAt: at(60) }; },
    markInstagramTokenExpired: async businessId => { expired.push(businessId); }
  });
  assert.deepEqual(renewed, ['a']);
  assert.deepEqual(expired, ['B']);
  assert.deepEqual(results.map(item => item.action), ['renewed', 'expired']);
});
