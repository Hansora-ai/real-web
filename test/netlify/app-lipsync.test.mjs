// Lipsync Avatar in the phone app: only credits bought in the app may pay for it, OpenAI checks the photo, and the
// existing submitter (run-heygen-avatar.js) is only reached after every check passed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAppLipsync, decide, lipsyncUsed, splitPayments } from '../../netlify/functions/app-lipsync.mjs';

const APP = (credits, id = '1') => ({ transaction_id: `app:play_store:${id}`, credits });
const WEB = (credits, id = '1') => ({ transaction_id: `creem_${id}`, credits });
const CHARGED = (cost, extra = {}) => ({ meta: { charged: true, charged_cost: cost, status: 'processing', ...extra } });

function setup({ payments = [], generations = [], uid = 'user-1', existing = false, moderation = { ok: true }, cost = 7.7, failPayments = false } = {}) {
  const calls = { submit: 0, moderate: [] };
  const deps = {
    verifyUser: async (token) => (token === 'good-token' ? uid : ''),
    existingRun: async () => existing,
    payments: async () => { if (failPayments) throw new Error('supabase_500'); return payments; },
    generations: async () => generations,
    quoteCost: () => cost,
    moderate: async (input) => { calls.moderate.push(input); return moderation; },
    submit: async () => { calls.submit += 1; return { statusCode: 200, body: JSON.stringify({ submitted: true, run_id: 'run-1' }) }; }
  };
  const call = (body = {}, token = 'good-token') => handleAppLipsync({
    httpMethod: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify({ uid: 'user-1', run_id: 'run-1', model: 'avatar_v', imageUrl: 'https://db.test/storage/v1/object/public/u/face.png', audioUrl: 'https://db.test/a.mp3', duration_seconds: 10.2, ...body })
  }, deps).then((res) => ({ status: res.statusCode, ...JSON.parse(res.body) }));
  return { calls, call };
}

test('no purchase in the app: refused before the content check and before anything is spent', async () => {
  for (const payments of [[], [WEB(500)]]) {
    const { calls, call } = setup({ payments });
    const result = await call();
    assert.equal(result.submitted, false);
    assert.equal(result.error, 'app_purchase_required');
    assert.equal(calls.submit, 0);
    assert.equal(calls.moderate.length, 0);
  }
});

test('purchases in the app only: the photo is checked by OpenAI, then the normal submitter runs', async () => {
  const { calls, call } = setup({ payments: [APP(90), APP(200, '2')], generations: [CHARGED(500)] });
  const result = await call();
  assert.equal(result.submitted, true);
  assert.equal(calls.submit, 1);
  assert.deepEqual(calls.moderate, [{ prompt: '', imageUrls: ['https://db.test/storage/v1/object/public/u/face.png'] }]);
});

test('purchases in the app and on the website: only what was bought in the app, minus earlier Lipsync use', async () => {
  const payments = [APP(90), WEB(510)];
  const generations = [CHARGED(70), CHARGED(5, { refunded: true }), { meta: { status: 'processing', cost: 10 } }, { meta: { status: 'failed', cost: 40 } }];
  // 90 bought in the app - 70 charged - 10 waiting to be charged = 10 left.
  const allowed = setup({ payments, generations, cost: 10 });
  assert.equal((await allowed.call()).submitted, true);
  const refused = setup({ payments, generations, cost: 10.5 });
  const result = await refused.call();
  assert.equal(result.error, 'app_credits_limit');
  assert.equal(result.available, 10);
  assert.equal(result.needed, 10.5);
  assert.equal(refused.calls.submit, 0);
  assert.equal(refused.calls.moderate.length, 0);
});

test('the content check fails closed: blocked or unavailable means nothing is submitted', async () => {
  for (const moderation of [{ ok: false, status: 422, message: 'blocked' }, { ok: false, status: 503, message: 'down' }]) {
    const { calls, call } = setup({ payments: [APP(90)], moderation });
    const result = await call();
    assert.equal(result.status, moderation.status);
    assert.equal(result.submitted, false);
    assert.equal(result.code, moderation.status === 503 ? 'MODERATION_UNAVAILABLE' : 'CONTENT_POLICY_BLOCKED');
    assert.equal(calls.submit, 0);
  }
});

test('wrong sign-in, a run that already exists, or a database error: nothing is submitted', async () => {
  const wrong = setup({ payments: [APP(90)] });
  assert.equal((await wrong.call({}, 'bad-token')).error, 'auth_mismatch');
  const existing = setup({ payments: [APP(90)], existing: true });
  assert.equal((await existing.call()).error, 'run_exists');
  const broken = setup({ failPayments: true });
  assert.equal((await broken.call()).error, 'check_failed');
  for (const s of [wrong, existing, broken]) assert.equal(s.calls.submit, 0);
});

test('helpers: app purchases are the "app:" payments; Lipsync use skips refunded and failed runs', () => {
  assert.deepEqual(splitPayments([APP(90), APP(10.5, '2'), WEB(200)]), { appCredits: 100.5, appCount: 2, websiteCount: 1 });
  assert.equal(lipsyncUsed([CHARGED(3.5), CHARGED(2, { refunded: 'true' }), { meta: { status: 'failed', charged: true, charged_cost: 9 } }]), 3.5);
  assert.deepEqual(decide({ payments: [APP(1)], generations: [], cost: 999 }), { ok: true });
});
