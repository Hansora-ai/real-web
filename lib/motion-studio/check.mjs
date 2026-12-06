// Test-runs Claude's animation code before it is saved. The code is AI-written, so it never runs inside the
// function itself: it runs in a separate Node process with an empty environment (no API keys or other
// secrets), no file access where Node supports it, and a hard time limit.
import { spawn } from "node:child_process";
import { RUNTIME } from "../../public/motion-studio/runtime.mjs";

// A canvas that accepts every drawing call, so the code can run without a browser.
const FAKE_CANVAS = String.raw`
function fakeContext() {
  var state = { font: "16px sans-serif" }, gradient = { addColorStop: function () {} };
  var size = function () { var m = String(state.font).match(/(\d+(?:\.\d+)?)px/); return m ? parseFloat(m[1]) : 16; };
  return new Proxy({}, {
    get: function (target, key) {
      if (key in state) return state[key];
      if (key === "measureText") return function (text) { var px = size(); return { width: String(text).length * px * 0.55, actualBoundingBoxAscent: px * 0.8, actualBoundingBoxDescent: px * 0.2 }; };
      if (key === "createLinearGradient" || key === "createRadialGradient" || key === "createConicGradient" || key === "createPattern") return function () { return gradient; };
      if (key === "getTransform") return function () { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; };
      if (key === "getLineDash") return function () { return []; };
      if (key === "isPointInPath" || key === "isPointInStroke") return function () { return false; };
      if (key === "canvas") return { width: 1080, height: 1920 };
      return function () {};
    },
    set: function (target, key, value) { state[key] = value; return true; }
  });
}`;

// Runs in the child process: reads { code, info } from stdin and prints the problems found (or "").
const CHILD = `
const vm = require("node:vm");
let input = "";
process.stdin.on("data", (c) => { input += c; });
process.stdin.on("end", () => {
  const { code, info, runtime, fake } = JSON.parse(input);
  const times = Array.from({ length: 24 }, (_, i) => Math.round((info.duration * i / 23) * 100) / 100);
  const context = vm.createContext({ CODE: code, INFO: info, TIMES: times, W: info.width, H: info.height });
  let problem = "";
  try {
    problem = vm.runInContext(runtime + "\\n" + fake + "\\n(function () {" +
      "var scene = buildScene(CODE, INFO), ctx = fakeContext(), errors = [];" +
      "for (var i = 0; i < TIMES.length; i++) {" +
      "  try { ctx.save(); scene.render(ctx, TIMES[i], W, H); ctx.restore(); readCamera(scene, TIMES[i]); }" +
      "  catch (e) { errors.push('at ' + TIMES[i] + 's: ' + (e && e.message || e)); if (errors.length >= 3) break; }" +
      "}" +
      "return errors.length ? 'runtime error ' + errors.join('; ') : '';" +
      "})()", context, { timeout: 4000 });
  } catch (error) {
    problem = /timed out/i.test(String(error && error.message)) ? "the code is too slow or never finishes" : "runtime error: " + (error && error.message || error);
  }
  process.stdout.write(JSON.stringify({ problem: String(problem).slice(0, 600) }));
});`;

const permissionFlags = () => {
  const flags = process.allowedNodeEnvironmentFlags;
  if (flags?.has("--permission")) return ["--permission"];
  if (flags?.has("--experimental-permission")) return ["--experimental-permission"];
  return [];
};

// A result starting with this means the checker itself could not run (not a problem in the code).
export const CHECK_UNAVAILABLE = "checker unavailable";

export function runCheck(code, info = {}) {
  const payload = JSON.stringify({
    code, runtime: RUNTIME, fake: FAKE_CANVAS,
    info: { words: info.words || [], images: info.images || [], captions: info.captions !== false, duration: Math.max(1, Number(info.duration) || 10), width: Number(info.width) || 1080, height: Number(info.height) || 1920 },
  });
  return new Promise((resolve) => {
    let out = "", err = "", settled = false;
    const done = (problem) => { if (!settled) { settled = true; resolve(problem); } };
    let child;
    try {
      child = spawn(process.execPath, [...permissionFlags(), "-e", CHILD], { env: {}, stdio: ["pipe", "pipe", "pipe"], timeout: 8000, killSignal: "SIGKILL" });
    } catch (error) { return done(`${CHECK_UNAVAILABLE}: ${error?.message || error}`); }
    child.stderr.on("data", (c) => { if (err.length < 1000) err += c; });
    child.stdout.on("data", (c) => { out += c; if (out.length > 4000) child.kill("SIGKILL"); });
    child.on("error", (error) => done(`${CHECK_UNAVAILABLE}: ${error?.message || error}`));
    child.on("close", (exitCode, signal) => {
      try { return done(JSON.parse(out).problem || ""); } catch {}
      // Killed by the time limit = the code hangs. Any other exit without an answer = the checker is broken.
      done(signal === "SIGKILL" ? "the code is too slow or never finishes" : `${CHECK_UNAVAILABLE}: exit ${exitCode} ${err.replace(/\s+/g, " ").slice(0, 300)}`);
    });
    child.stdin.on("error", () => {});
    child.stdin.end(payload);
  });
}
