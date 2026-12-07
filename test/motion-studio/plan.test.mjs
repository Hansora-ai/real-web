import test from "node:test";
import assert from "node:assert/strict";
import { motionCost, transcriptLines, frameTimes, compactWords, wordObjects, faceTrack, MAX_FRAMES } from "../../public/motion-studio/plan.mjs";
import { extractCode, checkCode, requestDesign } from "../../lib/motion-studio/claude.mjs";

test("price: at least a 30% margin over the Claude cost ($0.50 + $0.006 per second)", () => {
  assert.equal(motionCost(0), 8);
  assert.equal(motionCost(15), 10);
  assert.equal(motionCost(37), 12);
  assert.equal(motionCost(60), 14);
  assert.equal(motionCost(180), 26);
  assert.equal(motionCost(999), 26);
  for (const s of [1, 15, 37, 60, 120, 180]) {
    const cost = 0.5 + 0.006 * s, revenue = motionCost(s) * 10 * 0.009;
    assert.ok(1 - cost / revenue >= 0.3, `margin at ${s}s`);
  }
});

test("words are stored compactly and turned back into objects", () => {
  const rows = compactWords([{ text: " Hi ", start: 0.123, end: 0.456 }, ["there", 0.5, 0.9], { text: "", start: 1 }, { text: "x", start: "bad" }]);
  assert.deepEqual(rows, [["Hi", 0.12, 0.46], ["there", 0.5, 0.9]]);
  assert.deepEqual(wordObjects(rows)[1], { text: "there", start: 0.5, end: 0.9 });
});

test("transcript lines give every word its number and time", () => {
  const text = transcriptLines([["Hi", 0, 0.3], ["there.", 0.35, 0.7], ["Next", 2, 2.3], ["idea", 2.35, 2.7]]);
  assert.equal(text, "[0.0–0.7] 0:Hi@0.00 1:there.@0.35\n[2.0–2.7] 2:Next@2.00 3:idea@2.35");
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
  const withLogo = "function render(ctx, t, W, H) { var img = M.images[0]; if (!img || img.width !== 400) throw Error('no image info'); ctx.drawImage(img.image, W * 0.1, H * 0.15, W * 0.2, W * 0.2 * img.height / img.width); }";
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

test("a cut-off answer is continued where it stopped and the parts are joined", async () => {
  const seen = [];
  const half = GOOD.length >> 1;
  const cut = { stop_reason: "max_tokens", content: [{ type: "text", text: "```javascript\n" + GOOD.slice(0, half) }], usage: { output_tokens: 5 } };
  const rest = { stop_reason: "end_turn", content: [{ type: "text", text: "```javascript\n" + GOOD.slice(half) + "\n```" }], usage: { output_tokens: 3 } };
  const providers = [{ name: "reapi", key: () => "k", call: async (key, messages) => { seen.push(structuredClone(messages)); return seen.length === 1 ? cut : rest; } }];
  const result = await requestDesign({ frames: [], ...info }, { providers, log: quiet });
  assert.equal(result.code, GOOD);
  assert.equal(seen.length, 2);
  assert.equal(seen[1].at(-2).role, "assistant");
  assert.match(seen[1].at(-1).content, /Continue EXACTLY/);
  assert.equal(result.usage.length, 2);
});

test("an answer still cut off after continuing gets a repair round", async () => {
  const seen = [];
  const cut = { stop_reason: "max_tokens", content: [{ type: "text", text: "```javascript\nfunction render(ctx, t) { ctx.fillText('a'," }], usage: {} };
  const providers = [{ name: "reapi", key: () => "k", call: async (key, messages) => { seen.push(structuredClone(messages)); return seen.length <= 3 ? cut : message(GOOD); } }];
  const result = await requestDesign({ frames: [], ...info }, { providers, log: quiet });
  assert.equal(result.code, GOOD);
  assert.equal(seen.length, 4);
  assert.match(seen[3].at(-1).content, /cut off/);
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

test("the check finds words shown before they are spoken and text on the face", async () => {
  const words = [{ text: "Hello", start: 0.5, end: 0.9 }, { text: "amazing", start: 4, end: 4.5 }, { text: "price", start: 6, end: 6.4 }];
  const at = { words, duration: 8, width: 1080, height: 1920 };
  const placed = "var FACE = [[0, 0.5, 0.4, 0.5, 0.3]];\nfunction render(ctx, t, W, H) { var r = M.freeAreas(t, W, H)[0];" +
    " if (t >= M.at(1)) { ctx.save(); ctx.font = M.font(80, 800); ctx.textAlign = 'center'; ctx.fillText('AMAZING', r.x + r.w / 2, r.y + r.h / 2); ctx.restore(); }" +
    " M.icon(ctx, 'star', W * 0.5, H * 0.1, 100, { progress: M.progress(t, 1, 1.5) });" +
    " if (t > 6 && t < 7) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); ctx.font = M.font(200, 900); ctx.textAlign = 'center'; ctx.fillText('PRICE', W / 2, H * 0.4); } }";
  assert.equal(await checkCode(placed, at), "");
  const problem = await checkCode("function render(ctx, t, W, H) { ctx.font = M.font(90, 800); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('Amazing price', W / 2, H * 0.38); }", at);
  assert.match(problem, /^quality: /);
  assert.match(problem, /"Amazing" at 0s but spoken at 4s/);
  assert.match(problem, /cover the speaker's face/);
  assert.match(await checkCode("function render(ctx, t, W, H) { ctx.font = M.font(60); ctx.fillText('Hi', 4, 40); }", at), /too close to the frame edges/);
});

test("a design with only quality problems is fixed once, and kept if the fix fails", async () => {
  const early = "function render(ctx, t, W, H) { ctx.font = M.font(60); ctx.fillText('later', W * 0.1, H * 0.1); }";
  const words = [{ text: "now", start: 0.5, end: 0.9 }, { text: "later", start: 5, end: 5.4 }];
  const input = { frames: [], words, duration: 8, width: 1080, height: 1920 };
  const seen = [];
  let providers = [{ name: "reapi", key: () => "k", call: async (key, messages) => { seen.push(structuredClone(messages)); return seen.length === 1 ? message(early) : message(GOOD); } }];
  let result = await requestDesign(input, { providers, log: quiet });
  assert.equal(result.code, GOOD);
  assert.match(seen[1].at(-1).content, /BEFORE they are spoken/);
  providers = [{ name: "reapi", key: () => "k", call: async (key, messages) => (messages.length === 1 ? message(early) : message("function render() { boom(); }")) }];
  result = await requestDesign(input, { providers, log: quiet });
  assert.equal(result.code, early);
  providers = [{ name: "reapi", key: () => "k", call: async (key, messages) => { if (messages.length > 1) throw Error("HTTP 500"); return message(early); } }];
  result = await requestDesign(input, { providers, log: quiet });
  assert.equal(result.code, early);
});

test("runtime helpers: word times, icons, face and free areas", async () => {
  const { RUNTIME } = await import("../../public/motion-studio/runtime.mjs");
  const { buildScene } = new Function("Path2D", RUNTIME + "\nreturn { buildScene };")(function () {});
  const scene = buildScene("var FACE = [[0, 0.5, 0.3, 0.4, 0.2], [10, 0.5, 0.5, 0.4, 0.2]];\nfunction render() {}", { words: [{ text: "a", start: 1, end: 1.2 }, { text: "b", start: 2, end: 2.5 }], duration: 10, width: 1080, height: 1920 });
  const M = scene.M;
  assert.equal(M.at(1), 2); assert.equal(M.end(1), 2.5); assert.equal(M.at(99), 2);
  assert.deepEqual(M.face(5), { x: 0.5, y: 0.4, w: 0.4, h: 0.2 });
  const areas = M.freeAreas(5, 1080, 1920);
  assert.ok(areas.length >= 2);
  for (const r of areas) assert.ok(r.y + r.h <= 0.4 * 1920 - 0.1 * 1920 * 1.1 + 1 || r.y >= 0.5 * 1920 || r.x + r.w <= 0.3 * 1080 || r.x >= 0.7 * 1080);
  assert.ok(M.ICONS.includes("rocket") && M.ICONS.length >= 40);
  const calls = [];
  const ctx = new Proxy({}, { get: (s, k) => (k in s ? s[k] : (...a) => calls.push(k)), set: (s, k, v) => { s[k] = v; return true; } });
  assert.equal(M.icon(ctx, "rocket", 100, 100, 48, { progress: 0.5 }), true);
  assert.ok(calls.includes("stroke") && calls.includes("clip"));
  assert.equal(M.icon(ctx, "nope", 0, 0, 10), false);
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

test("the design can move the speaker into a frame and draw a background behind her", async () => {
  const { RUNTIME } = await import("../../public/motion-studio/runtime.mjs");
  const { buildScene, readCamera } = new Function("Path2D", RUNTIME + "\nreturn { buildScene, readCamera };")(function () {});
  const code = "var FACE = [[0, 0.5, 0.35, 0.4, 0.2]];\nfunction background(ctx, t, W, H) { ctx.fillRect(0, 0, W, H); }\nfunction render() {}\n" +
    "function camera(t) { return t < 5 ? { scale: 1 } : { scale: 1, x: 0.5, y: 0.35, frame: { x: 0.1, y: 0.5, w: 0.8, h: 0.4, r: 0.2 } }; }";
  const scene = buildScene(code, { words: [], duration: 10, width: 1080, height: 1920 });
  assert.equal(typeof scene.background, "function");
  assert.equal(readCamera(scene, 1).frame, null);
  assert.deepEqual(readCamera(scene, 6).frame, { x: 0.1, y: 0.5, w: 0.8, h: 0.4, r: 0.2 });
  const full = scene.M.screenFace(1, 1080, 1920);
  assert.ok(Math.abs(full.x - 0.3 * 1080) < 1 && Math.abs(full.w - 0.4 * 1080) < 1 && Math.abs(full.y - 0.25 * 1920) < 1);
  const card = scene.M.screenFace(6, 1080, 1920);
  assert.ok(card.y >= 0.5 * 1920 - 1 && card.y + card.h <= 0.9 * 1920 + 1, "the face moves with the speaker's frame");
  // text in the top half is fine once the speaker sits in the lower card
  const moved = code.replace("function render() {}", "function render(ctx, t, W, H) { if (t >= 5) { ctx.font = M.font(90, 800); ctx.textAlign = 'center'; ctx.fillText('BIG', W / 2, H * 0.3); } }");
  assert.equal(await checkCode(moved, { words: [], duration: 10, width: 1080, height: 1920 }), "");
  const covered = code.replace("function render() {}", "function render(ctx, t, W, H) { if (t >= 5) { ctx.font = M.font(90, 800); ctx.textAlign = 'center'; ctx.fillText('BIG', W / 2, H * 0.68); } }");
  assert.match(await checkCode(covered, { words: [], duration: 10, width: 1080, height: 1920 }), /cover the speaker's face/);
});

test("drawVideo fills the speaker frame with a crop of the same shape", async () => {
  const { drawVideo } = await import("../../public/motion-studio/render.mjs");
  const calls = [];
  const ctx = { drawImage: (...a) => calls.push(["draw", ...a.slice(1)]), save() {}, restore() {}, beginPath() {}, clip() { calls.push(["clip"]); }, roundRect() {}, rect() {} };
  drawVideo(ctx, {}, 1080, 1920, { x: 0, y: 0, w: 1080, h: 1920 }, { scale: 1, fx: 0.5, fy: 0.45 });
  assert.deepEqual(calls.pop(), ["draw", 0, 0, 1080, 1920, 0, 0, 1080, 1920]);
  drawVideo(ctx, {}, 1080, 1920, { x: 0, y: 0, w: 1080, h: 1920 }, { scale: 1, fx: 0.5, fy: 0.35, frame: { x: 0, y: 0.5, w: 1, h: 0.5, r: 0.3 } });
  const [, sx, sy, sw, sh, dx, dy, dw, dh] = calls.pop();
  assert.equal(calls.pop()[0], "clip");
  assert.ok(Math.abs(sw / sh - dw / dh) < 1e-9);
  assert.deepEqual([dx, dy, dw, dh], [0, 960, 1080, 960]);
  assert.ok(Math.abs(sy + sh / 2 - 0.35 * 1920) < 1);
});

test("the measured head track is cleaned, wins over Claude's guess, and the camera never crops the head", async () => {
  assert.deepEqual(faceTrack([[2, 0.5, 0.4, 0.3, 0.2], [1, 0.5, 0.41, 0.3, 0.2], ["x"], [3, 5, 5, 5, 5], [1.5, 0.5, NaN, 0.3, 0.2]], 10),
    [[1, 0.5, 0.41, 0.3, 0.2], [2, 0.5, 0.4, 0.3, 0.2]]);
  const { RUNTIME } = await import("../../public/motion-studio/runtime.mjs");
  const { buildScene, readCamera } = new Function("Path2D", RUNTIME + "\nreturn { buildScene, readCamera };")(function () {});
  const info = { words: [], duration: 10, width: 1080, height: 1920, face: [[0, 0.5, 0.3, 0.4, 0.22]] };
  // a punch-in aimed at the chest would cut the head off: the zoom is limited and moved up
  const zoom = buildScene("var FACE = [[0, 0.5, 0.7, 0.2, 0.1]];\nfunction render() {}\nfunction camera() { return { scale: 1.5, x: 0.5, y: 0.8 }; }", info);
  assert.deepEqual(zoom.M.face(1), { x: 0.5, y: 0.3, w: 0.4, h: 0.22 });
  const cam = readCamera(zoom, 1);
  const sh = 1920 / cam.scale, top = cam.y * 1920 - sh / 2, bottom = cam.y * 1920 + sh / 2;
  assert.ok(top <= (0.3 - 0.22 * 0.5) * 1920 && bottom >= (0.3 + 0.22 * 0.5) * 1920, "whole head inside the zoomed picture");
  // a wide, short card: the crop is moved so the head (from the top) stays inside
  const card = buildScene("function render() {}\nfunction camera() { return { scale: 1, x: 0.5, y: 0.9, frame: { x: 0, y: 0.6, w: 1, h: 0.4, r: 0.1 } }; }", info);
  const c = readCamera(card, 1);
  const aspect = 1080 / (0.4 * 1920), cropH = 1080 / aspect, cropTop = c.y * 1920 - cropH / 2;
  assert.ok(cropTop <= (0.3 - 0.22 * 0.62) * 1920 + 1, "the top of the head is not cut");
  // no measured head and no FACE: the camera is left as designed
  const free = buildScene("function render() {}\nfunction camera() { return { scale: 1.4, x: 0.5, y: 0.8 }; }", { ...info, face: [] });
  assert.equal(readCamera(free, 1).scale, 1.4);
});

test("cleanOptions keeps only valid settings and clean time ranges", async () => {
  const { cleanOptions, timeRanges } = await import("../../public/motion-studio/plan.mjs");
  assert.deepEqual(timeRanges([[3, 1], [2, 4], [9, 9.2], ["x", 2], [50, 80]], 60), [[1, 4], [50, 60]]);
  assert.deepEqual(cleanOptions(null, 30), { speaker: "stay", fullscreen: "auto", style: "auto", moments: [], away: [] });
  assert.deepEqual(cleanOptions({ speaker: "move", fullscreen: "times", style: "neon", moments: [[5, 8]], away: [[1, 3]] }, 30),
    { speaker: "move", fullscreen: "times", style: "neon", moments: [[5, 8]], away: [[1, 3]] });
  assert.equal(cleanOptions({ fullscreen: "times", moments: [] }, 30).fullscreen, "auto");
  assert.deepEqual(cleanOptions({ fullscreen: "off", moments: [[5, 8]], speaker: "fly", style: "nsfw" }, 30),
    { speaker: "stay", fullscreen: "off", style: "auto", moments: [], away: [] });
});

test("settingsText tells Claude the user's speaker, full-screen and style choices", async () => {
  const { settingsText } = await import("../../lib/motion-studio/claude.mjs");
  assert.equal(settingsText(null), "");
  const stay = settingsText({ speaker: "stay", fullscreen: "off", style: "luxury", moments: [], away: [] });
  assert.match(stay, /STAYS IN PLACE/);
  assert.match(stay, /NO full-screen/);
  assert.match(stay, /chosen by the user/);
  const times = settingsText({ speaker: "move", fullscreen: "times", style: "auto", moments: [[5, 8.5]], away: [] }, () => 0);
  assert.match(times, /can MOVE/);
  assert.match(times, /0:05/);
  assert.match(times, /start from this direction/);
  const auto = settingsText({ speaker: "stay", fullscreen: "auto", style: "auto", moments: [], away: [[2, 4]] }, () => 0.5);
  assert.match(auto, /looks away from the camera/);
});

test("an answer cut off by the time limit is kept and continued, not started over", async (t) => {
  const sse = (events) => events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("");
  const delta = (text) => ({ type: "content_block_delta", delta: { type: "text_delta", text } });
  const half = GOOD.length >> 1;
  const bodies = [];
  const answers = [
    // First answer: half of the code, then the connection is stopped by the timeout.
    (enc) => new ReadableStream({ start(c) { c.enqueue(enc.encode(sse([delta("```javascript\n" + GOOD.slice(0, half))]))); setTimeout(() => c.error(new DOMException("timed out", "TimeoutError")), 5); } }),
    (enc) => new ReadableStream({ start(c) { c.enqueue(enc.encode(sse([delta(GOOD.slice(half) + "\n```"), { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: {} }]))); c.close(); } }),
  ];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    bodies.push(JSON.parse(options.body));
    return new Response(answers[bodies.length - 1](new TextEncoder()), { headers: { "content-type": "text/event-stream" } });
  });
  const env = { ...process.env };
  Object.assign(process.env, { REAPI_API_KEY: "test", KIE_API_KEY: "", KIEAI_API_KEY: "" });
  try {
    const result = await requestDesign({ frames: [], ...info }, { log: quiet });
    assert.equal(result.code, GOOD);
    assert.equal(bodies.length, 2);
    assert.match(bodies[1].messages.at(-1).content, /Continue EXACTLY/);
    assert.equal(bodies[0].output_config.effort, "low");
  } finally { process.env = env; }
});
