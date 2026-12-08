// Creem Customer Credits: wallet debits carry moderation IDs, purchases are credited once, refunds are reversed.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { creemClient, verifyWebhookSignature, toCreemUnits, productForCredits } from '../../lib/payments/creem.mjs';
import { trackSpend } from '../../lib/payments/creem-spend.mjs';
import { debitPending, reverseRefunded } from '../../lib/payments/creem-sync.mjs';
import { handleCheckoutCompleted, handleRefundCreated } from '../../lib/payments/creem-webhook.mjs';

function withEnv(vars, fn) {
  const old = {};
  for (const k of Object.keys(vars)) { old[k] = process.env[k]; process.env[k] = vars[k]; }
  return Promise.resolve(fn()).finally(() => { for (const k of Object.keys(vars)) { if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k]; } });
}

test('webhook signatures are HMAC-SHA256 of the raw body', () => {
  const body = '{"eventType":"checkout.completed"}';
  const sig = crypto.createHmac('sha256', 'whsec').update(body).digest('hex');
  assert.equal(verifyWebhookSignature(body, sig, 'whsec'), true);
  assert.equal(verifyWebhookSignature(body + ' ', sig, 'whsec'), false);
  assert.equal(verifyWebhookSignature(body, sig, ''), false);
  assert.equal(verifyWebhookSignature(body, '', 'whsec'), false);
});

test('Creem units are the credits the site shows (×10), and products map by pack', () => {
  assert.equal(toCreemUnits(90), 900);
  assert.equal(toCreemUnits(1.25), 13);
  assert.equal(productForCredits(90), 'prod_6tudGQlnZSFvFrJuJ7ui39');
  assert.equal(productForCredits(510), 'prod_1WLXlC7FNb56ZiHJTYrKiS');
  assert.equal(productForCredits(45), null, 'the starter pack is only sold as the welcome offer');
  assert.equal(productForCredits(45, { starter: true }), 'prod_1ongULsgmbrzIYb3nVeU5o');
  assert.equal(productForCredits(91), null);
});

test('a wallet debit always carries the moderation ID, and test keys use the sandbox', async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => { calls.push({ url, body: JSON.parse(opts.body) }); return new Response('{"id":"cct_1"}', { status: 200 }); };
  const client = creemClient({ apiKey: 'creem_test_x', fetchImpl });
  await client.debit('cca_1', { amount: 40, moderationId: 'mod_9', reference: 'r', idempotencyKey: 'k' });
  assert.equal(calls[0].url, 'https://test-api.creem.io/v1/customer-credits/accounts/cca_1/debit');
  assert.deepEqual(calls[0].body, { amount: '40', moderation_id: 'mod_9', reference: 'r', idempotency_key: 'k' });
  await assert.rejects(client.debit('cca_1', { amount: 1 }), /debit_needs_moderation_id/);
});

function fakeStore({ account = { account_id: 'cca_1' }, balances = [100, 96] } = {}) {
  const spends = [];
  let i = 0;
  return {
    spends,
    deps: {
      storeConfigured: true,
      resolveUserId: async () => 'u1',
      getAccount: async () => account,
      readCredits: async () => balances[Math.min(i++, balances.length - 1)],
      recordSpend: async row => { spends.push(row); },
    },
  };
}
const ok = body => async () => ({ statusCode: 200, body: JSON.stringify(body) });

test('spend tracking is off unless CREEM_CREDITS is on (or test for test users)', async () => {
  await withEnv({ CREEM_CREDITS: '' }, async () => {
    const s = fakeStore();
    await trackSpend(ok({}), { body: {}, moderationId: 'mod_1', tool: 'run-x' }, s.deps);
    assert.equal(s.spends.length, 0);
  });
  await withEnv({ CREEM_CREDITS: 'test', CREEM_TEST_USER_IDS: 'someone-else' }, async () => {
    const s = fakeStore();
    await trackSpend(ok({}), { body: {}, moderationId: 'mod_1', tool: 'run-x' }, s.deps);
    assert.equal(s.spends.length, 0);
  });
});

test('a generation by a user with a Creem wallet is recorded with its cost and moderation ID', async () => {
  await withEnv({ CREEM_CREDITS: 'test', CREEM_TEST_USER_IDS: 'u1' }, async () => {
    const s = fakeStore({ balances: [100, 96] });
    const res = await trackSpend(ok({ submitted: true }), { body: { run_id: 'r1' }, moderationId: 'mod_1', tool: 'run-kling-26' }, s.deps);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(s.spends, [{ moderationId: 'mod_1', userId: 'u1', accountId: 'cca_1', cost: 4, tool: 'run-kling-26', runId: 'r1' }]);
  });
});

test('a user without a wallet yet is recorded too, so the sync can create their wallet', async () => {
  await withEnv({ CREEM_CREDITS: 'on' }, async () => {
    const none = fakeStore({ account: null, balances: [10, 7] });
    await trackSpend(ok({}), { body: {}, moderationId: 'm', tool: 't' }, none.deps);
    assert.deepEqual(none.spends, [{ moderationId: 'm', userId: 'u1', accountId: null, cost: 3, tool: 't', runId: null }]);
  });
});

test('nothing is recorded on errors, or when the run was already charged', async () => {
  await withEnv({ CREEM_CREDITS: 'on' }, async () => {
    const failed = fakeStore();
    await trackSpend(async () => ({ statusCode: 402, body: '{}' }), { body: {}, moderationId: 'm', tool: 't' }, failed.deps);
    assert.equal(failed.spends.length, 0);
    const already = fakeStore();
    await trackSpend(ok({ already_charged: true }), { body: {}, moderationId: 'm', tool: 't' }, already.deps);
    assert.equal(already.spends.length, 0);
  });
});

test('tracking never breaks a generation, even if the database fails', async () => {
  await withEnv({ CREEM_CREDITS: 'on' }, async () => {
    const s = fakeStore();
    s.deps.getAccount = async () => { throw new Error('db down'); };
    const res = await trackSpend(ok({ submitted: true }), { body: {}, moderationId: 'm', tool: 't' }, s.deps);
    assert.equal(res.statusCode, 200);
  });
});

function syncStore(spends, { refunded = false } = {}) {
  const updates = [];
  return {
    updates,
    pendingSpends: async () => spends,
    debitedSpendsToCheck: async () => spends,
    updateSpend: async (id, fields) => updates.push({ id, ...fields }),
    generationRefunded: async () => refunded,
  };
}
const now = Date.parse('2026-12-05T12:00:00Z');
const spend = (extra = {}) => ({ moderation_id: 'mod_1', account_id: 'cca_1', cost: 4, tool: 'run-x', run_id: 'r1', user_id: 'u1', created_at: '2026-12-05T11:59:00Z', ...extra });

test('pending spends are debited in Creem units with the moderation ID', async () => {
  const debits = [], credits = [];
  const client = { balance: async () => 100, credit: async (acc, c) => credits.push(c), debit: async (acc, d) => { debits.push(d); return { id: 'cct_7' }; } };
  const store = syncStore([spend()]);
  await debitPending({ client, store, now });
  assert.equal(credits.length, 0);
  assert.equal(debits[0].amount, 40);
  assert.equal(debits[0].moderationId, 'mod_1');
  assert.equal(debits[0].idempotencyKey, 'hansora_debit_mod_1');
  assert.deepEqual(store.updates[0], { id: 'mod_1', status: 'debited', debit_id: 'cct_7', debited_units: 40, error: null });
});

test('a short wallet is first topped up with the Hansora balance, then the full cost is debited', async () => {
  const debits = [], credits = [];
  const client = { balance: async () => 25, credit: async (acc, c) => credits.push(c), debit: async (acc, d) => { debits.push(d); return { id: 'cct_8' }; } };
  await debitPending({ client, store: syncStore([spend()]), now });
  assert.deepEqual(credits, [{ amount: 15, reference: 'hansora_balance:mod_1', idempotencyKey: 'hansora_topup_mod_1' }]);
  assert.equal(debits[0].amount, 40);
});

test('an empty wallet, an old moderation ID or a refused debit is never retried forever', async () => {
  const empty = syncStore([spend({ cost: 0.01 })]);
  await debitPending({ client: { balance: async () => 0 }, store: empty, now });
  assert.equal(empty.updates[0].status, 'no_creem_balance');

  const old = syncStore([spend({ created_at: '2026-12-04T10:00:00Z' })]);
  await debitPending({ client: { balance: async () => 100 }, store: old, now });
  assert.equal(old.updates[0].status, 'expired');

  const refused = syncStore([spend()]);
  const err = Object.assign(new Error('creem_http_422'), { status: 422, code: 'moderation_expired' });
  await debitPending({ client: { balance: async () => 100, credit: async () => {}, debit: async () => { throw err; } }, store: refused, now });
  assert.equal(refused.updates[0].status, 'failed');

  const flaky = syncStore([spend()]);
  const down = Object.assign(new Error('creem_http_503'), { status: 503 });
  await debitPending({ client: { balance: async () => 100, credit: async () => {}, debit: async () => { throw down; } }, store: flaky, now });
  assert.equal(flaky.updates[0].status, 'pending');
  assert.equal(flaky.updates[0].attempts, 1);
});

test('the debit of a refunded generation is reversed once', async () => {
  const reversals = [];
  const client = { reverse: async (acc, r) => reversals.push(r) };
  const store = syncStore([spend({ debit_id: 'cct_7' })], { refunded: true });
  await reverseRefunded({ client, store, now });
  assert.deepEqual(reversals, [{ transactionId: 'cct_7', idempotencyKey: 'hansora_reverse_mod_1' }]);
  assert.equal(store.updates[0].status, 'reversed');

  const kept = syncStore([spend({ debit_id: 'cct_7' })], { refunded: false });
  const none = [];
  await reverseRefunded({ client: { reverse: async () => none.push(1) }, store: kept, now });
  assert.equal(none.length, 0);
});

function fakeRest({ claimed = true, profile = { credits: 10, monthly_credits: 0, payg_credits: 10 }, payment = null } = {}) {
  const calls = [];
  const rest = async (path, opts = {}) => {
    calls.push({ path, ...opts });
    if (path.startsWith('payments?transaction_id') && opts.method === 'PATCH') return opts.body.status === 'refunded' ? (payment ? [payment] : []) : (claimed ? [{}] : []);
    if (path.startsWith('profiles') && !opts.method) return [profile];
    if (path.startsWith('profiles') && opts.method === 'PATCH') return [opts.body];
    return [];
  };
  return { calls, rest };
}
const normalGrant = async ({ credits }) => ({ credits, offer: null });
const completed = { id: 'evt_1', eventType: 'checkout.completed', object: { id: 'ch_1', units: 1, metadata: { user_id: 'u1' }, product: { id: 'prod_6tudGQlnZSFvFrJuJ7ui39' }, customer: { id: 'cust_1' }, order: { id: 'ord_1', status: 'paid', amount_paid: 999, currency: 'USD' } } };

test('a paid Creem checkout adds the pack to the Hansora balance exactly once', async () => {
  const first = fakeRest();
  const result = await handleCheckoutCompleted(completed, { rest: first.rest, offerCredits: normalGrant });
  assert.equal(result.credited, 90);
  const patch = first.calls.find(c => c.path.startsWith('profiles') && c.method === 'PATCH');
  assert.deepEqual(patch.body, { monthly_credits: 0, payg_credits: 100, credits: 100 });
  const insert = first.calls.find(c => c.path.startsWith('payments?on_conflict'));
  assert.equal(insert.body[0].transaction_id, 'creem_ord_1');
  assert.equal(insert.body[0].provider, 'creem');

  const retry = fakeRest({ claimed: false });
  assert.equal((await handleCheckoutCompleted(completed, { rest: retry.rest, offerCredits: normalGrant })).duplicate, true);
  assert.equal(retry.calls.some(c => c.path.startsWith('profiles') && c.method === 'PATCH'), false);
});

test('other products are ignored, and a full refund removes the credits', async () => {
  const other = fakeRest();
  const ignored = await handleCheckoutCompleted({ ...completed, object: { ...completed.object, product: { id: 'prod_other' } } }, { rest: other.rest, offerCredits: normalGrant });
  assert.equal(ignored.ignored, 'not_a_credit_product');

  const refund = fakeRest({ payment: { uid: 'u1', credits: 90 }, profile: { credits: 120, monthly_credits: 0, payg_credits: 120 } });
  const result = await handleRefundCreated({ eventType: 'refund.created', object: { transaction: { order: 'ord_1', amount_paid: 999, refunded_amount: 999 } } }, { rest: refund.rest });
  assert.equal(result.removed, 90);
  const patch = refund.calls.find(c => c.path.startsWith('profiles') && c.method === 'PATCH');
  assert.equal(patch.body.payg_credits, 30);

  const partial = fakeRest();
  assert.equal((await handleRefundCreated({ object: { transaction: { order: 'ord_1', amount_paid: 999, refunded_amount: 300 } } }, { rest: partial.rest })).ignored, 'partial_refund');
});

test('the first generation of a user without a wallet creates their Creem customer and wallet, then debits', async () => {
  const calls = [];
  const client = {
    ensureCustomer: async c => { calls.push(['customer', c]); return { id: 'cust_9' }; },
    ensureWallet: async id => { calls.push(['wallet', id]); return { id: 'cca_9' }; },
    balance: async () => 0,
    credit: async (acc, c) => calls.push(['credit', acc, c.amount]),
    debit: async (acc, d) => { calls.push(['debit', acc, d.amount, d.moderationId]); return { id: 'cct_9' }; },
  };
  const store = syncStore([spend({ account_id: null })]);
  store.getAccount = async () => null;
  store.userEmail = async () => 'buyer@example.com';
  store.saveAccount = async row => calls.push(['save', row]);
  await debitPending({ client, store, now });
  assert.deepEqual(calls, [
    ['customer', { userId: spend().user_id, email: 'buyer@example.com' }],
    ['wallet', 'cust_9'],
    ['save', { userId: spend().user_id, customerId: 'cust_9', accountId: 'cca_9' }],
    ['credit', 'cca_9', 40],
    ['debit', 'cca_9', 40, 'mod_1'],
  ]);
  assert.deepEqual(store.updates[0], { id: 'mod_1', account_id: 'cca_9' });
  assert.equal(store.updates.at(-1).status, 'debited');
});

test('the welcome offer adds its bonus to a Creem pack, decided by the offer code', async () => {
  const seen = [];
  const bonus = async args => { seen.push(args); return { credits: 225, offer: 'bonus' }; };
  const business = { ...completed, object: { ...completed.object, product: { id: 'prod_1WLXlC7FNb56ZiHJTYrKiS' } } };
  const r = fakeRest();
  const result = await handleCheckoutCompleted(business, { rest: r.rest, offerCredits: bonus });
  assert.equal(result.credited, 225);
  assert.equal(seen[0].credits, 510);
  assert.equal(seen[0].pack.base, 450);
  assert.equal(seen[0].starter, false);
});
