import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { recordCheckoutClick, markCheckoutPaid, markStaleCheckouts } from "../../lib/payments/creem-buy-clicks.mjs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const fakeRest = (reply = []) => {
  const calls = [];
  const rest = async (path, opts = {}) => { calls.push({ path, ...opts }); if (reply instanceof Error) throw reply; return reply; };
  return { rest, calls };
};

test("a Creem pack checkout is recorded as a Buy click", async () => {
  const { rest, calls } = fakeRest();
  const ok = await recordCheckoutClick({ userId: "u1", email: "a@b.c", productId: "prod_6tudGQlnZSFvFrJuJ7ui39", checkoutId: "ch_123", returnUrl: "https://hansora.co/pricing_ru?creem=success" }, { rest });
  assert.equal(ok, true);
  assert.equal(calls[0].path, "buy_click_events");
  assert.equal(calls[0].method, "POST");
  assert.deepEqual(calls[0].body[0], { user_id: "u1", email: "a@b.c", event_name: "buy_clicked", credits: 90, product_id: "prod_6tudGQlnZSFvFrJuJ7ui39", page_path: "/pricing_ru", checkout_status: "clicked", payment_id: "ch_123" });
});

test("plans and unknown products are not recorded (the table needs credits > 0)", async () => {
  const { rest, calls } = fakeRest();
  assert.equal(await recordCheckoutClick({ userId: "u1", productId: "prod_plan", checkoutId: "ch_1" }, { rest }), false);
  assert.equal(calls.length, 0);
});

test("a database error never breaks the checkout or the webhook", async () => {
  const { rest } = fakeRest(new Error("database_500"));
  assert.equal(await recordCheckoutClick({ userId: "u1", productId: "prod_6tudGQlnZSFvFrJuJ7ui39", checkoutId: "ch_1" }, { rest }), false);
  assert.equal(await markCheckoutPaid({ object: { id: "ch_1" } }, { rest }), 0);
  assert.equal(await markStaleCheckouts({ rest }), 0);
});

test("checkout.completed marks that checkout's click as paid", async () => {
  const { rest, calls } = fakeRest([{ id: 1 }]);
  const n = await markCheckoutPaid({ object: { id: "ch_9" } }, { rest, now: () => new Date("2026-12-23T10:00:00Z") });
  assert.equal(n, 1);
  assert.equal(calls[0].path, "buy_click_events?payment_id=eq.ch_9&checkout_status=neq.succeeded");
  assert.equal(calls[0].method, "PATCH");
  assert.equal(calls[0].body.checkout_status, "succeeded");
});

test("Creem checkouts unpaid after 60 minutes become abandoned", async () => {
  const { rest, calls } = fakeRest([{ id: 1 }, { id: 2 }]);
  const n = await markStaleCheckouts({ rest, now: () => new Date("2026-12-23T10:00:00Z") });
  assert.equal(n, 2);
  assert.equal(calls[0].path, `buy_click_events?checkout_status=eq.clicked&payment_id=like.ch_*&created_at=lt.${encodeURIComponent("2026-12-23T09:00:00.000Z")}`);
  assert.equal(calls[0].body.checkout_status, "abandoned");
});

test("checkout, webhook and the 5-minute sync are wired up", () => {
  assert.match(read("netlify/functions/creem-checkout.mjs"), /recordCheckoutClick\(/);
  assert.match(read("netlify/functions/creem-webhook.mjs"), /markCheckoutPaid\(event\)/);
  assert.match(read("netlify/functions/creem-credits-sync.mjs"), /markStaleCheckouts\(\)/);
});
