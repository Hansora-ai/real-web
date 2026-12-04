// The helpers (M) that Claude's animation code can use, as source text, so exactly the same code runs
// in the browser sandbox and in the server's test run. buildScene(code, info) returns { render, camera }.
export const RUNTIME = String.raw`
function makeHelpers(info) {
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var ease = {
    in: function (k) { k = clamp(k, 0, 1); return k * k * k; },
    out: function (k) { k = clamp(k, 0, 1); return 1 - Math.pow(1 - k, 3); },
    inOut: function (k) { k = clamp(k, 0, 1); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; },
    back: function (k) { k = clamp(k, 0, 1); var c = 1.70158, c3 = c + 1; return 1 + c3 * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); },
    elastic: function (k) { k = clamp(k, 0, 1); if (k === 0 || k === 1) return k; return Math.pow(2, -10 * k) * Math.sin((k * 10 - 0.75) * (2 * Math.PI) / 3) + 1; },
    expo: function (k) { k = clamp(k, 0, 1); return k === 1 ? 1 : 1 - Math.pow(2, -10 * k); }
  };
  var FONT = '"Noto Sans", "Noto Sans Armenian", system-ui, sans-serif';
  return Object.freeze({
    clamp: clamp,
    lerp: function (a, b, k) { return a + (b - a) * k; },
    progress: function (t, start, end) { return end > start ? clamp((t - start) / (end - start), 0, 1) : (t >= end ? 1 : 0); },
    ease: Object.freeze(ease),
    window: function (t, start, end, fadeIn, fadeOut) {
      fadeIn = fadeIn == null ? 0.4 : fadeIn; fadeOut = fadeOut == null ? 0.3 : fadeOut;
      if (t < start || t > end) return 0;
      var a = fadeIn > 0 ? ease.out((t - start) / fadeIn) : 1, b = fadeOut > 0 ? ease.out((end - t) / fadeOut) : 1;
      return Math.min(a, b);
    },
    random: function (seed) { var x = Math.sin(Number(seed) * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); },
    roundRect: function (ctx, x, y, w, h, r) {
      r = Math.max(0, Math.min(r, h / 2, w / 2));
      ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
    },
    wrap: function (ctx, text, maxWidth) {
      var words = String(text == null ? "" : text).split(/\s+/).filter(Boolean), lines = [], line = "";
      for (var i = 0; i < words.length; i++) {
        var next = line ? line + " " + words[i] : words[i];
        if (ctx.measureText(next).width > maxWidth && line) { lines.push(line); line = words[i]; } else line = next;
      }
      if (line) lines.push(line);
      return lines;
    },
    font: function (px, weight, family) { return (weight || 700) + " " + Math.max(1, Math.round(px)) + "px " + (family ? '"' + family + '", ' + FONT : FONT); },
    FONT: FONT,
    words: Object.freeze((info.words || []).map(function (w) { return Object.freeze({ text: String(w.text), start: Number(w.start), end: Number(w.end) }); })),
    images: Object.freeze((info.images || []).map(function (img) { return Object.freeze({ name: String(img.name || ""), width: Number(img.width) || 1, height: Number(img.height) || 1, image: img.bitmap || null }); })),
    duration: Number(info.duration) || 0,
    portrait: Number(info.height) > Number(info.width)
  });
}
function buildScene(code, info) {
  var M = makeHelpers(info);
  var scene = new Function("M", '"use strict";\n' + code + '\n;return { render: typeof render === "function" ? render : null, camera: typeof camera === "function" ? camera : null };')(M);
  if (!scene.render) throw new Error("render function missing");
  return scene;
}
function readCamera(scene, t) {
  if (!scene.camera) return { scale: 1, x: 0.5, y: 0.45 };
  var c = scene.camera(t) || {};
  var n = function (v, d) { v = Number(v); return isFinite(v) ? v : d; };
  return { scale: Math.min(1.5, Math.max(1, n(c.scale, 1))), x: Math.min(1, Math.max(0, n(c.x, 0.5))), y: Math.min(1, Math.max(0, n(c.y, 0.45))) };
}
`;
