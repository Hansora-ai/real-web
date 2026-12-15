// The helpers (M) that Claude's animation code can use, as source text, so exactly the same code runs
// in the browser sandbox and in the server's test run. buildScene(code, info) returns { render, camera }.
export const RUNTIME = String.raw`
var ICONS = {"check":"M5 12.5l4.5 4.5L19 7","cross":"M6 6l12 12M18 6L6 18","plus":"M12 5v14M5 12h14","arrowRight":"M4 12h15M13 6l6 6-6 6","arrowUp":"M12 20V5M6 11l6-6 6 6","trendUp":"M3 17l6-6 4 4 8-8M15 7h6v6","trendDown":"M3 7l6 6 4-4 8 8M15 17h6v-6","chart":"M4 20h16M7 20v-6M12 20V8M17 20V10","star":"M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z","heart":"M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z","clock":"M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7v5l3.5 2","lightning":"M13 2L4 14h7l-1 8 9-12h-7z","fire":"M12 22c-4 0-7-2.8-7-6.8 0-3.5 2.5-5.6 4-8.2.6 2 1.8 3 3 3.5C12 7 13 4.5 15 2c.5 3.5 4 6 4 11.5 0 5-3 8.5-7 8.5z","bell":"M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 20.5a2 2 0 0 0 4 0","lock":"M6 11h12v10H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3","shield":"M12 2.5l8 3v6c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10v-6zM8.5 12l2.5 2.5 4.5-4.5","globe":"M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18","user":"M12 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5","users":"M9 5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7M2.5 20c0-3.6 2.9-5.7 6.5-5.7s6.5 2.1 6.5 5.7M16 5.3a3.3 3.3 0 0 1 0 6.4M18 14.6c2.2.6 3.5 2.6 3.5 5.4","chat":"M4 5h16v11H9l-5 4z","phone":"M7 2.5h10a1.5 1.5 0 0 1 1.5 1.5v16a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 20V4A1.5 1.5 0 0 1 7 2.5zM10.5 18.5h3","money":"M2.5 6.5h19v11h-19zM12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5M6 9.5v5M18 9.5v5","dollar":"M12 2.5v19M16.5 6.5c-1-1.3-2.6-2-4.5-2-2.6 0-4.5 1.4-4.5 3.5s2 3 4.5 3.5 4.5 1.4 4.5 3.5-1.9 3.5-4.5 3.5c-2 0-3.7-.8-4.7-2.2","cart":"M2.5 4h3l2.5 11h11l2-8H6.6M10.5 20a1.5 1.5 0 1 0-3 0a1.5 1.5 0 1 0 3 0M18.5 20a1.5 1.5 0 1 0-3 0a1.5 1.5 0 1 0 3 0","gift":"M3.5 8.5h17v4h-17zM5 12.5h14V21H5zM12 8.5V21M12 8.5C10.5 5 6.5 4.5 6.5 7S10 8.5 12 8.5zM12 8.5c1.5-3.5 5.5-4 5.5-1.5S14 8.5 12 8.5z","play":"M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M10 8.5v7l6-3.5z","camera":"M3 8h4l2-3h6l2 3h4v11H3zM12 10a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7","mail":"M3 5.5h18v13H3zM3 6.5l9 7 9-7","calendar":"M4 5.5h16v15H4zM4 10h16M8.5 3v5M15.5 3v5","target":"M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9M12 11a1 1 0 1 0 0 2a1 1 0 1 0 0-2","bulb":"M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.3 1 2.1h5c0-.8.4-1.6 1-2.1A6 6 0 0 0 12 3z","rocket":"M12 2.5c3 2 4.5 5.5 4.5 9.5l-1.5 4H9l-1.5-4c0-4 1.5-7.5 4.5-9.5zM12 8a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3M7.5 12.5L5 15.5v3l4-1.5M16.5 12.5l2.5 3v3l-4-1.5M10.5 19.5L12 22l1.5-2.5","search":"M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13M15.5 15.5l5 5","sparkle":"M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z","thumbsUp":"M7 10.5V20H4v-9.5zM7 10.5l4-7.5c1.7 0 2.7 1.2 2.4 2.8L12.8 9H19a2 2 0 0 1 2 2.3l-1.2 7a2 2 0 0 1-2 1.7H7","home":"M3.5 11L12 4l8.5 7M6 9.5V20h12V9.5","warning":"M12 3.5L2.5 20h19zM12 10v4.5M12 17.2v.3","question":"M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 16.8v.3","eye":"M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6","crown":"M3.5 18h17M4 16L3 7l5 4 4-6 4 6 5-4-1 9z","music":"M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0a3 3 0 1 1 6 0M20 16a3 3 0 1 1-6 0a3 3 0 1 1 6 0","wifi":"M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.5 16a5 5 0 0 1 7 0M12 19.5v.3","link":"M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1","megaphone":"M3.5 10v4h3l9 5V5l-9 5zM6.5 14l1.5 5.5h3L10 15.5M18.5 9.5a3 3 0 0 1 0 5","trophy":"M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1.5 4.5 3.5 4.5M17 6h3c0 3-1.5 4.5-3.5 4.5M12 14v4M8.5 21h7M9.5 18h5v3h-5z","brain":"M12 5v14M12 5a3 3 0 0 0-5.5-1.5A3 3 0 0 0 4 8a3 3 0 0 0 0 5 3.5 3.5 0 0 0 3 5.5A3 3 0 0 0 12 19M12 5a3 3 0 0 1 5.5-1.5A3 3 0 0 1 20 8a3 3 0 0 1 0 5 3.5 3.5 0 0 1-3 5.5A3 3 0 0 1 12 19"};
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
  // The design picks the caption style; the captions are drawn last, on top of everything (see buildScene).
  function caption(ctx, t, W, H, o) {
    captionState.drawn = true;
    captionState.style = o || {};
  }
  function flushCaption(ctx, t, W, H) {
    var o = captionState.drawn ? captionState.style || {} : {};
    captionState.drawn = false; captionState.style = null;
    if (!captionsOn || o.hide) return;
    captionState.busy = true;
    try { drawCaption(ctx, t, W, H, o); } finally { captionState.busy = false; }
  }
  function drawCaption(ctx, t, W, H, o) {
    var c = null;
    for (var i = 0; i < chunks.length; i++) if (t >= chunks[i].start - 0.05 && t < chunks[i].until) { c = chunks[i]; break; }
    if (!c) return;
    var portrait = H > W, s = Math.min(W, H);
    var size = s * (o.size || (portrait ? 0.05 : 0.042));
    // Kept inside the area Reels/TikTok show (a caption at the very top or bottom would be cut or covered).
    var y = H * Math.min(0.88, Math.max(0.12, Number(o.y != null ? o.y : (portrait ? 0.7 : 0.84)) || 0.7));
    var appear = ease.out((t - c.start + 0.05) / 0.16), leave = ease.out((c.until - t) / 0.12), a = Math.min(appear, leave);
    if (a <= 0) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = a; ctx.globalCompositeOperation = "source-over"; ctx.filter = "none";
    ctx.font = font(size, o.weight || 800, o.family);
    ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.lineJoin = "round";
    var texts = c.words.map(function (w) { var x = w.text; return o.uppercase ? x.toUpperCase() : x; });
    var space = ctx.measureText(" ").width, maxW = W * (portrait ? 0.76 : 0.8), lines = [[]], widths = [0];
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
  // Vector icons (24-unit line drawings), drawn centered at x, y. o.progress 0..1 wipes the icon in from the left.
  var paths = {};
  function icon(ctx, name, x, y, size, o) {
    o = o || {};
    var d = ICONS[name];
    if (!d) return false;
    var path = paths[name] || (paths[name] = typeof Path2D === "function" ? new Path2D(d) : null);
    if (!path) return false;
    var k = size / 24, p = o.progress == null ? 1 : clamp(o.progress, 0, 1);
    if (p <= 0) return true;
    ctx.save();
    ctx.translate(x - size / 2, y - size / 2); ctx.scale(k, k);
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.lineWidth = o.width || 2; ctx.strokeStyle = o.color || "#FFFFFF";
    if (o.fill && p >= 1) { ctx.fillStyle = o.fill; ctx.fill(path); }
    if (p < 1) { ctx.beginPath(); ctx.rect(-2, -2, 28 * p, 28); ctx.clip(); }
    if (o.glow) { ctx.shadowColor = o.glow; ctx.shadowBlur = size * 0.35; }
    ctx.stroke(path);
    ctx.restore();
    return true;
  }
  // Where the speaker's face is: the code's FACE track ([[t, cx, cy, w, h], ...], fractions of the frame).
  var faceTrack = null, measured = false;
  function face(t) {
    var f = faceTrack;
    if (!f || !f.length) return { x: 0.5, y: H0 > W0 ? 0.36 : 0.4, w: H0 > W0 ? 0.5 : 0.3, h: H0 > W0 ? 0.3 : 0.5 };
    var a = f[0], b = f[f.length - 1];
    for (var i = 0; i < f.length - 1; i++) if (t >= f[i][0] && t <= f[i + 1][0]) { a = f[i]; b = f[i + 1]; break; }
    if (t <= f[0][0]) b = a = f[0];
    if (t >= f[f.length - 1][0]) a = b = f[f.length - 1];
    var k = b[0] > a[0] ? clamp((t - a[0]) / (b[0] - a[0]), 0, 1) : 0, L = function (j) { return a[j] + (b[j] - a[j]) * k; };
    return { x: L(1), y: L(2), w: L(3), h: L(4) };
  }
  var W0 = Number(info.width) || 1080, H0 = Number(info.height) || 1920;
  // Where the face is on the screen right now (pixels), after the camera zoom and the speaker frame.
  var cameraOf = null, inCamera = false;
  function screenFace(t, W, H) {
    var f = face(t), cam = { scale: 1, x: 0.5, y: 0.45, frame: null };
    if (cameraOf && !inCamera) { inCamera = true; try { cam = cameraOf(t); } catch (e) {} finally { inCamera = false; } }
    var fr = cam.frame || { x: 0, y: 0, w: 1, h: 1 }, dx = fr.x * W, dy = fr.y * H, dw = fr.w * W, dh = fr.h * H;
    var aspect = dw / dh, sw = W0, sh = W0 / aspect;
    if (sh > H0) { sh = H0; sw = H0 * aspect; }
    sw /= Math.max(1, cam.scale); sh /= Math.max(1, cam.scale);
    var sx = clamp(W0 * cam.x - sw / 2, 0, W0 - sw), sy = clamp(H0 * cam.y - sh / 2, 0, H0 - sh);
    var kx = dw / sw, ky = dh / sh, x0 = dx + ((f.x - f.w / 2) * W0 - sx) * kx, y0 = dy + ((f.y - f.h / 2) * H0 - sy) * ky;
    var x1 = x0 + f.w * W0 * kx, y1 = y0 + f.h * H0 * ky;
    x0 = Math.max(x0, dx); y0 = Math.max(y0, dy); x1 = Math.min(x1, dx + dw); y1 = Math.min(y1, dy + dh);
    return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
  }
  // The safe frame (pixels): away from the edges that Reels/TikTok/Shorts crop or cover with their buttons.
  function safe(W, H) {
    var p = H > W, x = W * (p ? 0.08 : 0.06), y0 = H * (p ? 0.12 : 0.08), y1 = H * (p ? 0.82 : 0.9);
    return { x: x, y: y0, w: W - 2 * x, h: y1 - y0 };
  }
  // The camera may zoom and frame the speaker, but never crops the head: the zoom is limited and the crop is
  // moved so the whole head (with some room) stays in the picture; if it can't fit, the top of the head wins.
  function fitCamera(c, t) {
    if (!faceTrack || !faceTrack.length) return c;
    var f = face(t), fr = c.frame || { x: 0, y: 0, w: 1, h: 1 }, aspect = (fr.w * W0) / (fr.h * H0);
    if (!(aspect > 0) || !isFinite(aspect)) return c;
    var mw = W0, mh = W0 / aspect;
    if (mh > H0) { mh = H0; mw = H0 * aspect; }
    var hw = f.w * W0 * 1.3, hh = f.h * H0 * 1.25;
    var scale = Math.max(1, Math.min(c.scale, Math.max(1, Math.min(mw / hw, mh / hh))));
    var sw = mw / scale, sh = mh / scale;
    var x0 = (f.x - f.w * 0.65) * W0, x1 = (f.x + f.w * 0.65) * W0, y0 = (f.y - f.h * 0.62) * H0, y1 = (f.y + f.h * 0.62) * H0;
    var cx = c.x * W0, cy = c.y * H0;
    cx = x1 - x0 <= sw ? Math.min(Math.max(cx, x1 - sw / 2), x0 + sw / 2) : f.x * W0;
    cy = y1 - y0 <= sh ? Math.min(Math.max(cy, y1 - sh / 2), y0 + sh / 2) : y0 + sh / 2;
    cx = Math.min(Math.max(cx, sw / 2), W0 - sw / 2); cy = Math.min(Math.max(cy, sh / 2), H0 - sh / 2);
    return { scale: scale, x: cx / W0, y: cy / H0, frame: c.frame };
  }
  // Free rectangles (pixels) inside the safe frame and around the face where overlays can go, biggest first.
  function freeAreas(t, W, H) {
    var f = screenFace(t, W, H), m = 0.1, z = safe(W, H), s = Math.min(W, H) * 0.05;
    var fx0 = f.x - m * f.w, fx1 = f.x + f.w + m * f.w, fy0 = Math.max(z.y, f.y - m * f.h), fy1 = f.y + f.h + m * f.h;
    var bottom = captionsOn ? H * (H > W ? 0.7 : 0.84) - Math.min(W, H) * 0.06 : z.y + z.h;
    var list = [
      { name: "top", x: z.x, y: z.y, w: z.w, h: fy0 - z.y },
      { name: "below", x: z.x, y: fy1, w: z.w, h: bottom - fy1 },
      { name: "left", x: z.x, y: fy0, w: fx0 - z.x, h: Math.min(fy1, bottom) - fy0 },
      { name: "right", x: fx1, y: fy0, w: z.x + z.w - fx1, h: Math.min(fy1, bottom) - fy0 }
    ].filter(function (r) { return r.w > s && r.h > s; });
    list.sort(function (p, q) { return q.w * q.h - p.w * p.h; });
    return list;
  }
  var wordAt = function (i) { var w = words[clamp(Math.round(Number(i) || 0), 0, Math.max(0, words.length - 1))]; return w || { start: 0, end: 0 }; };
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
    captionY: function (W, H) { return H > W ? 0.7 : 0.84; },
    safe: safe,
    captionsOn: captionsOn,
    _flushCaption: flushCaption,
    _captionState: captionState,
    _setFace: function (track, fromVideo) {
      if (!Array.isArray(track) || (measured && !fromVideo)) return;
      if (fromVideo) measured = true;
      faceTrack = track.filter(function (r) { return Array.isArray(r) && r.length >= 5 && r.every(function (v) { return isFinite(Number(v)); }); })
        .map(function (r) { return r.slice(0, 5).map(Number); }).sort(function (p, q) { return p[0] - q[0]; });
    },
    at: function (i) { return wordAt(i).start; },
    end: function (i) { return wordAt(i).end; },
    icon: icon,
    ICONS: Object.freeze(Object.keys(ICONS)),
    face: face,
    screenFace: screenFace,
    _fitCamera: fitCamera,
    hasFace: function () { return !!(faceTrack && faceTrack.length); },
    _setCamera: function (fn) { cameraOf = fn; },
    freeAreas: freeAreas,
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
  var scene = new Function("M", '"use strict";\n' + code + '\n;return { render: typeof render === "function" ? render : null, camera: typeof camera === "function" ? camera : null, face: typeof FACE !== "undefined" ? FACE : null, background: typeof background === "function" ? background : null };')(M);
  M._setFace(info.face, true);
  M._setFace(scene.face);
  scene.M = M;
  scene.options = info.options && typeof info.options === "object" ? info.options : null;
  M._setCamera(function (t) { return readCamera(scene, t); });
  if (!scene.render) throw new Error("render function missing");
  var draw = scene.render;
  // Captions are always there (unless turned off): if the code did not draw them this frame, they are added on top.
  // After the design the captions are drawn.
  scene.render = function (ctx, t, W, H) {
    M._captionState.drawn = false; M._captionState.style = null;
    try { draw(ctx, t, W, H); }
    finally {
      M._flushCaption(ctx, t, W, H);
    }
  };
  return scene;
}
// May a full-screen scene hide the speaker at time t? (user settings; no settings = old runs = yes)
function coverAllowed(options, t) {
  if (!options || options.fullscreen === "auto" || !options.fullscreen) return true;
  if (options.fullscreen === "off") return false;
  var list = options.moments || [];
  for (var i = 0; i < list.length; i++) if (t >= list[i][0] - 0.4 && t <= list[i][1] + 0.4) return true;
  return false;
}
function readCamera(scene, t) {
  if (!scene.camera) return scene.M ? scene.M._fitCamera({ scale: 1, x: 0.5, y: 0.45, frame: null }, t) : { scale: 1, x: 0.5, y: 0.45, frame: null };
  var c = scene.camera(t) || {};
  var n = function (v, d, a, b) { v = Number(v); return Math.min(b, Math.max(a, isFinite(v) ? v : d)); };
  var f = c.frame && typeof c.frame === "object" ? c.frame : null;
  var frame = f ? { x: n(f.x, 0, -1, 1), y: n(f.y, 0, -1, 1), w: n(f.w, 1, 0, 1.5), h: n(f.h, 1, 0, 1.5), r: n(f.r, 0, 0, 1) } : null;
  if (frame && Math.abs(frame.x) < 1e-4 && Math.abs(frame.y) < 1e-4 && Math.abs(frame.w - 1) < 1e-4 && Math.abs(frame.h - 1) < 1e-4 && frame.r < 1e-4) frame = null;
  var cam = { scale: n(c.scale, 1, 1, 1.5), x: n(c.x, 0.5, 0, 1), y: n(c.y, 0.45, 0, 1), frame: frame };
  // The user chose "speaker stays in place": only a gentle push-in, never a frame.
  if (scene.options && scene.options.speaker === "stay") { cam.frame = null; cam.scale = Math.min(cam.scale, 1.12); }
  return scene.M ? scene.M._fitCamera(cam, t) : cam;
}
`;
