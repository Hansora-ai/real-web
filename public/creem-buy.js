// Creem first for the credit-pack Buy buttons outside the pricing page (home page, course pages).
// window.hansoraCreemCheckout({ credits, returnUrl }) resolves to a Creem checkout URL, or "" when Creem cannot sell
// this pack right now (paused, not signed in, an error or no answer in 15 seconds): the page then opens Dodo as before.
(function () {
  "use strict";
  function token(given) {
    if (given) return Promise.resolve(given);
    try {
      var header = window.HansoraHeader;
      if (header && typeof header.getAccessToken === "function") return Promise.resolve(header.getAccessToken()).catch(function () { return ""; });
    } catch (_) {}
    return Promise.resolve("");
  }
  window.hansoraCreemCheckout = function (options) {
    options = options || {};
    var credits = Number(options.credits);
    if (!Number.isFinite(credits) || credits <= 0) return Promise.resolve("");
    return token(options.accessToken).then(function (accessToken) {
      if (!accessToken) return "";
      var controller = typeof AbortController === "function" ? new AbortController() : null;
      var timer = controller ? setTimeout(function () { controller.abort(); }, 15000) : null;
      return fetch("/.netlify/functions/creem-checkout", {
        method: "POST",
        headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
        body: JSON.stringify({ credits: credits, return_url: options.returnUrl || location.pathname }),
        signal: controller ? controller.signal : undefined
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          return res.ok && data && typeof data.url === "string" && data.url.indexOf("https://") === 0 ? data.url : "";
        });
      }).catch(function () { return ""; }).then(function (url) {
        if (timer) clearTimeout(timer);
        return url;
      });
    }).catch(function () { return ""; });
  };
})();
