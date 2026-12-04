// Creem checkout for credit packs. Hidden while Creem reviews the store: it only runs when the pricing page is opened
// with ?creem=1, and the server only opens a checkout for test accounts (CREEM_CREDITS=test) until Creem is switched
// on for everyone. Every other visit keeps the normal Dodo / YooMoney buttons.
(function () {
  "use strict";
  var params = new URLSearchParams(location.search);
  if (params.get("creem") === "success") {
    try { history.replaceState(null, "", location.pathname); } catch (e) {}
    setTimeout(function () { alert("Payment received. Your credits will appear in your balance in a moment."); }, 300);
  }
  if (params.get("creem") !== "1") return;

  async function token() {
    var sb = window.__HANSORA_SB__; // created by header.js
    if (!sb || !sb.auth) return "";
    var res = await sb.auth.getSession();
    return (res && res.data && res.data.session && res.data.session.access_token) || "";
  }

  document.addEventListener("click", async function (event) {
    var button = event.target && event.target.closest ? event.target.closest(".buy-credits[data-credits]") : null;
    if (!button) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    var t = await token();
    if (!t) { alert("Please sign in first."); return; }
    try {
      var res = await fetch("/.netlify/functions/creem-checkout", {
        method: "POST",
        headers: { Authorization: "Bearer " + t, "Content-Type": "application/json" },
        body: JSON.stringify({ credits: Number(button.getAttribute("data-credits")), return_url: location.pathname }),
      });
      var data = await res.json().catch(function () { return {}; });
      if (res.ok && data.url) { location.href = data.url; return; }
      alert(data.error === "creem_checkout_unavailable" ? "This payment method is not available yet." : (data.error || "Could not open the checkout."));
    } catch (e) {
      alert("Could not open the checkout. Please try again.");
    }
  }, true);
})();
