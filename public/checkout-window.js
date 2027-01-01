// The checkout window: Creem's payment form opens in a window on hansora.co instead of on Creem's own website.
// It opens at the moment of the Buy click and shows the pack while our server asks Creem for the checkout.
// The form itself is always Creem's page in a frame: no card detail ever touches this site. The messages it sends
// ("ready", "completed") are the ones Creem's own package @creem_io/embed uses.
//
//   var win = hansoraCheckoutWindow.fromButton(buyButton, { userId, onClose });   // null while it is switched off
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

  // false: only people who opened the site once with ?checkout_window=1 get the window (?checkout_window=0 ends it);
  // everybody else goes to Creem's page as before. true: everybody gets it.
  var ON_FOR_EVERYONE = false;
  var TEST_KEY = "hansora:checkout-window";
  var SLOW_MS = 12000;              // the form did not say "ready": show it anyway and point to the full page
  var REUSE_MS = 15 * 60 * 1000;    // closing and buying the same pack again opens the same checkout
  var PAID_MS = 3200;

  try {
    var choice = new URLSearchParams(location.search).get("checkout_window");
    if (choice === "1") localStorage.setItem(TEST_KEY, "1");
    if (choice === "0") localStorage.removeItem(TEST_KEY);
  } catch (_) {}
  function enabled() {
    if (ON_FOR_EVERYONE) return true;
    try { return localStorage.getItem(TEST_KEY) === "1"; } catch (_) { return false; }
  }

  var COPY = {
    en: { label: "Checkout", credits: "credits", once: "One-time payment", monthly: "Billed monthly", month: "/ month", s1: "Pack selected", s1m: "Plan selected", s2: "Creating your checkout", s2done: "Checkout created", s3: "Loading the payment form", ready: "Ready to pay", secure: "Secure payment by Creem", full: "Open full page", slow: "Taking longer than usual?", close: "Close checkout", paid: "Payment received", paidText: "Your credits will appear in a moment." },
    hy: { label: "Վճարում", credits: "կրեդիտ", once: "Մեկանգամյա վճարում", monthly: "Վճարվում է ամեն ամիս", month: "/ ամիս", s1: "Փաթեթն ընտրված է", s1m: "Պլանն ընտրված է", s2: "Պատրաստում ենք վճարումը", s2done: "Վճարումը պատրաստ է", s3: "Բացվում է վճարման ձևը", ready: "Կարող եք վճարել", secure: "Անվտանգ վճարում Creem-ով", full: "Բացել ամբողջ էջով", slow: "Սովորականից երկա՞ր է տևում", close: "Փակել վճարումը", paid: "Վճարումն ստացվել է", paidText: "Կրեդիտները կհայտնվեն մի քանի վայրկյանից։" },
    ru: { label: "Оплата", credits: "кредитов", once: "Разовый платёж", monthly: "Оплата каждый месяц", month: "/ месяц", s1: "Пакет выбран", s1m: "План выбран", s2: "Создаём оплату", s2done: "Оплата создана", s3: "Загружаем форму оплаты", ready: "Можно оплачивать", secure: "Безопасная оплата через Creem", full: "Открыть на всю страницу", slow: "Дольше обычного?", close: "Закрыть оплату", paid: "Оплата получена", paidText: "Кредиты появятся через несколько секунд." }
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

  var CSS = [
    ":host{all:initial}",
    "*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}",
    ".cw{--violet:#a855f7;--blue:#38bdf8;--ink:#05060c;--line:rgba(148,163,255,.2);position:fixed;inset:0;z-index:2147483647;color:#eef2ff;font-family:Inter,ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif;-webkit-font-smoothing:antialiased;opacity:0;transition:opacity .22s ease;overflow:hidden}",
    ".cw.on{opacity:1}.cw:focus{outline:none}",
    ".cw-back{position:absolute;inset:0;background:radial-gradient(60% 70% at 24% 45%,rgba(88,28,180,.42),transparent 70%),radial-gradient(50% 60% at 82% 70%,rgba(3,105,161,.3),transparent 70%),rgba(3,4,10,.9)}",
    // The panel: cut corners with a light edge. The edge is the outer shape showing 1px around the inner one.
    ".cw-edge{--cut:26px;position:absolute;inset:24px;margin:auto;max-width:1240px;max-height:740px;background:linear-gradient(135deg,var(--violet),rgba(148,163,255,.28) 26%,rgba(148,163,255,.12) 62%,var(--blue));clip-path:polygon(var(--cut) 0,100% 0,100% calc(100% - var(--cut)),calc(100% - var(--cut)) 100%,0 100%,0 var(--cut));transform:perspective(1600px) rotateX(9deg) translateY(34px) scale(.95);transition:transform .6s cubic-bezier(.16,1,.3,1)}",
    ".cw.on .cw-edge{transform:none}",
    // 800px for the form: from 768px on Creem shows the fields beside the pack, in view at once, instead of under it.
    ".cw-panel{--cut:25.6px;position:absolute;inset:1px;display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr) 800px;background:var(--ink);clip-path:polygon(var(--cut) 0,100% 0,100% calc(100% - var(--cut)),calc(100% - var(--cut)) 100%,0 100%,0 var(--cut));overflow:hidden}",
    // Left: the stage with the pack as a solid object.
    ".cw-stage{position:relative;display:flex;flex-direction:column;min-width:0;padding:30px 34px;overflow:hidden;background:radial-gradient(70% 46% at 50% 44%,rgba(124,58,237,.34),transparent 72%),linear-gradient(180deg,#080a16,#05060c)}",
    ".cw-floor{position:absolute;left:50%;bottom:-6%;width:220%;height:52%;transform:translateX(-50%) perspective(420px) rotateX(62deg);transform-origin:50% 100%;background-image:linear-gradient(rgba(129,140,248,.34) 1px,transparent 1px),linear-gradient(90deg,rgba(129,140,248,.34) 1px,transparent 1px);background-size:56px 56px;-webkit-mask-image:radial-gradient(50% 90% at 50% 70%,#000,transparent);mask-image:radial-gradient(50% 90% at 50% 70%,#000,transparent);opacity:.55}",
    ".cw-brand{position:relative;display:flex;align-items:center;gap:11px;font-size:14px;font-weight:700;letter-spacing:.01em}",
    ".cw-brand img{width:26px;height:26px;display:block}",
    ".cw-brand span{color:rgba(226,232,255,.5);font-weight:500}",
    ".cw-scene{position:relative;flex:1;min-height:0;display:grid;place-items:center;perspective:1100px}",
    ".cw-glow{position:absolute;width:300px;height:44px;top:calc(50% + 138px);border-radius:50%;background:radial-gradient(closest-side,rgba(129,92,246,.75),transparent);filter:blur(10px)}",
    ".cw-object{position:absolute;left:50%;top:50%;width:600px;height:376px;margin:-188px 0 0 -300px;transform-style:preserve-3d;transform:scale3d(var(--k,.5),var(--k,.5),var(--k,.5)) rotateX(var(--rx,12deg)) rotateY(var(--ry,-24deg));transition:transform .5s cubic-bezier(.2,.8,.2,1)}",
    ".cw-float{position:absolute;inset:0;transform-style:preserve-3d;animation:cwFloat 7s ease-in-out infinite}",
    "@keyframes cwFloat{0%,100%{transform:translateY(14px) rotateZ(-1.2deg)}50%{transform:translateY(-18px) rotateZ(1.2deg)}}",
    ".cw-turn{position:absolute;inset:0;transform-style:preserve-3d;transition:transform 1s cubic-bezier(.3,1.25,.4,1)}",
    ".cw.paid .cw-turn{transform:rotateY(180deg)}",
    ".cw-slice{position:absolute;inset:0;border-radius:30px;background:linear-gradient(120deg,#6d28d9,#3730a3 50%,#0369a1)}",
    ".cw-face{position:absolute;inset:0;border-radius:30px;padding:40px 44px;overflow:hidden;-webkit-backface-visibility:hidden;backface-visibility:hidden;display:flex;flex-direction:column;justify-content:space-between;background:linear-gradient(125deg,#1b1140 0%,#150f33 38%,#0a1c38 100%);box-shadow:inset 0 0 0 2px rgba(196,181,253,.45)}",
    ".cw-face::before{content:'';position:absolute;inset:-30%;background:radial-gradient(38% 52% at 26% 24%,rgba(168,85,247,.62),transparent),radial-gradient(40% 56% at 78% 76%,rgba(14,165,233,.55),transparent),linear-gradient(118deg,transparent 46%,rgba(129,140,248,.3) 46% 58%,transparent 58%);transform:translate(var(--sx,0),var(--sy,0));transition:transform .5s ease-out}",
    ".cw-face::after{content:'';position:absolute;inset:0;background:linear-gradient(105deg,transparent 42%,rgba(255,255,255,.2) 50%,transparent 58%);transform:translateX(-120%);animation:cwGlint 5.5s ease-in-out 1s infinite}",
    "@keyframes cwGlint{0%{transform:translateX(-120%)}32%,100%{transform:translateX(120%)}}",
    ".cw-face>*{position:relative}",
    ".cw-top{display:flex;justify-content:space-between;align-items:center;font-size:25px;font-weight:600;color:rgba(237,233,254,.86)}",
    ".cw-top img{width:60px;height:60px}",
    ".cw-number{font-size:112px;line-height:1;font-weight:800;letter-spacing:-.045em;font-variant-numeric:tabular-nums;color:#fff}",
    ".cw-number.long{font-size:78px;letter-spacing:-.035em}",
    ".cw-unit{margin-top:10px;font-size:29px;font-weight:500;color:rgba(224,231,255,.72)}",
    ".cw-back-face{transform:rotateY(180deg) translateZ(18px);align-items:center;justify-content:center;gap:24px;text-align:center;background:linear-gradient(125deg,#04332b,#07293f)}",
    ".cw-back-face b{font-size:40px;font-weight:700}",
    ".cw-check{width:110px;height:110px;color:#5eead4}",
    ".cw-check path{stroke-dasharray:40;stroke-dashoffset:40}",
    ".cw.paid .cw-check path{stroke-dashoffset:0;transition:stroke-dashoffset .6s ease .6s}",
    // Two rings that really pass in front of and behind the slab.
    ".cw-ring{position:absolute;left:50%;top:50%;width:var(--d);height:var(--d);margin:calc(var(--d)/-2) 0 0 calc(var(--d)/-2);border-radius:50%;border:9px solid var(--c2);border-top-color:var(--c);border-right-color:var(--c);transform-style:preserve-3d}",
    ".cw-r1{--d:800px;--c:#c084fc;--c2:rgba(192,132,252,.22);animation:cwR1 11s linear infinite}",
    ".cw-r2{--d:900px;--c:#38bdf8;--c2:rgba(56,189,248,.18);animation:cwR2 17s linear infinite}",
    "@keyframes cwR1{from{transform:rotateX(70deg) rotateY(8deg) rotateZ(0)}to{transform:rotateX(70deg) rotateY(8deg) rotateZ(360deg)}}",
    "@keyframes cwR2{from{transform:rotateX(72deg) rotateY(30deg) rotateZ(360deg)}to{transform:rotateX(72deg) rotateY(30deg) rotateZ(0)}}",
    ".cw.loading .cw-r1{animation-duration:3.2s}.cw.loading .cw-r2{animation-duration:4.6s}",
    ".cw-gift{position:relative;margin-bottom:12px;font-size:17px;font-weight:700;color:#6ee7b7}.cw-gift s,.cw-mini s{margin-right:4px;font-weight:600;color:rgba(226,232,255,.45)}",
    ".cw-price{position:relative;display:flex;align-items:baseline;gap:10px;font-variant-numeric:tabular-nums}",
    ".cw-price b{font-size:36px;line-height:1;font-weight:800;letter-spacing:-.035em}",
    ".cw-price s{font-size:17px;color:rgba(226,232,255,.42)}",
    ".cw-price i{font-style:normal;font-size:14px;color:rgba(226,232,255,.62)}",
    ".cw-steps{position:relative;list-style:none;display:grid;gap:9px;margin-top:20px;padding-top:18px;border-top:1px solid var(--line);font-size:14px}",
    ".cw-steps li{display:flex;align-items:center;gap:11px;color:rgba(226,232,255,.4);transition:color .3s}",
    ".cw-steps li::before{content:'';width:9px;height:9px;flex:none;transform:rotate(45deg);border:1.5px solid rgba(148,163,255,.4);transition:background .3s,border-color .3s}",
    ".cw-steps li.now{color:#fff}.cw-steps li.now::before{border-color:var(--blue);animation:cwPulse 1s ease-in-out infinite}",
    "@keyframes cwPulse{50%{background:var(--blue);box-shadow:0 0 14px var(--blue)}}",
    ".cw-steps li.done{color:rgba(226,232,255,.78)}.cw-steps li.done::before{background:var(--violet);border-color:var(--violet)}",
    // Right: Creem's form, with a drawing of it on top until it is ready.
    ".cw-pay{position:relative;min-width:0;min-height:0;display:flex;flex-direction:column;background:#0a0a0a;border-left:1px solid var(--line)}",
    ".cw-bar{flex:none;height:52px;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:0 10px 0 20px;border-bottom:1px solid rgba(148,163,255,.14);font-size:13px;color:rgba(226,232,255,.66)}",
    ".cw-safe{display:flex;align-items:center;gap:8px;min-width:0}.cw-safe svg{flex:none}",
    ".cw-x{width:44px;height:44px;flex:none;display:grid;place-items:center;border:0;background:none;color:#fff;cursor:pointer;border-radius:8px;transition:background .15s}",
    ".cw-x:hover{background:rgba(148,163,255,.16)}",
    "button:focus-visible,a:focus-visible{outline:2px solid var(--blue);outline-offset:2px}",
    ".cw-frame{position:relative;flex:1;min-height:0}",
    "iframe{position:absolute;inset:0;width:100%;height:100%;border:0;background:#0a0a0a;color-scheme:dark;opacity:0;transition:opacity .35s ease}",
    ".cw.ready iframe{opacity:1}",
    ".cw-wait{position:absolute;inset:0;padding:64px 32px 32px calc(50% + 32px);display:flex;flex-direction:column;gap:18px;background:linear-gradient(90deg,#0a0a0a 50%,#171717 50%);transition:opacity .35s ease;overflow:hidden}",
    ".cw.ready .cw-wait{opacity:0;pointer-events:none}",
    ".cw-wait i{display:block;height:44px;border-radius:8px;background:#22232b}",
    ".cw-wait i.s{height:13px;width:30%;margin-bottom:-9px}.cw-wait i.w{width:62%}.cw-wait i.b{height:50px;margin-top:24px;background:#34353f}",
    ".cw-wait::after{content:'';position:absolute;left:0;right:0;top:0;height:160px;background:linear-gradient(180deg,transparent,rgba(99,102,241,.16) 92%,rgba(125,211,252,.8) 99%,transparent);animation:cwScan 1.9s cubic-bezier(.5,0,.5,1) infinite}",
    "@keyframes cwScan{from{transform:translateY(-170px)}to{transform:translateY(720px)}}",
    ".cw-foot{flex:none;display:none;justify-content:center;gap:8px;align-items:center;padding:0 34px 0 20px;height:42px;border-top:1px solid rgba(148,163,255,.14);font-size:13px;color:rgba(226,232,255,.6)}",
    ".cw.slow .cw-foot{display:flex}",
    ".cw-foot a{color:#c4b5fd;text-decoration:underline;text-underline-offset:3px;padding:10px 2px}.cw-foot a[hidden]{display:none}",
    ".cw-foot a{color:#fff;font-weight:600}",
    ".cw-mini{display:none}",
    // Not wide enough for both: the stage fills the window while loading, then the form takes its place.
    "@media (max-width:1199px){.cw-panel{grid-template-columns:minmax(0,1fr)}.cw-pay{border-left:0}" +
      ".cw-stage{position:absolute;inset:58px 0 0;z-index:2;padding:22px 24px 20px;transition:opacity .35s ease,visibility 0s .35s}" +
      ".cw.ready:not(.paid) .cw-stage{opacity:0;visibility:hidden}.cw-stage .cw-brand{display:none}.cw-wait{display:none}" +
      ".cw-bar{height:58px;padding:0 6px 0 28px}.cw-safe{display:none}.cw-mini{display:flex;align-items:center;gap:12px;min-width:0}" +
      ".cw-mini img{width:34px;height:34px;padding:5px;border-radius:8px;background:linear-gradient(135deg,#2e1065,#0c2747);box-shadow:inset 0 0 0 1px rgba(196,181,253,.4),3px 3px 0 #3730a3;transform:perspective(200px) rotateY(-16deg) rotateX(8deg)}" +
      ".cw-mini b{display:block;font-size:15px;line-height:1.2;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.cw-mini small{font-size:12.5px;color:rgba(226,232,255,.62)}}",
    // Phones: full screen.
    "@media (max-width:880px){.cw-edge{--cut:0px;inset:0;max-width:none;max-height:none}.cw-panel{--cut:0px;inset:0}.cw-bar{padding-left:14px}.cw-foot{padding:0 16px}}",
    "@media (min-width:1200px){.cw-stage{padding:30px 28px}.cw-object{--k:.46}.cw-r1{--d:740px}.cw-r2{--d:800px}}",
    "@media (max-width:880px){.cw-r1{--d:690px}.cw-r2{--d:740px}}",
    "@media (max-width:380px){.cw-object{--k:.42}}",
    ".cw.paid .cw-foot a{visibility:hidden}",
    "@media (max-height:520px){.cw-scene{visibility:hidden}}",
    "@media (max-height:640px){.cw-stage{padding-top:20px;padding-bottom:20px}.cw-object{--k:.34}.cw-glow{top:calc(50% + 86px);width:220px}.cw-steps{margin-top:12px;padding-top:12px;gap:6px}}",
    "@media (prefers-reduced-motion:reduce){.cw *,.cw *::before,.cw *::after,.cw-edge{animation:none!important;transition-duration:.01ms!important}.cw-ring{transform:rotateX(70deg) rotateY(8deg)}.cw-wait::after{display:none}}"
  ].join("\n");

  var LOCK = '<svg width="13" height="15" viewBox="0 0 13 15" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M3.2 6.4V4.2a3.3 3.3 0 0 1 6.6 0v2.2M1 6.4h11V14H1z"/></svg>';
  var CROSS = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m2 2 12 12M14 2 2 14"/></svg>';
  var CHECK = '<svg class="cw-check" viewBox="0 0 54 54" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="m15 28 8 8 16-18"/></svg>';

  function markup(item, t) {
    var logo = location.origin + "/hansora-logo.png";
    var main = escapeHtml(item.credits || item.name);
    var amount = (item.usual ? "<s>" + escapeHtml(item.usual) + "</s> " : "") + main + (item.credits ? " " + t.credits : "");
    var slices = "";
    for (var z = -16; z <= 16; z += 4) slices += '<div class="cw-slice" style="transform:translateZ(' + z + 'px)"></div>';
    return '<div class="cw loading" role="dialog" tabindex="-1" aria-modal="true" aria-label="' + t.label + '">' +
      '<div class="cw-back"></div><div class="cw-edge"><div class="cw-panel">' +
      '<div class="cw-stage"><div class="cw-floor"></div>' +
      '<div class="cw-brand"><img src="' + logo + '" alt="">Hansora <span>' + t.label + '</span></div>' +
      '<div class="cw-scene" aria-hidden="true"><div class="cw-glow"></div><div class="cw-object"><div class="cw-ring cw-r1"></div><div class="cw-ring cw-r2"></div><div class="cw-float"><div class="cw-turn">' + slices +
      '<div class="cw-face" style="transform:translateZ(18px)"><div class="cw-top"><span>' + escapeHtml(item.name && item.credits ? item.name : "Hansora") + '</span><img src="' + logo + '" alt=""></div>' +
      '<div><div class="cw-number' + (main.length > 7 ? " long" : "") + '">' + main + '</div><div class="cw-unit">' + (item.credits ? t.credits : t.monthly) + '</div></div></div>' +
      '<div class="cw-face cw-back-face">' + CHECK + '<b>' + t.paid + '</b></div>' +
      '</div></div></div></div>' +
      (item.usual ? '<div class="cw-gift">' + amount + '</div>' : '') +
      '<div class="cw-price"><b>' + escapeHtml(item.price) + '</b>' + (item.oldPrice ? '<s>' + escapeHtml(item.oldPrice) + '</s>' : '') + '<i>' + (item.monthly ? t.month : t.once) + '</i></div>' +
      '<ol class="cw-steps" aria-live="polite"><li class="done">' + (item.monthly ? t.s1m : t.s1) + '</li><li class="now">' + t.s2 + '</li><li>' + t.s3 + '</li></ol></div>' +
      '<div class="cw-pay"><div class="cw-bar"><div class="cw-safe">' + LOCK + t.secure + '</div>' +
      '<div class="cw-mini"><img src="' + logo + '" alt=""><div><b>' + amount + '</b><small>' + escapeHtml(item.price) + ' · ' + t.label + '</small></div></div>' +
      '<button type="button" class="cw-x" aria-label="' + t.close + '">' + CROSS + '</button></div>' +
      '<div class="cw-frame"><div class="cw-wait" aria-hidden="true"><i class="s"></i><i></i><i class="s"></i><i></i><i class="s w"></i><i></i><i class="w"></i><i class="b"></i></div></div>' +
      '<div class="cw-foot"><span>' + t.slow + '</span><a href="#" hidden>' + t.full + '</a></div></div>' +
      '</div></div></div>';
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
    var steps = shadow.querySelectorAll(".cw-steps li");
    var full = shadow.querySelector(".cw-foot a");
    var object = shadow.querySelector(".cw-object");
    var closeButton = shadow.querySelector(".cw-x");

    // The page behind cannot be scrolled, clicked or reached with the keyboard while the window is open.
    var previousOverflow = doc.documentElement.style.overflow;
    var previousFocus = doc.activeElement;
    var quiet = Array.prototype.filter.call(doc.body.children, function (node) { return !node.inert && !/^(SCRIPT|STYLE|LINK)$/.test(node.tagName); });

    function seconds() { return Math.round((Date.now() - started) / 1000); }
    function where() { return item.pack + ":" + stage + ":" + seconds(); }

    function tilt(event) {
      if (event.pointerType === "touch") return;
      var x = event.clientX / top.innerWidth - 0.5, y = event.clientY / top.innerHeight - 0.5;
      object.style.setProperty("--ry", (x * 46 - 12).toFixed(1) + "deg");
      object.style.setProperty("--rx", (10 - y * 30).toFixed(1) + "deg");
      object.style.setProperty("--sx", (x * 34).toFixed(1) + "%");
      object.style.setProperty("--sy", (y * 24).toFixed(1) + "%");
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
      clearTimeout(slowTimer); clearTimeout(paidTimer);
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
      steps[1].className = steps[2].className = "done";
      steps[2].textContent = t.ready;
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
      steps[1].className = steps[2].className = "done";
      steps[1].textContent = t.paid;
      steps[2].textContent = t.paidText;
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
        steps[1].className = "done";
        steps[1].textContent = t.s2done;
        steps[2].className = "now";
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
    // Seen once in Chrome on a Mac: while typing in the form the window kept the height of a shorter page. Its size is
    // put back and the numbers are saved (window, overlay, page, screen).
    if (typeof top.ResizeObserver === "function") {
      var edge = shadow.querySelector(".cw-edge"), repaired = false;
      watcher = new top.ResizeObserver(function () {
        var tall = Math.max(top.innerHeight, doc.documentElement.clientHeight);
        var wanted = top.innerWidth > 880 ? Math.min(740, tall - 48) : tall;
        if (repaired || session.closed || edge.offsetHeight >= wanted - 40) return;
        repaired = true;
        track("checkout_window_small", item.pack + ":" + [edge.offsetHeight, root.offsetHeight, tall, top.screen.availHeight].join(":"));
        edge.style.bottom = "auto";
        edge.style.height = wanted + "px";
      });
      watcher.observe(edge);
    }
    quiet.forEach(function (node) { node.inert = true; });
    try { if (!(top.history.state && top.history.state.hansoraCheckout)) top.history.pushState({ hansoraCheckout: true }, "", top.location.href); top.addEventListener("popstate", onBack); } catch (_) {}
    void root.offsetWidth;
    root.classList.add("on");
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
