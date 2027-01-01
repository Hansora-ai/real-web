// The checkout window: Creem's payment form opens in a window on hansora.co instead of on Creem's own website.
// It opens at the moment of the Buy click and shows the pack while our server asks Creem for the checkout.
// The form itself is always Creem's page in a frame: no card detail ever touches this site. The messages it sends
// ("ready", "completed") are the ones Creem's own package @creem_io/embed uses.
//
//   var win = hansoraCheckoutWindow.fromButton(buyButton, { userId, onClose });   // null where it is switched off
//   var win = hansoraCheckoutWindow.open({ pack, credits, price, oldPrice, name, monthly, userId, onClose });
//   win.savedUrl    a checkout already created for this pack a moment ago ("" when none): no new Creem request needed
//   win.show(url)   puts Creem's form in the window
//   win.dismiss()   removes the window without a word (the checkout could not open, or something else takes over)
//   win.closed      true once it is gone
//
// What happens is saved in click_events through HansoraHeader.recordEvent, element_id "<pack>:<details>":
//   checkout_window_opened   <pack>
//   checkout_window_loaded   <pack>:<milliseconds from the click until the form could be used>:<of them, until our server
//                            had the checkout>:<until Creem's page itself had loaded; the rest is its form starting>
//   checkout_window_closed   <pack>:<loading|form>:<seconds open>:<x|back|escape>
//   checkout_window_left     <pack>:<loading|form>:<seconds open>   the whole page was left or closed
//   checkout_window_fullpage <pack>:<loading|form>:<seconds open>   "Open full page" was used
//   checkout_window_small    <pack>:<sizes>   the window had become too short and was put right
//   checkout_window_paid     <pack>:<seconds open>
(function () {
  "use strict";
  if (window.hansoraCheckoutWindow) return;

  // true: everybody gets the window. false: only browsers that opened the site once with ?checkout_window=1; everybody
  // else goes to Creem's own page. ?checkout_window=0 switches it off in one browser either way.
  var ON_FOR_EVERYONE = true;
  var TEST_KEY = "hansora:checkout-window";
  var SLOW_MS = 12000;              // the form did not say "ready": show it anyway and point to the full page
  var REUSE_MS = 15 * 60 * 1000;    // closing and buying the same pack again opens the same checkout
  var PAID_MS = 3200;
  var ALONE_MS = 1250;              // how long the card is alone at the centre before the checkout opens around it

  try {
    var choice = new URLSearchParams(location.search).get("checkout_window");
    if (choice === "1" || choice === "0") localStorage.setItem(TEST_KEY, choice);
  } catch (_) {}
  function enabled() {
    var own = null;
    try { own = localStorage.getItem(TEST_KEY); } catch (_) {}
    return own === "0" ? false : ON_FOR_EVERYONE || own === "1";
  }

  var COPY = {
    en: { label: "Checkout", credits: "credits",  month: "/ month", row: "Credits", free: "free", pay: "Payment", total: "Total", once2: "One time", monthly2: "Every month", wait: "Opening secure payment", ready: "Ready to pay", secure: "Secure payment by Creem", full: "Open full page", slow: "Taking longer than usual?", close: "Close checkout", paid: "Payment received", paidText: "Your credits will appear in a moment." },
    hy: { label: "Վճարում", credits: "կրեդիտ",  month: "/ ամիս", row: "Կրեդիտներ", free: "անվճար", pay: "Վճարում", total: "Ընդամենը", once2: "Մեկ անգամ", monthly2: "Ամեն ամիս", wait: "Բացվում է անվտանգ վճարումը", ready: "Կարող եք վճարել", secure: "Անվտանգ վճարում Creem-ով", full: "Բացել ամբողջ էջով", slow: "Սովորականից երկա՞ր է տևում", close: "Փակել վճարումը", paid: "Վճարումն ստացվել է", paidText: "Կրեդիտները կհայտնվեն մի քանի վայրկյանից։" },
    ru: { label: "Оплата", credits: "кредитов",  month: "/ месяц", row: "Кредиты", free: "бесплатно", pay: "Оплата", total: "Итого", once2: "Один раз", monthly2: "Каждый месяц", wait: "Открываем безопасную оплату", ready: "Можно оплачивать", secure: "Безопасная оплата через Creem", full: "Открыть на всю страницу", slow: "Дольше обычного?", close: "Закрыть оплату", paid: "Оплата получена", paidText: "Кредиты появятся через несколько секунд." }
  };
  function language() {
    var lang = String(document.documentElement.lang || "").toLowerCase();
    if (lang.indexOf("hy") === 0 || /_arm/.test(location.pathname)) return "hy";
    if (lang.indexOf("ru") === 0 || /_ru/.test(location.pathname)) return "ru";
    return "en";
  }

  // The pricing page also runs in a frame (the popup header.js opens): the window then covers the whole page around it.
  function hostWindow() {
    try { if (window.top !== window.self && window.top.document && window.top.document.body) return window.top; } catch (_) {}
    return window;
  }
  function creemUrl(value) {
    try {
      var url = new URL(value);
      if (url.protocol === "https:" && /(^|\.)creem\.io$/.test(url.hostname)) return url;
    } catch (_) {}
    return null;
  }
  // After paying, only our own pages may open.
  function ownUrl(value) {
    try {
      var url = new URL(value, location.origin);
      if (url.origin === location.origin || url.origin === "https://hansora.co") return url.toString();
    } catch (_) {}
    return "";
  }
  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
  }
  function track(name, id) {
    try {
      var api = window.HansoraHeader;
      if (!api || typeof api.recordEvent !== "function") return;
      var saved = api.recordEvent(name, { elementType: "checkout", elementId: id, destination: location.pathname });
      if (saved && typeof saved.catch === "function") saved.catch(function () {});
    } catch (_) {}
  }

  var savedUrls = {};
  function savedUrl(key) {
    var saved = savedUrls[key];
    return saved && Date.now() - saved.at < REUSE_MS ? saved.url : "";
  }

  // One object: the pack as a black metal card. It turns in at the centre of the screen, alone, then moves to its place on
  // the left while the checkout opens behind it. No colour except the thin lit edge of the card and the loading line.
  var CSS = [
    ":host{all:initial}",
    "*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}",
    ".cw{--ease:cubic-bezier(.76,0,.18,1);position:fixed;inset:0;z-index:2147483647;color:#f4f5f7;font-family:Inter,ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif;-webkit-font-smoothing:antialiased;overflow:hidden}",
    ".cw:focus{outline:none}",
    ".cw-back{position:absolute;inset:0;background:#050506;opacity:0;transition:opacity .3s ease}",
    ".cw.on .cw-back{opacity:.94}",
    // The checkout. Pinned to the edges of the screen: no percentage heights a browser could keep from an older size.
    ".cw-edge{position:absolute;inset:24px;margin:auto;max-width:1240px;max-height:740px;background:#2a2c31;border-radius:3px;overflow:hidden;clip-path:inset(0 50% 0 50%);transition:clip-path .8s var(--ease)}",
    ".cw.open .cw-edge{clip-path:inset(0 0 0 0)}",
    ".cw-panel{position:absolute;inset:1px;display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr) 800px;border-radius:2px;overflow:hidden;background:#0b0c0e}",
    ".cw-stage{position:relative;display:flex;flex-direction:column;min-width:0;padding:26px 30px 24px;background:linear-gradient(160deg,#16181c,#0b0c0e 58%)}",
    ".cw-brand{display:flex;align-items:center;gap:10px;font-size:14px;font-weight:600}",
    ".cw-brand img{width:24px;height:24px;display:block}",
    ".cw-slot{flex:1;min-height:0}",
    ".cw-stage>*:not(.cw-slot){opacity:0;transition:opacity .45s ease .45s}.cw.open .cw-stage>*:not(.cw-slot){opacity:1}",
    ".cw-rows{font-size:14px;color:#9a9ea8;font-variant-numeric:tabular-nums}",
    ".cw-rows div{display:flex;justify-content:space-between;align-items:baseline;gap:14px;padding:11px 0;border-top:1px solid #25272c}",
    ".cw-rows dd{color:#f4f5f7;font-weight:500;text-align:right}.cw-rows s{color:#70747e;font-weight:400;margin-right:7px}",
    ".cw-rows em{display:block;margin-top:3px;font-style:normal;font-size:13px;color:#5fd3a2}",
    ".cw-rows .sum{padding-top:15px;color:#f4f5f7;font-weight:600}.cw-rows .sum dd{font-size:30px;line-height:1;font-weight:700;letter-spacing:-.035em}.cw-rows .sum s{font-size:15px;letter-spacing:0}",
    ".cw-status{margin-top:12px;min-height:20px;font-size:13px;color:#9a9ea8}",
    ".cw.paid .cw-status{color:#5fd3a2}",
    // The card. Drawn large and scaled down, so its text stays crisp on every screen.
    ".cw-hero{position:absolute;left:0;top:0;width:640px;height:404px;margin:-202px 0 0 -320px;perspective:1900px;pointer-events:none;transform:translate(50vw,50vh) scale(.7);transition:opacity .25s ease}",
    ".cw.move .cw-hero{transition:transform .85s var(--ease),opacity .3s ease}",
    ".cw-hero *{transform-style:preserve-3d}",
    ".cw-object,.cw-in,.cw-float,.cw-turn{position:absolute;inset:0}",
    ".cw-object{transform:rotateX(var(--rx,0deg)) rotateY(var(--ry,0deg));transition:transform .5s cubic-bezier(.2,.8,.2,1)}",
    // In: edge-on first, only a line of light, then it turns to the viewer and stops dead.
    ".cw-in{animation:cwIn 1s cubic-bezier(.16,.9,.24,1) both}",
    "@keyframes cwIn{0%{transform:translateZ(-500px) rotateY(-96deg) rotateX(10deg);opacity:0}14%{opacity:1}100%{transform:none;opacity:1}}",
    ".cw-float{animation:cwSway 6.5s ease-in-out 1s infinite}",
    "@keyframes cwSway{0%,100%{transform:none}28%{transform:rotateY(-17deg) rotateX(5deg)}72%{transform:rotateY(15deg) rotateX(-3deg)}}",
    ".cw-turn{transition:transform .9s var(--ease)}.cw.paid .cw-turn{transform:rotateY(180deg)}",
    ".cw-slice{position:absolute;inset:0;border-radius:22px;background:linear-gradient(100deg,#8b5cf6,#5b8cff 45%,#4fd1ff)}",
    ".cw-slice.end{background:#3b3e45}",
    ".cw-face{position:absolute;inset:0;border-radius:22px;overflow:hidden;-webkit-backface-visibility:hidden;backface-visibility:hidden;background:repeating-linear-gradient(90deg,rgba(255,255,255,.018) 0 1px,transparent 1px 3px),linear-gradient(135deg,#25272c,#131417 46%,#0c0d0f);box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.13),inset 0 2px 0 rgba(255,255,255,.2)}",
    // The logo cut into the metal.
    ".cw-etch{position:absolute;right:-46px;top:-34px;width:472px;height:472px;background:linear-gradient(200deg,rgba(255,255,255,.3),rgba(255,255,255,.05) 62%);-webkit-mask:var(--logo) center/contain no-repeat;mask:var(--logo) center/contain no-repeat}",
    // Light running over the metal: once when it arrives, then now and then.
    ".cw-light{position:absolute;inset:-30% -60%;background:linear-gradient(112deg,transparent 43%,rgba(255,255,255,.05) 45%,rgba(255,255,255,.3) 50%,rgba(255,255,255,.05) 55%,transparent 57%);transform:translateX(-60%);animation:cwLight 6.5s cubic-bezier(.5,0,.2,1) .35s infinite}",
    "@keyframes cwLight{0%{transform:translateX(-60%)}22%,100%{transform:translateX(60%)}}",
    ".cw-name{position:absolute;left:40px;top:36px;font-size:27px;font-weight:600;letter-spacing:-.01em}",
    ".cw-amount{position:absolute;left:36px;bottom:98px;font-size:132px;line-height:.86;font-weight:700;letter-spacing:-.06em;font-variant-numeric:tabular-nums}",
    ".cw-amount.long{font-size:112px}",
    ".cw-unit{position:absolute;left:42px;bottom:34px;font-size:27px;font-weight:500;color:#a6aab4}",
    ".cw-back-face{transform:rotateY(180deg) translateZ(14px);display:grid;place-content:center;justify-items:center;gap:24px;font-size:42px;font-weight:600;letter-spacing:-.02em}",
    ".cw-check{width:112px;height:112px;color:#5fd3a2}",
    ".cw-check path{stroke-dasharray:40;stroke-dashoffset:40}.cw.paid .cw-check path{stroke-dashoffset:0;transition:stroke-dashoffset .5s ease .65s}",
    // Right: Creem's form, with a plain drawing of it on top until it is ready.
    ".cw-pay{position:relative;min-width:0;min-height:0;display:flex;flex-direction:column;background:#0a0a0a;border-left:1px solid #25272c}",
    ".cw-bar{position:relative;flex:none;height:52px;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:0 8px 0 20px;border-bottom:1px solid #25272c;font-size:13px;color:#9a9ea8}",
    ".cw-bar::after{content:'';position:absolute;left:0;right:0;bottom:-1px;height:1px;background:#fff;transform:scaleX(0);transform-origin:0 50%}",
    ".cw.loading.open .cw-bar::after{transform:scaleX(.92);transition:transform 6s cubic-bezier(.1,.6,.2,1)}",
    ".cw.ready .cw-bar::after{transform:scaleX(1);opacity:0;transition:transform .2s ease,opacity .35s ease .2s}",
    ".cw-safe{display:flex;align-items:center;gap:8px;min-width:0}.cw-safe svg{flex:none}",
    ".cw-x{width:44px;height:44px;flex:none;display:grid;place-items:center;border:0;background:none;color:#f4f5f7;cursor:pointer;border-radius:3px;transition:background .15s}",
    ".cw-x:hover{background:#25272c}",
    "button:focus-visible,a:focus-visible{outline:2px solid #fff;outline-offset:-4px}",
    ".cw-frame{position:relative;flex:1;min-height:0}",
    "iframe{position:absolute;inset:0;width:100%;height:100%;border:0;background:#0a0a0a;color-scheme:dark;opacity:0;transition:opacity .3s ease}",
    ".cw.ready iframe{opacity:1}",
    ".cw-wait{position:absolute;inset:0;padding:64px 32px 32px calc(50% + 32px);display:flex;flex-direction:column;gap:18px;background:linear-gradient(90deg,#0a0a0a 50%,#171717 50%);transition:opacity .3s ease;overflow:hidden}",
    ".cw.ready .cw-wait{opacity:0;pointer-events:none}",
    ".cw-wait i{display:block;height:38px;border-radius:8px;background:#212227}",
    ".cw-wait i.s{height:11px;width:30%;margin-bottom:-9px}.cw-wait i.w{width:62%}.cw-wait i.b{height:44px;margin-top:24px;background:#2e3036}",
    ".cw-foot{flex:none;display:none;justify-content:center;gap:8px;align-items:center;padding:0 20px;height:42px;border-top:1px solid #25272c;font-size:13px;color:#9a9ea8}",
    ".cw.slow .cw-foot{display:flex}.cw.paid .cw-foot a{visibility:hidden}",
    ".cw-foot a{color:#fff;font-weight:600;text-decoration:underline;text-underline-offset:3px;padding:10px 2px}.cw-foot a[hidden]{display:none}",
    ".cw-mini{display:none}",
    // Not wide enough for both: the stage fills the window while loading, then the card goes up into the bar and the form
    // takes its place.
    "@media (max-width:1199px){.cw-panel{grid-template-columns:minmax(0,1fr)}.cw-pay{border-left:0}" +
      ".cw-stage{position:absolute;inset:59px 0 0;z-index:2;padding:10px 24px 20px;transition:opacity .3s ease,visibility 0s .3s}" +
      ".cw.ready:not(.paid) .cw-stage{opacity:0;visibility:hidden}.cw-stage .cw-brand{display:none}.cw-wait{display:none}" +
      ".cw-bar{height:58px;padding-left:28px}.cw-safe{display:none}.cw-mini{display:flex;align-items:center;gap:12px;min-width:0}" +
      ".cw-mini img{width:46px;height:29px;padding:4px;object-fit:contain;border-radius:4px;background:linear-gradient(135deg,#2c2e34,#101114);box-shadow:inset 0 0 0 1px rgba(255,255,255,.18),1px 1px 0 #5b8cff}" +
      ".cw-mini b{display:block;font-size:15px;line-height:1.2;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.cw-mini s{margin-right:4px;font-weight:500;color:#70747e}.cw-mini small{font-size:12.5px;color:#9a9ea8}}",
    "@media (max-width:880px){.cw-edge{inset:0;max-width:none;max-height:none;border-radius:0}.cw-panel{inset:0}.cw-bar{padding-left:14px}}",
    "@media (max-height:640px){.cw-rows div{padding:7px 0}.cw-stage{padding-top:18px;padding-bottom:14px}}",
    "@media (prefers-reduced-motion:reduce){.cw *,.cw *::before,.cw *::after{animation:none!important;transition-duration:.01ms!important;transition-delay:0s!important}.cw-light{display:none}}"
  ].join("\n");

  var LOCK = '<svg width="13" height="15" viewBox="0 0 13 15" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M3.2 6.4V4.2a3.3 3.3 0 0 1 6.6 0v2.2M1 6.4h11V14H1z"/></svg>';
  var CROSS = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m2 2 12 12M14 2 2 14"/></svg>';
  var CHECK = '<svg class="cw-check" viewBox="0 0 54 54" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="m15 28 8 8 16-18"/></svg>';

  function markup(item, t) {
    var logo = location.origin + "/hansora-logo.png";
    var main = escapeHtml(item.credits || item.name);
    var usual = item.usual ? "<s>" + escapeHtml(item.usual) + "</s>" : "";
    var extra = item.usual ? Number(item.credits.replace(/\D/g, "")) - Number(item.usual.replace(/\D/g, "")) : 0;
    var slices = "";
    for (var z = -12; z <= 12; z += 2) slices += '<div class="cw-slice' + (Math.abs(z) === 12 ? " end" : "") + '" style="transform:translateZ(' + z + 'px)"></div>';
    return '<div class="cw loading" role="dialog" tabindex="-1" aria-modal="true" aria-label="' + t.label + '">' +
      '<div class="cw-back"></div><div class="cw-edge"><div class="cw-panel">' +
      '<div class="cw-stage"><div class="cw-brand"><img src="' + logo + '" alt="">Hansora</div><div class="cw-slot"></div>' +
      '<dl class="cw-rows">' +
      (item.credits ? '<div><dt>' + t.row + '</dt><dd>' + usual + main + (extra > 0 ? '<em>+' + extra.toLocaleString("en-US") + ' ' + t.free + '</em>' : '') + '</dd></div>' : '') +
      '<div><dt>' + t.pay + '</dt><dd>' + (item.monthly ? t.monthly2 : t.once2) + '</dd></div>' +
      '<div class="sum"><dt>' + t.total + '</dt><dd>' + (item.oldPrice ? '<s>' + escapeHtml(item.oldPrice) + '</s>' : '') + escapeHtml(item.price) + '</dd></div></dl>' +
      '<p class="cw-status" role="status">' + t.wait + '</p></div>' +
      '<div class="cw-pay"><div class="cw-bar"><div class="cw-safe">' + LOCK + t.secure + '</div>' +
      '<div class="cw-mini"><img src="' + logo + '" alt=""><div><b>' + usual + ' ' + main + (item.credits ? ' ' + t.credits : '') + '</b><small>' + escapeHtml(item.price) + ' · ' + t.label + '</small></div></div>' +
      '<button type="button" class="cw-x" aria-label="' + t.close + '">' + CROSS + '</button></div>' +
      '<div class="cw-frame"><div class="cw-wait" aria-hidden="true"><i class="s"></i><i></i><i class="s"></i><i></i><i class="s w"></i><i></i><i class="w"></i><i class="b"></i></div></div>' +
      '<div class="cw-foot"><span>' + t.slow + '</span><a href="#" hidden>' + t.full + '</a></div></div>' +
      '</div></div>' +
      '<div class="cw-hero" aria-hidden="true" style="--logo:url(' + logo + ')"><div class="cw-object"><div class="cw-in"><div class="cw-float"><div class="cw-turn">' + slices +
      '<div class="cw-face" style="transform:translateZ(14px)"><div class="cw-etch"></div><div class="cw-name">' + escapeHtml(item.credits && item.name ? item.name : "Hansora") + '</div>' +
      '<div class="cw-amount' + (main.length > 5 ? " long" : "") + '">' + main + '</div><div class="cw-unit">' + (item.credits ? t.credits : t.monthly2) + '</div><div class="cw-light"></div></div>' +
      '<div class="cw-face cw-back-face">' + CHECK + '<b>' + t.paid + '</b></div>' +
      '</div></div></div></div></div></div>';
  }

  var current = null;

  function open(item) {
    if (!enabled()) return null;
    if (current) current.dismiss(true);
    var top = hostWindow(), doc = top.document;
    var lang = language(), t = COPY[lang];
    var key = (item.userId || "") + "|" + item.pack;
    var started = Date.now();
    var urlMs = 0, pageMs = 0, watcher = null;
    var url = null, frame = null, slowTimer = null, paidTimer = null, stage = "loading";

    var host = doc.createElement("div");
    host.setAttribute("data-hansora-checkout-window", "");
    var shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = "<style>" + CSS + "</style>" + markup(item, t);
    var root = shadow.querySelector(".cw");
    var status = shadow.querySelector(".cw-status");
    var hero = shadow.querySelector(".cw-hero"), slot = shadow.querySelector(".cw-slot"), edge = shadow.querySelector(".cw-edge");
    var openTimer = null, still = !!(top.matchMedia && top.matchMedia("(prefers-reduced-motion: reduce)").matches);
    var full = shadow.querySelector(".cw-foot a");
    var object = shadow.querySelector(".cw-object");
    var closeButton = shadow.querySelector(".cw-x");

    // The page behind cannot be scrolled, clicked or reached with the keyboard while the window is open.
    var previousOverflow = doc.documentElement.style.overflow;
    var previousFocus = doc.activeElement;
    var quiet = Array.prototype.filter.call(doc.body.children, function (node) { return !node.inert && !/^(SCRIPT|STYLE|LINK)$/.test(node.tagName); });

    function seconds() { return Math.round((Date.now() - started) / 1000); }
    function where() { return item.pack + ":" + stage + ":" + seconds(); }

    // Puts the card where it belongs now: the centre, its place in the stage, or (small screens, form open) up in the bar.
    function place() {
      if (session.closed) return;
      var w = root.clientWidth, h = root.clientHeight, x = w / 2, y = h / 2;
      var scale = Math.min(0.82, w * 0.84 / 640, h * 0.62 / 404), shown = 1;
      if (root.classList.contains("open")) {
        if (w < 1200 && stage === "form") {
          var bar = shadow.querySelector(".cw-mini img").getBoundingClientRect();
          x = bar.left + bar.width / 2; y = bar.top + bar.height / 2; scale = 0.07; shown = 0;
        } else {
          var box = slot.getBoundingClientRect();
          x = box.left + box.width / 2; y = box.top + box.height / 2;
          scale = Math.min(0.66, box.width * 0.9 / 640, box.height * 0.78 / 404);
          if (box.height < 110) shown = 0;
        }
      }
      hero.style.transform = "translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px) scale(" + Math.max(0.02, scale).toFixed(4) + ")";
      hero.style.opacity = shown;
    }
    function openPanel() {
      if (session.closed || root.classList.contains("open")) return;
      root.classList.add("move", "open");
      place();
    }
    // The offer's amount counts up from the usual one while the card is alone.
    function countUp() {
      var node = shadow.querySelector(".cw-amount");
      var to = item.usual ? Number(item.credits.replace(/\D/g, "")) : 0, from = item.usual ? Number(item.usual.replace(/\D/g, "")) : 0;
      if (still || !(to > from)) return;
      node.textContent = from.toLocaleString("en-US");
      var begin = Date.now() + 450;
      (function step() {
        if (session.closed) return;
        var part = Math.max(0, Math.min(1, (Date.now() - begin) / 650));
        node.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - part, 3))).toLocaleString("en-US");
        if (part < 1) top.requestAnimationFrame(step);
      })();
    }

    function tilt(event) {
      if (event.pointerType === "touch") return;
      var x = event.clientX / top.innerWidth - 0.5, y = event.clientY / top.innerHeight - 0.5;
      object.style.setProperty("--ry", (x * 22).toFixed(1) + "deg");
      object.style.setProperty("--rx", (y * -16).toFixed(1) + "deg");
    }
    function onKey(event) { if (event.key === "Escape" && stage === "loading") { event.stopPropagation(); close("escape"); } }
    function onBack() { if (stage !== "paid") close("back"); }
    function onLeave() {
      if (session.closed) return;
      if (stage !== "paid") track("checkout_window_left", where());
      remove(true);
    }
    function onReturn(event) { if (event.persisted) remove(true); }

    // keepHistory: the page itself is going somewhere else, so the history step stays.
    function remove(keepHistory) {
      if (session.closed) return;
      session.closed = true;
      if (current === session) current = null;
      clearTimeout(slowTimer); clearTimeout(paidTimer); clearTimeout(openTimer);
      top.removeEventListener("resize", onResize);
      if (watcher) watcher.disconnect();
      top.removeEventListener("message", onMessage);
      top.removeEventListener("pointermove", tilt);
      top.removeEventListener("keydown", onKey, true);
      top.removeEventListener("popstate", onBack);
      top.removeEventListener("pageshow", onReturn);
      stopLeaveWatch();
      quiet.forEach(function (node) { node.inert = false; });
      doc.documentElement.style.overflow = previousOverflow;
      host.remove();
      // Take back the history step that made the phone's Back button close the window.
      try { if (keepHistory !== true && top.history.state && top.history.state.hansoraCheckout) top.history.back(); } catch (_) {}
      try { if (previousFocus && previousFocus.focus) previousFocus.focus({ preventScroll: true }); } catch (_) {}
      if (typeof item.onClose === "function") { try { item.onClose(); } catch (_) {} }
    }
    function close(how) {
      if (session.closed) return;
      if (stage === "paid") { goOn(); return; }
      track("checkout_window_closed", where() + ":" + how);
      remove();
    }

    function ready() {
      if (stage !== "loading" || !url) return;
      stage = "form";
      clearTimeout(slowTimer);
      root.classList.remove("loading", "slow");
      root.classList.add("ready");
      status.textContent = t.ready;
      place();
      track("checkout_window_loaded", item.pack + ":" + (Date.now() - started) + ":" + urlMs + ":" + pageMs);
    }

    function stopLeaveWatch() {
      top.removeEventListener("pagehide", onLeave);
      if (top !== window) window.removeEventListener("pagehide", onLeave);
    }

    var nextPage = "";
    function goOn() {
      clearTimeout(paidTimer);
      stopLeaveWatch();
      top.location.href = nextPage || ownUrl("/pricing?creem=success");
    }
    function paid(redirect) {
      if (stage === "paid") return;
      track("checkout_window_paid", item.pack + ":" + seconds());
      stage = "paid";
      delete savedUrls[key];
      nextPage = ownUrl(redirect) || "";
      root.classList.remove("loading", "slow");
      root.classList.add("ready", "paid");
      status.textContent = t.paidText;
      openPanel();
      place();
      paidTimer = setTimeout(goOn, PAID_MS);
    }
    function onMessage(event) {
      if (!frame || event.source !== frame.contentWindow || !creemUrl(event.origin)) return;
      var data = event.data;
      if (!data || data.source !== "creem-embed") return;
      if (data.type === "ready") ready();
      else if (data.type === "completed") paid(data.redirectUrl);
    }

    var session = {
      closed: false,
      savedUrl: savedUrl(key),
      show: function (value) {
        if (frame) return;
        url = creemUrl(value);
        // Closed while our server was still working: the checkout is kept for the next click on the same pack.
        if (session.closed) { if (url) savedUrls[key] = { url: value, at: Date.now() }; return; }
        // Not a Creem address: never put it in the window.
        if (!url) { remove(true); top.location.href = value; return; }
        savedUrls[key] = { url: value, at: savedUrl(key) === value ? savedUrls[key].at : Date.now() };
        full.href = value;
        full.hidden = false;
        url.searchParams.set("theme", "dark");
        // Creem has no Armenian: its form is then in English, like the rest of the site by default.
        url.searchParams.set("locale", lang === "ru" ? "ru" : "en");
        urlMs = Date.now() - started;
        frame = doc.createElement("iframe");
        frame.setAttribute("aria-label", t.label);
        frame.setAttribute("allow", "payment *; publickey-credentials-get *");
        frame.addEventListener("load", function () {
          pageMs = pageMs || Date.now() - started;
          // Creem sent the frame itself back to our page after the payment: go on with the whole page.
          try { var back = frame.contentWindow.location.href; if (/[?&]creem=success/.test(back)) paid(back); } catch (_) {}
        });
        frame.src = url.toString();
        shadow.querySelector(".cw-frame").insertBefore(frame, shadow.querySelector(".cw-wait"));
        slowTimer = setTimeout(function () { ready(); root.classList.add("slow"); }, SLOW_MS);
      },
      dismiss: remove
    };

    closeButton.addEventListener("click", function () { close("x"); });
    full.addEventListener("click", function (event) {
      event.preventDefault();
      track("checkout_window_fullpage", where());
      var target = full.href;
      stopLeaveWatch();
      top.location.href = target;
    });
    top.addEventListener("message", onMessage);
    top.addEventListener("pointermove", tilt, { passive: true });
    top.addEventListener("keydown", onKey, true);
    top.addEventListener("pagehide", onLeave);
    top.addEventListener("pageshow", onReturn);
    if (top !== window) window.addEventListener("pagehide", onLeave);

    doc.documentElement.style.overflow = "hidden";
    doc.body.appendChild(host);
    // Seen once in Chrome on a Mac: while typing in the form the window kept the height of a shorter page. Whenever it is
    // shorter than the screen allows, its size is set by hand, and the numbers are saved once.
    var told = false;
    function fit() {
      if (session.closed) return;
      root.style.height = root.style.bottom = edge.style.height = edge.style.bottom = "";
      var tall = Math.max(top.innerHeight, doc.documentElement.clientHeight);
      var wanted = top.innerWidth > 880 ? Math.min(740, tall - 48) : tall;
      if (edge.offsetHeight < wanted - 30) {
        if (!told) track("checkout_window_small", item.pack + ":" + [edge.offsetHeight, root.offsetHeight, tall, top.screen.availHeight].join(":"));
        told = true;
        root.style.bottom = edge.style.bottom = "auto";
        root.style.height = tall + "px";
        edge.style.height = wanted + "px";
      }
      place();
    }
    function onResize() { fit(); }
    top.addEventListener("resize", onResize);
    if (typeof top.ResizeObserver === "function") {
      watcher = new top.ResizeObserver(function () { top.requestAnimationFrame(fit); });
      watcher.observe(edge);
      watcher.observe(root);
    }
    quiet.forEach(function (node) { node.inert = true; });
    try { if (!(top.history.state && top.history.state.hansoraCheckout)) top.history.pushState({ hansoraCheckout: true }, "", top.location.href); top.addEventListener("popstate", onBack); } catch (_) {}
    void root.offsetWidth;
    place();
    void hero.offsetWidth;
    root.classList.add("on");
    countUp();
    if (still) openPanel(); else openTimer = setTimeout(openPanel, ALONE_MS);
    try { root.focus({ preventScroll: true }); } catch (_) {}
    current = session;
    track("checkout_window_opened", item.pack);
    return session;
  }

  // Reads the pack or plan from the card its Buy button is on, as the visitor sees it (with the offer's amount).
  function fromButton(button, options) {
    if (!enabled() || !button) return null;
    options = options || {};
    function text(scope, selector) { var node = scope && scope.querySelector(selector); return node ? node.textContent.replace(/\s+/g, " ").trim() : ""; }
    var plan = button.getAttribute("data-plan-id");
    var item = { userId: options.userId, onClose: options.onClose };
    if (plan) {
      var monthly = button.closest(".monthly-card");
      item.pack = plan;
      item.monthly = true;
      item.name = text(monthly, "h4");
      item.credits = (Number(button.getAttribute("data-monthly-credits")) * 10 || 0).toLocaleString("en-US");
      item.price = text(monthly, ".monthly-price strong");
      item.oldPrice = text(monthly, ".monthly-price span");
    } else {
      var card = button.closest(".rounded-2xl");
      var credits = Number(button.getAttribute("data-credits"));
      item.pack = "credits_" + credits;
      var bonus = card && card.classList.contains("cgo-has-offer") ? text(card, ".cgo-big strong") : "";
      item.credits = bonus || (credits * 10).toLocaleString("en-US");
      // Creem's page names the pack by its usual amount (2,000): both are shown, as on the pack card.
      if (bonus) item.usual = (credits * 10).toLocaleString("en-US");
      item.price = text(card, ".text-4xl.font-extrabold");
      item.oldPrice = text(card, ".line-through");
    }
    return open(item);
  }

  window.hansoraCheckoutWindow = { enabled: enabled, open: open, fromButton: fromButton };
})();
