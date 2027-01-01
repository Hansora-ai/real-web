// The one way the site's Buy buttons open a checkout for credits: Creem only. Dodo is switched off (its payments are
// refused by the database since 30 Dec 2026), so no Buy button may ever send a buyer to a Dodo page again.
//
// window.hansoraCreemCheckoutResult({ credits | planId, starter, accessToken, returnUrl })
//   resolves to { url } or { error, status }. error is the server's code ("offer_unavailable", "already_subscribed",
//   "creem_checkout_unavailable", ...), "not_signed_in" when there is no login, or "network" / "timeout" when our
//   server did not answer. A network error, a timeout or a 5xx answer is tried again twice before giving up.
// window.hansoraCreemCheckout(options) resolves to the checkout URL, or "" when it could not be opened (older callers).
// window.hansoraCheckoutFailed(reason, what) records the failure (click_events, element_label "checkout_failed") so
//   the reports can show it, and tells the buyer in their language that nothing was charged and to try again.
(function () {
  "use strict";
  if (window.hansoraCreemCheckoutResult) return;
  var RETRY_DELAYS = [1000, 2500];
  var TIMEOUT_MS = 12000;

  function sessionToken() {
    try {
      var sb = window.__HANSORA_SB__;
      if (!sb || !sb.auth || typeof sb.auth.getSession !== "function") return Promise.resolve("");
      return sb.auth.getSession().then(function (res) {
        return (res && res.data && res.data.session && res.data.session.access_token) || "";
      }).catch(function () { return ""; });
    } catch (_) { return Promise.resolve(""); }
  }
  function token(given) {
    if (given) return Promise.resolve(given);
    var fromHeader = Promise.resolve("");
    try {
      var header = window.HansoraHeader;
      if (header && typeof header.getAccessToken === "function") fromHeader = Promise.resolve(header.getAccessToken()).catch(function () { return ""; });
    } catch (_) {}
    return fromHeader.then(function (t) { return t || sessionToken(); });
  }
  // Opens the connection to Creem's checkout page while our server prepares the checkout, so the page starts loading
  // sooner. It only connects: no request is sent to Creem. (No crossorigin: that connection is not used for pages.)
  function warmCreem() {
    try {
      var link = document.createElement("link");
      link.rel = "preconnect";
      link.href = "https://www.creem.io";
      document.head.appendChild(link);
      setTimeout(function () { link.remove(); }, 15000);
    } catch (_) {}
  }
  function wait(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

  function attempt(accessToken, body) {
    var controller = typeof AbortController === "function" ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, TIMEOUT_MS) : null;
    return fetch("/.netlify/functions/creem-checkout", {
      method: "POST",
      headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller ? controller.signal : undefined
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (res.ok && data && typeof data.url === "string" && data.url.indexOf("https://") === 0) return { url: data.url };
        var code = data && typeof data.error === "string" && /^[a-z_]{1,40}$/.test(data.error) ? data.error : "http_" + res.status;
        if (res.status === 401) code = "not_signed_in";
        return { error: code, status: res.status };
      });
    }).catch(function (error) {
      return { error: error && error.name === "AbortError" ? "timeout" : "network", status: 0 };
    }).then(function (result) {
      if (timer) clearTimeout(timer);
      return result;
    });
  }

  window.hansoraCreemCheckoutResult = function (options) {
    options = options || {};
    var body = { return_url: options.returnUrl || location.pathname };
    if (options.planId) body.plan_id = String(options.planId);
    else {
      var credits = Number(options.credits);
      if (!Number.isFinite(credits) || credits <= 0) return Promise.resolve({ error: "bad_pack", status: 0 });
      body.credits = credits;
      if (options.starter === true) body.starter = true;
    }
    return token(options.accessToken).then(function (accessToken) {
      if (!accessToken) return { error: "not_signed_in", status: 401 };
      warmCreem();
      var tries = 0;
      function run() {
        return attempt(accessToken, body).then(function (result) {
          var retry = result.error && (result.status === 0 || result.status >= 500) && tries < RETRY_DELAYS.length;
          if (!retry) return result;
          return wait(RETRY_DELAYS[tries++]).then(run);
        });
      }
      return run();
    }).catch(function () { return { error: "network", status: 0 }; });
  };

  window.hansoraCreemCheckout = function (options) {
    return window.hansoraCreemCheckoutResult(options).then(function (result) { return result.url || ""; });
  };

  var MESSAGES = {
    en: "We couldn't open the payment page. Nothing was charged. Please try again in a moment. If it keeps happening, write to us at contact@hansora.org or t.me/Hansora_support.",
    hy: "Չհաջողվեց բացել վճարման էջը։ Գումար չի գանձվել։ Խնդրում ենք փորձել մի փոքր ուշ։ Եթե խնդիրը կրկնվի, գրեք մեզ contact@hansora.org կամ t.me/Hansora_support։",
    ru: "Не удалось открыть страницу оплаты. Деньги не списаны. Пожалуйста, попробуйте ещё раз чуть позже. Если ошибка повторится, напишите нам: contact@hansora.org или t.me/Hansora_support."
  };
  function language() {
    var lang = String(document.documentElement.lang || "").toLowerCase();
    if (lang.indexOf("hy") === 0 || /_arm/.test(location.pathname)) return "hy";
    if (lang.indexOf("ru") === 0 || /_ru/.test(location.pathname)) return "ru";
    return "en";
  }
  window.hansoraCheckoutFailed = function (reason, what) {
    var code = String(reason || "unknown").slice(0, 60);
    try {
      var api = window.HansoraHeader;
      if (api && typeof api.recordEvent === "function") {
        var recorded = api.recordEvent("checkout_failed", { elementType: "checkout", elementId: (code + ":" + String(what || "")).slice(0, 180), label: code, destination: location.pathname });
        if (recorded && typeof recorded.catch === "function") recorded.catch(function () {});
      }
    } catch (_) {}
    try { console.warn("checkout_failed", code, what || ""); } catch (_) {}
    setTimeout(function () { alert(MESSAGES[language()]); }, 0);
  };
})();
