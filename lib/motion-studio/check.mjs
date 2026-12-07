// Test-runs Claude's animation code before it is saved. The code is AI-written, so it never runs inside the
// function itself: it runs in a separate Node process with an empty environment (no API keys or other
// secrets), no file access where Node supports it, and a hard time limit.
import { spawn } from "node:child_process";
import { RUNTIME } from "../../public/motion-studio/runtime.mjs";

// A canvas that accepts every drawing call, so the code can run without a browser. It keeps the transform,
// alpha and text settings, and records where text and pictures land (for the timing and face checks).
const FAKE_CANVAS = String.raw`
function Path2D() {}
Path2D.prototype.addPath = Path2D.prototype.moveTo = Path2D.prototype.lineTo = Path2D.prototype.arc = Path2D.prototype.rect = Path2D.prototype.closePath = Path2D.prototype.bezierCurveTo = Path2D.prototype.quadraticCurveTo = Path2D.prototype.arcTo = Path2D.prototype.ellipse = Path2D.prototype.roundRect = function () {};
function fakeContext(W, H, skip) {
  var state = { font: "16px sans-serif", globalAlpha: 1, textAlign: "start", textBaseline: "alphabetic", m: [1, 0, 0, 1, 0, 0] }, stack = [];
  var gradient = { addColorStop: function () {} }, frame = { marks: [], cover: false };
  var size = function () { var x = String(state.font).match(/(\d+(?:\.\d+)?)px/); return x ? parseFloat(x[1]) : 16; };
  var mul = function (a, b) { return [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]]; };
  var n = function (v, d) { v = Number(v); return isFinite(v) ? v : d; };
  var box = function (x0, y0, x1, y1) {
    var m = state.m, xs = [], ys = [];
    [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].forEach(function (p) { xs.push(m[0] * p[0] + m[2] * p[1] + m[4]); ys.push(m[1] * p[0] + m[3] * p[1] + m[5]); });
    return [Math.min.apply(null, xs), Math.min.apply(null, ys), Math.max.apply(null, xs), Math.max.apply(null, ys)];
  };
  var text = function (t, x, y) {
    if (skip() || state.globalAlpha < 0.2) return;
    var px = size(), w = String(t).length * px * 0.55, a = state.textAlign, bl = state.textBaseline;
    x = n(x, 0); y = n(y, 0);
    var x0 = a === "center" ? x - w / 2 : (a === "right" || a === "end") ? x - w : x;
    var y0 = bl === "middle" ? y - px / 2 : (bl === "top" || bl === "hanging") ? y : (bl === "bottom" || bl === "ideographic") ? y - px : y - px * 0.8;
    frame.marks.push({ kind: "text", text: String(t), box: box(x0, y0, x0 + w, y0 + px) });
  };
  var api = {
    save: function () { stack.push(JSON.parse(JSON.stringify(state))); },
    restore: function () { if (stack.length) state = stack.pop(); },
    translate: function (x, y) { state.m = mul(state.m, [1, 0, 0, 1, n(x, 0), n(y, 0)]); },
    scale: function (x, y) { state.m = mul(state.m, [n(x, 1), 0, 0, n(y == null ? x : y, 1), 0, 0]); },
    rotate: function (r) { var c = Math.cos(n(r, 0)), s = Math.sin(n(r, 0)); state.m = mul(state.m, [c, s, -s, c, 0, 0]); },
    transform: function (a, b, c, d, e, f) { state.m = mul(state.m, [n(a, 1), n(b, 0), n(c, 0), n(d, 1), n(e, 0), n(f, 0)]); },
    setTransform: function (a, b, c, d, e, f) { if (a && typeof a === "object") { b = a.b; c = a.c; d = a.d; e = a.e; f = a.f; a = a.a; } state.m = a == null ? [1, 0, 0, 1, 0, 0] : [n(a, 1), n(b, 0), n(c, 0), n(d, 1), n(e, 0), n(f, 0)]; },
    resetTransform: function () { state.m = [1, 0, 0, 1, 0, 0]; },
    fillText: text, strokeText: text,
    fillRect: function (x, y, w, h) {
      if (skip() || state.globalAlpha < 0.85) return;
      var b = box(n(x, 0), n(y, 0), n(x, 0) + n(w, 0), n(y, 0) + n(h, 0));
      if (b[0] <= W * 0.03 && b[1] <= H * 0.03 && b[2] >= W * 0.97 && b[3] >= H * 0.97) frame.cover = true;
    },
    drawImage: function (img, a, b, c, d, e, f, g, h) {
      if (skip() || state.globalAlpha < 0.2) return;
      var x = arguments.length >= 9 ? e : a, y = arguments.length >= 9 ? f : b;
      var w = arguments.length >= 9 ? g : (arguments.length >= 5 ? c : (img && img.width) || 0), hh = arguments.length >= 9 ? h : (arguments.length >= 5 ? d : (img && img.height) || 0);
      var bx = box(n(x, 0), n(y, 0), n(x, 0) + n(w, 0), n(y, 0) + n(hh, 0));
      if (bx[0] <= W * 0.03 && bx[1] <= H * 0.03 && bx[2] >= W * 0.97 && bx[3] >= H * 0.97 && state.globalAlpha >= 0.85) frame.cover = true;
      else frame.marks.push({ kind: "picture", box: bx });
    },
    measureText: function (t) { var px = size(); return { width: String(t).length * px * 0.55, actualBoundingBoxAscent: px * 0.8, actualBoundingBoxDescent: px * 0.2 }; },
    createLinearGradient: function () { return gradient; }, createRadialGradient: function () { return gradient; }, createConicGradient: function () { return gradient; }, createPattern: function () { return gradient; },
    getTransform: function () { var m = state.m; return { a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] }; },
    getLineDash: function () { return []; },
    isPointInPath: function () { return false; }, isPointInStroke: function () { return false; }
  };
  var ctx = new Proxy({}, {
    get: function (target, key) {
      if (key === "canvas") return { width: W, height: H };
      if (key === "__frame") return frame;
      if (key === "__reset") return function () { frame = { marks: [], cover: false }; stack = []; state.m = [1, 0, 0, 1, 0, 0]; state.globalAlpha = 1; };
      if (api[key]) return api[key];
      if (key in state) return state[key];
      return function () {};
    },
    set: function (target, key, value) { state[key] = value; return true; }
  });
  return ctx;
}`;

// Draws the video at many moments and reports problems. "Broken" problems (errors) make the code unusable.
// "Quality" problems (words on screen before they are spoken, text or pictures on the face) are sent back to
// Claude once to fix, but don't fail the run.
const CHECKER = String.raw`
(function () {
  var scene = buildScene(CODE, INFO), M = scene.M, errors = [], quality = [];
  var ctx = fakeContext(W, H, function () { return !!M._captionState.busy; });
  var norm = function (s) { return String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ""); };
  var first = {};
  M.words.forEach(function (w) { var k = norm(w.text); if (k && !(k in first)) first[k] = w.start; });
  var early = {}, onFace = 0, faceAt = [], onEdge = 0, edgeAt = [], z = M.safe(W, H), tol = Math.min(W, H) * 0.02;
  for (var i = 0; i < TIMES.length; i++) {
    var t = TIMES[i];
    try {
      if (scene.background) { ctx.__reset(); ctx.save(); scene.background(ctx, t, W, H); ctx.restore(); }
      ctx.__reset(); ctx.save(); scene.render(ctx, t, W, H); ctx.restore(); readCamera(scene, t);
    }
    catch (e) { errors.push("at " + t + "s: " + (e && e.message || e)); if (errors.length >= 3) break; continue; }
    var fr = ctx.__frame, f = M.screenFace(t, W, H);
    var cx0 = f.x + f.w * 0.12, cx1 = f.x + f.w * 0.88, cy0 = f.y + f.h * 0.08, cy1 = f.y + f.h * 0.92;
    for (var j = 0; j < fr.marks.length; j++) {
      var mk = fr.marks[j], b = mk.box;
      if (mk.kind === "text") String(mk.text).split(/\s+/).forEach(function (part) {
        var k = norm(part);
        if (k.length >= 2 && (k in first) && first[k] > t + 0.35 && !(k in early)) early[k] = [part, t, first[k]];
      });
      if (b[0] < z.x - tol || b[1] < z.y - tol || b[2] > z.x + z.w + tol || b[3] > z.y + z.h + tol) {
        onEdge++;
        if (edgeAt.length < 4) edgeAt.push((mk.kind === "text" ? '"' + String(mk.text).slice(0, 30) + '"' : "a picture") + " at " + t + "s");
      }
      if (fr.cover || f.w * f.h < 1) continue;
      var ix = Math.max(0, Math.min(b[2], cx1) - Math.max(b[0], cx0)), iy = Math.max(0, Math.min(b[3], cy1) - Math.max(b[1], cy0));
      var area = Math.max(1, (b[2] - b[0]) * (b[3] - b[1]));
      if (ix * iy > 0.15 * area && ix * iy > 0.03 * (cx1 - cx0) * (cy1 - cy0)) {
        onFace++;
        if (faceAt.length < 4) faceAt.push((mk.kind === "text" ? '"' + String(mk.text).slice(0, 30) + '"' : "a picture") + " at " + t + "s");
      }
    }
  }
  var e = Object.keys(early).map(function (k) { return early[k]; }).slice(0, 6);
  if (e.length) quality.push("these words appear on screen BEFORE they are spoken (start every element at M.at(index) of its word, never earlier): " +
    e.map(function (x) { return '"' + x[0] + '" at ' + x[1] + "s but spoken at " + x[2] + "s"; }).join(", "));
  if (onFace) quality.push("text or pictures cover the speaker's face (outside full-screen scenes) in " + onFace + " frames, e.g. " + faceAt.join(", ") +
    "; place overlays inside M.freeAreas(t, W, H) and check your FACE track");
  if (onEdge) quality.push("text or pictures are too close to the frame edges, where Reels/TikTok crop or cover the video, in " + onEdge + " frames, e.g. " + edgeAt.join(", ") +
    "; keep everything inside M.safe(W, H)");
  return { broken: errors.length ? "runtime error " + errors.join("; ") : "", quality: quality };
})()`;

// Runs in the child process: reads the code and the checker from stdin and prints the problem found (or "").
const CHILD = `
const vm = require("node:vm");
let input = "";
process.stdin.on("data", (c) => { input += c; });
process.stdin.on("end", () => {
  const { code, info, runtime, fake, checker } = JSON.parse(input);
  const step = Math.max(0.2, info.duration / 220);
  const times = [];
  for (let t = 0; t <= info.duration + 1e-9; t += step) times.push(Math.round(t * 100) / 100);
  const context = vm.createContext({ CODE: code, INFO: info, TIMES: times, W: info.width, H: info.height });
  let result;
  try {
    result = vm.runInContext(runtime + "\\n" + fake + "\\n" + checker, context, { timeout: 7000 });
  } catch (error) {
    result = { broken: /timed out/i.test(String(error && error.message)) ? "the code is too slow or never finishes" : "runtime error: " + (error && error.message || error), quality: [] };
  }
  const problem = result.broken || (result.quality.length ? "quality: " + result.quality.join("; ") : "");
  process.stdout.write(JSON.stringify({ problem: String(problem).slice(0, 1200) }));
});`;

const permissionFlags = () => {
  const flags = process.allowedNodeEnvironmentFlags;
  if (flags?.has("--permission")) return ["--permission"];
  if (flags?.has("--experimental-permission")) return ["--experimental-permission"];
  return [];
};

// A result starting with this is only a quality problem: the code works, but should be improved once.
export const QUALITY = "quality: ";

// A result starting with this means the checker itself could not run (not a problem in the code).
export const CHECK_UNAVAILABLE = "checker unavailable";

export function runCheck(code, info = {}) {
  const payload = JSON.stringify({
    code, runtime: RUNTIME, fake: FAKE_CANVAS, checker: CHECKER,
    info: { words: info.words || [], images: info.images || [], captions: info.captions !== false, face: Array.isArray(info.face) ? info.face : [], duration: Math.max(1, Number(info.duration) || 10), width: Number(info.width) || 1080, height: Number(info.height) || 1920 },
  });
  return new Promise((resolve) => {
    let out = "", err = "", settled = false;
    const done = (problem) => { if (!settled) { settled = true; resolve(problem); } };
    let child;
    try {
      child = spawn(process.execPath, [...permissionFlags(), "-e", CHILD], { env: {}, stdio: ["pipe", "pipe", "pipe"], timeout: 12000, killSignal: "SIGKILL" });
    } catch (error) { return done(`${CHECK_UNAVAILABLE}: ${error?.message || error}`); }
    child.stderr.on("data", (c) => { if (err.length < 1000) err += c; });
    child.stdout.on("data", (c) => { out += c; if (out.length > 8000) child.kill("SIGKILL"); });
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
