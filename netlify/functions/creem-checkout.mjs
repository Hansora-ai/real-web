// Opens a Creem checkout for a Hansora credit pack, POST { credits: 90, return_url? }, or a monthly plan,
// POST { plan_id: "pro_monthly", return_url? }, with the user's session token.
// The user gets a Creem customer and a "generation" credit wallet first, so Creem adds the purchased credits to it.
// Available only while CREEM_CREDITS is "on", or "test" for the user IDs in CREEM_TEST_USER_IDS.
import { authenticateRequest } from "../../lib/sales-agent/auth.mjs";
import { creemClient, productForCredits, productForPlan } from "../../lib/payments/creem.mjs";
import { storeConfigured, rest } from "../../lib/payments/creem-store.mjs";
import { planFor } from "../../lib/payments/creem-subscriptions.mjs";
import { ensureCreemAccount } from "../../lib/payments/creem-account.mjs";
import { creemCreditsEnabledFor } from "../../lib/payments/creem-spend.mjs";
import { config as offerConfig, db as offerDb, starterAvailable } from "../../lib/business/chatgpt-offer.mjs";
import { adCookies } from "../../lib/ads/openai-conversions.mjs";
import { recordCheckoutClick } from "../../lib/payments/creem-buy-clicks.mjs";

const SITE = "https://hansora.co";
const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

// A user can hold one Creative plan and one Automation plan. Buying a second one of the same kind would charge twice.
async function hasActivePlan(userId, automation) {
  const rows = await rest(`${automation ? "automation_subscriptions" : "user_subscriptions"}?user_id=eq.${encodeURIComponent(userId)}&select=status,current_period_end&limit=1`, { profile: automation ? "automation" : undefined });
  const row = rows?.[0];
  return Boolean(row && row.status === "active" && (!row.current_period_end || Date.parse(row.current_period_end) > Date.now()));
}

function returnUrl(value) {
  try {
    const url = new URL(String(value || ""), SITE);
    if (url.origin === SITE) { url.searchParams.set("creem", "success"); return url.toString(); }
  } catch { /* fall through */ }
  return `${SITE}/pricing?creem=success`;
}

// OpenAI Ads attribution: the pixel's first-party cookies plus the buyer's IP and browser, so the purchase (sent later
// from creem-webhook) can be matched to the ad click.
function adMetadata(request) {
  const out = adCookies(request.headers.get("cookie"));
  const ip = request.headers.get("x-nf-client-connection-ip") || request.headers.get("x-forwarded-for") || "";
  const ua = request.headers.get("user-agent") || "";
  if (ip) out.client_ip = ip.split(",")[0].trim().slice(0, 64);
  if (ua) out.client_ua = ua.slice(0, 400);
  return out;
}

export default async function handler(request) {
  if (request.method !== "POST") return json(405, { error: "Use POST." });
  try {
    const user = await authenticateRequest({ headers: Object.fromEntries(request.headers) }).catch(() => null);
    if (!user?.id) return json(401, { error: "Please sign in first." });
    // Creem sells every pack and plan. Emergency switch: CREEM_CHECKOUT=off in Netlify pauses it, and every Buy
    // button then opens Dodo, as before.
    if (String(process.env.CREEM_CHECKOUT || "").trim().toLowerCase() === "off") return json(403, { error: "creem_checkout_unavailable" });
    if (!creemCreditsEnabledFor(user.id) || !process.env.CREEM_API_KEY || !storeConfigured()) return json(403, { error: "creem_checkout_unavailable" });
    if (!user.email) return json(400, { error: "Your account needs an email address to pay." });
    const body = await request.json().catch(() => ({}));
    const planId = typeof body.plan_id === "string" ? body.plan_id : "";
    const plan = planId ? planFor(planId) : null;
    const starter = !planId && body.starter === true;
    const productId = planId ? productForPlan(planId) : productForCredits(body.credits, { starter });
    if (!productId || (planId && !plan)) return json(400, { error: planId ? "This plan is not available with this payment method yet." : "This credit pack is not available with this payment method yet." });
    if (plan && await hasActivePlan(user.id, plan.automation)) return json(409, { error: "already_subscribed" });
    // The $4.99 starter pack is only for accounts whose welcome offer is running, or ended unused without a purchase.
    if (starter) {
      const cfg = offerConfig();
      const ok = cfg.enabled ? await starterAvailable(offerDb(cfg), user.id).catch(() => false) : false;
      if (!ok) return json(403, { error: "offer_unavailable" });
    }

    const creem = creemClient();
    const account = await ensureCreemAccount(user.id, { client: creem, email: user.email });
    const successUrl = returnUrl(body.return_url);
    const checkout = await creem.createCheckout({
      productId,
      customerId: account.customer_id,
      successUrl,
      metadata: { user_id: user.id, ...(planId ? { plan_id: planId } : { credits: String(body.credits) }), source: starter ? "hansora_welcome_starter" : body.source === "automation" || plan?.automation ? "automation" : "hansora_web", ...adMetadata(request) },
      requestId: `hansora_${user.id}_${Date.now()}`,
    });
    // Analytics for the reports and the "you didn't finish your purchase" email; never blocks the checkout.
    await recordCheckoutClick({ userId: user.id, email: user.email, productId, checkoutId: checkout.id, returnUrl: successUrl });
    return json(200, { url: checkout.checkout_url });
  } catch (error) {
    console.error("creem_checkout_failed", JSON.stringify({ message: error?.message, status: error?.status, code: error?.code }));
    return json(502, { error: "Could not open the checkout. Please try again." });
  }
}
