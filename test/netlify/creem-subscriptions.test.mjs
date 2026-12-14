// Creem monthly plans: the plan row follows Creem's events, and each paid month adds its credits exactly once.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleSubscriptionEvent, isSubscriptionEvent, planFor } from '../../lib/payments/creem-subscriptions.mjs';
import { productForPlan, creemClient } from '../../lib/payments/creem.mjs';

const PRO = 'prod_2BKkb7IKtJyySxF6ATQNzY';
const AUTO_LITE = 'prod_6b8X9ru168iNOgL7kypKuo';

function fakeRest({ existing = null, claimed = true, profile = { credits: 10, monthly_credits: 0, payg_credits: 10 }, accounts = [] } = {}) {
  const calls = [];
  const rest = async (path, opts = {}) => {
    calls.push({ path, ...opts });
    const method = opts.method || 'GET';
    if (path.startsWith('creem_accounts')) return accounts;
    if (/^(user|automation)_subscriptions\?user_id/.test(path) && method === 'GET') return existing ? [existing] : [];
    if (path.startsWith('payments?transaction_id') && method === 'PATCH') return claimed ? [{ transaction_id: 'x' }] : [];
    if (path.startsWith('profiles') && method === 'GET') return [profile];
    if (path.startsWith('profiles') && method === 'PATCH') return [{ ...profile, ...opts.body }];
    return [];
  };
  return { rest, calls };
}

const paid = (product, extra = {}) => ({
  eventType: 'subscription.paid',
  object: {
    id: 'sub_1', status: 'active', product: { id: product, price: 1900, currency: 'USD' }, customer: { id: 'cust_1' },
    metadata: { user_id: 'u1' }, current_period_start_date: '2026-12-14T00:00:00Z', current_period_end_date: '2027-01-14T00:00:00Z',
    last_transaction_id: 'tran_1', last_transaction: { id: 'tran_1', order: 'ord_1', amount: 1900, amount_paid: 1900, currency: 'USD', status: 'paid' },
    ...extra,
  },
});

test('every plan maps to a Creem product and server-side credits', () => {
  assert.equal(productForPlan('pro_monthly'), PRO);
  assert.equal(productForPlan('automation_lite_monthly'), AUTO_LITE);
  assert.equal(productForPlan('nope'), null);
  assert.deepEqual([planFor('pro_monthly').monthlyCredits, planFor('pro_monthly').automation], [450, false]);
  assert.deepEqual([planFor('automation_lite_monthly').monthlyCredits, planFor('automation_lite_monthly').automation], [250, true]);
  assert.equal(isSubscriptionEvent('subscription.paid'), true);
  assert.equal(isSubscriptionEvent('checkout.completed'), false);
});

test('a paid Creative month activates the plan and fills the monthly bucket once', async () => {
  const sales = [];
  const { rest, calls } = fakeRest();
  const result = await handleSubscriptionEvent(paid(PRO), { rest, notifySale: async (s) => sales.push(s) });
  assert.equal(result.credited, 450);
  assert.equal(result.bucket, 'monthly');
  assert.equal(result.transactionId, 'creem_ord_1', 'the same key refund.created uses');
  const upsert = calls.find((c) => c.path.startsWith('user_subscriptions?on_conflict'));
  assert.equal(upsert.body[0].status, 'active');
  assert.equal(upsert.body[0].plan_id, 'pro_monthly');
  assert.equal(upsert.body[0].provider, 'creem');
  assert.ok(upsert.body[0].unlimited_models.length > 0);
  const payment = calls.find((c) => c.path.startsWith('payments?on_conflict'));
  assert.equal(payment.body[0].payload.hansora_bucket, 'monthly');
  const profile = calls.find((c) => c.path.startsWith('profiles') && c.method === 'PATCH');
  assert.equal(profile.body.monthly_credits, 450);
  assert.equal(sales.length, 1);
  assert.equal(sales[0].plan, true);

  const again = fakeRest({ claimed: false });
  const retry = await handleSubscriptionEvent(paid(PRO), { rest: again.rest });
  assert.equal(retry.duplicate, true);
  assert.equal(again.calls.some((c) => c.path.startsWith('profiles') && c.method === 'PATCH'), false);
});

test('an Automation month goes to the automation table and the pay-as-you-go bucket', async () => {
  const { rest, calls } = fakeRest();
  const result = await handleSubscriptionEvent(paid(AUTO_LITE), { rest });
  assert.equal(result.credited, 250);
  assert.equal(result.bucket, 'payg');
  const upsert = calls.find((c) => c.path.startsWith('automation_subscriptions?on_conflict'));
  assert.equal(upsert.profile, 'automation');
  assert.equal('unlimited_models' in upsert.body[0], false);
  const profile = calls.find((c) => c.path.startsWith('profiles') && c.method === 'PATCH');
  assert.equal(profile.body.payg_credits, 260);
});

test('the user is found from the Creem customer when metadata is missing', async () => {
  const { rest } = fakeRest({ accounts: [{ user_id: 'u9' }] });
  const result = await handleSubscriptionEvent(paid(PRO, { metadata: {} }), { rest });
  assert.equal(result.credited, 450);
  const none = fakeRest();
  await assert.rejects(handleSubscriptionEvent(paid(PRO, { metadata: {} }), { rest: none.rest }), /creem_user_not_found/);
});

test('cancel events: scheduled keeps access, canceled ends it, no credits added', async () => {
  const s = fakeRest();
  const r1 = await handleSubscriptionEvent({ eventType: 'subscription.scheduled_cancel', object: { ...paid(PRO).object, status: 'scheduled_cancel' } }, { rest: s.rest });
  const row1 = s.calls.find((c) => c.path.startsWith('user_subscriptions?on_conflict')).body[0];
  assert.equal(row1.status, 'active');
  assert.equal(row1.cancel_at_period_end, true);
  assert.equal(r1.credited, undefined);
  const c = fakeRest();
  await handleSubscriptionEvent({ eventType: 'subscription.canceled', object: { ...paid(PRO).object, status: 'canceled' } }, { rest: c.rest });
  assert.equal(c.calls.find((x) => x.path.startsWith('user_subscriptions?on_conflict')).body[0].status, 'cancelled');
  assert.equal(c.calls.some((x) => x.path.startsWith('payments')), false);
});

test('a late event about an older subscription never ends the current plan', async () => {
  const existing = { status: 'active', provider: 'creem', provider_subscription_id: 'sub_new', current_period_end: '2099-01-01T00:00:00Z' };
  const { rest, calls } = fakeRest({ existing });
  const result = await handleSubscriptionEvent({ eventType: 'subscription.canceled', object: { ...paid(PRO).object, id: 'sub_old' } }, { rest });
  assert.equal(result.ignored, 'older_subscription');
  assert.equal(calls.some((c) => c.method === 'POST'), false);
});

test('unknown products and unpaid transactions add nothing', async () => {
  const a = fakeRest();
  assert.equal((await handleSubscriptionEvent(paid('prod_other'), { rest: a.rest })).ignored, 'not_a_plan_product');
  const b = fakeRest();
  const r = await handleSubscriptionEvent(paid(PRO, { last_transaction: { id: 't', order: 'o', status: 'pending' } }), { rest: b.rest });
  assert.equal(r.credited, false);
  assert.equal(b.calls.some((c) => c.path.startsWith('payments')), false);
});

test('cancelling a Creem plan schedules it for the end of the paid month', async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => { calls.push({ url, body: JSON.parse(opts.body) }); return new Response('{"id":"sub_1","status":"scheduled_cancel"}', { status: 200 }); };
  await creemClient({ apiKey: 'creem_x', fetchImpl }).cancelSubscription('sub_1');
  assert.equal(calls[0].url, 'https://api.creem.io/v1/subscriptions/sub_1/cancel');
  assert.deepEqual(calls[0].body, { mode: 'scheduled', onExecute: 'cancel' });
});

test('payment dates in ISO text, milliseconds or garbage never break the grant', async () => {
  for (const created_at of ['2026-12-14T10:00:00.000Z', 1797244675000, 'not a date']) {
    const { rest, calls } = fakeRest();
    const r = await handleSubscriptionEvent(paid(PRO, { last_transaction: { id: 't', order: 'o', status: 'paid', created_at } }), { rest });
    assert.equal(r.credited, 450);
    assert.ok(!Number.isNaN(Date.parse(calls.find((c) => c.path.startsWith('payments?on_conflict')).body[0].paid_at)));
  }
});
