// netlify/functions/dodo-webhook.mjs
// Idempotent via CAS: credits added exactly once.
// - Matches your `public.payments` schema.
// - Uses `profiles.user_id`.
// - Adds `apikey` header on all Supabase REST calls.
// - First insert ensures a row exists; then a CAS PATCH updates `status` from NULL → 'succeeded'.
//   Only the request that wins the CAS adds user credits.
// - Sends a server-side Meta Purchase event. Meta deduplicates retries by transaction ID.

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { attributePurchaseToChat } from "../../lib/sales-agent/attribution.mjs";
import { notifySale } from "../../lib/business/sale-alert.mjs";
import { sendOpenAiOrder } from "../../lib/ads/openai-conversions.mjs";

import { AUTOMATION_PLANS } from "../../lib/automation/billing.mjs";
import { SUBSCRIPTION_PLANS } from "../../lib/payments/plans.mjs";
import { isAutoTopupEvent, handleAutoTopupWebhook } from "../../lib/business/auto-topup.mjs";
import { config as chatgptOfferConfig, creditsForPayment, STARTER as CHATGPT_STARTER } from "../../lib/business/chatgpt-offer.mjs";

// Hansora Automation monthly plans live in their own table (automation.automation_subscriptions), so a user can have a
// Creative plan and an Automation plan at the same time. Their credits go to the pay-as-you-go bucket.
function automationPlanConfig(planId) {
  const plan = AUTOMATION_PLANS[planId];
  return plan ? { monthlyCredits: plan.credits, unlimitedModels: [], automation: true } : null;
}

// What each Dodo product grants, decided here on the server. Checkout links also carry metadata_credits /
// metadata_plan_id, but anyone can edit a link before paying, so for these products the metadata is ignored.
// Products not listed keep the old behaviour (metadata), so nothing that sells today stops working.
const PACK_PRODUCT_CREDITS = {
  // Creative packs since 2026-10-25: 900 / 1,800 + 200 gift / 4,500 + 600 gift / 9,000 + 1,500 gift displayed.
  pdt_Gi01FZTv21T44htKut7lG: 90,   // Creative Beginner / Automation Starter $9.99 (also course pages)
  pdt_YNeJAH4NMLe8gJF7ff0Fe: 200,  // Creative Medium / Automation Growth $19.99 (also course pages)
  pdt_oVJI6GNjziGZKrXtVczUY: 510,  // Creative Pro / Automation Business $49.99
  pdt_e8UPGoRi6Sf36NoxV7fAF: 1050, // Creative Large / Automation Scale $99.99
  pdt_0NpePPSth80ohulWU0r3D: 150,  // Old Automation Starter $14.99 (kept for checkouts already open)
  pdt_0NpeQ0zMDMcghYvelVXBm: 265   // Old Automation Growth $24.99 (kept for checkouts already open)
};
const PLAN_PRODUCTS = {
  pdt_0NitZowYuuy1bWlRxdOmz: "premium_monthly",
  pdt_0NitaziroeWwifWOBXg9Y: "pro_monthly",
  pdt_0Nitb8sjok9KdmXvWcSJh: "pro_max_monthly",
  pdt_0NpeQYSDnUbMHvi9Gt6yy: "automation_starter_monthly",
  pdt_0NpeQrUC5gB5c3Jk8zZE9: "automation_growth_monthly",
  pdt_0NpeR55QAhlX4ViGBTCF4: "automation_business_monthly",
  // Was Scale ($199, retired with no subscribers); the same Dodo product is now sold as Lite Monthly ($25).
  pdt_0NpeRJQYrPCPCIK9zbEb1: "automation_lite_monthly"
};

// Dodo signs every webhook (Standard Webhooks): HMAC-SHA256 of "<webhook-id>.<webhook-timestamp>.<body>" with the
// signing secret (whsec_…, base64). Without DODO_WEBHOOK_SECRET every request is unsigned: see confirmUnsignedWithDodo.
export function dodoSignatureState(rawBody, headers = {}, secret = process.env.DODO_WEBHOOK_SECRET || "", now = Date.now()) {
  if (!secret) return "not_configured";
  const header = name => {
    const key = Object.keys(headers).find(item => item.toLowerCase() === name);
    return key ? String(headers[key] || "") : "";
  };
  const id = header("webhook-id"), timestamp = header("webhook-timestamp"), signatures = header("webhook-signature");
  if (!id || !timestamp || !signatures) return "invalid";
  if (!/^\d+$/.test(timestamp) || Math.abs(now / 1000 - Number(timestamp)) > 5 * 60) return "invalid";
  let key;
  try { key = Buffer.from(secret.replace(/^whsec_/, ""), "base64"); } catch { return "invalid"; }
  const expected = Buffer.from(createHmac("sha256", key).update(`${id}.${timestamp}.${rawBody}`).digest("base64"));
  return signatures.split(" ").some(part => {
    const value = Buffer.from(part.split(",")[1] || "");
    return value.length === expected.length && timingSafeEqual(value, expected);
  }) ? "valid" : "invalid";
}

// For a request without a valid signature: look the payment up at Dodo and return a body built only from Dodo's
// answer ({ type, data: payment }), or null. The request's own fields (status, metadata, product, amount) are dropped.
export async function confirmUnsignedWithDodo(body, { lookup = retrieveDodoPayment } = {}) {
  const root = body && typeof body === "object" ? body : {};
  const data = root.data && typeof root.data === "object" ? root.data : root;
  const type = String(root.type || root.payload_type || data.type || data.payload_type || "");
  if (!type.toLowerCase().startsWith("payment.")) return null;
  const paymentId = data.payment_id || root.payment_id || null;
  if (!paymentId || typeof paymentId !== "string") return null;
  let payment;
  try { payment = await lookup(paymentId); } catch { return null; }
  if (!payment || typeof payment !== "object" || payment.payment_id !== paymentId) return null;
  return { type, data: payment };
}

export function productFromPayload(data = {}) {
  const cart = Array.isArray(data.product_cart) ? data.product_cart : [];
  const productId = cart[0]?.product_id || data.product_id || data.subscription?.product_id || null;
  const quantity = Math.max(1, Number(cart[0]?.quantity || data.quantity || 1) || 1);
  return { productId, quantity };
}


export async function handler(event) {
  try {
    // Dodo is no longer used (owner, 30 Dec 2026): every request is refused and nothing is granted. Setting
    // DODO_WEBHOOK_ENABLED=1 in Netlify turns it back on; even then an unsigned request needs Dodo's API to confirm it.
    if (process.env.DODO_WEBHOOK_ENABLED !== "1") {
      console.warn("Dodo webhook is turned off: request refused");
      return json(410, { error: "Dodo payments are turned off" });
    }
    if (event.httpMethod !== "POST") {
      return json(405, { error: "Method Not Allowed" });
    }

    const rawBody = event.isBase64Encoded ? Buffer.from(event.body || "", "base64").toString("utf8") : (event.body || "");
    const signature = dodoSignatureState(rawBody, event.headers || {});
    if (signature === "invalid") {
      console.warn("Dodo webhook rejected: invalid signature");
      return json(401, { error: "Invalid webhook signature" });
    }

    let body;
    try { body = JSON.parse(rawBody || "{}"); }
    catch { return json(400, { error: "Bad JSON" }); }

    // Without a valid signature nothing in the request is trusted. A payment event is only accepted when Dodo's own
    // API confirms the payment, and then the payment Dodo returns replaces the request body. Anything else is refused.
    // (On 30 Dec 2026 a forged "payment.succeeded" with a made-up payment id granted 1,050,000 credits.)
    if (signature !== "valid") {
      const confirmed = await confirmUnsignedWithDodo(body);
      if (!confirmed) {
        console.warn("Dodo webhook rejected: unsigned and not confirmed by the Dodo API");
        return json(401, { error: "Webhook not verified" });
      }
      body = confirmed;
    }

    // ---- Normalize Dodo payload ----
    const root = body || {};
    const data = root.data || root;
    const type = root.type || root.payload_type || data.type || data.payload_type || null;
    const normalizedType = String(type || "").toLowerCase();
    let status = root.status || data.status || null;
    if (!status && normalizedType === "payment.succeeded") status = "succeeded";

    const meta = (root.metadata || data.metadata || (data.payment && data.payment.metadata)) || {};

    const transaction_id =
      root.transaction_id || data.transaction_id || data.payment_id || root.payment_id || null;
    const uid = meta.uid || null;
    const chat_session_id = meta.chat_session_id || null;
    const { productId: paidProductId, quantity: paidQuantity } = productFromPayload(data);
    const knownPlan = PLAN_PRODUCTS[paidProductId] || null;
    // The $4.99 starter pack of the welcome offer (lib/business/chatgpt-offer.mjs) is a pack like the others.
    const chatgptOffer = chatgptOfferConfig();
    const isChatgptStarter = Boolean(chatgptOffer.starterProductId) && paidProductId === chatgptOffer.starterProductId;
    const knownPackCredits = isChatgptStarter ? CHATGPT_STARTER.credits : (PACK_PRODUCT_CREDITS[paidProductId] || 0);
    const plan_id = knownPlan || meta.plan_id || null;
    const planConfig = plan_id ? (SUBSCRIPTION_PLANS[plan_id] || automationPlanConfig(plan_id)) : null;
    let credits = knownPackCredits ? knownPackCredits * paidQuantity : Number(meta.credits || 0);
    if (knownPackCredits && Number(meta.credits || 0) && Number(meta.credits) !== credits) console.warn("Dodo metadata credits ignored", { product: paidProductId, metadata: meta.credits, granted: credits });
    if (knownPlan && meta.plan_id && meta.plan_id !== knownPlan) console.warn("Dodo metadata plan ignored", { product: paidProductId, metadata: meta.plan_id, plan: knownPlan });
    // Plans: the monthly amount comes from the server-side plan when the product (or the plan) is known.
    const monthly_credits = planConfig?.automation || knownPlan ? Number(planConfig?.monthlyCredits || 0) : Number(meta.monthly_credits || planConfig?.monthlyCredits || 0);

    const amount_cents = toInt(data.total_amount ?? data.settlement_amount ?? data.recurring_pre_tax_amount ?? null);
    const currency = data.currency || data.settlement_currency || null;
    const provider = "dodopayments";
    const return_url = meta.return_url || null;
    const paid_at = data.created_at || data.updated_at || new Date().toISOString();
    const isSubscriptionWebhook = normalizedType.startsWith("subscription.");
    const isSuccessfulPayment =
      status === "paid" ||
      status === "succeeded" ||
      status === "successful" ||
      (normalizedType === "payment" && !!transaction_id && !root.error_code && !data.error_code);

    // Auto top-up (saved card, charged when the balance is low) has its own handling: the credits come from the
    // charge row the server wrote before charging, never from the payload. See lib/business/auto-topup.mjs.
    if (isAutoTopupEvent({ meta, productId: paidProductId })) {
      const SUPABASE_URL = process.env.SUPABASE_URL;
      const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
      const result = await handleAutoTopupWebhook({
        type: normalizedType,
        root,
        data,
        meta,
        addCredits: (args) => addCreditsOnce({ SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ...args }),
        notifySale: (sale) => notifySale(sale, { supabaseUrl: SUPABASE_URL, serviceKey: SUPABASE_SERVICE_ROLE_KEY })
      });
      return json(result.status, result.body);
    }

    // Track the checkout outcome against the original public.buy_click_events row.
    // This is analytics only: it never grants credits and never writes failed or
    // abandoned attempts into public.payments.
    const checkoutOutcome = checkoutOutcomeForWebhook(normalizedType);
    let buyClickOutcome = null;
    if (checkoutOutcome) {
      const SUPABASE_URL = process.env.SUPABASE_URL;
      const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
        return json(500, { error: "Missing Supabase env (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)" });
      }
      try {
        buyClickOutcome = await trackBuyClickOutcome({
          SUPABASE_URL,
          SUPABASE_SERVICE_ROLE_KEY,
          root,
          data,
          normalizedType,
          outcome: checkoutOutcome
        });
      } catch (error) {
        // Never delay successful credit delivery because analytics failed.
        if (isSuccessfulPayment) {
          console.error("Buy-click outcome tracking failed", error);
          buyClickOutcome = { tracked: false, error: String(error?.message || error) };
        } else {
          // A non-2xx response asks Dodo to retry failed/cancelled/abandoned events.
          return json(500, {
            error: "buy_click_events outcome update failed",
            detail: String(error?.message || error),
            type: normalizedType
          });
        }
      }
    }

    // These events are analytics outcomes only. A later payment.succeeded event
    // remains the sole path that inserts public.payments and grants credits.
    if (checkoutOutcome && !isSuccessfulPayment) {
      return json(200, {
        ok: true,
        payment_outcome: checkoutOutcome,
        buy_click: buyClickOutcome
      });
    }

    if (isSubscriptionWebhook) {
      const SUPABASE_URL = process.env.SUPABASE_URL;
      const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
        return json(500, { error: "Missing Supabase env (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)" });
      }
      return await handleSubscriptionWebhook({
        SUPABASE_URL,
        SUPABASE_SERVICE_ROLE_KEY,
        root,
        data,
        type,
        status,
        uid,
        plan_id,
        planConfig,
        monthly_credits,
        amount_cents,
        currency,
        provider,
        return_url,
        paid_at,
        chat_session_id,
        subscriptionPaymentTransactionId: null
      });
    }
    if (plan_id) {
      if (!isSuccessfulPayment) {
        return json(200, {
          ok: true,
          skipped: "subscription payment not successful",
          status,
          type,
          plan_id
        });
      }

      const SUPABASE_URL = process.env.SUPABASE_URL;
      const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
        return json(500, { error: "Missing Supabase env (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)" });
      }

      return await handleSubscriptionWebhook({
        SUPABASE_URL,
        SUPABASE_SERVICE_ROLE_KEY,
        root,
        data,
        type: "subscription.active",
        status: "active",
        uid,
        plan_id,
        planConfig,
        monthly_credits,
        amount_cents,
        currency,
        provider,
        return_url,
        paid_at,
        chat_session_id,
        subscriptionPaymentTransactionId: transaction_id
      });
    }

    if (!isSuccessfulPayment) {
      return json(200, { ok: true, skipped: "not a successful payment status", status, type });
    }
    if (!transaction_id || !uid || !credits) {
      return json(400, {
        error: "Missing required fields",
        transaction_id: !!transaction_id,
        uid: !!uid,
        credits
      });
    }

    // ---- Supabase env ----
    const SUPABASE_URL = process.env.SUPABASE_URL;
    const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      return json(500, { error: "Missing Supabase env (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)" });
    }

    // Small helper
    async function sjson(res) { try { return await res.json(); } catch { return null; } }

    // Welcome offer: a first purchase inside the buyer's 8-hour window gets 25% of the pack's base credits
    // free. Decided here from the offer row, never from the checkout link. Any problem grants the normal amount.
    const offerGrant = await creditsForPayment({
      cfg: chatgptOffer, userId: uid, productId: paidProductId, quantity: paidQuantity, credits, transactionId: transaction_id, paidAt: paid_at
    });
    if (offerGrant.offer) console.log("Welcome offer applied", { offer: offerGrant.offer, product: paidProductId, normal: credits, granted: offerGrant.credits });
    credits = offerGrant.credits;

    // ---- 0) Ensure a payments row exists (status may be null initially) ----
    {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/payments?on_conflict=transaction_id`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json",
          // Never overwrite a succeeded row back to null when Dodo retries a webhook.
          "Prefer": "resolution=ignore-duplicates,return=representation",
          "Authorization": `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
          "apikey": SUPABASE_SERVICE_ROLE_KEY
        },
        body: JSON.stringify([{
          transaction_id,
          uid,
          credits,
          amount_cents,
          currency,
          status: null,
          provider,
          return_url,
          payload: root,
          paid_at
        }])
      });
      // A duplicate insert returns no row, which is expected.
      if (!res.ok) {
        const text = await sjson(res) || await res.text();
        return json(500, { error: "payments upsert failed", detail: text });
      }
    }

    // ---- 1) CAS: Only 1 request transitions status NULL -> 'succeeded' ----
    let won = false;
    {
      // Only match rows whose status IS NULL (others will return [])
      const res = await fetch(`${SUPABASE_URL}/rest/v1/payments?transaction_id=eq.${encodeURIComponent(transaction_id)}&status=is.null`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json",
          "Prefer": "return=representation",
          "Authorization": `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
          "apikey": SUPABASE_SERVICE_ROLE_KEY
        },
        body: JSON.stringify({
          status: "succeeded",
          // update latest values (idempotent fields)
          uid, credits, amount_cents, currency, provider, return_url, payload: root, paid_at
        })
      });
      const updated = await sjson(res) || [];
      won = res.ok && Array.isArray(updated) && updated.length > 0;
    }

    // ---- 2) Add credits only if we won the CAS ----
    let credited = false;
    if (won) {
      // Read current buckets. Pay-as-you-go purchases must never mix into monthly_credits.
      let currentMonthlyCredits = 0;
      let currentPaygCredits = 0;
      {
        const res = await fetch(`${SUPABASE_URL}/rest/v1/profiles?user_id=eq.${encodeURIComponent(uid)}&select=credits,monthly_credits,payg_credits`, {
          headers: {
            "Accept": "application/json",
            "Authorization": `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
            "apikey": SUPABASE_SERVICE_ROLE_KEY
          }
        });
        const rows = await sjson(res) || [];
        if (!res.ok || !Array.isArray(rows) || rows.length === 0) {
          return json(500, { error: "profiles fetch failed or 0 rows" });
        }
        currentMonthlyCredits = Number(rows?.[0]?.monthly_credits ?? 0);
        currentPaygCredits = Number(rows?.[0]?.payg_credits ?? rows?.[0]?.credits ?? 0);
      }
      // Update the pay-as-you-go bucket. The DB trigger keeps profiles.credits as one visible total.
      {
        const newPaygCredits = currentPaygCredits + credits;
        const res = await fetch(`${SUPABASE_URL}/rest/v1/profiles?user_id=eq.${encodeURIComponent(uid)}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "Accept": "application/json",
            "Prefer": "return=representation",
            "Authorization": `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
            "apikey": SUPABASE_SERVICE_ROLE_KEY
          },
          body: JSON.stringify({
            monthly_credits: currentMonthlyCredits,
            payg_credits: newPaygCredits,
            credits: currentMonthlyCredits + newPaygCredits
          })
        });
        const updated = await sjson(res) || [];
        if (!res.ok || !Array.isArray(updated) || updated.length === 0) {
          const text = await res.text();
          return json(500, { error: "profiles update failed", detail: text });
        }
        credited = true;
      }
      await notifySale({ uid, transactionId: transaction_id, provider: "dodo", amountCents: amount_cents, currency, credits, product: meta.source === "automation" ? "automation" : "" }, { supabaseUrl: SUPABASE_URL, serviceKey: SUPABASE_SERVICE_ROLE_KEY });
    }

    // Send on every successful Dodo delivery. Meta safely deduplicates retries using event_id.
    const metaPurchase = await sendMetaPurchase({
      root,
      data,
      meta,
      uid,
      transaction_id,
      amount_cents,
      currency,
      return_url
    });

    // OpenAI Ads purchase conversion; OpenAI deduplicates retries on the transaction id.
    const settlementUsd = String(data.settlement_currency || "").toUpperCase() === "USD" && Number(data.settlement_amount) > 0;
    const openaiPurchase = await sendOpenAiOrder({
      transactionId: transaction_id,
      userId: uid,
      email: (data.customer || root.customer || {}).email || "",
      amountMinor: settlementUsd ? Number(data.settlement_amount) : amount_cents,
      currency: settlementUsd ? "USD" : currency,
      credits,
      productId: data.product_cart?.[0]?.product_id || "",
      oppref: meta.oppref,
      obref: meta.obref,
      ipAddress: meta.client_ip_address,
      userAgent: meta.client_user_agent,
      sourceUrl: return_url || "/pricing"
    });

    const purchaseAttribution = await attributePurchaseToChat({
      supabaseUrl: SUPABASE_URL,
      serviceKey: SUPABASE_SERVICE_ROLE_KEY,
      userId: uid,
      requestedSessionId: chat_session_id,
      provider,
      transactionId: transaction_id,
      amountCents: amount_cents,
      currency
    }).catch((error) => {
      console.error("Chat purchase attribution failed", error);
      return { attributed: false };
    });

    return json(200, { ok: true, credited, meta_purchase: metaPurchase, openai_purchase: openaiPurchase, buy_click: buyClickOutcome, chat_attribution: purchaseAttribution });
  } catch (e) {
    return json(500, { error: String(e?.message || e) });
  }
}

async function handleSubscriptionWebhook({
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  root,
  data,
  type,
  status,
  uid,
  plan_id,
  planConfig,
  monthly_credits,
  amount_cents,
  currency,
  provider,
  return_url,
  paid_at,
  chat_session_id = null,
  subscriptionPaymentTransactionId = null
}) {
  if (!uid || !plan_id || !planConfig) {
    return json(400, {
      error: "Missing subscription metadata",
      uid: !!uid,
      plan_id,
      known_plan: !!planConfig
    });
  }

  const rawStatus = String(data.status || status || "").toLowerCase();
  const current_period_start =
    data.previous_billing_date ||
    data.current_period_start ||
    data.created_at ||
    paid_at ||
    null;
  const current_period_end =
    data.next_billing_date ||
    data.current_period_end ||
    data.expires_at ||
    addOneMonthIso(current_period_start || paid_at) ||
    null;
  const cancel_at_period_end = Boolean(data.cancel_at_next_billing_date || data.cancel_at_period_end);
  const canceled_at = data.cancelled_at || data.canceled_at || null;
  const subscription_id =
    data.subscription_id ||
    data.subscription?.subscription_id ||
    data.subscription?.id ||
    data.payment?.subscription_id ||
    data.id ||
    root.subscription_id ||
    root.subscription?.subscription_id ||
    root.subscription?.id ||
    root.payment?.subscription_id ||
    root.id ||
    root.transaction_id ||
    data.transaction_id ||
    subscriptionPaymentTransactionId ||
    null;

  let subscriptionStatus = rawStatus || "inactive";
  if (type === "subscription.active" || type === "subscription.renewed") subscriptionStatus = "active";
  if (type === "subscription.on_hold") subscriptionStatus = "on_hold";
  if (type === "subscription.failed") subscriptionStatus = "failed";
  if (type === "subscription.expired") subscriptionStatus = "expired";
  if (type === "subscription.cancelled" || type === "subscription.canceled") subscriptionStatus = "cancelled";

  // If Dodo marks a scheduled cancellation but the period has not ended, keep access active.
  if (
    subscriptionStatus === "cancelled" &&
    cancel_at_period_end &&
    current_period_end &&
    Date.parse(current_period_end) > Date.now()
  ) {
    subscriptionStatus = "active";
  }

  const provider_customer_id =
    data.customer?.customer_id ||
    data.customer_id ||
    root.customer?.customer_id ||
    root.customer_id ||
    null;

  const subscriptionRow = {
    user_id: uid,
    status: subscriptionStatus,
    plan_id,
    ...(planConfig.automation ? {} : { unlimited_models: planConfig.unlimitedModels }),
    provider,
    provider_customer_id,
    provider_subscription_id: subscription_id,
    current_period_start,
    current_period_end,
    cancel_at_period_end,
    canceled_at,
    updated_at: new Date().toISOString()
  };

  {
    const table = planConfig.automation ? "automation_subscriptions" : "user_subscriptions";
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?on_conflict=user_id`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        ...(planConfig.automation ? { "Accept-Profile": "automation", "Content-Profile": "automation" } : {}),
        "Prefer": "resolution=merge-duplicates,return=representation",
        "Authorization": `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        "apikey": SUPABASE_SERVICE_ROLE_KEY
      },
      body: JSON.stringify([subscriptionRow])
    });
    if (!res.ok) {
      const detail = await sjson(res) || await res.text();
      return json(500, { error: `${table} upsert failed`, detail });
    }
  }

  let credited = false;
  let creditReason = "not a monthly credit grant event";
  let purchaseAttribution = { attributed: false };
  if (subscriptionStatus === "active" && monthly_credits > 0 && (type === "subscription.active" || type === "subscription.renewed" || subscriptionPaymentTransactionId)) {
    const monthlyTransactionId = [
      "subscription-period",
      uid,
      plan_id,
      dateKey(current_period_start || paid_at),
      dateKey(current_period_end || addOneMonthIso(current_period_start || paid_at)),
      "monthly-credits"
    ].join(":");

    const creditResult = await addCreditsOnce({
      SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY,
      transaction_id: monthlyTransactionId,
      uid,
      credits: monthly_credits,
      amount_cents,
      currency,
      status: "succeeded",
      provider,
      return_url,
      payload: root,
      paid_at,
      creditBucket: planConfig.automation ? "payg" : "monthly"
    });
    credited = creditResult.credited;
    creditReason = creditResult.reason;
    if (credited) await notifySale({ uid, transactionId: monthlyTransactionId, provider: "dodo", amountCents: amount_cents, currency, credits: monthly_credits, plan: true, product: planConfig.automation ? "automation" : "" }, { supabaseUrl: SUPABASE_URL, serviceKey: SUPABASE_SERVICE_ROLE_KEY });
    purchaseAttribution = await attributePurchaseToChat({
      supabaseUrl: SUPABASE_URL,
      serviceKey: SUPABASE_SERVICE_ROLE_KEY,
      userId: uid,
      requestedSessionId: chat_session_id,
      provider,
      transactionId: monthlyTransactionId,
      amountCents: amount_cents,
      currency
    }).catch((error) => {
      console.error("Chat subscription attribution failed", error);
      return { attributed: false };
    });
  }

  return json(200, {
    ok: true,
    subscription: true,
    status: subscriptionStatus,
    plan_id,
    credited,
    credit_reason: creditReason,
    chat_attribution: purchaseAttribution
  });
}

// Utils
function toInt(x){ const n = Number(x); return Number.isFinite(n) ? Math.trunc(n) : null; }

function addOneMonthIso(value) {
  const d = value ? new Date(value) : new Date();
  if (Number.isNaN(d.getTime())) return null;
  d.setMonth(d.getMonth() + 1);
  return d.toISOString();
}

function dateKey(value) {
  if (!value) return "unknown";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10) || "unknown";
  return d.toISOString().slice(0, 10);
}

async function sjson(res) { try { return await res.json(); } catch { return null; } }

function checkoutOutcomeForWebhook(type) {
  if (type === "payment.succeeded") return "succeeded";
  if (type === "payment.failed") return "failed";
  if (type === "payment.cancelled" || type === "payment.canceled") return "cancelled";
  if (type === "abandoned_checkout.detected") return "abandoned";
  if (type === "abandoned_checkout.recovered") return "recovered";
  return null;
}

async function retrieveDodoPayment(paymentId) {
  if (!paymentId) return null;
  const apiKey = process.env.DODO_PAYMENTS_API_KEY;
  if (!apiKey) {
    throw new Error("Missing DODO_PAYMENTS_API_KEY required to correlate this checkout outcome");
  }
  const baseUrl = String(process.env.DODO_PAYMENTS_BASE_URL || "https://live.dodopayments.com").replace(/\/+$/, "");
  const res = await fetch(`${baseUrl}/payments/${encodeURIComponent(paymentId)}`, {
    headers: {
      "Accept": "application/json",
      "Authorization": `Bearer ${apiKey}`
    }
  });
  const payload = await sjson(res);
  if (!res.ok) {
    throw new Error(`Dodo payment lookup failed (${res.status}): ${JSON.stringify(payload || {})}`);
  }
  return payload || null;
}

function firstProductId(value) {
  const cart = value?.product_cart || value?.productCart || null;
  if (!Array.isArray(cart) || cart.length === 0) return null;
  return cart[0]?.product_id || cart[0]?.productId || null;
}

function buyClickFailureReason({ normalizedType, data, payment }) {
  if (normalizedType === "abandoned_checkout.detected") {
    return data.abandonment_reason || "checkout_incomplete";
  }
  return data.error_message || payment?.error_message || data.error_code || payment?.error_code || null;
}

async function supabaseRows(res, operation) {
  const payload = await sjson(res);
  if (!res.ok) {
    throw new Error(`${operation} failed (${res.status}): ${JSON.stringify(payload || {})}`);
  }
  return Array.isArray(payload) ? payload : [];
}

async function trackBuyClickOutcome({
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  root,
  data,
  normalizedType,
  outcome
}) {
  const originalPaymentId =
    data.payment_id || root.payment_id || data.transaction_id || root.transaction_id || null;
  const recoveredPaymentId = data.recovered_payment_id || root.recovered_payment_id || null;

  let payment = null;
  let metadata = root.metadata || data.metadata || data.payment?.metadata || {};
  let uid = metadata.uid || null;
  let credits = Number(metadata.credits || 0);
  let productId = firstProductId(data) || firstProductId(root);
  let email = data.customer?.email || root.customer?.email || metadata.email || null;

  // Abandoned-checkout payloads contain only recovery fields. Fetch the original
  // payment to recover uid/credits/product metadata for deterministic matching.
  if ((!uid || !credits || !productId) && originalPaymentId) {
    payment = await retrieveDodoPayment(originalPaymentId);
    const paymentMetadata = payment?.metadata || {};
    metadata = { ...paymentMetadata, ...metadata };
    uid = uid || metadata.uid || null;
    credits = credits || Number(metadata.credits || 0);
    productId = productId || firstProductId(payment);
    email = email || payment?.customer?.email || metadata.email || null;
  }

  const authHeaders = {
    "Accept": "application/json",
    "Authorization": `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
    "apikey": SUPABASE_SERVICE_ROLE_KEY
  };

  // Webhook retries and recovery payments should find the already-linked row first.
  let rows = [];
  if (originalPaymentId) {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/buy_click_events?payment_id=eq.${encodeURIComponent(originalPaymentId)}&select=id,payment_id,recovered_payment_id&limit=1`,
      { headers: authHeaders }
    );
    rows = await supabaseRows(res, "buy_click_events payment lookup");
  }
  if (rows.length === 0 && originalPaymentId) {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/buy_click_events?recovered_payment_id=eq.${encodeURIComponent(originalPaymentId)}&select=id,payment_id,recovered_payment_id&limit=1`,
      { headers: authHeaders }
    );
    rows = await supabaseRows(res, "buy_click_events recovered-payment lookup");
  }

  // First delivery for this checkout: match the latest still-unresolved click.
  if (rows.length === 0 && uid) {
    const filters = [
      `user_id=eq.${encodeURIComponent(uid)}`,
      "checkout_status=in.(clicked,processing)",
      "select=id,payment_id,recovered_payment_id",
      "order=created_at.desc",
      "limit=1"
    ];
    if (credits > 0) filters.splice(1, 0, `credits=eq.${encodeURIComponent(credits)}`);
    if (productId) filters.splice(1, 0, `product_id=eq.${encodeURIComponent(productId)}`);
    const res = await fetch(`${SUPABASE_URL}/rest/v1/buy_click_events?${filters.join("&")}`, {
      headers: authHeaders
    });
    rows = await supabaseRows(res, "buy_click_events click lookup");
  }

  const failureReason = buyClickFailureReason({ normalizedType, data, payment });
  const existing = rows[0] || null;
  const outcomeFields = {
    checkout_status: outcome,
    payment_id: existing?.payment_id || originalPaymentId,
    recovered_payment_id: recoveredPaymentId || existing?.recovered_payment_id || null,
    dodo_event_type: normalizedType,
    failure_reason: failureReason,
    status_updated_at: new Date().toISOString(),
    webhook_payload: root
  };

  if (existing?.id) {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/buy_click_events?id=eq.${encodeURIComponent(existing.id)}`,
      {
        method: "PATCH",
        headers: {
          ...authHeaders,
          "Content-Type": "application/json",
          "Prefer": "return=representation"
        },
        body: JSON.stringify(outcomeFields)
      }
    );
    const updated = await supabaseRows(res, "buy_click_events outcome update");
    return { tracked: updated.length > 0, action: "updated", id: existing.id, status: outcome };
  }

  // If browser analytics failed but Dodo metadata is complete, retain the outcome
  // as a reconstructed buy-click row rather than losing the payment attempt.
  if (uid && credits > 0) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/buy_click_events`, {
      method: "POST",
      headers: {
        ...authHeaders,
        "Content-Type": "application/json",
        "Prefer": "return=representation"
      },
      body: JSON.stringify([{
        user_id: uid,
        email,
        event_name: "buy_clicked",
        credits,
        product_id: productId,
        page_path: null,
        ...outcomeFields
      }])
    });
    const inserted = await supabaseRows(res, "buy_click_events outcome insert");
    return { tracked: inserted.length > 0, action: "inserted", id: inserted[0]?.id || null, status: outcome };
  }

  return {
    tracked: false,
    action: "unmatched",
    status: outcome,
    reason: "Dodo payment metadata did not contain uid and credits"
  };
}

async function addCreditsOnce({
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  transaction_id,
  uid,
  credits,
  amount_cents,
  currency,
  status,
  provider,
  return_url,
  payload,
  paid_at,
  creditBucket = "payg"
}) {
  {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/payments?on_conflict=transaction_id`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "Prefer": "resolution=ignore-duplicates,return=representation",
        "Authorization": `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        "apikey": SUPABASE_SERVICE_ROLE_KEY
      },
      body: JSON.stringify([{
        transaction_id,
        uid,
        credits,
        amount_cents,
        currency,
        status: null,
        provider,
        return_url,
        payload,
        paid_at
      }])
    });
    if (!res.ok) {
      const detail = await sjson(res) || await res.text();
      return { credited: false, reason: "payments insert failed", detail };
    }
  }

  let won = false;
  {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/payments?transaction_id=eq.${encodeURIComponent(transaction_id)}&status=is.null`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "Prefer": "return=representation",
        "Authorization": `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        "apikey": SUPABASE_SERVICE_ROLE_KEY
      },
      body: JSON.stringify({
        status,
        uid,
        credits,
        amount_cents,
        currency,
        provider,
        return_url,
        payload,
        paid_at
      })
    });
    const updated = await sjson(res) || [];
    won = res.ok && Array.isArray(updated) && updated.length > 0;
  }
  if (!won) return { credited: false, reason: "already credited" };

  let currentMonthlyCredits = 0;
  let currentPaygCredits = 0;
  {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/profiles?user_id=eq.${encodeURIComponent(uid)}&select=credits,monthly_credits,payg_credits`, {
      headers: {
        "Accept": "application/json",
        "Authorization": `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        "apikey": SUPABASE_SERVICE_ROLE_KEY
      }
    });
    const rows = await sjson(res) || [];
    if (!res.ok || !Array.isArray(rows) || rows.length === 0) {
      return { credited: false, reason: "profiles fetch failed or 0 rows" };
    }
    currentMonthlyCredits = Number(rows?.[0]?.monthly_credits ?? 0);
    currentPaygCredits = Number(rows?.[0]?.payg_credits ?? rows?.[0]?.credits ?? 0);
  }

  {
    const newMonthlyCredits = creditBucket === "monthly"
      ? currentMonthlyCredits + credits
      : currentMonthlyCredits;
    const newPaygCredits = creditBucket === "monthly"
      ? currentPaygCredits
      : currentPaygCredits + credits;

    const res = await fetch(`${SUPABASE_URL}/rest/v1/profiles?user_id=eq.${encodeURIComponent(uid)}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "Prefer": "return=representation",
        "Authorization": `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        "apikey": SUPABASE_SERVICE_ROLE_KEY
      },
      body: JSON.stringify({
        monthly_credits: newMonthlyCredits,
        payg_credits: newPaygCredits,
        credits: newMonthlyCredits + newPaygCredits
      })
    });
    const updated = await sjson(res) || [];
    if (!res.ok || !Array.isArray(updated) || updated.length === 0) {
      return { credited: false, reason: "profiles update failed" };
    }
  }

  return {
    credited: true,
    reason: creditBucket === "monthly" ? "monthly credits added" : "pay-as-you-go credits added"
  };
}

async function sendMetaPurchase({
  root,
  data,
  meta,
  uid,
  transaction_id,
  amount_cents,
  currency,
  return_url
}) {
  const pixelId = process.env.META_PIXEL_ID || "1336278884948294";
  const accessToken = process.env.META_CONVERSIONS_API_TOKEN;
  if (!accessToken) {
    return { sent: false, skipped: "missing META_CONVERSIONS_API_TOKEN" };
  }
  if (amount_cents == null || !currency) {
    return { sent: false, skipped: "missing payment amount or currency" };
  }

  const customer = data.customer || root.customer || {};
  const billing = data.billing || root.billing || {};
  const names = splitName(customer.name || data.card_holder_name || "");

  const user_data = compact({
    em: hashedArray(customer.email),
    ph: hashedArray(customer.phone_number || customer.phone),
    fn: hashedArray(names.first),
    ln: hashedArray(names.last),
    ct: hashedArray(billing.city),
    st: hashedArray(billing.state),
    zp: hashedArray(billing.zipcode || billing.postal_code),
    country: hashedArray(billing.country || data.card_issuing_country),
    external_id: hashedArray(uid),
    // Store these browser values in Dodo metadata when creating checkout for stronger attribution.
    fbp: meta.fbp || null,
    fbc: meta.fbc || null,
    client_ip_address: meta.client_ip_address || null,
    client_user_agent: meta.client_user_agent || null
  });

  const payload = {
    data: [{
      event_name: "Purchase",
      event_time: Math.floor(Date.now() / 1000),
      event_id: transaction_id,
      action_source: "website",
      event_source_url: return_url || process.env.META_EVENT_SOURCE_URL || undefined,
      user_data,
      custom_data: {
        currency: String(currency).toUpperCase(),
        value: currencyAmount(amount_cents, currency),
        order_id: transaction_id
      }
    }]
  };

  try {
    const res = await fetch(
      `https://graph.facebook.com/v25.0/${encodeURIComponent(pixelId)}/events?access_token=${encodeURIComponent(accessToken)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      }
    );
    const response = await res.json().catch(() => null);
    if (!res.ok) {
      console.error("Meta Purchase event failed", response);
      return { sent: false, error: response || `Meta HTTP ${res.status}` };
    }
    return { sent: true, events_received: response?.events_received ?? null };
  } catch (error) {
    console.error("Meta Purchase event failed", error);
    return { sent: false, error: String(error?.message || error) };
  }
}

function compact(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, value]) => value != null));
}

function splitName(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  return { first: parts[0] || null, last: parts.length > 1 ? parts.slice(1).join(" ") : null };
}

function normalize(value) {
  return String(value).trim().toLowerCase();
}

function hashedArray(value) {
  if (value == null || String(value).trim() === "") return undefined;
  return [sha256(normalize(value))];
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function currencyAmount(amount, currency) {
  const zeroDecimal = new Set(["BIF", "CLP", "DJF", "GNF", "JPY", "KMF", "KRW", "MGA", "PYG", "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF"]);
  return zeroDecimal.has(String(currency).toUpperCase()) ? amount : amount / 100;
}

function json(status, obj) {
  return {
    statusCode: status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type, Authorization"
    },
    body: JSON.stringify(obj)
  };
}
