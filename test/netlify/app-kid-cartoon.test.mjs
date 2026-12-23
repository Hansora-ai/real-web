// Kid Cartoon: phone app only, only credits bought in the app, OpenAI check (fail closed), never Creem.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { handleAppKidCartoon } from '../../lib/app-credits/kid-cartoon.mjs';
import { APP_ONLY_PROVIDERS } from '../../lib/app-credits/app-only.mjs';
import { isModeratedGenerator } from '../../lib/content-safety/creem-moderation.mjs';

const APP = { transaction_id: 'app:play_store:1', credits: 90 };
const WEB = { transaction_id: 'creem_1', credits: 510 };
const used = (cost) => ({ meta: { charged: true, charged_cost: cost, status: 'done' } });
async function call({ payments = [APP], generations = [], moderation = { ok: true }, body = {}, headers = {}, cost = 10, existing = false } = {}) {
  const seen = { submit: [], moderate: [] };
  const res = await handleAppKidCartoon({ httpMethod: 'POST', headers: { authorization: 'Bearer good', ...headers },
    body: JSON.stringify({ uid: 'u', run_id: 'run-1', prompt: 'playing with a puppy', image_urls: ['https://x/1', 'https://x/2', 'https://x/3', 'https://x/4', 'https://x/5'], ...body }) }, {
    verifyUser: async (t) => (t === 'good' ? 'u' : ''), existingRun: async () => existing, payments: async () => payments, generations: async () => generations,
    quoteCost: () => cost, moderate: async (i) => { seen.moderate.push(i); return moderation; },
    submit: async (e) => { seen.submit.push(JSON.parse(e.body)); return { statusCode: 201, body: '{"ok":true}' }; } });
  return { status: res.statusCode, ...JSON.parse(res.body), seen };
}

test('website-bought credits can never pay for it', async () => {
  for (const payments of [[], [WEB]]) {
    const r = await call({ payments });
    assert.equal(r.error, 'app_purchase_required');
    assert.match(r.message, /Nothing was charged/);
    assert.equal(r.seen.submit.length + r.seen.moderate.length, 0);
  }
  const mixed = await call({ payments: [APP, WEB], generations: [used(85)] });
  assert.equal(mixed.error, 'app_credits_limit');
  assert.match(mixed.message, /50⚡/);
  assert.equal(mixed.seen.submit.length, 0);
});

test('app buyer: the text and every photo that is sent are checked first, then it runs', async () => {
  const r = await call();
  assert.equal(r.ok, true);
  assert.equal(r.seen.moderate[0].prompt, 'playing with a puppy');
  assert.equal(r.seen.moderate[0].imageUrls.length, 4);
  assert.deepEqual(r.seen.submit[0].image_urls, r.seen.moderate[0].imageUrls);
});

test('fails closed, and refuses the website, a wrong sign-in and a repeated run', async () => {
  for (const status of [422, 503]) assert.equal((await call({ moderation: { ok: false, status, message: 'no' } })).seen.submit.length, 0);
  assert.equal((await call({ headers: { origin: 'https://hansora.co' } })).status, 410);
  assert.equal((await call({ headers: { authorization: 'Bearer bad' } })).error, 'auth_mismatch');
  assert.equal((await call({ existing: true })).error, 'run_exists');
});

test('Lipsync and Kid Cartoon share one limit; nothing goes to Creem, also through the old address', async () => {
  assert.ok(APP_ONLY_PROVIDERS.includes('Kid Cartoon Studio') && APP_ONLY_PROVIDERS.includes('heygen-avatar-iv'));
  assert.equal(isModeratedGenerator('run-kid-cartoon-seedance-2'), false);
  const old = await readFile(new URL('../../netlify/functions/run-kid-cartoon-seedance-2.js', import.meta.url), 'utf8');
  assert.match(old, /handleAppKidCartoon/);
  assert.doesNotMatch(old, /kie\.ai|fetch\(/);
});
