// After a Creem checkout, Creem sends the buyer back with ?creem=success: show a short confirmation.
// The checkout itself opens from the pricing page's Buy buttons (openCreemCheckout in pricing.html).
(function () {
  "use strict";
  var params = new URLSearchParams(location.search);
  if (params.get("creem") !== "success") return;
  try { history.replaceState(null, "", location.pathname); } catch (e) {}
  setTimeout(function () { alert("Payment received. Your credits will appear in your balance in a moment."); }, 300);
})();
