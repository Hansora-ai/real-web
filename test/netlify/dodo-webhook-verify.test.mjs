import test from "node:test";
import assert from "node:assert/strict";
import { confirmUnsignedWithDodo, handler } from "../../netlify/functions/dodo-webhook.mjs";

// The request that granted 1,050,000 credits on 30 Dec 2026: unsigned, made-up payment id.
const forged = {
  type: "payment.succeeded",
  status: "succeeded",
  metadata: { uid: "attacker", credits: 999999 },
  data: {
    payment_id: "pay_exploit_88233d09",
    total_amount: 19900,
    currency: "USD",
    product_cart: [{ product_id: "pdt_e8UPGoRi6Sf36NoxV7fAF", quantity: 100 }],
    metadata: { uid: "attacker" }
  }
};

test("unsigned webhook with a payment Dodo does not know is refused", async () => {
  const out = await confirmUnsignedWithDodo(forged, { lookup: async () => { throw new Error("404"); } });
  assert.equal(out, null);
});

test("unsigned webhook keeps only what Dodo's API returns", async () => {
  const real = { payment_id: "pay_real", status: "succeeded", product_cart: [{ product_id: "pdt_Gi01FZTv21T44htKut7lG", quantity: 1 }], metadata: { uid: "buyer" } };
  const body = { ...forged, data: { ...forged.data, payment_id: "pay_real" } };
  const out = await confirmUnsignedWithDodo(body, { lookup: async id => (id === "pay_real" ? real : null) });
  assert.deepEqual(out, { type: "payment.succeeded", data: real });
});

test("unsigned non-payment events and mismatched ids are refused", async () => {
  const lookup = async () => ({ payment_id: "other", status: "succeeded" });
  assert.equal(await confirmUnsignedWithDodo({ type: "subscription.active", data: { payment_id: "x" } }, { lookup }), null);
  assert.equal(await confirmUnsignedWithDodo(forged, { lookup }), null);
  assert.equal(await confirmUnsignedWithDodo({ type: "payment.succeeded", data: {} }, { lookup }), null);
});

test("handler refuses the forged request when no secret is set and Dodo has no such payment", async () => {
  const saved = { ...process.env };
  delete process.env.DODO_WEBHOOK_SECRET;
  process.env.DODO_WEBHOOK_ENABLED = "1";
  process.env.DODO_PAYMENTS_API_KEY = "test";
  process.env.SUPABASE_URL = "https://supabase.invalid";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test";
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => { calls.push(String(url)); return new Response(JSON.stringify({ code: "NOT_FOUND" }), { status: 404 }); };
  try {
    const res = await handler({ httpMethod: "POST", headers: {}, body: JSON.stringify(forged) });
    assert.equal(res.statusCode, 401);
    assert.ok(calls.every(url => url.includes("dodopayments.com/payments/")), "nothing but the Dodo lookup was called");
  } finally {
    globalThis.fetch = realFetch;
    process.env = saved;
  }
});

test("the Dodo webhook is off by default: the forged request gets 410 and nothing is called", async () => {
  const saved = { ...process.env };
  delete process.env.DODO_WEBHOOK_ENABLED;
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => { calls.push(String(url)); return new Response("{}", { status: 200 }); };
  try {
    const res = await handler({ httpMethod: "POST", headers: {}, body: JSON.stringify(forged) });
    assert.equal(res.statusCode, 410);
    assert.equal(calls.length, 0);
  } finally {
    globalThis.fetch = realFetch;
    process.env = saved;
  }
});
