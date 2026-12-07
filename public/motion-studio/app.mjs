// Motion Studio page. Right: the form (video, images, settings). Left: the result viewer and the last 12 results.
// A run: upload → transcribe (ElevenLabs, from the browser) → still frames + face track → Claude designs the
// animation code (server) → the code runs in a locked sandbox → live preview → MP4 export in the browser.
// Several videos can be made at once; each run is a job with its own card.
import { MAX_SECONDS, MAX_IMAGES, MAX_IMAGE_BYTES, STYLES, DEFAULT_OPTIONS, motionCost, frameTimes, wordObjects, timeRanges } from "./plan.mjs";
import { drawPlan, drawVideo } from "./render.mjs";
import { exportVideo, cancelExport, canExport } from "./export.mjs";
import { createSandbox } from "./sandbox.mjs";
import { faceDetector, findHead, awayRanges } from "./face.mjs";
import { T } from "./i18n.mjs";

const LANG = /_arm(\.html)?$/i.test(location.pathname) ? "hy" : /_ru(\.html)?$/i.test(location.pathname) ? "ru" : "en";
const t = (key) => T[LANG][key] ?? T.en[key] ?? key;
const $ = (id) => document.getElementById(id);
document.documentElement.lang = LANG;
document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => { el.placeholder = t(el.dataset.i18nPlaceholder); });
document.querySelectorAll("[data-i18n-title]").forEach((el) => { el.title = t(el.dataset.i18nTitle); el.setAttribute("aria-label", t(el.dataset.i18nTitle)); });

const fmt = (s) => { s = Math.max(0, Math.floor(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const remember = (key, value) => { try { localStorage.setItem(`ms-${key}`, JSON.stringify(value)); } catch {} };
const recall = (key, fallback) => { try { const v = JSON.parse(localStorage.getItem(`ms-${key}`)); return v ?? fallback; } catch { return fallback; } };

// input: the video in the form, for the next run. view: the result shown on the left.
const input = { file: null, url: "", name: "", poster: "", duration: 0, width: 0, height: 0 };
const view = { job: null, url: "", file: null, name: "", duration: 0, width: 0, height: 0, sandbox: null, layer: null };
const form = { images: [], speaker: recall("speaker", DEFAULT_OPTIONS.speaker), fullscreen: recall("fullscreen", DEFAULT_OPTIONS.fullscreen), style: recall("style", DEFAULT_OPTIONS.style), moments: [] };
const state = { starting: false, exporting: false };
const history = new Map(); // run_id → job
const video = $("ms-video"), canvas = $("ms-canvas"), ctx = canvas.getContext("2d");

function formError(message) { $("ms-error").textContent = message; $("ms-error").hidden = !message; }
function viewError(message) { $("ms-view-error").textContent = message; $("ms-view-error").hidden = !message; }
function refreshGenerate() {
  $("ms-generate").disabled = state.starting || !input.url;
  $("ms-price").textContent = input.url ? `${motionCost(input.duration) * 10}⚡` : "—";
}

// ---------- the video in the form ----------
const isVideo = (file) => file && (/^video\//.test(file.type || "") || /\.(mp4|mov|m4v|webm)$/i.test(file.name));
// Reads a video's size and length (and a small first frame for the "generating" card).
async function probeVideo(url) {
  const v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto"; v.crossOrigin = "anonymous"; v.src = url;
  try {
    await new Promise((resolve, reject) => { v.onloadedmetadata = resolve; v.onerror = reject; });
    if (!v.videoWidth) return null;
    const info = { duration: v.duration, width: v.videoWidth, height: v.videoHeight, poster: "" };
    await new Promise((resolve) => { const done = () => { clearTimeout(timer); resolve(); }; const timer = setTimeout(done, 3000); v.onseeked = done; v.currentTime = Math.min(0.1, v.duration / 2); });
    try {
      const c = document.createElement("canvas"), k = Math.min(1, 420 / Math.max(info.width, info.height));
      c.width = Math.round(info.width * k); c.height = Math.round(info.height * k);
      c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
      info.poster = c.toDataURL("image/jpeg", 0.72);
    } catch {}
    return info;
  } catch { return null; } finally { v.removeAttribute("src"); v.load(); }
}
const inUse = (url) => [...history.values()].some((j) => j.url === url) || view.url === url;

async function setInput(file) {
  formError("");
  if (!isVideo(file)) return formError(t("notVideo"));
  const url = URL.createObjectURL(file);
  const info = await probeVideo(url);
  if (!info) { URL.revokeObjectURL(url); return formError(t("unreadable")); }
  if (info.duration > MAX_SECONDS + 0.5) { URL.revokeObjectURL(url); return formError(t("tooLong")); }
  clearInput();
  Object.assign(input, { file, url, name: file.name, ...info });
  const v = $("ms-input-video"); v.src = url;
  $("ms-input").style.setProperty("--ratio", `${info.width} / ${info.height}`);
  $("ms-file-info").innerHTML = "";
  const label = document.createElement("b"); label.textContent = file.name;
  $("ms-file-info").append(label, document.createTextNode(` · ${t("lengthLabel")} ${fmt(info.duration)} · ${info.width}×${info.height}`));
  $("ms-drop").hidden = true; $("ms-input").hidden = false; $("ms-note").hidden = true;
  form.moments = form.moments.filter(([a]) => a < info.duration);
  renderMoments(); refreshGenerate();
}
function clearInput() {
  const v = $("ms-input-video"); v.pause(); v.removeAttribute("src"); v.load();
  if (input.url && !inUse(input.url)) URL.revokeObjectURL(input.url);
  Object.assign(input, { file: null, url: "", name: "", poster: "", duration: 0, width: 0, height: 0 });
  $("ms-drop").hidden = false; $("ms-input").hidden = true;
  refreshGenerate();
}
$("ms-file").addEventListener("change", (e) => { const file = e.target.files[0]; e.target.value = ""; if (file) setInput(file); });
$("ms-input-remove").addEventListener("click", () => { clearInput(); formError(""); });
const drop = $("ms-drop");
drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("drag"); });
drop.addEventListener("dragleave", () => drop.classList.remove("drag"));
drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("drag"); setInput(e.dataTransfer.files[0]); });

// ---------- the user's own images (logo, product, package) ----------
// Each one is made small enough to send (longest side ≤ 768 px, ≤ 300 KB), keeping transparency when possible.
async function prepareImage(file) {
  const source = await createImageBitmap(file);
  try {
    for (const side of [768, 640, 512, 384]) {
      const scale = Math.min(1, side / Math.max(source.width, source.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(source.width * scale)); c.height = Math.max(1, Math.round(source.height * scale));
      c.getContext("2d").drawImage(source, 0, 0, c.width, c.height);
      for (const [type, quality] of [["image/webp", 0.88], ["image/png"], ["image/jpeg", 0.86]]) {
        const url = c.toDataURL(type, quality);
        if (!url.startsWith(`data:${type}`)) continue; // this browser can't make this type
        const data = url.split(",")[1];
        if (data.length * 0.75 > MAX_IMAGE_BYTES) continue;
        return { name: file.name.replace(/\.[^.]+$/, "").slice(0, 60) || "image", data, width: c.width, height: c.height, thumb: url, bitmap: await createImageBitmap(c) };
      }
    }
  } finally { source.close?.(); }
  throw Error("too big");
}
function renderImages() {
  const list = $("ms-image-list"), add = $("ms-image-add");
  list.querySelectorAll(".ms-image").forEach((el) => el.remove());
  form.images.forEach((img, i) => {
    const tile = document.createElement("div"); tile.className = "ms-image";
    const pic = document.createElement("img"); pic.src = img.thumb; pic.alt = img.name;
    const remove = document.createElement("button"); remove.type = "button"; remove.title = t("removeImage"); remove.setAttribute("aria-label", t("removeImage"));
    remove.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    remove.addEventListener("click", () => { form.images.splice(i, 1); renderImages(); });
    tile.append(pic, remove); list.insertBefore(tile, add);
  });
  add.hidden = form.images.length >= MAX_IMAGES;
  list.classList.toggle("empty", !form.images.length);
}
$("ms-image-add").addEventListener("click", () => $("ms-image-file").click());
$("ms-image-file").addEventListener("change", async (e) => {
  const files = [...e.target.files].slice(0, MAX_IMAGES - form.images.length);
  e.target.value = "";
  formError("");
  for (const file of files) {
    try {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw Error("type");
      form.images.push(await prepareImage(file));
    } catch { formError(t("imageBad")); }
    renderImages();
  }
});

// ---------- settings: speaker, full-screen scenes, style ----------
function segmented(id, key, hints) {
  const box = $(id);
  const paint = () => {
    box.querySelectorAll("button").forEach((b) => { const on = b.dataset.value === form[key]; b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on)); });
    $(`${id}-hint`).textContent = t(hints[form[key]]);
    if (key === "fullscreen") { $("ms-moments").hidden = form.fullscreen !== "times"; if (form.fullscreen === "times" && !form.moments.length) renderMoments(); }
  };
  box.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { form[key] = b.dataset.value; remember(key, form[key]); formError(""); paint(); }));
  if (![...box.querySelectorAll("button")].some((b) => b.dataset.value === form[key])) form[key] = DEFAULT_OPTIONS[key];
  paint();
}
segmented("ms-speaker", "speaker", { stay: "spStayHint", move: "spMoveHint" });
segmented("ms-fullscreen", "fullscreen", { auto: "fsAutoHint", times: "fsTimesHint", off: "fsOffHint" });

// Full-screen moments: rows of "from – to" times (m:ss), added at the current time of the video in the form.
const parseTime = (s) => {
  const m = String(s).trim().match(/^(?:(\d+):)?(\d+(?:[.,]\d+)?)$/);
  return m ? Number(m[1] || 0) * 60 + Number(m[2].replace(",", ".")) : NaN;
};
const showTime = (s) => `${Math.floor(s / 60)}:${(Math.round((s % 60) * 10) / 10).toFixed(1).replace(/\.0$/, "").padStart(2, "0")}`;
function renderMoments() {
  const list = $("ms-moment-list");
  list.innerHTML = "";
  form.moments.forEach((m, i) => {
    const row = document.createElement("div"); row.className = "ms-moment";
    const field = (j, label) => {
      const wrap = document.createElement("label"); const span = document.createElement("span"); span.textContent = t(label);
      const box = document.createElement("input"); box.type = "text"; box.inputMode = "decimal"; box.value = showTime(m[j]); box.setAttribute("aria-label", t(label));
      box.addEventListener("change", () => { const v = parseTime(box.value); if (Number.isFinite(v)) { m[j] = v; box.classList.remove("bad"); } else box.classList.add("bad"); });
      wrap.append(span, box); return wrap;
    };
    const remove = document.createElement("button"); remove.type = "button"; remove.className = "ms-moment-x"; remove.title = t("removeMoment"); remove.setAttribute("aria-label", t("removeMoment"));
    remove.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    remove.addEventListener("click", () => { form.moments.splice(i, 1); renderMoments(); });
    const jump = document.createElement("button"); jump.type = "button"; jump.className = "ms-moment-play"; jump.setAttribute("aria-label", "▶");
    jump.innerHTML = '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="currentColor" stroke="none"/></svg>';
    jump.addEventListener("click", () => { const v = $("ms-input-video"); if (!input.url) return; v.currentTime = m[0]; v.play().catch(() => {}); });
    row.append(jump, field(0, "from"), field(1, "to"), remove);
    list.append(row);
  });
}
$("ms-add-moment").addEventListener("click", () => {
  const v = $("ms-input-video"), d = input.duration || 0;
  let start = input.url ? Math.round(v.currentTime * 10) / 10 : 0;
  if (d && start > d - 1) start = Math.max(0, d - 4);
  form.moments.push([start, d ? Math.min(d, start + 4) : start + 4]);
  formError(""); renderMoments();
});

const STYLE_COLORS = { auto: ["#a78bfa", "#38bdf8", "#f472b6"], minimal: ["#ffffff", "#d4d4d8", "#111827"], neon: ["#0b1020", "#22d3ee", "#a78bfa"], luxury: ["#0a0a0a", "#d4af37", "#f5ecd7"], editorial: ["#ef4444", "#facc15", "#111111"], playful: ["#fb7185", "#facc15", "#34d399"], corporate: ["#1d4ed8", "#60a5fa", "#ffffff"], pastel: ["#fdba74", "#c4b5fd", "#a7f3d0"] };
function renderStyles() {
  const box = $("ms-styles");
  box.innerHTML = "";
  if (!STYLES.includes(form.style)) form.style = "auto";
  for (const name of STYLES) {
    const b = document.createElement("button"); b.type = "button"; b.dataset.value = name; b.setAttribute("role", "radio");
    b.className = form.style === name ? "on" : ""; b.setAttribute("aria-checked", String(form.style === name));
    const dots = document.createElement("i");
    dots.innerHTML = STYLE_COLORS[name].map((c) => `<span style="background:${c}"></span>`).join("");
    const label = document.createElement("span"); label.textContent = t(`st_${name}`);
    b.append(dots, label);
    b.addEventListener("click", () => { form.style = name; remember("style", name); renderStyles(); });
    box.append(b);
  }
}
renderStyles();

document.querySelectorAll("#ms-chips button").forEach((b, i) => b.addEventListener("click", () => {
  const box = $("ms-prompt"), line = t(`chip${i + 1}t`);
  if (!box.value.includes(line)) box.value = box.value ? `${box.value.trim()}\n${line}` : line;
}));

// The settings sent with a run (checked again on the server).
function readOptions(duration) {
  const moments = timeRanges(form.moments, duration);
  if (form.fullscreen === "times") {
    if (form.moments.some((m) => !m.every(Number.isFinite))) throw Error(t("badTime"));
    if (!moments.length) throw Error(form.moments.length ? t("badTime") : t("needMoment"));
  }
  return { speaker: form.speaker, fullscreen: form.fullscreen, style: form.style, moments: form.fullscreen === "times" ? moments : [] };
}

// ---------- the result popup (like the models page: the video on the left, details and buttons on the right) ----------
const pv = $("ms-pv");
function showPanel(which) {
  for (const [id, name] of [["ms-wait", "wait"], ["ms-relink", "relink"], ["ms-stage", "stage"]]) $(id).hidden = which !== name;
  $("ms-viewer").classList.toggle("loading", which === "loading");
  $("ms-export").disabled = $("ms-again").disabled = which !== "stage";
}
function openPv(job) {
  pv.hidden = false;
  document.body.classList.add("ms-pv-open");
  $("ms-pv-prompt").textContent = job.prompt || t("noPrompt");
  $("ms-pv-copy").hidden = !job.prompt;
  const o = job.options || {};
  const rows = [
    [t("lengthLabel"), job.duration ? fmt(job.duration) : "—"],
    [t("speakerTitle"), o.speaker ? t(o.speaker === "move" ? "spMove" : "spStay") : "—"],
    [t("fsTitle"), o.fullscreen ? t({ auto: "fsAuto", times: "fsTimes", off: "fsOff" }[o.fullscreen] || "fsAuto") : "—"],
    [t("styleTitle"), o.style ? t(`st_${o.style}`) : "—"],
    [t("captionsTitle"), t(job.captions === false ? "off" : "on")],
    [t("created"), job.created_at ? new Date(job.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "—"],
  ];
  const box = $("ms-pv-details"); box.innerHTML = "";
  for (const [k, v] of rows) { const row = document.createElement("div"); const a = document.createElement("span"); const b = document.createElement("strong"); a.textContent = k; b.textContent = v; row.append(a, b); box.append(row); }
}
function closePv() {
  if (state.exporting) cancelExport();
  opening++;
  closeStage();
  view.job = null;
  pv.hidden = true;
  document.body.classList.remove("ms-pv-open");
  viewError("");
  renderHistory();
}
$("ms-pv-close").addEventListener("click", closePv);
pv.addEventListener("click", (e) => { if (e.target === pv) closePv(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !pv.hidden) closePv(); });
$("ms-pv-copy").addEventListener("click", () => {
  navigator.clipboard?.writeText($("ms-pv-prompt").textContent).then(() => { $("ms-pv-copy").textContent = t("copied"); setTimeout(() => { $("ms-pv-copy").textContent = t("copy"); }, 1500); }).catch(() => {});
});
const STAGE_TEXT = { listen: "hListen", transcribing: "hListen", watch: "hWatch", planning: "hDesign", designing: "hDesign", design: "hDesign" };
function renderViewer() {
  const job = view.job;
  if (!job) return;
  if (job.status === "working") {
    showPanel("wait");
    const pic = $("ms-wait-pic");
    pic.style.backgroundImage = job.thumb ? `url("${job.thumb.replace(/"/g, "%22")}")` : "";
    $("ms-wait").style.setProperty("--ratio", job.width && job.height ? `${job.width} / ${job.height}` : "9 / 16");
    $("ms-wait-step").textContent = t(STAGE_TEXT[job.stage] || "hDesign");
  }
}
function selectJob(job) {
  if (state.exporting) return viewError(t("busy"));
  viewError("");
  if (job.status === "done") { view.job = job; openPv(job); showPanel("loading"); return openResult(job); }
  if (job.status !== "working") return;
  closeStage();
  view.job = job;
  openPv(job);
  renderViewer(); renderHistory();
}
function closeStage() {
  video.pause();
  dropAnimation();
  if (view.url && view.url.startsWith("blob:") && !inUse(view.url) && view.url !== input.url) URL.revokeObjectURL(view.url);
  view.url = ""; view.file = null;
  video.removeAttribute("src");
}

// Opens a finished result: its video (from this tab, this device or the saved copy) with its animation.
let opening = 0;
async function openResult(job, { autoplay = true } = {}) {
  const ticket = ++opening;
  const token = await session();
  if (!token) return;
  try {
    const data = job.design?.code ? job.design : await api(`motion-studio-check?run_id=${encodeURIComponent(job.run_id)}`, token, null, "GET");
    if (ticket !== opening) return;
    if (data.status !== "done" || !data.code) return;
    job.design = data;
    if (data.options && !job.options) job.options = data.options;
    const local = job.file || await readLocal(job.run_id);
    const url = job.url && job.file ? job.url : local ? URL.createObjectURL(local) : data.video_url;
    closeStage();
    view.job = job; renderHistory();
    openPv(job); showPanel("loading");
    if (!url) { showPanel("relink"); return; }
    video.crossOrigin = "anonymous";
    video.src = url;
    const ok = await new Promise((resolve) => { video.onloadedmetadata = () => resolve(Boolean(video.videoWidth)); video.onerror = () => resolve(false); });
    if (ticket !== opening) return;
    if (!ok) { if (local) return viewError(t("unreadable")); showPanel("relink"); return; }
    Object.assign(job, { url, file: local || null });
    Object.assign(view, { url, file: local || null, name: job.name || local?.name || "video.mp4", duration: video.duration, width: video.videoWidth, height: video.videoHeight });
    $("ms-screen").style.setProperty("--ratio", `${view.width} / ${view.height}`);
    const images = job.images?.length ? job.images : await Promise.all((data.images || []).map(async (img) => {
      try { return { ...img, bitmap: await createImageBitmap(await (await fetch(img.url)).blob()) }; } catch { return null; }
    })).then((list) => list.filter(Boolean));
    const sandbox = await createSandbox({ code: data.code, words: wordObjects(data.words), images, captions: data.captions !== false && (job.captions ?? true), face: data.face || [], options: data.options || job.options || null, duration: view.duration, width: view.width, height: view.height });
    if (ticket !== opening) { sandbox.close(); return; }
    view.sandbox = sandbox;
    showPanel("stage");
    video.currentTime = 0;
    if (autoplay) video.play().catch(() => {});
  } catch (error) {
    console.warn("Motion Studio: could not open the result", error);
    viewError(t("failed"));
  }
}

// An older result whose video was never saved: the user picks the same original file again.
$("ms-relink-btn").addEventListener("click", () => $("ms-relink-file").click());
$("ms-relink-file").addEventListener("change", async (e) => {
  const file = e.target.files[0]; e.target.value = "";
  const job = view.job;
  if (!file || !job) return;
  viewError("");
  if (!isVideo(file)) return viewError(t("notVideo"));
  const url = URL.createObjectURL(file);
  const info = await probeVideo(url);
  if (!info) { URL.revokeObjectURL(url); return viewError(t("unreadable")); }
  if (Math.abs((job.duration || info.duration) - info.duration) > 0.6) { URL.revokeObjectURL(url); return viewError(t("notOriginal")); }
  Object.assign(job, { file, url, name: file.name });
  saveLocal(job.run_id, file);
  openResult(job);
});

// ---------- preview of the result ----------
function draw() {
  const rect = canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(2, Math.round(rect.width * dpr)), h = Math.max(2, Math.round(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, w, h);
  const layer = view.layer, cam = layer?.camera || { scale: 1, x: 0.5, y: 0.45 };
  if (layer?.back) ctx.drawImage(layer.back, 0, 0, w, h);
  if (video.readyState >= 2) drawVideo(ctx, video, view.width, view.height, { x: 0, y: 0, w, h }, { scale: cam.scale, fx: cam.x, fy: cam.y, frame: cam.frame });
  if (layer?.bitmap) ctx.drawImage(layer.bitmap, 0, 0, w, h);
  requestLayer(video.currentTime, w, h);
  const d = view.duration || 1;
  $("ms-time").textContent = `${fmt(video.currentTime)} / ${fmt(d)}`;
  if (!seeking) $("ms-seek").value = String(Math.round((video.currentTime / d) * 1000));
}
let seeking = false;
(function loop() { if (view.sandbox && !$("ms-stage").hidden) draw(); requestAnimationFrame(loop); })();
const playIcon = '<path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="none"/>', pauseIcon = '<path d="M7 4.5h3.5v15H7zM13.5 4.5H17v15h-3.5z" fill="currentColor" stroke="none"/>';
video.addEventListener("play", () => { $("ms-play-icon").innerHTML = pauseIcon; });
video.addEventListener("pause", () => { $("ms-play-icon").innerHTML = playIcon; });
const toggle = () => { video.paused ? video.play().catch(() => {}) : video.pause(); };
$("ms-play").addEventListener("click", toggle);
canvas.addEventListener("click", toggle);
$("ms-seek").addEventListener("input", (e) => { seeking = true; video.currentTime = (Number(e.target.value) / 1000) * (view.duration || 0); });
$("ms-seek").addEventListener("change", () => { seeking = false; });
// One frame of the animation is asked from the sandbox at a time; one bad frame keeps the last good one.
let layerBusy = false, layerFailures = 0;
function requestLayer(at, w, h) {
  const box = view.sandbox;
  if (!box || layerBusy || state.exporting) return;
  layerBusy = true;
  box.frame(at, w, h).then((layer) => {
    if (view.sandbox !== box) { layer.bitmap?.close?.(); layer.back?.close?.(); return; }
    view.layer?.bitmap?.close?.(); view.layer?.back?.close?.();
    view.layer = layer; layerFailures = 0;
  }, (error) => {
    if (view.sandbox !== box || error?.message === "closed") return;
    console.warn("Motion Studio: frame failed", at, error?.message);
    if (++layerFailures < 8) return;
    dropAnimation();
    viewError(t("failed"));
  }).finally(() => { layerBusy = false; });
}
function dropAnimation() {
  view.sandbox?.close();
  view.layer?.bitmap?.close?.(); view.layer?.back?.close?.();
  view.sandbox = null; view.layer = null;
}

// ---------- server ----------
async function session() { return (await window.__HANSORA_SB__?.auth.getSession())?.data?.session?.access_token || ""; }
async function api(path, token, body, method = "POST") {
  const r = await fetch(`/.netlify/functions/${path}`, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(Error(data.error || t("failed")), { status: r.status, data });
  return data;
}

async function transcribe(token, file) {
  const body = new FormData();
  body.append("file", file);
  body.append("model_id", "scribe_v2");
  body.append("timestamps_granularity", "word");
  const r = await fetch(`https://api.elevenlabs.io/v1/speech-to-text?token=${encodeURIComponent(token)}`, { method: "POST", body, signal: AbortSignal.timeout(600000) });
  if (!r.ok) throw Error(`transcription ${r.status}`);
  const result = await r.json();
  const words = (result.words || []).filter((w) => w.type === "word" && String(w.text || "").trim()).map((w) => [String(w.text).trim(), Number(w.start), Number(w.end)]);
  return { words, language: result.language_code || "" };
}

// Still pictures for Claude (every few seconds), the speaker's head (about every second) and the stretches where
// the speaker looks away from the camera (good places for full-screen scenes).
async function stills(job) {
  const detector = await faceDetector();
  const v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto"; v.crossOrigin = "anonymous"; v.src = job.url;
  await new Promise((resolve, reject) => { v.onloadeddata = resolve; v.onerror = reject; });
  const scale = Math.min(1, 640 / Math.max(job.width, job.height));
  const c = document.createElement("canvas"); c.width = Math.round(job.width * scale); c.height = Math.round(job.height * scale);
  const cx = c.getContext("2d"), out = [], face = [], looks = [];
  const pictures = new Set(frameTimes(job.duration));
  const times = new Set(pictures);
  if (detector) for (let at = 0.2, step = Math.max(0.5, Math.min(1, job.duration / 120)); at < job.duration; at += step) times.add(Math.round(at * 10) / 10);
  for (const at of [...times].sort((a, b) => a - b)) {
    await new Promise((resolve) => { const done = () => { clearTimeout(timer); v.removeEventListener("seeked", done); resolve(); }; const timer = setTimeout(done, 4000); v.addEventListener("seeked", done); v.currentTime = at; });
    cx.drawImage(v, 0, 0, c.width, c.height);
    if (pictures.has(at)) out.push({ t: at, data: c.toDataURL("image/jpeg", 0.72).split(",")[1] });
    const head = findHead(detector, c);
    if (head) face.push([at, ...head]);
    if (detector) looks.push([at, !head || head.turned]);
  }
  v.removeAttribute("src"); v.load();
  return { frames: out, face: face.filter((_, i) => i % Math.ceil(face.length / 240) === 0), away: awayRanges(looks, job.duration) };
}

// ---------- generating (several videos can be made at once) ----------
async function generate(source = null) {
  if (state.starting) return;
  const fromForm = !source;
  const src = source || input;
  if (!src.url) return;
  const errorOut = fromForm ? formError : viewError;
  errorOut("");
  let options;
  try { options = source?.options || readOptions(src.duration); } catch (error) { return formError(error.message); }
  const prompt = source ? source.prompt || "" : $("ms-prompt").value.trim();
  const token = await session();
  if (!token) { errorOut(t("signIn")); window.HansoraHeader?.openAuth?.("login"); return; }
  state.starting = true; refreshGenerate();
  let file, start;
  try {
    file = src.file || await (async () => { const blob = await (await fetch(src.url)).blob(); return new File([blob], src.name || "video.mp4", { type: blob.type || "video/mp4" }); })();
    const ext = (src.name.match(/\.(mp4|mov|m4v|webm)$/i)?.[1] || "mp4").toLowerCase();
    start = await api("motion-studio-start", token, { seconds: src.duration, prompt, ext });
  } catch (error) {
    errorOut(error?.message || t("failed"));
    return;
  } finally { state.starting = false; refreshGenerate(); }
  const job = {
    run_id: start.run_id, status: "working", stage: "listen", local: true, created_at: new Date().toISOString(), thumb: src.poster || src.thumb || "",
    file, url: src.url, name: src.name, duration: src.duration, width: src.width, height: src.height,
    images: source?.images || form.images.slice(), captions: source ? source.captions !== false : $("ms-captions").checked, options, prompt,
  };
  history.set(job.run_id, job);
  if (fromForm) {
    // The form is free for the next video right away; this one shows as a card in "Your videos".
    input.url = ""; clearInput();
    $("ms-note").textContent = `${t("started")} ${t("keepOpen")}`; $("ms-note").hidden = false;
  }
  if (!fromForm) closePv();
  renderHistory();
  $("ms-history").scrollIntoView({ behavior: "smooth", block: "nearest" });
  window.HansoraHeader?.refreshCredits?.()?.catch?.(() => {});
  saveLocal(job.run_id, file);
  if (start.upload_url) fetch(start.upload_url, { method: "PUT", headers: { "Content-Type": file.type || "video/mp4", "x-upsert": "true" }, body: file }).catch(() => {});
  runJob(job, token, start.token);
}

// The part that needs this browser: transcription, still frames and the face track. Then the server designs.
async function runJob(job, token, speechToken) {
  const stage = (name) => { job.stage = name; renderHistory(); if (view.job === job) renderViewer(); };
  try {
    let speech;
    try { speech = await transcribe(speechToken, job.file); }
    catch { throw Object.assign(Error(t("failed")), { cancel: "transcription_failed" }); }
    if (!speech.words.length) throw Object.assign(Error(t("noSpeech")), { cancel: "no_speech" });
    stage("watch");
    const { frames, face, away } = await stills(job);
    const fresh = await session() || token;
    // If the server refuses the pictures or frames, the run is cancelled so the credits come back.
    await api("motion-studio-plan", fresh, { run_id: job.run_id, images: job.images.map(({ name, data, width, height }) => ({ name, data, width, height })), words: speech.words, language: speech.language, frames, face, captions: job.captions, options: { ...job.options, away }, duration: job.duration, width: job.width, height: job.height })
      .catch((error) => { throw Object.assign(error, { cancel: error.status === 400 ? "plan_refused" : "" }); });
    job.local = false;
    stage("design");
    if (![...history.values()].some((j) => j.local)) $("ms-note").hidden = true;
    pollSoon();
  } catch (error) {
    let refunded = Boolean(error?.data?.refunded || error?.refunded);
    if (error?.cancel) {
      const fresh = await session().catch(() => token);
      const r = await api("motion-studio-plan", fresh || token, { run_id: job.run_id, cancel: true, reason: error.cancel }).catch(() => ({}));
      refunded = Boolean(r.refunded);
    }
    Object.assign(job, { status: "failed", local: false, refunded, error: `${error?.message || t("failed")}${refunded ? ` ${t("refunded")}` : ""}` });
    jobFailed(job);
  }
}
function jobFailed(job) {
  if (view.job === job) { showPanel("none"); viewError(job.error || t("failed")); }
  if (![...history.values()].some((j) => j.local)) $("ms-note").hidden = true;
  renderHistory();
  window.HansoraHeader?.refreshCredits?.()?.catch?.(() => {});
}

// One loop asks the server about every run it is designing; a finished one opens if it is the one being shown.
let pollTimer = 0;
function pollSoon(ms = 3000) { clearTimeout(pollTimer); pollTimer = setTimeout(poll, ms); }
async function poll() {
  const waiting = [...history.values()].filter((j) => j.status === "working" && !j.local);
  if (!waiting.length) return;
  const token = await session();
  if (token) await Promise.all(waiting.map(async (job) => {
    let data;
    try { data = await api(`motion-studio-check?run_id=${encodeURIComponent(job.run_id)}`, token, null, "GET"); }
    catch (error) { if (error.status === 404) { Object.assign(job, { status: "failed" }); jobFailed(job); } return; }
    if (data.status === "done" && data.code) {
      Object.assign(job, { status: "done", design: data, thumb: job.thumb || data.thumb });
      if (view.job === job) openResult(job);
    } else if (data.status === "failed") {
      Object.assign(job, { status: "failed", refunded: Boolean(data.refunded), error: `${t("failed")}${data.refunded ? ` ${t("refunded")}` : ""}` });
      jobFailed(job);
    } else if (data.status && data.status !== job.stage) { job.stage = data.status; if (view.job === job) renderViewer(); }
  }));
  renderHistory();
  pollSoon(4000);
}

$("ms-generate").addEventListener("click", () => generate());
$("ms-again").addEventListener("click", () => {
  const job = view.job;
  if (!job || !view.url || state.exporting) return;
  generate({ file: view.file, url: view.url, name: view.name, duration: view.duration, width: view.width, height: view.height, thumb: job.thumb, prompt: job.prompt, options: job.options, captions: job.captions, images: job.images });
});

// ---------- history: the last 12 results ----------
function renderHistory() {
  const grid = $("ms-history-grid");
  const jobs = [...history.values()].sort((a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0)).slice(0, 12);
  $("ms-empty").hidden = jobs.length > 0;
  const cards = new Map([...grid.children].map((el) => [el.dataset.run, el]));
  jobs.forEach((job, i) => {
    let card = cards.get(job.run_id);
    if (!card) {
      card = document.createElement("button"); card.type = "button"; card.className = "ms-card"; card.dataset.run = job.run_id;
      card.innerHTML = '<span class="ms-card-pic"></span><span class="ms-card-veil"><i></i><b></b><small></small></span><span class="ms-card-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="currentColor" stroke="none"/></svg></span><span class="ms-card-time"></span>';
      card.addEventListener("click", () => { const j = history.get(card.dataset.run); if (j) selectJob(j); });
    }
    cards.delete(job.run_id);
    if (grid.children[i] !== card) grid.insertBefore(card, grid.children[i] || null);
    card.dataset.status = job.status;
    card.classList.toggle("current", view.job === job);
    const pic = card.querySelector(".ms-card-pic");
    if (job.thumb && pic.dataset.src !== job.thumb) { pic.dataset.src = job.thumb; pic.style.backgroundImage = `url("${job.thumb.replace(/"/g, "%22")}")`; }
    card.querySelector(".ms-card-veil b").textContent = job.status === "failed" ? t("hFailed") : job.status === "working" ? t("hGenerating") : "";
    card.querySelector(".ms-card-veil small").textContent = job.status === "failed" ? (job.refunded ? t("hRefunded") : "") : job.status === "working" ? t(STAGE_TEXT[job.stage] || "hDesign") : "";
    card.querySelector(".ms-card-time").textContent = job.duration ? fmt(job.duration) : "";
    card.disabled = job.status === "failed";
  });
  cards.forEach((el) => el.remove());
}

async function loadHistory() {
  const token = await session();
  if (!token) return false;
  try {
    const { runs = [] } = await api("motion-studio-list", token, null, "GET");
    for (const run of runs) {
      const job = history.get(run.run_id);
      if (job?.local) continue;
      history.set(run.run_id, { ...run, ...(job || {}), status: job?.status === "done" ? "done" : run.status, stage: run.stage, thumb: job?.thumb || run.thumb });
    }
    pruneLocal(new Set(runs.map((r) => r.run_id)));
  } catch (error) { console.warn("Motion Studio: history unavailable", error?.message); }
  renderHistory();
  pollSoon(500);
  return true;
}
// Sign-in is restored by the header a moment after the page opens.
(async () => { for (let i = 0; i < 20; i++) { if (await loadHistory()) return; await new Promise((r) => setTimeout(r, 1000)); } })();

// ---------- copies of the videos on this device, so results open instantly and without the upload ----------
const DB_NAME = "hansora-motion-studio", STORE = "videos";
function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
  });
}
async function withStore(mode, fn) {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode), request = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request?.result); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
    });
  } catch { return undefined; }
}
const saveLocal = (id, file) => withStore("readwrite", (s) => s.put(file, id));
const readLocal = (id) => withStore("readonly", (s) => s.get(id));
const pruneLocal = (keep) => withStore("readwrite", (s) => { const keys = s.getAllKeys(); keys.onsuccess = () => keys.result.forEach((k) => { if (!keep.has(k) && !history.get(k)?.local) s.delete(k); }); return keys; });

// ---------- export ----------
$("ms-export").addEventListener("click", async () => {
  if (state.exporting) { cancelExport(); return; }
  if (!view.sandbox) return;
  if (!canExport()) return viewError(t("noExport"));
  viewError("");
  video.pause();
  state.exporting = true;
  const box = view.sandbox;
  const bar = $("ms-progress-bar"), text = $("ms-progress-text");
  $("ms-progress").hidden = false;
  try {
    const file = view.file || await (async () => { const blob = await (await fetch(view.url)).blob(); return (view.file = new File([blob], view.name || "video.mp4", { type: blob.type || "video/mp4" })); })();
    const blob = await exportVideo({ file, url: view.url, duration: view.duration, width: view.width, height: view.height, overlay: (at, w, h) => box.frame(at, w, h), shortEdge: Math.min(view.width, view.height) }, (p, kind) => {
      bar.style.width = `${Math.round(p)}%`;
      text.textContent = kind === "render" ? `${t("render")} ${Math.round(p)}%` : kind === "sound" ? t("sound") : t("done");
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${(view.name || "video").replace(/\.[^.]+$/, "")}-motion.mp4`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  } catch (error) {
    if (error?.message !== "cancelled") viewError(error?.message === "unsupported" ? t("noExport") : t("exportFailed"));
    $("ms-progress").hidden = true;
  } finally {
    state.exporting = false;
  }
});

renderImages(); renderMoments(); refreshGenerate();

// ---------- gallery of live examples ----------
const SAMPLES = [
  ["Title", { type: "title", text: "Grow faster with AI", position: "center", accent: "violet" }],
  ["Keyword", { type: "keyword", text: "10× cheaper", position: "center", accent: "pink" }],
  ["Stat", { type: "stat", value: 87, suffix: "%", text: "more sales", position: "center", accent: "green" }],
  ["List", { type: "list", text: "You get", items: ["Replies 24/7", "Orders", "Bookings"], position: "center", accent: "blue" }],
  ["Lower third", { type: "lower_third", text: "Anna Miller", subtext: "Founder, Oak & Co.", position: "bottom-left", accent: "orange" }],
  ["Callout", { type: "callout", text: "Pro tip", subtext: "Post at 7 pm for the most views.", position: "right", accent: "gold" }],
  ["Steps", { type: "steps", text: "How it works", items: ["Upload", "AI edits", "Download"], position: "center", accent: "violet" }],
  ["Call to action", { type: "cta", text: "Follow for more", position: "center", accent: "pink" }],
];
const tiles = SAMPLES.map(([label, e]) => {
  const tile = document.createElement("div"); tile.className = "ms-tile";
  const c = document.createElement("canvas"), b = document.createElement("b"); b.textContent = label;
  tile.append(c, b); $("ms-gallery").append(tile);
  return { c, e: { subtext: "", items: [], value: 0, prefix: "", suffix: "", emoji: "", ...e, start: 0.2, end: 3.6 } };
});
let galleryVisible = true;
new IntersectionObserver((entries) => { galleryVisible = entries[0].isIntersecting; }).observe($("ms-gallery"));
const started = performance.now();
(function animate() {
  if (galleryVisible) {
    const time = ((performance.now() - started) / 1000) % 4.2;
    for (const { c, e } of tiles) {
      const r = c.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(2, Math.round(r.width * dpr)), h = Math.max(2, Math.round(r.height * dpr));
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      const g = c.getContext("2d"), bg = g.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, "#151528"); bg.addColorStop(1, "#0a0a12");
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      // Tiles are small: draw the animation larger than on a full video so it reads at gallery size.
      drawPlan(g, { elements: [e] }, time, w, h, 1.7);
    }
  }
  requestAnimationFrame(animate);
})();
