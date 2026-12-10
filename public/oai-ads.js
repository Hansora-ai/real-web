/* OpenAI Ads (ads in ChatGPT): browser conversion events.
   The pixel snippet itself is inline near the top of each page's <head> (it captures the ad click id "oppref").
   This file adds:
   - checkout_started   when any Buy button is clicked (credit packs, subscriptions, the welcome-offer starter pack)
   - registration_completed   once, when a brand-new account signs in for the first time (from header.js)
   - hashed user id + email on the pixel after sign-in, for better matching
   Purchases are NOT sent from here: the payment webhooks send them with the confirmed amount
   (lib/ads/openai-conversions.mjs). */
(function () {
  "use strict";
  var w = window, d = document;
  if (typeof w.oaiq !== "function") return;
  var PIXEL_ID = "P9V87pxHU7Xw62iU3qQJCX";
  var NEW_ACCOUNT_MS = 30 * 60 * 1000;

  function measure(event, data, options) {
    try { w.oaiq("measure", event, data, options); } catch (_) {}
  }

  function sha256(value) {
    if (!w.crypto || !w.crypto.subtle || !w.TextEncoder) return Promise.resolve("");
    return w.crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
    }).catch(function () { return ""; });
  }

  d.addEventListener("click", function (event) {
    var el = event.target && event.target.closest ? event.target.closest(".buy-credits, .buy-subscription, [data-cgo-buy], .cgo-lost-continue") : null;
    if (!el) return;
    var credits = el.getAttribute("data-credits") || el.getAttribute("data-monthly-credits") || "";
    var plan = el.getAttribute("data-plan-id") || "";
    var starter = el.hasAttribute("data-cgo-buy") || el.classList.contains("cgo-lost-continue");
    var id = starter ? "welcome_starter" : (plan || (credits ? "credits_" + credits : "credits"));
    measure("checkout_started", {
      type: "contents",
      contents: [{ id: id, name: plan ? plan : (credits ? credits + " credits" : "Hansora credits"), content_type: "product", quantity: 1 }]
    });
  }, true);

  var seen = {};
  function onUser(user) {
    if (!user || !user.id || seen[user.id]) return;
    seen[user.id] = true;
    var email = user.email ? String(user.email).trim().toLowerCase() : "";
    Promise.all([sha256(String(user.id).trim()), email ? sha256(email) : Promise.resolve("")]).then(function (h) {
      var u = {};
      if (h[0]) u.external_id_sha256 = h[0];
      if (h[1]) u.email_sha256 = h[1];
      if (u.external_id_sha256 || u.email_sha256) {
        try { w.oaiq("init", { pixelId: PIXEL_ID, user: u }); } catch (_) {}
      }
      var created = Date.parse(user.created_at || "");
      if (!created || Date.now() - created > NEW_ACCOUNT_MS) return;
      var key = "hansora:oai-registered:" + user.id;
      try { if (localStorage.getItem(key)) return; localStorage.setItem(key, "1"); } catch (_) {}
      // event_id makes the sign-up count once even if it fires on two pages or in two tabs.
      measure("registration_completed", { type: "customer_action" }, { event_id: "reg_" + user.id });
    });
  }

  w.hansoraOaiUser = onUser;
  if (w.__hansoraOaiPendingUser) onUser(w.__hansoraOaiPendingUser);
})();
