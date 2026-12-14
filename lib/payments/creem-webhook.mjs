// Creem webhooks: record Creem credit purchases in Hansora.
//
// Creem itself adds purchased credits to the customer's Creem "generation" wallet; this code never touches that
// wallet. Hansora's generators read and charge the balance in Supabase (profiles), so a paid Creem checkout also adds
// the same credits there, exactly once (payments.transaction_id is unique, and only the request that moves the row
// from no status to "succeeded" adds credits, the same way dodo-webhook does). A full refund removes them again,
// as Creem does with the wallet.
import { CREDIT_PRODUCTS } from './creem.mjs';
import { rest as defaultRest } from './creem-store.mjs';
import { creditsForPayment as defaultOfferCredits } from '../business/chatgpt-offer.mjs';
import { sendOpenAiOrder } from '../ads/openai-conversions.mjs';

const q = encodeURIComponent;

async function userForCustomer(rest, customerId) {
  if (!customerId) return '';
  const rows = await rest(`creem_accounts?customer_id=eq.${q(customerId)}&select=user_id`);
  return rows?.[0]?.user_id || '';
}

// Adds (or with a negative delta removes) credits in one bucket of the profile: "payg" (packs, Automation plans) or
// "monthly" (Hansora Creative plans). Never below zero. Retries when another write changed the row meanwhile.
export async function changeCredits(rest, userId, delta, bucket = 'payg') {
  for (let attempt = 0; attempt < 4; attempt++) {
    const rows = await rest(`profiles?user_id=eq.${q(userId)}&select=credits,monthly_credits,payg_credits`);
    const row = rows?.[0];
    if (!row) throw new Error('profile_not_found');
    let monthly = Number(row.monthly_credits ?? 0);
    let payg = Number(row.payg_credits ?? row.credits ?? 0);
    if (bucket === 'monthly') monthly = Math.max(0, Math.round((monthly + delta) * 100) / 100);
    else payg = Math.max(0, Math.round((payg + delta) * 100) / 100);
    const guard = [
      row.payg_credits == null ? 'payg_credits=is.null' : `payg_credits=eq.${row.payg_credits}`,
      row.monthly_credits == null ? 'monthly_credits=is.null' : `monthly_credits=eq.${row.monthly_credits}`,
    ].join('&');
    const updated = await rest(`profiles?user_id=eq.${q(userId)}&${guard}`, {
      method: 'PATCH', prefer: 'return=representation',
      body: { monthly_credits: monthly, payg_credits: payg, credits: monthly + payg },
    });
    if (Array.isArray(updated) && updated.length) return bucket === 'monthly' ? monthly : payg;
  }
  throw new Error('profile_busy');
}
const changePayg = (rest, userId, delta) => changeCredits(rest, userId, delta, 'payg');

export async function handleCheckoutCompleted(event, { rest = defaultRest, notifySale = async () => {}, offerCredits = defaultOfferCredits, trackOrder = sendOpenAiOrder } = {}) {
  const checkout = event?.object || {};
  const order = checkout.order || {};
  const productId = checkout.product?.id || order.product || '';
  const product = CREDIT_PRODUCTS[productId];
  if (!product) return { ok: true, ignored: 'not_a_credit_product', productId };
  if (order.status && order.status !== 'paid') return { ok: true, ignored: `order_${order.status}` };
  const customerId = checkout.customer?.id || order.customer || '';
  const userId = String(checkout.metadata?.user_id || '') || checkout.customer?.external_id || await userForCustomer(rest, customerId);
  if (!userId) throw new Error('creem_user_not_found');
  const orderId = order.id || checkout.id;
  const transactionId = `creem_${orderId}`;
  const units = Math.max(1, Number(checkout.units || 1));
  const amountCents = Number(order.amount_paid ?? order.amount ?? product.priceCents) || product.priceCents;
  const currency = String(order.currency || 'USD').toUpperCase();
  const paidAt = order.updated_at || order.created_at || new Date().toISOString();
  // Welcome offer: a first pack inside the buyer's offer window gets +25% of its base credits, decided on the server
  // from the offer row (the same as for Dodo). The bonus goes to the Hansora balance; when it is spent, the sync tops
  // up the Creem wallet before the debit. Any problem grants the normal amount.
  const grant = await offerCredits({ userId, productId, quantity: units, credits: product.credits * units, transactionId, paidAt, pack: product, starter: Boolean(product.starter) });
  const credits = Number(grant?.credits) > 0 ? Number(grant.credits) : product.credits * units;

  await rest('payments?on_conflict=transaction_id', {
    method: 'POST', prefer: 'resolution=ignore-duplicates,return=representation',
    body: [{ transaction_id: transactionId, uid: userId, credits, amount_cents: amountCents, currency, status: null, provider: 'creem', return_url: null, payload: event, paid_at: paidAt }],
  });
  const won = await rest(`payments?transaction_id=eq.${q(transactionId)}&status=is.null`, {
    method: 'PATCH', prefer: 'return=representation', body: { status: 'succeeded', uid: userId, credits, amount_cents: amountCents, currency, paid_at: paidAt },
  });
  if (!Array.isArray(won) || !won.length) return { ok: true, duplicate: true, transactionId };
  await changePayg(rest, userId, credits);
  await notifySale({ uid: userId, transactionId, provider: 'creem', amountCents, currency, credits, product: checkout.metadata?.source === 'automation' ? 'automation' : '' }).catch(() => {});
  // OpenAI Ads purchase conversion (ad attribution comes from the pixel cookies saved at checkout).
  const meta = checkout.metadata || {};
  await Promise.resolve(trackOrder({
    transactionId, userId, email: checkout.customer?.email || '', amountMinor: amountCents, currency, credits, productId,
    oppref: meta.oppref, obref: meta.obref, ipAddress: meta.client_ip, userAgent: meta.client_ua, sourceUrl: '/pricing',
  })).catch(() => {});
  return { ok: true, credited: credits, transactionId };
}

export async function handleRefundCreated(event, { rest = defaultRest } = {}) {
  const refund = event?.object || {};
  const tx = refund.transaction || {};
  const orderId = tx.order || refund.order?.id || refund.checkout?.order?.id || '';
  if (!orderId) return { ok: true, ignored: 'no_order' };
  const full = Number(tx.refunded_amount ?? refund.refund_amount ?? 0) >= Number(tx.amount_paid ?? Infinity);
  if (!full) return { ok: true, ignored: 'partial_refund' }; // Creem keeps the credits on a partial refund too.
  const transactionId = `creem_${orderId}`;
  const rows = await rest(`payments?transaction_id=eq.${q(transactionId)}&status=eq.succeeded`, {
    method: 'PATCH', prefer: 'return=representation', body: { status: 'refunded' },
  });
  const payment = rows?.[0];
  if (!payment) return { ok: true, ignored: 'not_found_or_already_refunded' };
  // A monthly plan payment of Hansora Creative added its credits to the monthly bucket (creem-subscriptions.mjs).
  const bucket = payment.payload?.hansora_bucket === 'monthly' ? 'monthly' : 'payg';
  await changeCredits(rest, payment.uid, -Number(payment.credits || 0), bucket);
  return { ok: true, removed: Number(payment.credits || 0), transactionId };
}
