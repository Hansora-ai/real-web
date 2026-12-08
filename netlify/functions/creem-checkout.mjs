// Opens a Creem checkout for a Hansora credit pack. POST { credits: 90, return_url? } with the user's session token.
// The user gets a Creem customer and a "generation" credit wallet first, so Creem adds the purchased credits to it.
// Available only while CREEM_CREDITS is "on", or "test" for the user IDs in CREEM_TEST_USER_IDS.
import { authenticateRequest } from "../../lib/sales-agent/auth.mjs";
import { creemClient, productForCredits } from "../../lib/payments/creem.mjs";
import { storeConfigured } from "../../lib/payments/creem-store.mjs";
import { ensureCreemAccount } from "../../lib/payments/creem-account.mjs";
import { creemCreditsEnabledFor } from "../../lib/payments/creem-spend.mjs";
import { config as offerConfig, db as offerDb, isActive as offerActive } from "../../lib/business/chatgpt-offer.mjs";

const SITE = "https://hansora.co";
const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

function returnUrl(value) {
  try {
    const url = new URL(String(value || ""), SITE);
    if (url.origin === SITE) { url.searchParams.set("creem", "success"); return url.toString(); }
  } catch { /* fall through */ }
  return `${SITE}/pricing?creem=success`;
}

export default async function handler(request) {
  if (request.method !== "POST") return json(405, { error: "Use POST." });
  try {
    const user = await authenticateRequest({ headers: Object.fromEntries(request.headers) }).catch(() => null);
    if (!user?.id) return json(401, { error: "Please sign in first." });
    if (!creemCreditsEnabledFor(user.id) || !process.env.CREEM_API_KEY || !storeConfigured()) return json(403, { error: "creem_checkout_unavailable" });
    if (!user.email) return json(400, { error: "Your account needs an email address to pay." });
    const body = await request.json().catch(() => ({}));
    const starter = body.starter === true;
    const productId = productForCredits(body.credits, { starter });
    if (!productId) return json(400, { error: "This credit pack is not available with this payment method yet." });
    // The $4.99 starter pack is only for accounts whose welcome offer is running.
    if (starter) {
      const cfg = offerConfig();
      const offer = cfg.enabled ? await offerDb(cfg).offer(user.id).catch(() => null) : null;
      if (!offerActive(offer)) return json(403, { error: "offer_unavailable" });
    }

    const creem = creemClient();
    const account = await ensureCreemAccount(user.id, { client: creem, email: user.email });
    const checkout = await creem.createCheckout({
      productId,
      customerId: account.customer_id,
      successUrl: returnUrl(body.return_url),
      metadata: { user_id: user.id, credits: String(body.credits), source: starter ? "hansora_welcome_starter" : "hansora_web" },
      requestId: `hansora_${user.id}_${Date.now()}`,
    });
    return json(200, { url: checkout.checkout_url });
  } catch (error) {
    console.error("creem_checkout_failed", JSON.stringify({ message: error?.message, status: error?.status, code: error?.code }));
    return json(502, { error: "Could not open the checkout. Please try again." });
  }
}
