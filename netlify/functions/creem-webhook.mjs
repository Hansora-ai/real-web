// Creem webhook (Developers > Webhooks in the Creem dashboard): https://hansora.co/.netlify/functions/creem-webhook
// Verifies the creem-signature header with CREEM_WEBHOOK_SECRET, then records credit purchases and refunds.
// See lib/payments/creem-webhook.mjs.
import { verifyWebhookSignature } from "../../lib/payments/creem.mjs";
import { handleCheckoutCompleted, handleRefundCreated } from "../../lib/payments/creem-webhook.mjs";
import { handleSubscriptionEvent, isSubscriptionEvent } from "../../lib/payments/creem-subscriptions.mjs";
import { notifySale } from "../../lib/business/sale-alert.mjs";
import { markCheckoutPaid } from "../../lib/payments/creem-buy-clicks.mjs";

const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export default async function handler(request) {
  if (request.method !== "POST") return json(405, { error: "Use POST." });
  const raw = await request.text();
  if (!verifyWebhookSignature(raw, request.headers.get("creem-signature"), process.env.CREEM_WEBHOOK_SECRET)) return json(401, { error: "invalid signature" });
  let event;
  try { event = JSON.parse(raw); } catch { return json(400, { error: "invalid json" }); }
  try {
    const supabase = { supabaseUrl: String(process.env.SUPABASE_URL || "").replace(/\/+$/, ""), serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE || "" };
    let result = { ok: true, ignored: event?.eventType || "unknown" };
    if (event?.eventType === "checkout.completed") {
      result = await handleCheckoutCompleted(event, { notifySale: (sale) => notifySale(sale, supabase) });
      await markCheckoutPaid(event);
    }
    else if (event?.eventType === "refund.created") result = await handleRefundCreated(event);
    else if (isSubscriptionEvent(event?.eventType)) result = await handleSubscriptionEvent(event, { notifySale: (sale) => notifySale(sale, supabase) });
    console.info("creem_webhook", JSON.stringify({ type: event?.eventType, id: event?.id, ...result }));
    return json(200, result);
  } catch (error) {
    // A 5xx makes Creem retry the delivery; the handlers are safe to run again.
    console.error("creem_webhook_failed", JSON.stringify({ type: event?.eventType, id: event?.id, message: error?.message }));
    return json(500, { error: "processing failed" });
  }
}
