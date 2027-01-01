// Runs the real creem-checkout function against a fake Supabase and Creem: what is asked, in which order, and that the
// buyer only gets a link when their wallet exists.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

Object.assign(process.env, {
  SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_ROLE_KEY: "service", CREEM_CREDITS: "on", CREEM_API_KEY: "creem_test_key", CREEM_CHECKOUT: "",
});
const { default: handler } = await import("../../netlify/functions/creem-checkout.mjs");

const realFetch = globalThis.fetch;
let calls, state;
const reply = (data, status = 200) => new Response(JSON.stringify(data), { status });
const creemCalls = () => calls.filter((c) => c.creem).map((c) => c.name);

beforeEach(() => {
  calls = [];
  state = { account: null, walletFails: false, offer: null, plan: null };
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    const method = init.method || "GET";
    const creem = url.hostname !== "db.test";
    const call = { creem, name: `${method} ${url.pathname.replace("/rest/v1", "")}`, body: init.body ? JSON.parse(init.body) : null, start: calls.length };
    calls.push(call);
    await new Promise((resolve) => setTimeout(resolve, 5));
    call.end = calls.length;
    call.done = true;
    if (url.pathname === "/auth/v1/user") return reply({ id: "u1", email: "a@b.c" });
    if (url.pathname.endsWith("/creem_accounts")) return reply(method === "GET" ? (state.account ? [state.account] : []) : null);
    if (url.pathname.endsWith("/user_subscriptions")) return reply(state.plan ? [state.plan] : []);
    if (url.pathname === "/v1/customers") return reply({ id: "cust_1" });
    if (url.pathname === "/v1/customer-credits/accounts") {
      if (method === "GET") return reply({ items: [] });
      return state.walletFails ? reply({ error: { code: "down" } }, 500) : reply({ id: "wallet_1" });
    }
    if (url.pathname === "/v1/checkouts") return reply({ id: "ch_1", checkout_url: "https://www.creem.io/checkout/ch_1" });
    return reply([]);
  };
});
afterEach(() => { globalThis.fetch = realFetch; });

const buy = (body, context) => handler(new Request("https://hansora.co/.netlify/functions/creem-checkout", { method: "POST", headers: { Authorization: "Bearer t", "Content-Type": "application/json" }, body: JSON.stringify(body) }), context);

test("first purchase: same Creem requests as before, wallet and checkout at the same time, link only when both are done", async () => {
  const res = await buy({ credits: 90 });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).url, "https://www.creem.io/checkout/ch_1");
  assert.deepEqual(creemCalls().sort(), ["GET /v1/customer-credits/accounts", "POST /v1/checkouts", "POST /v1/customer-credits/accounts", "POST /v1/customers"]);
  const find = (name) => calls.find((c) => c.name === name);
  assert.ok(find("POST /v1/checkouts").start < find("GET /v1/customer-credits/accounts").end, "the checkout does not wait for the wallet");
  assert.equal(find("POST /v1/checkouts").body.customer.id, "cust_1");
  assert.deepEqual(find("POST /creem_accounts").body, [{ user_id: "u1", customer_id: "cust_1", account_id: "wallet_1" }]);
});

test("returning buyer: one Creem request", async () => {
  state.account = { user_id: "u1", customer_id: "cust_9", account_id: "wallet_9" };
  const res = await buy({ credits: 90 });
  assert.equal(res.status, 200);
  assert.deepEqual(creemCalls(), ["POST /v1/checkouts"]);
  assert.equal(calls.find((c) => c.creem).body.customer.id, "cust_9");
});

test("no wallet, no link: the buyer never pays into an account that cannot receive the credits", async () => {
  state.walletFails = true;
  const res = await buy({ credits: 90 });
  assert.equal(res.status, 502);
  assert.equal((await res.json()).url, undefined);
  assert.ok(!calls.some((c) => c.name === "POST /buy_click_events"), "no buy click for a checkout nobody saw");
});

test("a refused plan or offer asks Creem for nothing", async () => {
  state.plan = { status: "active", current_period_end: null };
  assert.equal((await buy({ plan_id: "pro_monthly" })).status, 409);
  assert.equal((await buy({ credits: 45, starter: true })).status, 403);
  assert.deepEqual(creemCalls(), []);
});

test("the buy click and the timings are saved after the answer", async () => {
  const later = [];
  await buy({ credits: 90 }, { waitUntil: (work) => later.push(work) });
  assert.equal(later.length, 1);
  await later[0];
  assert.equal(calls.find((c) => c.name === "POST /buy_click_events").body[0].payment_id, "ch_1");
  const [timing] = calls.find((c) => c.name === "POST /creem_checkout_timings").body;
  assert.equal(timing.auth_ms + timing.account_ms + timing.creem_ms, timing.total_ms);
});
