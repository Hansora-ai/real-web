// Motion Studio page: upload → transcribe (ElevenLabs, directly from the browser) → still frames →
// Claude designs and writes the animation code for this video (server) → the code runs in a locked
// sandbox → live preview → MP4 export in the browser.
import { MAX_SECONDS, MAX_IMAGES, MAX_IMAGE_BYTES, motionCost, frameTimes, wordObjects } from "./plan.mjs";
import { drawPlan, drawVideo } from "./render.mjs";
import { exportVideo, cancelExport, canExport } from "./export.mjs";
import { createSandbox } from "./sandbox.mjs";
import { faceDetector, findHead } from "./face.mjs";

const LANG = /_arm(\.html)?$/i.test(location.pathname) ? "hy" : /_ru(\.html)?$/i.test(location.pathname) ? "ru" : "en";
const T = {
  en: {
    pill: "New · Motion Studio", h1a: "Turn any talking video into", h1b: "a motion-graphics edit.",
    sub: "Upload a video of someone speaking. Hansora AI listens, understands every point and adds premium animations perfectly timed to the words.",
    trust1: "Understands your speech", trust2: "Places animations around the speaker", trust3: "Exports an MP4",
    dropTitle: "Upload your talking video", dropHint: "MP4 or MOV · up to 3 minutes · drag it here or click",
    change: "Change video", s1: "Your video", noFile: "No video yet.", s2: "Instructions", optional: "optional",
    promptPh: "Anything the AI must do. For example: show the price $49 at 0:12, use orange, add a big title at the start.",
    chip1: "Minimal and elegant", chip2: "Energetic, lots of pops", chip3: "Highlight every number", chip4: "End with a call to action",
    s3: "Create", price: "Price", generate: "Add animations", again: "Generate again",
    stListen: "Listening to your speech", stWatch: "Looking at the framing", stDesign: "Designing the animations", stReady: "Ready to watch",
    keepOpen: "Keep this tab open. It usually takes 1–3 minutes.", s4: "Download", download: "Download MP4",
    galleryKicker: "A few things the AI can create", galleryTitle: "Every video gets its own, brand-new design",
    how1t: "Upload", how1: "Any talking video up to 3 minutes. No script or captions needed.",
    how2t: "AI understands", how2: "It listens to every word and looks at where you stand in the frame.",
    how3t: "Download", how3: "Watch the preview, then download a ready MP4 for Reels, TikTok or YouTube.",
    tooLong: "Videos up to 3 minutes are supported. Please trim it first.", notVideo: "Please choose a video file.",
    unreadable: "This video can't be opened in the browser. Try an MP4 (H.264) file.", signIn: "Sign in to use Motion Studio.",
    failed: "Something went wrong.", refunded: "Your credits were given back.", noSpeech: "No speech was found in this video.",
    sound: "Preparing sound…", render: "Rendering", done: "Your video is downloaded.", noExport: "This browser can't export video. Please use Chrome, Edge or Safari on a computer.",
    exportFailed: "Export failed. Please try again.", busy: "Please wait, a video is being made.", lengthLabel: "Length",
    captionsTitle: "Captions", captionsHint: "Small word-by-word captions for Reels",
    imagesTitle: "Your images", imagesHint: "Logo, product or package photos · up to 3", addImage: "Add image", removeImage: "Remove", imageBad: "This image can't be used. Try a PNG or JPG.",
    chip1t: "Keep it minimal and elegant: few, clean animations.", chip2t: "Make it energetic with lots of pops and emojis.", chip3t: "Highlight every number with an animated counter.", chip4t: "End with a call to action button.",
  },
  ru: {
    pill: "Новое · Motion Studio", h1a: "Превратите любое видео с речью", h1b: "в монтаж с моушн-графикой.",
    sub: "Загрузите видео, где человек говорит. Hansora AI слушает, понимает каждую мысль и добавляет премиальные анимации точно в такт словам.",
    trust1: "Понимает вашу речь", trust2: "Размещает анимации вокруг спикера", trust3: "Готовый MP4",
    dropTitle: "Загрузите видео с речью", dropHint: "MP4 или MOV · до 3 минут · перетащите сюда или нажмите",
    change: "Сменить видео", s1: "Ваше видео", noFile: "Видео пока нет.", s2: "Пожелания", optional: "необязательно",
    promptPh: "Что ИИ обязательно должен сделать. Например: покажи цену $49 на 0:12, используй оранжевый, добавь большой заголовок в начале.",
    chip1: "Минимально и элегантно", chip2: "Энергично, много эффектов", chip3: "Выделить все числа", chip4: "Призыв к действию в конце",
    s3: "Создать", price: "Цена", generate: "Добавить анимации", again: "Сделать заново",
    stListen: "Слушаем вашу речь", stWatch: "Смотрим на кадр", stDesign: "Создаём анимации", stReady: "Готово к просмотру",
    keepOpen: "Не закрывайте вкладку. Обычно это занимает 1–3 минуты.", s4: "Скачать", download: "Скачать MP4",
    galleryKicker: "Немного из того, что умеет ИИ", galleryTitle: "Каждое видео получает свой, новый дизайн",
    how1t: "Загрузите", how1: "Любое видео с речью до 3 минут. Сценарий и субтитры не нужны.",
    how2t: "ИИ понимает", how2: "Слушает каждое слово и смотрит, где вы находитесь в кадре.",
    how3t: "Скачайте", how3: "Посмотрите превью и скачайте готовый MP4 для Reels, TikTok или YouTube.",
    tooLong: "Поддерживаются видео до 3 минут. Сначала обрежьте его.", notVideo: "Выберите видеофайл.",
    unreadable: "Это видео не открывается в браузере. Попробуйте файл MP4 (H.264).", signIn: "Войдите, чтобы пользоваться Motion Studio.",
    failed: "Что-то пошло не так.", refunded: "Кредиты возвращены.", noSpeech: "В этом видео не найдена речь.",
    sound: "Готовим звук…", render: "Рендер", done: "Видео скачано.", noExport: "Этот браузер не может сохранить видео. Используйте Chrome, Edge или Safari на компьютере.",
    exportFailed: "Не удалось сохранить видео. Попробуйте ещё раз.", busy: "Подождите, видео создаётся.", lengthLabel: "Длина",
    captionsTitle: "Субтитры", captionsHint: "Небольшие субтитры по словам для Reels",
    imagesTitle: "Ваши изображения", imagesHint: "Логотип, фото товара или упаковки · до 3", addImage: "Добавить", removeImage: "Удалить", imageBad: "Это изображение не подходит. Попробуйте PNG или JPG.",
    chip1t: "Минимально и элегантно: немного чистых анимаций.", chip2t: "Сделай энергично: много эффектов и эмодзи.", chip3t: "Выдели каждое число анимированным счётчиком.", chip4t: "В конце добавь кнопку с призывом к действию.",
  },
  hy: {
    pill: "Նոր · Motion Studio", h1a: "Ցանկացած խոսքով տեսանյութ դարձրեք", h1b: "մոուշն-գրաֆիկայով մոնտաժ։",
    sub: "Վերբեռնեք տեսանյութ, որտեղ մարդը խոսում է։ Hansora AI-ը լսում է, հասկանում յուրաքանչյուր միտք և ավելացնում պրեմիում անիմացիաներ՝ ճշգրիտ բառերի ժամանակին։",
    trust1: "Հասկանում է ձեր խոսքը", trust2: "Անիմացիաները տեղադրում է խոսողի շուրջ", trust3: "Պատրաստի MP4",
    dropTitle: "Վերբեռնեք խոսքով տեսանյութ", dropHint: "MP4 կամ MOV · մինչև 3 րոպե · քաշեք այստեղ կամ սեղմեք",
    change: "Փոխել տեսանյութը", s1: "Ձեր տեսանյութը", noFile: "Տեսանյութ դեռ չկա։", s2: "Ցանկություններ", optional: "ըստ ցանկության",
    promptPh: "Ինչ պետք է անպայման անի AI-ը։ Օրինակ՝ ցույց տուր $49 գինը 0:12-ին, օգտագործիր նարնջագույն, սկզբում ավելացրու մեծ վերնագիր։",
    chip1: "Մինիմալ և էլեգանտ", chip2: "Էներգիկ, շատ էֆեկտներ", chip3: "Ընդգծել բոլոր թվերը", chip4: "Վերջում՝ կոչ գործողության",
    s3: "Ստեղծել", price: "Գին", generate: "Ավելացնել անիմացիաներ", again: "Ստեղծել նորից",
    stListen: "Լսում ենք ձեր խոսքը", stWatch: "Նայում ենք կադրին", stDesign: "Ստեղծում ենք անիմացիաները", stReady: "Պատրաստ է դիտման",
    keepOpen: "Մի փակեք էջը։ Սովորաբար տևում է 1–3 րոպե։", s4: "Ներբեռնել", download: "Ներբեռնել MP4",
    galleryKicker: "Մի քանի օրինակ, թե ինչ կարող է ստեղծել AI-ը", galleryTitle: "Յուրաքանչյուր տեսանյութ ստանում է իր նոր դիզայնը",
    how1t: "Վերբեռնեք", how1: "Ցանկացած խոսքով տեսանյութ մինչև 3 րոպե։ Սցենար կամ ենթագրեր պետք չեն։",
    how2t: "AI-ը հասկանում է", how2: "Լսում է յուրաքանչյուր բառ և նայում, թե որտեղ եք կադրում։",
    how3t: "Ներբեռնեք", how3: "Դիտեք նախադիտումը և ներբեռնեք պատրաստի MP4 Reels-ի, TikTok-ի կամ YouTube-ի համար։",
    tooLong: "Աջակցվում են մինչև 3 րոպե տեսանյութեր։ Նախ կրճատեք այն։", notVideo: "Ընտրեք տեսանյութի ֆայլ։",
    unreadable: "Այս տեսանյութը չի բացվում բրաուզերում։ Փորձեք MP4 (H.264) ֆայլ։", signIn: "Մուտք գործեք Motion Studio-ից օգտվելու համար։",
    failed: "Ինչ-որ բան սխալ գնաց։", refunded: "Կրեդիտները վերադարձվել են։", noSpeech: "Այս տեսանյութում խոսք չի գտնվել։",
    sound: "Պատրաստում ենք ձայնը…", render: "Ռենդեր", done: "Տեսանյութը ներբեռնված է։", noExport: "Այս բրաուզերը չի կարող պահել տեսանյութը։ Օգտագործեք Chrome, Edge կամ Safari համակարգչում։",
    exportFailed: "Չհաջողվեց պահել տեսանյութը։ Փորձեք նորից։", busy: "Սպասեք, տեսանյութը ստեղծվում է։", lengthLabel: "Տևողություն",
    captionsTitle: "Ենթագրեր", captionsHint: "Փոքր ենթագրեր՝ բառ առ բառ, Reels-ի համար",
    imagesTitle: "Ձեր նկարները", imagesHint: "Լոգո, ապրանքի կամ փաթեթի լուսանկարներ · մինչև 3", addImage: "Ավելացնել", removeImage: "Հեռացնել", imageBad: "Այս նկարը հնարավոր չէ օգտագործել։ Փորձեք PNG կամ JPG։",
    chip1t: "Մինիմալ և էլեգանտ՝ քիչ, մաքուր անիմացիաներ։", chip2t: "Դարձրու էներգիկ՝ շատ էֆեկտներ և էմոջիներ։", chip3t: "Ընդգծիր յուրաքանչյուր թիվ անիմացված հաշվիչով։", chip4t: "Վերջում ավելացրու կոչ գործողության կոճակ։",
  },
};
const t = (key) => T[LANG][key] ?? T.en[key] ?? key;
const $ = (id) => document.getElementById(id);

document.documentElement.lang = LANG === "hy" ? "hy" : LANG;
document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => { el.placeholder = t(el.dataset.i18nPlaceholder); });
document.querySelectorAll("[data-i18n-title]").forEach((el) => { el.title = t(el.dataset.i18nTitle); });

const state = { file: null, url: "", duration: 0, width: 0, height: 0, images: [], sandbox: null, layer: null, busy: false, exporting: false };
const video = $("ms-video"), canvas = $("ms-canvas"), ctx = canvas.getContext("2d");
const fmt = (s) => { s = Math.max(0, Math.floor(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

function showError(message) { const el = $("ms-error"); el.textContent = message; el.hidden = !message; }
function setStep(step) {
  const order = ["listen", "watch", "design", "ready"], at = order.indexOf(step);
  $("ms-steps").hidden = false;
  document.querySelectorAll("#ms-steps li").forEach((li) => {
    const i = order.indexOf(li.dataset.step);
    li.classList.toggle("done", i < at || step === "ready");
    li.classList.toggle("active", i === at && step !== "ready");
  });
}
function setBusy(busy) {
  state.busy = busy;
  $("ms-generate").disabled = busy || !state.file;
  $("ms-note").hidden = !busy;
  $("ms-shimmer").hidden = !busy;
  $("ms-change").disabled = busy;
  $("ms-captions").disabled = busy;
  renderImages();
}

// ---------- loading a video ----------
async function loadFile(file) {
  if (state.busy) return showError(t("busy"));
  showError("");
  if (!file || !/^video\//.test(file.type || "") && !/\.(mp4|mov|m4v|webm)$/i.test(file.name)) return showError(t("notVideo"));
  if (state.url) URL.revokeObjectURL(state.url);
  const url = URL.createObjectURL(file);
  video.src = url;
  try {
    await new Promise((resolve, reject) => { video.onloadedmetadata = resolve; video.onerror = reject; });
    if (!video.videoWidth) throw Error("no picture");
  } catch { URL.revokeObjectURL(url); return showError(t("unreadable")); }
  if (video.duration > MAX_SECONDS + 0.5) { URL.revokeObjectURL(url); video.removeAttribute("src"); return showError(t("tooLong")); }
  dropAnimation();
  Object.assign(state, { file, url, duration: video.duration, width: video.videoWidth, height: video.videoHeight });
  $("ms-drop").hidden = true; $("ms-stage").hidden = false; $("ms-result").hidden = true; $("ms-steps").hidden = true;
  $("ms-screen").style.aspectRatio = `${state.width} / ${state.height}`;
  $("ms-screen").style.maxWidth = state.height > state.width ? `min(100%, calc(70vh * ${state.width / state.height}))` : "100%";
  $("ms-file-info").innerHTML = "";
  const name = document.createElement("b"); name.textContent = file.name;
  $("ms-file-info").append(name, document.createTextNode(` · ${t("lengthLabel")} ${fmt(state.duration)} · ${state.width}×${state.height}`));
  $("ms-price").textContent = `${motionCost(state.duration) * 10}⚡`;
  $("ms-generate").disabled = false;
  video.currentTime = 0.01;
}
$("ms-file").addEventListener("change", (e) => loadFile(e.target.files[0]));
$("ms-change").addEventListener("click", () => { if (!state.busy) $("ms-file").click(); });
const drop = $("ms-drop");
drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("drag"); });
drop.addEventListener("dragleave", () => drop.classList.remove("drag"));
drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("drag"); loadFile(e.dataTransfer.files[0]); });

document.querySelectorAll("#ms-chips button").forEach((b, i) => b.addEventListener("click", () => {
  const box = $("ms-prompt"), line = t(`chip${i + 1}t`);
  if (!box.value.includes(line)) box.value = box.value ? `${box.value.trim()}\n${line}` : line;
}));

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
  state.images.forEach((img, i) => {
    const tile = document.createElement("div"); tile.className = "ms-image";
    const pic = document.createElement("img"); pic.src = img.thumb; pic.alt = img.name;
    const remove = document.createElement("button"); remove.type = "button"; remove.title = t("removeImage"); remove.setAttribute("aria-label", t("removeImage"));
    remove.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    remove.disabled = state.busy;
    remove.addEventListener("click", () => { if (state.busy) return; state.images.splice(i, 1); renderImages(); });
    tile.append(pic, remove); list.insertBefore(tile, add);
  });
  add.hidden = state.images.length >= MAX_IMAGES;
  list.classList.toggle("empty", !state.images.length);
  add.disabled = state.busy;
}
$("ms-image-add").addEventListener("click", () => { if (!state.busy) $("ms-image-file").click(); });
$("ms-image-file").addEventListener("change", async (e) => {
  const files = [...e.target.files].slice(0, MAX_IMAGES - state.images.length);
  e.target.value = "";
  showError("");
  for (const file of files) {
    try {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw Error("type");
      state.images.push(await prepareImage(file));
    } catch { showError(t("imageBad")); }
    renderImages();
  }
});

// ---------- preview ----------
function draw() {
  const rect = canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(2, Math.round(rect.width * dpr)), h = Math.max(2, Math.round(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, w, h);
  const layer = state.layer, cam = layer?.camera || { scale: 1, x: 0.5, y: 0.45 };
  if (layer?.back) ctx.drawImage(layer.back, 0, 0, w, h);
  if (video.readyState >= 2) drawVideo(ctx, video, state.width, state.height, { x: 0, y: 0, w, h }, { scale: cam.scale, fx: cam.x, fy: cam.y, frame: cam.frame });
  if (layer?.bitmap) ctx.drawImage(layer.bitmap, 0, 0, w, h);
  requestLayer(video.currentTime, w, h);
  const d = state.duration || 1;
  $("ms-time").textContent = `${fmt(video.currentTime)} / ${fmt(d)}`;
  if (!seeking) $("ms-seek").value = String(Math.round((video.currentTime / d) * 1000));
}
let seeking = false;
(function loop() { if (state.file) draw(); requestAnimationFrame(loop); })();
const playIcon = '<path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="none"/>', pauseIcon = '<path d="M7 4.5h3.5v15H7zM13.5 4.5H17v15h-3.5z" fill="currentColor" stroke="none"/>';
video.addEventListener("play", () => { $("ms-play-icon").innerHTML = pauseIcon; });
video.addEventListener("pause", () => { $("ms-play-icon").innerHTML = playIcon; });
$("ms-play").addEventListener("click", () => { video.paused ? video.play().catch(() => {}) : video.pause(); });
canvas.addEventListener("click", () => { video.paused ? video.play().catch(() => {}) : video.pause(); });
$("ms-seek").addEventListener("input", (e) => { seeking = true; video.currentTime = (Number(e.target.value) / 1000) * (state.duration || 0); });
$("ms-seek").addEventListener("change", () => { seeking = false; });
// The animation layer for the preview: one frame is asked from the sandbox at a time, the newest one is shown.
// One bad frame doesn't stop the animation: the last good frame stays; only repeated failures stop it.
let layerBusy = false, layerFailures = 0;
function requestLayer(at, w, h) {
  const box = state.sandbox;
  if (!box || layerBusy || state.exporting) return;
  layerBusy = true;
  box.frame(at, w, h).then((layer) => {
    if (state.sandbox !== box) { layer.bitmap?.close?.(); layer.back?.close?.(); return; }
    state.layer?.bitmap?.close?.(); state.layer?.back?.close?.();
    state.layer = layer; layerFailures = 0;
  }, (error) => {
    if (state.sandbox !== box || error?.message === "closed") return;
    console.warn("Motion Studio: frame failed", at, error?.message);
    if (++layerFailures < 8) return;
    dropAnimation();
    showError(t("failed"));
  }).finally(() => { layerBusy = false; });
}
function dropAnimation() {
  state.sandbox?.close();
  state.layer?.bitmap?.close?.(); state.layer?.back?.close?.();
  state.sandbox = null; state.layer = null;
}

// ---------- generating ----------
async function session() { return (await window.__HANSORA_SB__?.auth.getSession())?.data?.session?.access_token || ""; }
async function api(path, token, body, method = "POST") {
  const r = await fetch(`/.netlify/functions/${path}`, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(Error(data.error || t("failed")), { status: r.status, data });
  return data;
}

async function transcribe(token) {
  const form = new FormData();
  form.append("file", state.file);
  form.append("model_id", "scribe_v2");
  form.append("timestamps_granularity", "word");
  const r = await fetch(`https://api.elevenlabs.io/v1/speech-to-text?token=${encodeURIComponent(token)}`, { method: "POST", body: form, signal: AbortSignal.timeout(600000) });
  if (!r.ok) throw Error(`transcription ${r.status}`);
  const result = await r.json();
  const words = (result.words || []).filter((w) => w.type === "word" && String(w.text || "").trim()).map((w) => [String(w.text).trim(), Number(w.start), Number(w.end)]);
  return { words, language: result.language_code || "" };
}

// One still picture every few seconds, longest side 640 px, as JPEG.
// Still pictures for Claude (every few seconds) and the speaker's head position (every second or so).
async function stills() {
  const detector = await faceDetector();
  const v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = state.url;
  await new Promise((resolve, reject) => { v.onloadeddata = resolve; v.onerror = reject; });
  const scale = Math.min(1, 640 / Math.max(state.width, state.height));
  const c = document.createElement("canvas"); c.width = Math.round(state.width * scale); c.height = Math.round(state.height * scale);
  const cx = c.getContext("2d"), out = [], face = [];
  const pictures = new Set(frameTimes(state.duration));
  const times = new Set(pictures);
  if (detector) for (let t = 0.2, step = Math.max(1, state.duration / 60); t < state.duration; t += step) times.add(Math.round(t * 10) / 10);
  for (const at of [...times].sort((a, b) => a - b)) {
    await new Promise((resolve) => { const done = () => { clearTimeout(timer); v.removeEventListener("seeked", done); resolve(); }; const timer = setTimeout(done, 4000); v.addEventListener("seeked", done); v.currentTime = at; });
    cx.drawImage(v, 0, 0, c.width, c.height);
    if (pictures.has(at)) out.push({ t: at, data: c.toDataURL("image/jpeg", 0.72).split(",")[1] });
    const head = findHead(detector, c);
    if (head) face.push([at, ...head]);
  }
  v.removeAttribute("src"); v.load();
  return { frames: out, face };
}

async function generate() {
  if (state.busy || !state.file) return;
  showError("");
  const token = await session();
  if (!token) { showError(t("signIn")); window.HansoraHeader?.openAuth?.("login"); return; }
  video.pause();
  setBusy(true); setStep("listen"); $("ms-result").hidden = true;
  let runId = "";
  try {
    const start = await api("motion-studio-start", token, { seconds: state.duration, prompt: $("ms-prompt").value.trim() });
    runId = start.run_id;
    window.HansoraHeader?.refreshCredits?.()?.catch?.(() => {});
    let speech;
    try { speech = await transcribe(start.token); }
    catch (error) { throw Object.assign(Error(t("failed")), { cancel: "transcription_failed" }); }
    if (!speech.words.length) throw Object.assign(Error(t("noSpeech")), { cancel: "no_speech" });
    setStep("watch");
    const { frames, face } = await stills();
    const images = state.images.slice(), captions = $("ms-captions").checked;
    // If the server refuses the pictures or frames, the run is cancelled so the credits come back.
    await api("motion-studio-plan", token, { run_id: runId, images: images.map(({ name, data, width, height }) => ({ name, data, width, height })), words: speech.words, language: speech.language, frames, face, captions, duration: state.duration, width: state.width, height: state.height }).catch((error) => { throw Object.assign(error, { cancel: error.status === 400 ? "plan_refused" : "" }); });
    setStep("design");
    const design = await waitForDesign(runId);
    dropAnimation();
    state.sandbox = await createSandbox({ code: design.code, words: wordObjects(design.words), images, captions, face, duration: state.duration, width: state.width, height: state.height });
    setStep("ready");
    $("ms-result").hidden = false;
    video.currentTime = 0; video.play().catch(() => {});
  } catch (error) {
    let refunded = Boolean(error?.data?.refunded || error?.refunded);
    if (runId && error?.cancel) {
      const fresh = await session().catch(() => token);
      const r = await api("motion-studio-plan", fresh || token, { run_id: runId, cancel: true, reason: error.cancel }).catch(() => ({}));
      refunded = Boolean(r.refunded);
    }
    showError(`${error?.message || t("failed")}${refunded ? ` ${t("refunded")}` : ""}`);
    $("ms-steps").hidden = true;
    window.HansoraHeader?.refreshCredits?.()?.catch?.(() => {});
  } finally {
    setBusy(false);
  }
}

async function waitForDesign(runId) {
  const until = Date.now() + 17 * 60 * 1000;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 3000));
    const token = await session();
    let data;
    try { data = await api(`motion-studio-check?run_id=${encodeURIComponent(runId)}`, token, null, "GET"); } catch (error) { if (error.status >= 500) continue; throw error; }
    if (data.status === "done" && data.code) return data;
    if (data.status === "failed") throw Object.assign(Error(t("failed")), { refunded: data.refunded });
  }
  throw Error(t("failed"));
}
$("ms-generate").addEventListener("click", generate);
$("ms-again").addEventListener("click", generate);

// ---------- export ----------
$("ms-export").addEventListener("click", async () => {
  if (state.exporting) { cancelExport(); return; }
  if (!state.sandbox) return;
  if (!canExport()) return showError(t("noExport"));
  showError("");
  video.pause();
  state.exporting = true;
  const box = state.sandbox;
  const bar = $("ms-progress-bar"), text = $("ms-progress-text");
  $("ms-progress").hidden = false;
  try {
    const blob = await exportVideo({ file: state.file, url: state.url, duration: state.duration, width: state.width, height: state.height, overlay: (at, w, h) => box.frame(at, w, h), shortEdge: Math.min(state.width, state.height) }, (p, kind) => {
      bar.style.width = `${Math.round(p)}%`;
      text.textContent = kind === "render" ? `${t("render")} ${Math.round(p)}%` : kind === "sound" ? t("sound") : t("done");
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${state.file.name.replace(/\.[^.]+$/, "")}-motion.mp4`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  } catch (error) {
    if (error?.message !== "cancelled") showError(error?.message === "unsupported" ? t("noExport") : t("exportFailed"));
    $("ms-progress").hidden = true;
  } finally {
    state.exporting = false;
  }
});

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
