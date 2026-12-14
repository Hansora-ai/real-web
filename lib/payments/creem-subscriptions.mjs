// Creem monthly plans (subscriptions): keeps Hansora's plan row in step with Creem and adds each paid month's credits.
//
// - subscription.paid fires for the first payment and every renewal: the plan is active and that month's credits are
//   added once per Creem transaction (payments.transaction_id = creem_<order id>, the same key refund.created uses,
//   so a refunded month removes its credits again). Creative plans fill the monthly bucket, Automation plans the
//   pay-as-you-go bucket, the same as with Dodo.
// - scheduled_cancel: still active until the end of the paid month, marked as cancelling.
// - canceled: the plan ends. past_due / unpaid / paused: on hold (no access, no credits) until Creem collects again.
// - Creem adds the same credits to the customer's Creem "generation" wallet by itself (the product's AI generation
//   credits). This code never adds credits to that wallet.
// Plan rows: Hansora Creative in public.user_subscriptions, Hansora Automation in automation.automation_subscriptions
// (one row per user in each, keyed by user_id).
import { PLAN_PRODUCTS } from './creem.mjs';
import { SUBSCRIPTION_PLANS } from './plans.mjs';
import { AUTOMATION_PLANS } from '../automation/billing.mjs';
import { rest as defaultRest } from './creem-store.mjs';
import { changeCredits } from './creem-webhook.mjs';

const q = encodeURIComponent;

export function planFor(planId) {
  if (SUBSCRIPTION_PLANS[planId]) return { automation: false, monthlyCredits: SUBSCRIPTION_PLANS[planId].monthlyCredits, unlimitedModels: SUBSCRIPTION_PLANS[planId].unlimitedModels };
  if (AUTOMATION_PLANS[planId]) return { automation: true, monthlyCredits: AUTOMATION_PLANS[planId].credits };
  return null;
}

const STATUS = {
  'subscription.paid': 'active',
  'subscription.active': 'active',
  'subscription.trialing': 'active',
  'subscription.update': null, // keeps Creem's own status (mapped below)
  'subscription.scheduled_cancel': 'active',
  'subscription.canceled': 'cancelled',
  'subscription.expired': 'expired',
  'subscription.past_due': 'on_hold',
  'subscription.unpaid': 'on_hold',
  'subscription.paused': 'on_hold',
};
const FROM_CREEM = { active: 'active', trialing: 'active', scheduled_cancel: 'active', canceled: 'cancelled', past_due: 'on_hold', unpaid: 'on_hold', paused: 'on_hold' };

export const isSubscriptionEvent = type => Object.prototype.hasOwnProperty.call(STATUS, type);

const idOf = value => (typeof value === 'string' ? value : value?.id) || '';

async function userFor(rest, sub) {
  const fromMetadata = String(sub.metadata?.user_id || '').trim();
  if (fromMetadata) return fromMetadata;
  const external = typeof sub.customer === 'object' ? String(sub.customer?.external_id || '').trim() : '';
  if (external) return external;
  const customerId = idOf(sub.customer);
  if (!customerId) return '';
  const rows = await rest(`creem_accounts?customer_id=eq.${q(customerId)}&select=user_id`);
  return rows?.[0]?.user_id || '';
}

export async function handleSubscriptionEvent(event, { rest = defaultRest, notifySale = async () => {}, now = Date.now() } = {}) {
  const type = event?.eventType || '';
  const sub = event?.object || {};
  const productId = idOf(sub.product) || sub.items?.[0]?.product_id || '';
  const planId = PLAN_PRODUCTS[productId];
  const plan = planFor(planId);
  if (!plan) return { ok: true, ignored: 'not_a_plan_product', productId };
  const userId = await userFor(rest, sub);
  if (!userId) throw new Error('creem_user_not_found'); // a 5xx makes Creem retry
  const table = plan.automation ? 'automation_subscriptions' : 'user_subscriptions';
  const profile = plan.automation ? 'automation' : undefined;

  // Events can arrive late or out of order. An event about another (older) subscription never ends the plan the
  // user has now.
  const existing = (await rest(`${table}?user_id=eq.${q(userId)}&select=status,provider,provider_subscription_id,current_period_end&limit=1`, { profile }))?.[0] || null;
  let status = STATUS[type] ?? FROM_CREEM[String(sub.status || '').toLowerCase()] ?? 'active';
  const otherActive = existing && existing.provider_subscription_id && existing.provider_subscription_id !== sub.id && existing.status === 'active'
    && (!existing.current_period_end || Date.parse(existing.current_period_end) > now);
  if (otherActive && status !== 'active') return { ok: true, ignored: 'older_subscription', planId };
  if (type === 'subscription.expired' && existing?.status === 'active' && existing.provider_subscription_id === sub.id
    && existing.current_period_end && Date.parse(existing.current_period_end) > now) {
    return { ok: true, ignored: 'expired_event_for_a_renewed_period', planId };
  }

  const scheduled = type === 'subscription.scheduled_cancel' || String(sub.status || '') === 'scheduled_cancel';
  const row = {
    user_id: userId,
    status,
    plan_id: planId,
    ...(plan.automation ? {} : { unlimited_models: plan.unlimitedModels }),
    provider: 'creem',
    provider_customer_id: idOf(sub.customer) || null,
    provider_subscription_id: sub.id || null,
    current_period_start: sub.current_period_start_date || null,
    current_period_end: sub.current_period_end_date || null,
    cancel_at_period_end: scheduled,
    canceled_at: sub.canceled_at || (scheduled ? new Date(now).toISOString() : null),
    updated_at: new Date(now).toISOString(),
  };
  await rest(`${table}?on_conflict=user_id`, { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: [row], profile });

  if (type !== 'subscription.paid') return { ok: true, status, planId };

  // One grant per paid Creem transaction.
  const tx = sub.last_transaction || {};
  if (tx.status && tx.status !== 'paid') return { ok: true, status, planId, credited: false, reason: `transaction_${tx.status}` };
  const orderOrTx = tx.order || sub.last_transaction_id || tx.id;
  if (!orderOrTx) throw new Error('creem_subscription_payment_without_transaction');
  const transactionId = `creem_${idOf(orderOrTx)}`;
  const credits = plan.monthlyCredits;
  const bucket = plan.automation ? 'payg' : 'monthly';
  const amountCents = Number(tx.amount_paid ?? tx.amount ?? sub.product?.price ?? 0) || null;
  const currency = String(tx.currency || sub.product?.currency || 'USD').toUpperCase();
  // Creem sends dates as ISO text (older payloads as milliseconds); anything unreadable uses the delivery time.
  const rawPaid = tx.created_at ?? tx.updated_at;
  const paidDate = rawPaid == null ? null : new Date(typeof rawPaid === 'number' || /^\d+$/.test(String(rawPaid)) ? Number(rawPaid) : rawPaid);
  const paidAt = paidDate && !Number.isNaN(paidDate.getTime()) ? paidDate.toISOString() : new Date(now).toISOString();

  await rest('payments?on_conflict=transaction_id', {
    method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal',
    body: [{ transaction_id: transactionId, uid: userId, credits, amount_cents: amountCents, currency, status: null, provider: 'creem', return_url: null, payload: { ...event, hansora_bucket: bucket, hansora_plan: planId }, paid_at: paidAt }],
  });
  const won = await rest(`payments?transaction_id=eq.${q(transactionId)}&status=is.null`, {
    method: 'PATCH', prefer: 'return=representation', body: { status: 'succeeded', uid: userId, credits, amount_cents: amountCents, currency, paid_at: paidAt },
  });
  if (!Array.isArray(won) || !won.length) return { ok: true, status, planId, duplicate: true, transactionId };
  await changeCredits(rest, userId, credits, bucket);
  await notifySale({ uid: userId, transactionId, provider: 'creem', amountCents, currency, credits, plan: true, product: plan.automation ? 'automation' : '' }).catch(() => {});
  return { ok: true, status, planId, credited: credits, bucket, transactionId };
}
