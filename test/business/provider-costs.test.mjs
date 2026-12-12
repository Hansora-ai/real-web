import test from "node:test";
import assert from "node:assert/strict";
import { taskCost, syncProviderCosts, settings } from "../../lib/business/provider-costs.mjs";
import { runCost } from "../../lib/business/costs.mjs";

const cfg = settings({ SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_ROLE_KEY: "service", KIE_API_KEY: "kie", REAPI_API_KEY: "reapi" });
const reply = (body, status = 200) => async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

test("KIE: creditsConsumed of a finished task × $0.005", async () => {
  const done = await taskCost({ provider: "kie", task_id: "t1" }, cfg, reply({ code: 200, data: { taskId: "t1", state: "success", creditsConsumed: 27 } }));
  assert.deepEqual(done, { status: "ok", credits: 27, usd: 0.135 });
  const failed = await taskCost({ provider: "kie", task_id: "t1" }, cfg, reply({ code: 200, data: { taskId: "t1", state: "fail", creditsConsumed: 0 } }));
  assert.equal(failed.usd, 0);
  assert.equal((await taskCost({ provider: "kie", task_id: "t1" }, cfg, reply({ code: 200, data: { taskId: "t1", state: "generating" } }))).status, "pending");
  assert.equal((await taskCost({ provider: "kie", task_id: "t1" }, cfg, reply({ code: 200, data: { taskId: "other", state: "success", creditsConsumed: 5 } }))).status, "not_found");
  assert.equal((await taskCost({ provider: "kie", task_id: "t1" }, cfg, reply({ code: 200, data: { taskId: "t1", state: "success" } }))).status, "not_found");
  assert.equal((await taskCost({ provider: "kie", task_id: "t1" }, cfg, reply({}, 503))).status, "error");
  assert.equal((await taskCost({ provider: "kie", task_id: "t1" }, cfg, async () => { throw new Error("network"); })).status, "error");
});

test("reAPI: usage.credits of a finished task × $0.001; failed without usage is free", async () => {
  assert.deepEqual(await taskCost({ provider: "reapi", task_id: "r1" }, cfg, reply({ id: "r1", status: "completed", usage: { credits: 145 } })), { status: "ok", credits: 145, usd: 0.145 });
  assert.deepEqual(await taskCost({ provider: "reapi", task_id: "r1" }, cfg, reply({ id: "r1", status: "failed", usage: null })), { status: "ok", credits: 0, usd: 0 });
  assert.equal((await taskCost({ provider: "reapi", task_id: "r1" }, cfg, reply({ id: "r1", status: "processing" }))).status, "pending");
  assert.equal((await taskCost({ provider: "reapi", task_id: "r1" }, cfg, reply({}, 404))).status, "not_found");
  assert.equal((await taskCost({ provider: "reapi", task_id: "r1" }, cfg, reply({ id: "r1", status: "completed" }))).status, "error");
});

test("sync saves finished costs, skips running tasks and writes nothing for an empty batch", async () => {
  const saved = [];
  const fetchImpl = async (url, options = {}) => {
    const u = String(url);
    if (u.endsWith("/rpc/provider_cost_candidates")) return new Response(JSON.stringify([
      { generation_id: "g1", user_id: "u1", provider: "kie", task_id: "k1", attempts: 0 },
      { generation_id: "g2", user_id: "u2", provider: "reapi", task_id: "r1", attempts: 0 },
      { generation_id: "g3", user_id: "u3", provider: "kie", task_id: "k2", attempts: 2 }
    ]));
    if (u.includes("generation_provider_costs")) { saved.push(...JSON.parse(options.body)); return new Response(null, { status: 201 }); }
    if (u.includes("recordInfo?taskId=k1")) return new Response(JSON.stringify({ code: 200, data: { taskId: "k1", state: "success", creditsConsumed: 29 } }));
    if (u.includes("recordInfo?taskId=k2")) return new Response(JSON.stringify({ code: 200, data: { taskId: "k2", state: "generating" } }));
    if (u.includes("/tasks/r1")) return new Response(JSON.stringify({ id: "r1", status: "completed", usage: { credits: 145 } }));
    throw new Error("unexpected " + u);
  };
  const result = await syncProviderCosts({ env: { SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_ROLE_KEY: "s", KIE_API_KEY: "k", REAPI_API_KEY: "r" }, fetchImpl });
  assert.equal(result.saved, 2); assert.equal(result.pending, 1); assert.equal(result.usd, 0.29);
  assert.deepEqual(saved.map((r) => [r.generation_id, r.status, r.usd]).sort(), [["g1", "ok", 0.145], ["g2", "ok", 0.145]]);
});

test("the dashboard uses the provider's real cost first, even for a failed run", () => {
  assert.deepEqual(runCost({ kind: "video", provider: "Grok", model: "grok-imagine/image-to-video", status: "done", resolution: "720p", duration: 10, charged_cost: 3, provider_cost_usd: "0.1" }), { usd: 0.1, model: "Grok Video", how: "recorded" });
  assert.equal(runCost({ kind: "video", provider: "Grok", model: "grok", status: "failed", provider_cost_usd: "0.05" }).usd, 0.05);
  assert.equal(runCost({ kind: "video", provider: "Grok", model: "grok", status: "failed" }).usd, 0);
});
