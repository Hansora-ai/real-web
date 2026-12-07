// Runs Claude's animation code in a locked iframe: no access to this page, the account, storage or the
// network (sandbox without allow-same-origin + a CSP that blocks every request). The page asks for a frame
// at time t and gets back a transparent picture of the overlays plus the camera move.
import { RUNTIME } from "./runtime.mjs";

const FONTS = [["Noto Sans", "/caption-studio/fonts/NotoSans.ttf"], ["Noto Sans Armenian", "/caption-studio/fonts/NotoSansArmenian.ttf"]];
let fontBytes = null;
const loadFonts = () => (fontBytes ||= Promise.all(FONTS.map(async ([family, url]) => {
  try { const r = await fetch(url); return r.ok ? { family, bytes: await r.arrayBuffer() } : null; } catch { return null; }
})).then((list) => list.filter(Boolean)));

const INNER = String.raw`
var scene = null, info = {}, canvas = null, ctx = null, backCanvas = null, backCtx = null, probe = null, parentWindow = window.parent;
// Nothing the design draws may cover the speaker's face: a soft face-shaped hole is cut into the layer, unless
// the layer is a full-screen scene (opaque over the face and the corners), which hides the speaker on purpose.
function protectFace(c, t, W, H) {
  var M = scene.M;
  if (!M.hasFace()) return;
  var f = M.screenFace(t, W, H);
  if (!(f.w > 2 && f.h > 2)) return;
  // A full-screen scene may hide the speaker only where the user's settings allow it.
  if (coverAllowed(scene.options, t)) try {
    if (!probe) probe = new OffscreenCanvas(16, 16).getContext("2d", { willReadFrequently: true });
    probe.clearRect(0, 0, 16, 16); probe.drawImage(c.canvas, 0, 0, 16, 16);
    var px = probe.getImageData(0, 0, 16, 16).data, solid = true;
    [[f.x + f.w / 2, f.y + f.h / 2], [W * 0.1, H * 0.1], [W * 0.9, H * 0.1], [W * 0.1, H * 0.9], [W * 0.9, H * 0.9]].forEach(function (p) {
      var i = Math.min(15, Math.max(0, Math.floor(p[1] / H * 16))) * 16 + Math.min(15, Math.max(0, Math.floor(p[0] / W * 16)));
      if (px[i * 4 + 3] < 235) solid = false;
    });
    if (solid) return;
  } catch (e) {}
  var rx = f.w * 0.47, ry = f.h * 0.5;
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.filter = "none"; c.shadowBlur = 0; c.globalCompositeOperation = "destination-out";
  c.translate(f.x + f.w / 2, f.y + f.h / 2); c.scale(1, ry / rx);
  var g = c.createRadialGradient(0, 0, rx * 0.72, 0, 0, rx);
  g.addColorStop(0, "rgba(0,0,0,1)"); g.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = g; c.beginPath(); c.arc(0, 0, rx, 0, Math.PI * 2); c.fill();
  c.restore();
}
function reply(message, transfer) { parentWindow.postMessage(message, "*", transfer || []); }
function surface(W, H) {
  if (!canvas || canvas.width !== W || canvas.height !== H) {
    canvas = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(W, H) : Object.assign(document.createElement("canvas"), { width: W, height: H });
    ctx = canvas.getContext("2d");
  }
  return ctx;
}
function backSurface(W, H) {
  if (!backCanvas || backCanvas.width !== W || backCanvas.height !== H) {
    backCanvas = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(W, H) : Object.assign(document.createElement("canvas"), { width: W, height: H });
    backCtx = backCanvas.getContext("2d");
  }
  return backCtx;
}
function reset(c, W, H) {
  // A full reset each frame: animation code that saves its drawing state more often than it restores it would
  // otherwise leave a clip (for example a scene's wipe circle) on the canvas for every later frame.
  if (typeof c.reset === "function") c.reset(); else c.canvas.width = W;
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = "source-over"; c.filter = "none";
  c.shadowBlur = 0; c.shadowColor = "transparent"; c.clearRect(0, 0, W, H);
}
function snapshot(cv) { return cv.transferToImageBitmap ? Promise.resolve(cv.transferToImageBitmap()) : createImageBitmap(cv); }
window.addEventListener("message", function (event) {
  if (event.source !== parentWindow) return;
  var m = event.data || {};
  if (m.type === "init") {
    var fonts = (m.fonts || []).map(function (f) { try { var face = new FontFace(f.family, f.bytes); document.fonts.add(face); return face.load(); } catch (e) { return null; } });
    Promise.all(fonts).catch(function () {}).then(function () {
      try { info = m.info || {}; scene = buildScene(m.code, info); scene.protect = protectFace; reply({ type: "ready" }); }
      catch (e) { reply({ type: "error", message: String(e && e.message || e) }); }
    });
  } else if (m.type === "frame") {
    try {
      var t = Math.min(Math.max(0, Number(m.t) || 0), Number(info.duration) || Infinity);
      var camera = readCamera(scene, t), back = null;
      if (scene.background) {
        var bc = backSurface(m.W, m.H); reset(bc, m.W, m.H);
        bc.save(); scene.background(bc, t, m.W, m.H); bc.restore();
        back = snapshot(backCanvas);
      }
      var c = surface(m.W, m.H); reset(c, m.W, m.H);
      c.save(); scene.render(c, t, m.W, m.H); c.restore();
      Promise.all([snapshot(canvas), back]).then(function (b) {
        var list = b[1] ? [b[0], b[1]] : [b[0]];
        reply({ type: "frame", id: m.id, bitmap: b[0], back: b[1] || null, camera: camera }, list);
      }, function (e) { reply({ type: "frame", id: m.id, error: String(e && e.message || e) }); });
    } catch (e) { reply({ type: "frame", id: m.id, error: String(e && e.message || e) }); }
  }
});`;

const CSP = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src data: blob:";
const escapeScript = (s) => s.replace(/<\/script/gi, "<\\/script");

// Returns { frame(t, W, H) → Promise<{ bitmap, camera }>, close() }. Rejects if the code can't start.
export async function createSandbox({ code, words, images, duration, width, height, captions = true, face = [], options = null }, { frameTimeout = 4000 } = {}) {
  const fonts = await loadFonts();
  const iframe = document.createElement("iframe");
  iframe.setAttribute("sandbox", "allow-scripts");
  iframe.setAttribute("aria-hidden", "true");
  iframe.tabIndex = -1;
  iframe.style.cssText = "position:fixed;width:1px;height:1px;left:-10px;top:-10px;border:0;opacity:0;pointer-events:none";
  iframe.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}"></head><body><script>${escapeScript(RUNTIME + INNER)}</script></body></html>`;
  const pending = new Map();
  let nextId = 1, closed = false, readyResolve, readyReject;
  const ready = new Promise((resolve, reject) => { readyResolve = resolve; readyReject = reject; });
  const onMessage = (event) => {
    if (event.source !== iframe.contentWindow) return;
    const m = event.data || {};
    if (m.type === "ready") readyResolve();
    else if (m.type === "error") readyReject(Error(m.message || "the animation could not start"));
    else if (m.type === "frame" && pending.has(m.id)) {
      const p = pending.get(m.id); pending.delete(m.id); clearTimeout(p.timer);
      m.error ? p.reject(Error(m.error)) : p.resolve({ bitmap: m.bitmap, back: m.back || null, camera: m.camera });
    }
  };
  window.addEventListener("message", onMessage);
  const close = () => {
    if (closed) return;
    closed = true;
    window.removeEventListener("message", onMessage);
    for (const p of pending.values()) { clearTimeout(p.timer); p.reject(Error("closed")); }
    pending.clear();
    iframe.remove();
  };
  document.body.append(iframe);
  await new Promise((resolve) => iframe.addEventListener("load", resolve, { once: true }));
  const transfer = fonts.map((f) => f.bytes.slice(0));
  iframe.contentWindow.postMessage({ type: "init", code, info: { words: words || [], images: (images || []).map(({ name, width: w, height: h, bitmap }) => ({ name, width: w, height: h, bitmap })), duration, width, height, captions: captions !== false, face, options }, fonts: fonts.map((f, i) => ({ family: f.family, bytes: transfer[i] })) }, "*", transfer);
  const timer = setTimeout(() => readyReject(Error("the animation did not start")), 15000);
  try { await ready; } catch (error) { close(); throw error; } finally { clearTimeout(timer); }

  const frame = (t, W, H) => new Promise((resolve, reject) => {
    if (closed) return reject(Error("closed"));
    const id = nextId++;
    const timer = setTimeout(() => { pending.delete(id); reject(Error("the animation is too slow")); }, frameTimeout);
    pending.set(id, { resolve, reject, timer });
    iframe.contentWindow.postMessage({ type: "frame", id, t, W: Math.max(1, Math.round(W)), H: Math.max(1, Math.round(H)) }, "*");
  });
  return { frame, close };
}
