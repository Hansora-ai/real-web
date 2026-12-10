// OpenAI Ads (ads in ChatGPT): server-side purchase events through the Conversions API.
// Docs: https://developers.openai.com/ads/conversions-api
//
// The browser pixel (inline in each page's <head>, events in public/oai-ads.js) reports page views, sign-ups and
// checkout starts. Purchases are sent from the payment webhooks instead, so an ad blocker or a closed tab never hides a
// sale and the amount is the one the payment provider confirmed. The event id is the payment's transaction id, so a
// webhook retry is counted once (OpenAI deduplicates on pixel id + event type + id).
//
// Env: OPENAI_ADS_CAPI_KEY (Ads Manager > Conversions > key icon). Without it nothing is sent.
//      OPENAI_ADS_PIXEL_ID (optional, defaults to the Hansora website pixel).
import { createHash } from "node:crypto";

export const OPENAI_ADS_ENDPOINT = "https://bzr.openai.com/v1/events";
export const DEFAULT_PIXEL_ID = "P9V87pxHU7Xw62iU3qQJCX";
const SITE = "https://hansora.co";

export function openAiAdsConfig(env = process.env) {
  return {
    pixelId: String(env.OPENAI_ADS_PIXEL_ID || DEFAULT_PIXEL_ID).trim(),
    apiKey: String(env.OPENAI_ADS_CAPI_KEY || "").trim(),
  };
}

const sha256 = (value) => createHash("sha256").update(value, "utf8").digest("hex");

function hashedList(value, normalize) {
  if (value == null) return undefined;
  const normalized = normalize(String(value));
  return normalized ? [sha256(normalized)] : undefined;
}

const clean = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined && v !== null && v !== ""));

function siteUrl(value) {
  try {
    const url = new URL(String(value || ""), SITE);
    if (url.protocol === "https:" || url.protocol === "http:") return `${url.origin}${url.pathname}`;
  } catch { /* fall through */ }
  return `${SITE}/pricing`;
}

// amountMinor: integer in the currency's ISO 4217 minor unit (cents for USD, whole yen for JPY).
export function buildOrderEvent({
  transactionId, userId, email, amountMinor, currency, credits, productId,
  oppref, obref, ipAddress, userAgent, sourceUrl, timestampMs = Date.now(),
}) {
  if (!transactionId) throw new Error("transactionId is required");
  const amount = Math.round(Number(amountMinor));
  const hasAmount = Number.isFinite(amount) && amount > 0 && currency;
  const user = clean({
    emails_sha256: hashedList(email, (v) => v.trim().toLowerCase()),
    external_ids_sha256: hashedList(userId, (v) => v.trim()),
    ip_address: ipAddress ? String(ipAddress).split(",")[0].trim() : undefined,
    user_agent: userAgent ? String(userAgent).slice(0, 512) : undefined,
    obref: obref || undefined,
  });
  const item = clean({
    id: String(productId || (credits ? `credits_${credits}` : "credits")),
    name: credits ? `${credits} credits` : "Hansora credits",
    content_type: "product",
    quantity: 1,
  });
  return clean({
    id: String(transactionId),
    type: "order_created",
    timestamp_ms: Math.round(Number(timestampMs) || Date.now()),
    oppref: oppref || undefined,
    source_url: siteUrl(sourceUrl),
    action_source: "web",
    user: Object.keys(user).length ? user : undefined,
    data: clean({
      type: "contents",
      amount: hasAmount ? amount : undefined,
      currency: hasAmount ? String(currency).toUpperCase() : undefined,
      contents: [item],
    }),
  });
}

// Never throws: tracking must not break a payment webhook.
export async function sendOpenAiOrder(sale, { fetchImpl = fetch, env = process.env, timeoutMs = 4000 } = {}) {
  const { pixelId, apiKey } = openAiAdsConfig(env);
  if (!apiKey) return { sent: false, skipped: "missing OPENAI_ADS_CAPI_KEY" };
  let event;
  try { event = buildOrderEvent(sale); } catch (error) { return { sent: false, error: String(error?.message || error) }; }
  try {
    const res = await fetchImpl(`${OPENAI_ADS_ENDPOINT}?pid=${encodeURIComponent(pixelId)}`, {
      method: "POST",
      headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ integration_source: "hansora_server", events: [event] }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error("openai_ads_order_failed", JSON.stringify({ status: res.status, detail: detail.slice(0, 300) }));
      return { sent: false, error: `HTTP ${res.status}` };
    }
    return { sent: true };
  } catch (error) {
    console.error("openai_ads_order_failed", JSON.stringify({ message: error?.message }));
    return { sent: false, error: String(error?.message || error) };
  }
}

// Reads the pixel's first-party cookies (__oppref = ad click, __obref = browser) from a request's Cookie header.
export function adCookies(cookieHeader) {
  const out = {};
  for (const part of String(cookieHeader || "").split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const key = part.slice(0, i).trim();
    if (key !== "__oppref" && key !== "__obref") continue;
    let value = part.slice(i + 1).trim();
    try { value = decodeURIComponent(value); } catch { /* keep raw */ }
    if (value && value.length <= 512) out[key === "__oppref" ? "oppref" : "obref"] = value;
  }
  return out;
}
