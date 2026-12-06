import test from "node:test";
import assert from "node:assert/strict";
import { motionCost, transcriptLines, frameTimes, compactWords, wordObjects, MAX_FRAMES } from "../../public/motion-studio/plan.mjs";
import { extractCode, checkCode, requestDesign } from "../../lib/motion-studio/claude.mjs";

test("price: 4 credits + 4 per started 15 seconds", () => {
  assert.equal(motionCost(0), 8);
  assert.equal(motionCost(10), 8);
  assert.equal(motionCost(15), 8);
  assert.equal(motionCost(16), 12);
  assert.equal(motionCost(37), 16);
  assert.equal(motionCost(60), 20);
  assert.equal(motionCost(180), 52);
});

test("words are stored compactly and turned back into objects", () => {
  const rows = compactWords([{ text: " Hi ", start: 0.123, end: 0.456 }, ["there", 0.5, 0.9], { text: "", start: 1 }, { text: "x", start: "bad" }]);
  assert.deepEqual(rows, [["Hi", 0.12, 0.46], ["there", 0.5, 0.9]]);
  assert.deepEqual(wordObjects(rows)[1], { text: "there", start: 0.5, end: 0.9 });
});

test("transcript lines group words with times", () => {
  const text = transcriptLines([["Hi", 0, 0.3], ["there.", 0.35, 0.7], ["Next", 2, 2.3], ["idea", 2.35, 2.7]]);
  assert.equal(text, "[0.0–0.7] Hi there.\n[2.0–2.7] Next idea");
});

test("frame times: one every 4 seconds, capped", () => {
  assert.deepEqual(frameTimes(10), [0.5, 4.5, 8.5]);
  assert.equal(frameTimes(10000).length, MAX_FRAMES);
});

test("extractCode takes the code out of a fenced answer", () => {
  assert.equal(extractCode("Here:\n```javascript\nfunction render(){}\n```\nDone"), "function render(){}");
  assert.equal(extractCode("function render(){}"), "function render(){}");
});

const GOOD = "function render(ctx, t, W, H) { ctx.save(); ctx.font = M.font(W * 0.05); ctx.fillStyle = '#fff'; ctx.globalAlpha = M.window(t, 1, 4); ctx.fillText(M.words.length ? M.words[0].text : 'Hi', W * 0.1, H * 0.2); ctx.restore(); }\nfunction camera(t) { return { scale: 1 + 0.1 * M.ease.inOut(M.progress(t, 2, 3)), x: 0.5, y: 0.4 }; }";
const info = { words: [{ text: "Hello", start: 0.5, end: 0.9 }], duration: 10, width: 1080, height: 1920 };

test("checkCode accepts working code and rejects broken, slow or unsafe code", async () => {
  assert.equal(await checkCode(GOOD, info), "");
  assert.match(await checkCode("function render(ctx, t) {", info), /error/);
  assert.match(await checkCode("var x = 1;", info), /render function missing/);
  assert.match(await checkCode("function render(ctx, t) { if (t > 3) missing(); }", info), /missing is not defined/);
  assert.match(await checkCode("function render() { while (true) {} }", info), /too slow/);
  assert.match(await checkCode("function render() { if (typeof process !== 'undefined' || typeof require !== 'undefined' || typeof fetch !== 'undefined') throw Error('leak'); }", info), /^$/);
  assert.equal(await checkCode("", info), "no code");
  const withLogo = "function render(ctx, t, W, H) { var img = M.images[0]; if (!img || img.width !== 400) throw Error('no image info'); ctx.drawImage(img.image, 0, 0, W * 0.2, W * 0.2 * img.height / img.width); }";
  assert.equal(await checkCode(withLogo, { ...info, images: [{ name: "logo", width: 400, height: 200 }] }), "");
});

const message = (code) => ({ stop_reason: "end_turn", content: [{ type: "text", text: "```javascript\n" + code + "\n```" }], usage: { input_tokens: 1, output_tokens: 2 } });
const quiet = { warn() {} };

test("requestDesign uses reAPI first and falls back to KIE", async () => {
  const calls = [];
  const providers = [
    { name: "reapi", key: () => "k1", call: async () => { calls.push("reapi"); throw Error("HTTP 503"); } },
    { name: "kie", key: () => "k2", call: async () => { calls.push("kie"); return message(GOOD); } },
  ];
  const result = await requestDesign({ frames: [], transcript: "", ...info }, { providers, log: quiet });
  assert.deepEqual(calls, ["reapi", "kie"]);
  assert.equal(result.provider, "kie");
  assert.equal(result.code, GOOD);
});

test("broken code gets one repair round with the error", async () => {
  const seen = [];
  const providers = [{ name: "reapi", key: () => "k1", call: async (key, messages) => {
    seen.push(structuredClone(messages));
    return seen.length === 1 ? message("function render(ctx, t) { boom(); }") : message(GOOD);
  } }];
  const result = await requestDesign({ frames: [], ...info }, { providers, log: quiet });
  assert.equal(result.code, GOOD);
  assert.equal(seen.length, 2);
  assert.match(seen[1].at(-1).content, /boom is not defined/);
  assert.equal(result.usage.length, 2);
});

test("requestDesign fails when every provider fails or the code can't be fixed", async () => {
  const providers = [
    { name: "reapi", key: () => "k1", call: async () => message("function render() { nope(); }") },
    { name: "kie", key: () => "", call: async () => message(GOOD) },
  ];
  await assert.rejects(requestDesign({ frames: [], ...info }, { providers, log: quiet }), (error) => {
    assert.match(error.details.join(" "), /reapi: runtime error/);
    assert.match(error.details.join(" "), /kie: not configured/);
    return true;
  });
});

test("a cut-off answer gets a repair round asking for compact code", async () => {
  const seen = [];
  const cut = { stop_reason: "max_tokens", content: [{ type: "text", text: "```javascript\nfunction render(ctx, t) { ctx.fillText('a'," }], usage: {} };
  const providers = [{ name: "reapi", key: () => "k", call: async (key, messages) => { seen.push(structuredClone(messages)); return seen.length === 1 ? cut : message(GOOD); } }];
  const result = await requestDesign({ frames: [], ...info }, { providers, log: quiet });
  assert.equal(result.code, GOOD);
  assert.match(seen[1].at(-1).content, /cut off/);
});

test("an answer with no text at all is asked again without an empty assistant turn", async () => {
  const seen = [];
  const empty = { stop_reason: "max_tokens", content: [{ type: "thinking", thinking: "..." }], usage: {} };
  const providers = [{ name: "reapi", key: () => "k", call: async (key, messages) => { seen.push(structuredClone(messages)); return seen.length === 1 ? empty : message(GOOD); } }];
  const result = await requestDesign({ frames: [], ...info }, { providers, log: quiet });
  assert.equal(result.code, GOOD);
  assert.equal(seen[1].length, 1);
  assert.match(seen[1][0].content.at(-1).text, /no usable code/);
});

test("no provider call starts when there is no time left", async () => {
  let called = 0;
  const providers = [{ name: "reapi", key: () => "k", call: async () => { called++; return message(GOOD); } }];
  await assert.rejects(requestDesign({ frames: [], ...info }, { providers, log: quiet, budgetMs: 1000 }), (error) => /no time left/.test(error.details.join(" ")));
  assert.equal(called, 0);
});

test("captions: drawn automatically, styled by the design, or turned off", async () => {
  const { RUNTIME } = await import("../../public/motion-studio/runtime.mjs");
  const { buildScene } = new Function(RUNTIME + "\nreturn { buildScene };")();
  const words = [{ text: "Hello", start: 0.5, end: 0.9 }, { text: "world.", start: 1, end: 1.4 }, { text: "Next", start: 3, end: 3.3 }];
  const fake = () => {
    const texts = [];
    const ctx = new Proxy({}, {
      get: (s, k) => k === "fillText" ? (text) => texts.push(String(text)) : k === "measureText" ? (x) => ({ width: String(x).length * 20 }) : k in s ? s[k] : () => {},
      set: (s, k, v) => { s[k] = v; return true; },
    });
    return { ctx, texts };
  };
  const info = (captions) => ({ words, images: [], duration: 5, width: 1080, height: 1920, captions });
  let a = fake();
  buildScene("function render(ctx, t, W, H) {}", info(true)).render(a.ctx, 1.2, 1080, 1920);
  assert.ok(a.texts.includes("Hello") && a.texts.includes("world."));
  a = fake();
  buildScene("function render(ctx, t, W, H) {}", info(true)).render(a.ctx, 2.5, 1080, 1920);
  assert.deepEqual(a.texts, []); // a pause: no caption
  a = fake();
  buildScene("function render(ctx, t, W, H) { M.caption(ctx, t, W, H, { uppercase: true }); }", info(true)).render(a.ctx, 1.2, 1080, 1920);
  assert.deepEqual(a.texts, ["HELLO", "WORLD."]); // drawn once, in the design's style
  a = fake();
  buildScene("function render(ctx, t, W, H) { M.caption(ctx, t, W, H, { hide: true }); }", info(true)).render(a.ctx, 1.2, 1080, 1920);
  assert.deepEqual(a.texts, []);
  a = fake();
  buildScene("function render(ctx, t, W, H) {}", info(false)).render(a.ctx, 1.2, 1080, 1920);
  assert.deepEqual(a.texts, []);
  assert.equal(await checkCode("function render(ctx, t, W, H) { var p = M.stagger(t, 0, 2); M.caption(ctx, t, W, H, { box: true, y: M.captionY(W, H) }); }", { words, duration: 5, width: 1080, height: 1920 }), "");
});
