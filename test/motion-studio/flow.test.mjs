// The whole server flow against an in-memory database and fake providers:
// start (charge) → plan (frames + words) → background worker (reAPI → KIE, code test-run) → check, plus refunds.
import test from "node:test";
import assert from "node:assert/strict";

process.env.SUPABASE_URL = "https://db.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
process.env.DEPLOY_URL = "https://site.test";
process.env.REAPI_API_KEY = "reapi-key";
process.env.KIE_API_KEY = "kie-key";
process.env.ELEVENLABS_API_KEY = "el-key";

const db = { profiles: [], user_generations: [] };
const providerCalls = [];
let providerMode = "ok";
let worker = null;
const CODE = "function render(ctx, t, W, H) { var w = M.words[0]; if (!w) throw Error('no words'); ctx.globalAlpha = M.window(t, w.start, w.end + 2); ctx.font = M.font(W * 0.06); ctx.fillText(w.text, W * 0.1, H * 0.2); }";

function filterRows(table, query) {
  return db[table].filter((row) => {
    for (const [key, raw] of query) {
      if (["select", "limit"].includes(key)) continue;
      const [op, ...rest] = raw.split("."); const value = rest.join(".");
      const actual = key.startsWith("meta->>") ? row.meta?.[key.slice(7)] : row[key];
      const text = actual === undefined || actual === null ? null : String(actual);
      if (op === "eq" && text !== value) return false;
      if (op === "gte" && !(text >= value)) return false;
    }
    return true;
  });
}

const reply = (status, body) => new Response(body === undefined ? "" : JSON.stringify(body), { status });
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(String(input)), method = init.method || "GET";
  const body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : null;
  if (url.host === "db.test" && url.pathname === "/auth/v1/user") return reply(200, { id: "user-1" });
  if (url.host === "db.test" && url.pathname.startsWith("/storage/v1/object/")) return reply(200, {});
  if (url.host === "db.test" && url.pathname.startsWith("/rest/v1/")) {
    const table = url.pathname.split("/")[3], query = [...url.searchParams.entries()];
    if (method === "GET") return reply(200, filterRows(table, query));
    if (method === "POST") { const row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...body }; db[table].push(row); return reply(201, [row]); }
    if (method === "PATCH") { const rows = filterRows(table, query); rows.forEach((r) => Object.assign(r, structuredClone(body))); return reply(200, rows); }
  }
  if (url.host === "api.elevenlabs.io") return reply(200, { token: "single-use" });
  if (url.host === "site.test") { worker = JSON.parse(init.body); return reply(202); }
  if (url.host === "api.reapi.ai" || url.host === "api.kie.ai") {
    const name = url.host === "api.reapi.ai" ? "reapi" : "kie";
    providerCalls.push({ name, body, headers: init.headers });
    if (providerMode === "all-fail" || (providerMode === "reapi-fails" && name === "reapi")) return reply(503, { error: "down" });
    if (name === "reapi") {
      // reAPI answers as a stream (server-sent events), like the real service; the text arrives in pieces.
      assert.equal(body.stream, true);
      const text = "```javascript\n" + CODE + "\n```", half = Math.floor(text.length / 2);
      const events = [
        { type: "message_start", message: { usage: { input_tokens: 10 } } },
        { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "" } },
        { type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "Planning the design..." } },
        { type: "content_block_start", index: 1, content_block: { type: "text", text: "" } },
        { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: text.slice(0, half) } },
        { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: text.slice(half) } },
        { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 20 } },
        { type: "message_stop" },
      ];
      const sse = events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
      return new Response(sse, { status: 200, headers: { "Content-Type": "text/event-stream" } });
    }
    return reply(200, { stop_reason: "end_turn", content: [{ type: "text", text: "```javascript\n" + CODE + "\n```" }], usage: { input_tokens: 10, output_tokens: 20 } });
  }
  throw Error(`unexpected fetch ${url}`);
};

const { default: start } = await import("../../netlify/functions/motion-studio-start.mjs");
const { default: plan } = await import("../../netlify/functions/motion-studio-plan.mjs");
const { handler: work } = await import("../../netlify/functions/motion-studio-worker-background.mjs");
const { default: check } = await import("../../netlify/functions/motion-studio-check.mjs");

const auth = { Authorization: "Bearer user-token", "Content-Type": "application/json" };
const post = (fn, body) => fn(new Request("https://site.test/x", { method: "POST", headers: auth, body: JSON.stringify(body) }));
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(2000, 1)]).toString("base64");
const credits = () => db.profiles[0].credits;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(400, 2)]).toString("base64");
async function runOnce(seconds = 20) {
  await sleep(5100); // start is limited to one request per 5 seconds per user
  const started = await (await post(start, { seconds, prompt: "Use orange" })).json();
  assert.ok(started.run_id, JSON.stringify(started));
  const planned = await post(plan, { run_id: started.run_id, images: [{ name: "logo", data: png, width: 512, height: 256 }], words: [["Hello", 0.5, 0.9], ["world.", 1, 1.4]], frames: [{ t: 0.5, data: jpeg }], face: [[0.5, 0.5, 0.4, 0.4, 0.25], ["bad"], [1, 9, 9, 9, 9]], duration: seconds, width: 1080, height: 1920, options: { speaker: "stay", fullscreen: "times", style: "luxury", moments: [[3, 6]], away: [[8, 10]], extra: "x" } });
  assert.equal(planned.status, 202);
  await work({ body: JSON.stringify(worker) });
  const status = await (await check(new Request(`https://site.test/x?run_id=${started.run_id}`, { headers: auth }))).json();
  return { started, status };
}

test("a run charges once, uses reAPI and returns the animation code", async () => {
  db.profiles = [{ user_id: "user-1", credits: 50 }];
  providerMode = "ok"; providerCalls.length = 0;
  const { started, status } = await runOnce(20);
  assert.equal(started.cost, 16);
  assert.equal(credits(), 34);
  assert.equal(status.status, "done");
  assert.equal(status.code, CODE);
  assert.deepEqual(status.words, [["Hello", 0.5, 0.9], ["world.", 1, 1.4]]);
  assert.deepEqual(providerCalls.map((c) => c.name), ["reapi"]);
  const content = providerCalls[0].body.messages[0].content;
  assert.ok(content.some((b) => b.type === "image" && b.source.type === "url" && b.source.url.startsWith("https://db.test/storage/v1/object/public/")));
  assert.match(content.at(-1).text, /Use orange/);
  assert.match(content.at(-1).text, /Captions are ON/);
  // the user's settings are cleaned, stored with the run, given to Claude and returned to the player
  assert.deepEqual(status.options, { speaker: "stay", fullscreen: "times", style: "luxury", moments: [[3, 6]], away: [[8, 10]] });
  assert.match(content.at(-1).text, /STAYS IN PLACE/);
  assert.match(content.at(-1).text, /FULL-SCREEN SCENES exactly at: 0:03/);
  assert.match(content.at(-1).text, /head \(incl\. hair\) was measured.*\[\[0\.5,0\.5,0\.4,0\.4,0\.25\]\]/);
  // the user's logo is stored and shown to Claude as M.images[0]
  const logo = content.findIndex((b) => b.type === "text" && /M\.images\[0\] \("logo", 512×256\)/.test(b.text));
  assert.ok(logo > 0);
  assert.match(content[logo + 1].source.url, /image-1\.png$/);
  assert.equal(providerCalls[0].headers["x-api-key"], "reapi-key");
});

test("when reAPI fails, KIE is used; when both fail, credits come back once", async () => {
  db.profiles = [{ user_id: "user-1", credits: 50 }];
  providerMode = "reapi-fails"; providerCalls.length = 0;
  const first = await runOnce(20);
  assert.equal(first.status.status, "done");
  assert.deepEqual(providerCalls.map((c) => c.name), ["reapi", "kie"]);
  assert.equal(providerCalls.at(-1).headers.Authorization, "Bearer kie-key");
  assert.equal(credits(), 34);

  providerMode = "all-fail";
  const second = await runOnce(20);
  assert.equal(second.status.status, "failed");
  assert.equal(second.status.refunded, true);
  assert.equal(credits(), 34); // charged 16, refunded 16
  // running the worker again cannot refund or call the model a second time
  const calls = providerCalls.length;
  await work({ body: JSON.stringify(worker) });
  assert.equal(providerCalls.length, calls);
  assert.equal(credits(), 34);
});

test("not enough credits, too long, and paying for a shorter video are refused", async () => {
  db.profiles = [{ user_id: "user-1", credits: 1 }];
  await sleep(5100);
  assert.equal((await post(start, { seconds: 20 })).status, 402);
  db.profiles = [{ user_id: "user-1", credits: 50 }];
  await sleep(5100);
  assert.equal((await post(start, { seconds: 400 })).status, 400);
  await sleep(5100);
  const started = await (await post(start, { seconds: 10 })).json();
  const response = await post(plan, { run_id: started.run_id, words: [], frames: [{ t: 0.5, data: jpeg }], duration: 120, width: 1080, height: 1920 });
  assert.equal(response.status, 400);
  // a cancelled run (transcription failed) gives the credits back
  const before = credits();
  const cancelled = await (await post(plan, { run_id: started.run_id, cancel: true, reason: "transcription_failed" })).json();
  assert.equal(cancelled.refunded, true);
  assert.equal(credits(), before + 14);
});

test("a file that is not a picture is refused as a user image", async () => {
  db.profiles = [{ user_id: "user-1", credits: 50 }];
  await sleep(5100);
  const started = await (await post(start, { seconds: 10 })).json();
  const response = await post(plan, { run_id: started.run_id, images: [{ name: "x", data: Buffer.from("<script>alert(1)</script>".repeat(10)).toString("base64"), width: 10, height: 10 }], words: [["Hi", 0, 1]], frames: [{ t: 0.5, data: jpeg }], duration: 10, width: 1080, height: 1920 });
  assert.equal(response.status, 400);
});
