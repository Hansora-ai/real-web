// Photo to 3D page. The server (netlify/functions/photo-to-3d.mjs) checks everything again, charges and refunds.
import { TEXT, languageOf } from "./i18n.mjs?v=2";
import { PRICES } from "./prices.mjs?v=1";

const LANG = languageOf(location.pathname);
const t = (key, n) => (TEXT[LANG][key] || TEXT.en[key] || key).replace("{n}", n ?? "");
const $ = (id) => document.getElementById(id);
const STORAGE = "https://qmaealblegvcwodlmeht.supabase.co/storage/v1/object/public/";
const own = (url) => (typeof url === "string" && url.startsWith(STORAGE) && !url.includes("..") ? url : "");

const QUALITIES = ["low", "medium", "high", "xhigh", "ultra"];
const FORMATS = { glb: "fGlb", usdz: "fUsdz", stl: "fStl", obj: "fObj", fbx: "fFbx", "3mf": "f3mf", usd: "fUsd" };
const SIDES = ["back", "left", "right", "top", "bottom"];
const SAMPLES = ["grandpa", "cat", "dog", "boy"];

const choice = { quality: "medium", colour: "4k", format: "glb", detail: "" };
const photos = {}; // side → { file, url }
let runs = [], shown = null, starting = false, sideAsked = "", pollTimer = 0, viewTicket = 0, viewer = null;

const colourOf = () => (choice.format === "stl" ? "off" : choice.colour);
const priceOf = () => PRICES[colourOf()][choice.quality];

// ---------- choices ----------
function radios(box, items, current, pick) {
  box.replaceChildren(...items.map(({ value, label, note, price, disabled }) => {
    const b = document.createElement("button");
    b.type = "button"; b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(value === current)); b.classList.toggle("on", value === current); b.disabled = Boolean(disabled); b.dataset.value = value;
    if (note) {
      const dot = document.createElement("i"), text = document.createElement("span"), name = document.createElement("b"), small = document.createElement("small"), cost = document.createElement("em");
      name.textContent = label; small.textContent = note; cost.textContent = `${price}⚡`; text.append(name, small); b.append(dot, text, cost);
    } else b.append(label);
    b.onclick = () => { pick(value); renderForm(); box.querySelector(".on")?.focus({ preventScroll: true }); };
    return b;
  }));
}
function renderForm() {
  radios($("td-quality"), QUALITIES.map((q) => ({ value: q, label: t(q), note: t(`q${q[0].toUpperCase()}${q.slice(1)}`), price: PRICES[colourOf()][q] })), choice.quality, (v) => { choice.quality = v; });
  const stl = choice.format === "stl";
  radios($("td-colour"), [{ value: "off", label: t("colOff") }, { value: "4k", label: "4K", disabled: stl }, { value: "8k", label: "8K", disabled: stl }], colourOf(), (v) => { choice.colour = v; });
  const fine = ["high", "xhigh", "ultra"].includes(choice.quality);
  $("td-detail-field").hidden = !fine;
  radios($("td-detail"), [{ value: "", label: t("dAuto") }, { value: "micro", label: t("dMicro") }, { value: "smooth", label: t("dSmooth") }], choice.detail, (v) => { choice.detail = v; });
  radios($("td-format"), Object.keys(FORMATS).map((f) => ({ value: f, label: f.toUpperCase() })), choice.format, (v) => { choice.format = v; });
  $("td-format-hint").textContent = t(FORMATS[choice.format]);
  $("td-price").textContent = `${priceOf()}⚡`;
  $("td-generate").disabled = starting || !photos.front;
  $("td-generate-text").textContent = t(starting ? "starting" : "generate");
}

// ---------- photos ----------
const PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>', CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" stroke-width="4"/></svg>';
function renderPhotos() {
  const front = photos.front;
  $("td-drop").hidden = Boolean(front); $("td-photo").hidden = !front;
  if (front) $("td-photo-img").src = front.url; else $("td-photo-img").removeAttribute("src");
  $("td-sides").replaceChildren(...SIDES.map((side) => {
    const b = document.createElement("button"), photo = photos[side];
    b.type = "button"; b.className = `td-side${photo ? " on" : ""}`; b.innerHTML = photo ? CROSS : PLUS;
    b.setAttribute("aria-label", photo ? `${t("remove")}: ${t(side)}` : t(side));
    if (photo) { const img = document.createElement("img"); img.src = photo.url; img.alt = ""; b.prepend(img); }
    const name = document.createElement("span"); name.textContent = t(side); b.append(name);
    b.onclick = () => { if (photo) return dropPhoto(side); sideAsked = side; $("td-side-file").value = ""; $("td-side-file").click(); };
    return b;
  }));
  renderForm();
}
function dropPhoto(side) { if (photos[side]) URL.revokeObjectURL(photos[side].url); delete photos[side]; renderPhotos(); }
const MAX_SIDE = 4096, MAX_BYTES = 9 * 1024 * 1024;
// Providers read JPG, PNG and WebP. Other photos (HEIC, AVIF…) and very big ones are redrawn as JPG here.
async function readPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const long = Math.max(img.naturalWidth, img.naturalHeight);
    if (!long) throw new Error("empty");
    if (/^image\/(jpeg|png|webp)$/.test(file.type) && file.size <= MAX_BYTES && long <= MAX_SIDE) return { file, url };
    const scale = Math.min(1, MAX_SIDE / long), canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale); canvas.height = Math.round(img.naturalHeight * scale);
    const g = canvas.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, canvas.width, canvas.height); g.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.92));
    if (!blob) throw new Error("empty");
    URL.revokeObjectURL(url);
    return { file: blob, url: URL.createObjectURL(blob) };
  } catch (error) { URL.revokeObjectURL(url); throw error; }
}
async function addPhoto(side, file) {
  if (!file) return;
  showError("");
  try { const photo = await readPhoto(file); if (photos[side]) URL.revokeObjectURL(photos[side].url); photos[side] = photo; } catch { showError(t("badPhoto")); }
  renderPhotos();
}
async function upload({ file }) {
  const type = file.type || "image/jpeg", ext = { "image/png": "png", "image/webp": "webp" }[type] || "jpg";
  const signed = await fetch("/.netlify/functions/sign-upload", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ filename: `photo-3d.${ext}`, mime: type }) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!signed?.uploadUrl || !signed.publicUrl) throw Object.assign(new Error("upload"), { code: "upload" });
  const put = await fetch(signed.uploadUrl, { method: "PUT", headers: { "Content-Type": type, "x-upsert": "true" }, body: file }).catch(() => null);
  if (!put?.ok) throw Object.assign(new Error("upload"), { code: "upload" });
  return signed.publicUrl;
}

// ---------- server ----------
function showError(text, buy = false) {
  const box = $("td-error"); box.textContent = text; box.hidden = !text;
  if (text) $("td-note").hidden = true;
  if (buy) { const a = document.createElement("a"); a.href = `/pricing${{ ru: "_ru", hy: "_arm" }[LANG] || ""}.html`; a.textContent = t("buy"); box.append(a); }
}
async function token() { return (await window.__HANSORA_SB__?.auth.getSession())?.data?.session?.access_token || ""; }
async function api(auth, body) {
  const r = await fetch("/.netlify/functions/photo-to-3d", { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${auth}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || "failed"), { code: data.error, credits: data.credits });
  return data;
}
const ERRORS = { upload: "uploadFail", photo_not_saved: "uploadFail", file_needed: "uploadFail", price_changed: "priceChanged", moderation_blocked: "blocked", unavailable: "unavailable", provider_rejected: "rejected", wait: "wait" };
async function generate() {
  if (starting) return;
  showError(""); $("td-note").hidden = true;
  if (!photos.front) return showError(t("noPhoto"));
  const auth = await token();
  if (!auth) { showError(t("signIn")); window.HansoraHeader?.openAuth?.("login"); return; }
  starting = true; renderForm();
  const order = { quality: choice.quality, texture: colourOf() !== "off", texture_resolution: colourOf() === "8k" ? "8k" : "4k", file_format: choice.format, detail: ["high", "xhigh", "ultra"].includes(choice.quality) ? choice.detail : "" };
  const credits = priceOf(), sides = ["front", ...SIDES].filter((side) => photos[side]);
  try {
    const sent = await Promise.all(sides.map(async (view) => { const photo = photos[view]; photo.saved ||= await upload(photo); return { view, url: photo.saved }; }));
    const started = await api(auth, { photos: sent, options: order, credits });
    const run = { run_id: started.run_id, status: "working", stage: "processing", created_at: new Date().toISOString(), photo_url: sent[0].url, options: order, format: order.file_format };
    runs = [run, ...runs.filter((r) => r.run_id !== run.run_id)];
    $("td-note").textContent = t("started"); $("td-note").hidden = false;
    show(run); renderRuns(); poll(6000);
    $("td-stage").scrollIntoView({ behavior: "smooth", block: "center" });
    window.HansoraHeader?.refreshCredits?.()?.catch?.(() => {});
  } catch (error) {
    if (error.code === "sign_in") { showError(t("signIn")); window.HansoraHeader?.openAuth?.("login"); }
    else if (error.code === "insufficient_credits") showError(t("noCredits", error.credits || credits), true);
    else showError(t(ERRORS[error.code] || "failed"));
  } finally { starting = false; renderForm(); }
}
let returned = false; // set once the visitor's last model was put back on the stage, or they chose something themselves
function poll(delay) { clearTimeout(pollTimer); pollTimer = setTimeout(loadRuns, delay); }
async function loadRuns() {
  const auth = await token();
  if (!auth) { runs = []; renderRuns(); return; }
  let next;
  try { next = (await api(auth)).runs || []; } catch { if (!runs.length) $("td-empty-text").textContent = t("loadFail"); else poll(15000); return; }
  $("td-empty-text").textContent = t("emptyText");
  // A model that has just started may not be in the list yet.
  const fresh = runs.filter((r) => r.status === "working" && Date.now() - Date.parse(r.created_at) < 60000 && !next.some((n) => n.run_id === r.run_id));
  runs = [...fresh, ...next];
  // Back after closing the tab: the model being created, or one that finished in the meantime, is on the stage again.
  const last = runs.find((r) => r.status === "working") || (runs[0]?.status === "done" && Date.now() - Date.parse(runs[0].created_at) < 30 * 60000 ? runs[0] : null);
  if (!returned && !shown && !starting && last) show(last);
  returned = true;
  if (shown) {
    const now = runs.find((r) => r.run_id === shown.run_id);
    if (now && now.status !== shown.status) {
      if (now.status === "done") { $("td-note").hidden = true; show(now); }
      else if (now.status === "failed") { showError(`${t("cFailed")}${now.refunded ? ` · ${t("cRefunded")}` : ""}`); showSample("grandpa"); }
      window.HansoraHeader?.refreshCredits?.()?.catch?.(() => {});
    } else if (now) { shown = now; tick(); }
  }
  renderRuns();
  if (runs.some((r) => r.status === "working") && !document.hidden) poll(8000);
}
function renderRuns() {
  $("td-empty").hidden = runs.length > 0;
  $("td-grid").replaceChildren(...runs.map((run) => {
    const b = document.createElement("button"); b.type = "button"; b.className = `td-card ${run.status}${shown?.run_id === run.run_id ? " on" : ""}`; b.disabled = run.status === "failed";
    if (own(run.photo_url)) { const img = document.createElement("img"); img.src = run.photo_url; img.alt = ""; img.loading = "lazy"; img.decoding = "async"; b.append(img); }
    const format = document.createElement("em"); format.textContent = String(run.format || "").toUpperCase();
    const text = document.createElement("span");
    text.textContent = run.status === "working" ? t("cWorking") : run.status === "failed" ? `${t("cFailed")}${run.refunded ? ` · ${t("cRefunded")}` : ""}` : describe(run);
    b.append(format, text);
    b.onclick = () => { show(run); renderRuns(); $("td-stage").scrollIntoView({ behavior: "smooth", block: "center" }); };
    return b;
  }));
}
const describe = (run) => { const o = run.options || {}; return [o.quality && t(o.quality), o.texture ? String(o.texture_resolution || "4k").toUpperCase() : t("colOff")].filter(Boolean).join(" · "); };

// ---------- stage ----------
let viewerScript;
function loadViewer() {
  viewerScript ||= new Promise((done, fail) => { const s = document.createElement("script"); s.src = "/vendor/hansora-3d-viewer.js?v=1"; s.onload = () => (window.Hansora3D ? done(window.Hansora3D) : fail(new Error("viewer"))); s.onerror = () => { viewerScript = null; fail(new Error("viewer")); }; document.head.append(s); });
  return viewerScript;
}
async function mount(url, format, megabytes) {
  const ticket = ++viewTicket, load = $("td-load");
  viewer?.dispose(); viewer = null; $("td-view").replaceChildren();
  load.hidden = false; load.firstElementChild.hidden = false; $("td-drag-note").hidden = true;
  $("td-load-text").textContent = t("loading") + (megabytes ? ` ${megabytes} MB` : "");
  try {
    const made = await (await loadViewer()).mount($("td-view"), { url, format });
    if (ticket !== viewTicket) return made.dispose();
    viewer = made; load.hidden = true; $("td-drag-note").hidden = false;
  } catch (error) {
    if (ticket !== viewTicket) return;
    console.warn("photo-to-3d preview", error?.message);
    load.firstElementChild.hidden = true; $("td-load-text").textContent = t("noView");
  }
}
function stage({ img, title, text, tools, making }) {
  $("td-tag").hidden = making; $("td-tag-img").src = img; $("td-tag-title").textContent = title; $("td-tag-text").textContent = text;
  $("td-tools").hidden = !tools; $("td-make").hidden = !making; $("td-stage").classList.toggle("making", making); $("td-stage").classList.toggle("tools", Boolean(tools));
}
function markSample(name) { document.querySelectorAll("#td-samples button").forEach((b) => b.classList.toggle("on", b.dataset.name === name)); }
function showSample(name) {
  shown = null; clearInterval(clock); markSample(name);
  stage({ img: `/photo-to-3d/samples/${name}.webp`, title: t("sample"), text: t(name), tools: false, making: false });
  mount(`/photo-to-3d/samples/${name}.glb`, "glb");
}
function show(run) {
  if (run.status === "failed") return;
  shown = run; clearInterval(clock); markSample("");
  if (run.status === "working") {
    viewTicket++; viewer?.dispose(); viewer = null; $("td-load").hidden = true; $("td-drag-note").hidden = true;
    stage({ img: "", title: "", text: "", tools: false, making: true });
    if (own(run.photo_url)) $("td-make-img").src = run.photo_url;
    $("td-step-colour").hidden = !run.options?.texture;
    clock = setInterval(tick, 1000); tick();
    return;
  }
  const url = own(run.preview_url), download = own(run.download_url) || url;
  stage({ img: own(run.photo_url), title: t("yours"), text: `${String(run.format).toUpperCase()} · ${describe(run)}`, tools: true, making: false });
  $("td-download").href = `${download}?download=`;
  $("td-full").href = `/3d-viewer.html?${new URLSearchParams({ url, download, format: run.format || "" })}`;
  mount(url, run.format, run.bytes ? Math.max(1, Math.round(run.bytes / 1048576)) : 0);
}
// The provider gives no percentage: the steps follow the usual time, the last one is real (the model is being saved).
let clock = 0;
function tick() {
  if (shown?.status !== "working") return;
  const seconds = Math.max(0, Math.round((Date.now() - Date.parse(shown.created_at)) / 1000));
  const at = shown.stage === "saving" ? 3 : seconds < 25 ? 0 : seconds < 100 || !shown.options?.texture ? 1 : 2;
  [...$("td-steps").children].forEach((li, i) => { li.className = i < at ? "ok" : i === at ? "now" : ""; });
  $("td-clock").textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

// ---------- start ----------
$("td-file").onchange = (e) => { addPhoto("front", e.target.files[0]); e.target.value = ""; };
$("td-side-file").onchange = (e) => addPhoto(sideAsked, e.target.files[0]);
$("td-replace").onclick = () => $("td-file").click();
$("td-remove").onclick = () => dropPhoto("front");
$("td-drop").onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("td-file").click(); } };
$("td-generate").onclick = generate;
const zone = $("td-drop-field");
for (const name of ["dragenter", "dragover"]) zone.addEventListener(name, (e) => { e.preventDefault(); zone.classList.add("td-drag"); });
for (const name of ["dragleave", "drop"]) zone.addEventListener(name, (e) => { e.preventDefault(); zone.classList.remove("td-drag"); });
zone.addEventListener("drop", (e) => addPhoto("front", [...e.dataTransfer.files].find((f) => f.type.startsWith("image/"))));
$("td-samples").append(...SAMPLES.map((name) => {
  const b = document.createElement("button"); b.type = "button"; b.dataset.name = name;
  const img = document.createElement("img"); img.src = `/photo-to-3d/samples/${name}.webp`; img.alt = ""; b.append(img, t(name));
  b.onclick = () => { returned = true; showSample(name); renderRuns(); };
  return b;
}));
renderPhotos();
showSample("grandpa");
document.addEventListener("visibilitychange", () => { if (!document.hidden && runs.some((r) => r.status === "working")) poll(300); });
// header.js makes the shared sign-in client; wait for it, then follow sign-in and sign-out.
(function follow(tries = 0) {
  const sb = window.__HANSORA_SB__;
  if (!sb) { if (tries < 100) setTimeout(follow, 100, tries + 1); return; }
  let user = null;
  sb.auth.onAuthStateChange((event, session) => { const id = session?.user?.id || ""; if (id !== user) { user = id; showError(""); poll(0); } });
})();
