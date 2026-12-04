import test from "node:test";
import assert from "node:assert/strict";
import { motionCost, sanitizePlan, transcriptLines, frameTimes, MAX_FRAMES } from "../../public/motion-studio/plan.mjs";
import { parsePlanText, requestPlan } from "../../lib/motion-studio/claude.mjs";

test("price: 2 credits per started 15 seconds, at least 2", () => {
  assert.equal(motionCost(0), 2);
  assert.equal(motionCost(10), 2);
  assert.equal(motionCost(15), 2);
  assert.equal(motionCost(16), 4);
  assert.equal(motionCost(60), 8);
  assert.equal(motionCost(180), 24);
});

test("sanitizePlan keeps valid elements, clamps times and drops junk", () => {
  const plan = sanitizePlan({
    accent: "blue",
    elements: [
      { type: "title", start: -2, end: 3, position: "top", text: "  Hello   world ", accent: "nope" },
      { type: "keyword", start: 5, end: 5.1, position: "nowhere", text: "Fast" },
      { type: "list", start: 8, end: 12, items: [] },
      { type: "hack", start: 1, end: 2, text: "x" },
      { type: "stat", start: 20, end: 99, value: "42", suffix: "%" },
      { type: "title", start: 29.95, end: 31, text: "too late" },
    ],
  }, 30);
  assert.equal(plan.accent, "blue");
  assert.deepEqual(plan.elements.map((e) => e.type), ["title", "keyword", "stat"]);
  assert.equal(plan.elements[0].start, 0);
  assert.equal(plan.elements[0].text, "Hello world");
  assert.equal(plan.elements[0].accent, "blue");
  assert.equal(plan.elements[1].position, "center");
  assert.ok(plan.elements[1].end - plan.elements[1].start >= 0.5);
  assert.equal(plan.elements[2].end, 30);
  assert.equal(plan.elements[2].value, 42);
  assert.deepEqual(sanitizePlan(null, 10), { accent: "violet", elements: [] });
});

test("transcript lines group words with times", () => {
  const text = transcriptLines([["Hi", 0, 0.3], ["there.", 0.35, 0.7], ["Next", 2, 2.3], ["idea", 2.35, 2.7]]);
  assert.equal(text, "[0.0–0.7] Hi there.\n[2.0–2.7] Next idea");
});

test("frame times: one every 4 seconds, capped", () => {
  assert.deepEqual(frameTimes(10), [0.5, 4.5, 8.5]);
  assert.equal(frameTimes(10000).length, MAX_FRAMES);
});

test("parsePlanText reads JSON with or without fences", () => {
  assert.deepEqual(parsePlanText('{"accent":"pink","elements":[]}'), { accent: "pink", elements: [] });
  assert.deepEqual(parsePlanText('Here it is:\n```json\n{"a":1}\n```'), { a: 1 });
  assert.equal(parsePlanText("no json"), null);
});

const message = (elements) => ({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ accent: "violet", elements }) }], usage: { input_tokens: 1, output_tokens: 2 } });
const element = { type: "keyword", start: 1, end: 3, position: "left", text: "Hi", subtext: "", items: [], value: 0, prefix: "", suffix: "", emoji: "", accent: "violet" };
const quiet = { warn() {} };

test("requestPlan uses reAPI first and falls back to KIE", async () => {
  const calls = [];
  const providers = [
    { name: "reapi", key: () => "k1", call: async () => { calls.push("reapi"); throw Error("HTTP 503"); } },
    { name: "kie", key: () => "k2", call: async () => { calls.push("kie"); return message([element]); } },
  ];
  const result = await requestPlan({ frames: [], transcript: "", duration: 10, width: 1080, height: 1920 }, { providers, log: quiet });
  assert.deepEqual(calls, ["reapi", "kie"]);
  assert.equal(result.provider, "kie");
  assert.equal(result.plan.elements.length, 1);
});

test("requestPlan fails when every provider fails or returns nothing usable", async () => {
  const providers = [
    { name: "reapi", key: () => "k1", call: async () => message([]) },
    { name: "kie", key: () => "", call: async () => message([element]) },
  ];
  await assert.rejects(requestPlan({ duration: 10, frames: [] }, { providers, log: quiet }), (error) => {
    assert.match(error.details.join(" "), /reapi: empty plan/);
    assert.match(error.details.join(" "), /kie: not configured/);
    return true;
  });
});
