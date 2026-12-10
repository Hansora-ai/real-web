import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { buildOrderEvent, sendOpenAiOrder, adCookies, OPENAI_ADS_ENDPOINT } from "../../lib/ads/openai-conversions.mjs";

const sha = (v) => createHash("sha256").update(v).digest("hex");

test("builds an order_created event with hashed user data and minor-unit amount", () => {
  const event = buildOrderEvent({
    transactionId: "creem_ord_1", userId: "u-1", email: "  Buyer@Example.COM ", amountMinor: 499, currency: "usd",
    credits: 450, productId: "prod_x", oppref: "op1", obref: "ob1", ipAddress: "1.2.3.4, 10.0.0.1", userAgent: "UA",
    sourceUrl: "https://hansora.co/pricing?creem=success", timestampMs: 1700000000000,
  });
  assert.equal(event.id, "creem_ord_1");
  assert.equal(event.type, "order_created");
  assert.equal(event.action_source, "web");
  assert.equal(event.source_url, "https://hansora.co/pricing");
  assert.equal(event.oppref, "op1");
  assert.deepEqual(event.user.emails_sha256, [sha("buyer@example.com")]);
  assert.deepEqual(event.user.external_ids_sha256, [sha("u-1")]);
  assert.equal(event.user.ip_address, "1.2.3.4");
  assert.equal(event.user.obref, "ob1");
  assert.deepEqual(event.data, { type: "contents", amount: 499, currency: "USD", contents: [{ id: "prod_x", name: "450 credits", content_type: "product", quantity: 1 }] });
});

test("omits amount when it is missing and never sends raw email", () => {
  const event = buildOrderEvent({ transactionId: "t", email: "a@b.co" });
  assert.equal(event.data.amount, undefined);
  assert.equal(event.data.currency, undefined);
  assert.ok(!JSON.stringify(event).includes("a@b.co"));
  assert.equal(event.oppref, undefined);
});

test("skips without an API key", async () => {
  let called = false;
  const r = await sendOpenAiOrder({ transactionId: "t" }, { env: {}, fetchImpl: async () => { called = true; } });
  assert.equal(r.sent, false);
  assert.equal(called, false);
});

test("posts to the Conversions API with the pixel id and bearer key", async () => {
  let req;
  const r = await sendOpenAiOrder({ transactionId: "t1", amountMinor: 999, currency: "USD" }, {
    env: { OPENAI_ADS_CAPI_KEY: "k", OPENAI_ADS_PIXEL_ID: "PIX" },
    fetchImpl: async (url, init) => { req = { url, init }; return { ok: true, text: async () => "" }; },
  });
  assert.equal(r.sent, true);
  assert.equal(req.url, `${OPENAI_ADS_ENDPOINT}?pid=PIX`);
  assert.equal(req.init.headers.Authorization, "Bearer k");
  const body = JSON.parse(req.init.body);
  assert.equal(body.events.length, 1);
  assert.equal(body.events[0].id, "t1");
  assert.equal(body.validate_only, undefined);
});

test("does not throw when the API fails", async () => {
  const r = await sendOpenAiOrder({ transactionId: "t" }, { env: { OPENAI_ADS_CAPI_KEY: "k" }, fetchImpl: async () => { throw new Error("down"); } });
  assert.equal(r.sent, false);
  const r2 = await sendOpenAiOrder({ transactionId: "t" }, { env: { OPENAI_ADS_CAPI_KEY: "k" }, fetchImpl: async () => ({ ok: false, status: 400, text: async () => "bad" }) });
  assert.equal(r2.error, "HTTP 400");
});

test("reads pixel cookies from a Cookie header", () => {
  assert.deepEqual(adCookies("a=1; __oppref=op%3D1; __obref=ob2; __obrefx=no"), { oppref: "op=1", obref: "ob2" });
  assert.deepEqual(adCookies(""), {});
});
