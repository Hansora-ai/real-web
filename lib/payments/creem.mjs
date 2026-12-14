// Creem (merchant of record) Customer Credits: customers, the "generation" credit wallet, checkouts and webhooks.
//
// Creem requires that every paid AI image/video generation spends from the customer's Creem credit wallet named
// "generation", and that every spend carries the ID of the Moderation API result that cleared the prompt.
// Docs: https://docs.creem.io/merchant-of-record/account-reviews/gen-ai-technical-integration-guide.md
//
// Units: Hansora stores credits internally and shows them ×10 (90 stored = 900⚡ shown). Creem wallets use the
// shown units, so a Creem receipt says the same number the site shows.
import crypto from 'node:crypto';

export const DISPLAY_MULTIPLIER = 10;
export const WALLET_NAME = 'generation';

// Creem products that sell AI generation credits (one-time packs). `credits` is what Hansora stores (the site shows
// ×10); the Creem product grants credits × 10 to the generation wallet. `base` is the pack without its usual gift,
// used by the welcome offer (+25% of base on a first pack, lib/business/chatgpt-offer.mjs). The starter pack is sold
// only to accounts whose welcome offer is running.
export const CREDIT_PRODUCTS = {
  prod_6tudGQlnZSFvFrJuJ7ui39: { credits: 90, base: 90, priceCents: 999, name: 'Beginner' },
  prod_xQ3aXr1zLUmPUlq2CRgta: { credits: 200, base: 180, priceCents: 1999, name: 'Growth' },
  prod_1WLXlC7FNb56ZiHJTYrKiS: { credits: 510, base: 450, priceCents: 4999, name: 'Business' },
  prod_48xM3wEerAQBVQKIZKuHtb: { credits: 1050, base: 900, priceCents: 9999, name: 'Scale' },
  prod_1ongULsgmbrzIYb3nVeU5o: { credits: 45, base: 45, priceCents: 499, name: 'Starter Offer', starter: true },
};
export const productForCredits = (credits, { starter = false } = {}) =>
  Object.entries(CREDIT_PRODUCTS).find(([, p]) => p.credits === Number(credits) && Boolean(p.starter) === Boolean(starter))?.[0] || null;

// Creem monthly plan products -> Hansora plan id. The credits a plan grants are decided on the server
// (lib/payments/plans.mjs for Creative, AUTOMATION_PLANS for Automation), never by the checkout.
export const PLAN_PRODUCTS = {
  prod_5g8acFNQ1ob7sHZorhzi3m: 'premium_monthly',
  prod_2BKkb7IKtJyySxF6ATQNzY: 'pro_monthly',
  prod_Pd4rD0tSmHfgH8Ms1zY0L: 'pro_max_monthly',
  prod_6b8X9ru168iNOgL7kypKuo: 'automation_lite_monthly',
  prod_6VJlkrlGc2jo2bN9ThtE7N: 'automation_starter_monthly',
  prod_3rtGSaeoab9qYBuleXqAul: 'automation_growth_monthly',
  prod_2KYsVO69Ie7trosrbThBYy: 'automation_business_monthly',
};
export const productForPlan = planId => Object.entries(PLAN_PRODUCTS).find(([, id]) => id === planId)?.[0] || null;

export const toCreemUnits = internal => Math.max(0, Math.round(Number(internal || 0) * DISPLAY_MULTIPLIER));
export const fromCreemUnits = units => Math.round(Number(units || 0)) / DISPLAY_MULTIPLIER;

export function apiBase(apiKey = process.env.CREEM_API_KEY) {
  return String(apiKey || '').startsWith('creem_test_') ? 'https://test-api.creem.io' : 'https://api.creem.io';
}

export class CreemError extends Error {
  constructor(message, { status = 0, code = '', body = null } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

export function creemClient({ apiKey = process.env.CREEM_API_KEY, fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  if (!apiKey) throw new CreemError('creem_not_configured');
  const base = apiBase(apiKey);

  async function request(path, { method = 'GET', body, query } = {}) {
    const qs = query ? '?' + new URLSearchParams(Object.entries(query).filter(([, v]) => v != null && v !== '')).toString() : '';
    const res = await fetchImpl(`${base}${path}${qs}`, {
      method,
      headers: { 'x-api-key': apiKey, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text.slice(0, 300) }; }
    if (!res.ok) {
      const code = String(data?.error?.code || data?.code || '');
      throw new CreemError(`creem_http_${res.status}`, { status: res.status, code, body: data });
    }
    return data;
  }

  return {
    request,

    // POST /v1/customers keeps one customer per email in the store; external_id links it to the Hansora user.
    async ensureCustomer({ userId, email }) {
      if (!userId || !email) throw new CreemError('customer_needs_user_and_email');
      const customer = await request('/v1/customers', { method: 'POST', body: { email, external_id: String(userId) } });
      if (!customer?.id) throw new CreemError('creem_customer_missing_id', { body: customer });
      return customer;
    },

    async findWallet(customerId) {
      let cursor = '';
      for (let page = 0; page < 10; page++) {
        const data = await request('/v1/customer-credits/accounts', { query: { customer_id: customerId, limit: 100, starting_after: cursor } });
        const items = Array.isArray(data) ? data : (data?.items || data?.data || []);
        const wallet = items.find(a => a?.name === WALLET_NAME && (!a.customer_id || a.customer_id === customerId));
        if (wallet) return wallet;
        if (!data?.has_more || !items.length) return null;
        cursor = items[items.length - 1].id;
      }
      return null;
    },

    async ensureWallet(customerId) {
      const existing = await this.findWallet(customerId);
      if (existing) return existing;
      try {
        return await request('/v1/customer-credits/accounts', { method: 'POST', body: { customer_id: customerId, name: WALLET_NAME, unit_label: 'credits' } });
      } catch (error) {
        // Two requests at once: the other one created it.
        if (error.status === 409) { const again = await this.findWallet(customerId); if (again) return again; }
        throw error;
      }
    },

    async balance(accountId) {
      const data = await request(`/v1/customer-credits/accounts/${encodeURIComponent(accountId)}/balance`);
      return Number(data?.balance ?? data?.available ?? 0) || 0;
    },

    // Every spend from the generation wallet carries the moderation result ID (an `allow`, at most 24 hours old).
    async debit(accountId, { amount, moderationId, reference, idempotencyKey }) {
      if (!moderationId) throw new CreemError('debit_needs_moderation_id');
      return request(`/v1/customer-credits/accounts/${encodeURIComponent(accountId)}/debit`, {
        method: 'POST',
        body: { amount: String(amount), moderation_id: moderationId, reference, idempotency_key: idempotencyKey },
      });
    },

    // Adds credits to a wallet (free credits, or credits the user already holds on Hansora). Not a purchase:
    // Creem adds purchased credits by itself.
    async credit(accountId, { amount, reference, idempotencyKey }) {
      return request(`/v1/customer-credits/accounts/${encodeURIComponent(accountId)}/credit`, {
        method: 'POST',
        body: { amount: String(amount), reference, idempotency_key: idempotencyKey },
      });
    },

    async reverse(accountId, { transactionId, idempotencyKey }) {
      return request(`/v1/customer-credits/accounts/${encodeURIComponent(accountId)}/reverse`, {
        method: 'POST',
        body: { transaction_id: transactionId, idempotency_key: idempotencyKey },
      });
    },

    // Cancels at the end of the paid period (the plan stays active until then). Creem then sends
    // subscription.scheduled_cancel, and subscription.canceled when the period ends.
    async cancelSubscription(subscriptionId) {
      return request(`/v1/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`, {
        method: 'POST',
        body: { mode: 'scheduled', onExecute: 'cancel' },
      });
    },

    async createCheckout({ productId, customerId, successUrl, metadata, requestId }) {
      const checkout = await request('/v1/checkouts', {
        method: 'POST',
        body: { product_id: productId, customer: { id: customerId }, success_url: successUrl, metadata, request_id: requestId },
      });
      const url = checkout?.checkout_url || checkout?.checkoutUrl;
      if (!url) throw new CreemError('creem_checkout_missing_url', { body: checkout });
      return { ...checkout, checkout_url: url };
    },
  };
}

// Webhooks are signed with HMAC-SHA256 over the raw body, sent in the `creem-signature` header.
export function verifyWebhookSignature(rawBody, signature, secret) {
  if (!secret || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const given = String(signature).trim().toLowerCase();
  if (given.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}
