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
  var font = function (px, weight, family) { return (weight || 700) + " " + Math.max(1, Math.round(px)) + "px " + (family ? '"' + family + '", ' + FONT : FONT); };
  var words = (info.words || []).map(function (w) { return { text: String(w.text), start: Number(w.start), end: Number(w.end) }; })
    .filter(function (w) { return w.text && isFinite(w.start); });
  // Caption phrases: up to 4 words, split at sentence ends, pauses and long phrases.
  var chunks = [], cur = null;
  for (var wi = 0; wi < words.length; wi++) {
    var w = words[wi], prev = cur && cur.words[cur.words.length - 1];
    if (!cur || cur.words.length >= 4 || (prev && (w.start - prev.end > 0.6 || /[.!?…,;:]$/.test(prev.text))) || w.end - cur.start > 2.2) {
      cur = { start: w.start, end: w.end, words: [] }; chunks.push(cur);
    }
    cur.words.push(w); cur.end = Math.max(cur.end, w.end);
  }
  for (var ci = 0; ci < chunks.length; ci++) {
    var next = chunks[ci + 1];
    chunks[ci].until = next ? Math.min(next.start, chunks[ci].end + 0.5) : chunks[ci].end + 0.6;
  }
  var captionState = { drawn: false };
  var captionsOn = info.captions !== false;
  // Small, word-synced captions for Reels/TikTok: the spoken word lights up and pops.
  function caption(ctx, t, W, H, o) {
    captionState.drawn = true;
    o = o || {};
    if (!captionsOn || o.hide) return;
    var c = null;
    for (var i = 0; i < chunks.length; i++) if (t >= chunks[i].start - 0.05 && t < chunks[i].until) { c = chunks[i]; break; }
    if (!c) return;
    var portrait = H > W, s = Math.min(W, H);
    var size = s * (o.size || (portrait ? 0.05 : 0.042));
    var y = H * (o.y != null ? o.y : (portrait ? 0.76 : 0.86));
    var appear = ease.out((t - c.start + 0.05) / 0.16), leave = ease.out((c.until - t) / 0.12), a = Math.min(appear, leave);
    if (a <= 0) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = a; ctx.globalCompositeOperation = "source-over"; ctx.filter = "none";
    ctx.font = font(size, o.weight || 800, o.family);
    ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.lineJoin = "round";
    var texts = c.words.map(function (w) { var x = w.text; return o.uppercase ? x.toUpperCase() : x; });
    var space = ctx.measureText(" ").width, maxW = W * 0.84, lines = [[]], widths = [0];
    for (var k = 0; k < texts.length; k++) {
      var tw = ctx.measureText(texts[k]).width, L = lines.length - 1;
      if (lines[L].length && widths[L] + space + tw > maxW) { lines.push([]); widths.push(0); L++; }
      widths[L] += (lines[L].length ? space : 0) + tw; lines[L].push(k);
    }
    var lh = size * 1.22, top = y - (lines.length - 1) * lh / 2 + (1 - appear) * size * 0.35;
    if (o.box) {
      var bw = Math.max.apply(null, widths) + size * 0.9, bh = lines.length * lh + size * 0.5;
      ctx.fillStyle = o.box === true ? "rgba(0,0,0,0.55)" : o.box;
      roundRect(ctx, W / 2 - bw / 2, top - lh / 2 - size * 0.25, bw, bh, size * 0.35); ctx.fill();
    }
    for (var l = 0; l < lines.length; l++) {
      var x = W / 2 - widths[l] / 2, yy = top + l * lh;
      for (var j = 0; j < lines[l].length; j++) {
        var idx = lines[l][j], wd = c.words[idx], word = texts[idx], ww = ctx.measureText(word).width;
        var active = t >= wd.start - 0.03 && t < Math.max(wd.end, wd.start + 0.12);
        var pop = active ? 1 + 0.1 * Math.sin(Math.PI * clamp((t - wd.start + 0.03) / 0.2, 0, 1)) : 1;
        ctx.save();
        ctx.translate(x + ww / 2, yy); ctx.scale(pop, pop);
        if (o.stroke !== false) { ctx.lineWidth = size * 0.17; ctx.strokeStyle = o.strokeColor || "rgba(0,0,0,0.85)"; ctx.strokeText(word, -ww / 2, 0); }
        ctx.shadowColor = "rgba(0,0,0,0.45)"; ctx.shadowBlur = size * 0.25; ctx.shadowOffsetY = size * 0.06;
        ctx.fillStyle = active ? (o.highlight || "#FFE14D") : (t > wd.end ? (o.color || "#FFFFFF") : (o.upcoming || o.color || "#FFFFFF"));
        ctx.fillText(word, -ww / 2, 0);
        ctx.restore();
        x += ww + space;
      }
    }
    ctx.restore();
  }
  function roundRect(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, h / 2, w / 2));
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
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
    roundRect: roundRect,
    stagger: function (t, start, index, gap, duration) { return clamp((t - start - index * (gap == null ? 0.06 : gap)) / (duration || 0.45), 0, 1); },
    caption: caption,
    captionY: function (W, H) { return H > W ? 0.76 : 0.86; },
    captionsOn: captionsOn,
    _captionState: captionState,
    wrap: function (ctx, text, maxWidth) {
      var words = String(text == null ? "" : text).split(/\s+/).filter(Boolean), lines = [], line = "";
      for (var i = 0; i < words.length; i++) {
        var next = line ? line + " " + words[i] : words[i];
        if (ctx.measureText(next).width > maxWidth && line) { lines.push(line); line = words[i]; } else line = next;
      }
      if (line) lines.push(line);
      return lines;
    },
    font: font,
    FONT: FONT,
    words: Object.freeze(words.map(function (w) { return Object.freeze(w); })),
    images: Object.freeze((info.images || []).map(function (img) { return Object.freeze({ name: String(img.name || ""), width: Number(img.width) || 1, height: Number(img.height) || 1, image: img.bitmap || null }); })),
    duration: Number(info.duration) || 0,
    portrait: Number(info.height) > Number(info.width)
  });
}
function buildScene(code, info) {
  var M = makeHelpers(info);
  var scene = new Function("M", '"use strict";\n' + code + '\n;return { render: typeof render === "function" ? render : null, camera: typeof camera === "function" ? camera : null };')(M);
  if (!scene.render) throw new Error("render function missing");
  var draw = scene.render;
  // Captions are always there (unless turned off): if the code did not draw them this frame, they are added on top.
  scene.render = function (ctx, t, W, H) {
    M._captionState.drawn = false;
    draw(ctx, t, W, H);
    if (!M._captionState.drawn) M.caption(ctx, t, W, H, {});
  };
  return scene;
}
function readCamera(scene, t) {
  if (!scene.camera) return { scale: 1, x: 0.5, y: 0.45 };
  var c = scene.camera(t) || {};
  var n = function (v, d) { v = Number(v); return isFinite(v) ? v : d; };
  return { scale: Math.min(1.5, Math.max(1, n(c.scale, 1))), x: Math.min(1, Math.max(0, n(c.x, 0.5))), y: Math.min(1, Math.max(0, n(c.y, 0.45))) };
}
`;
