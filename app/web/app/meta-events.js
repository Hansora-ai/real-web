// Meta install ads (Android only): tells Meta that the app was installed and that something was bought, so the ads can
// be measured. Loaded by app-shim.js on every page; the native part is MetaEventsPlugin.java.
//  - It starts only where Google's consent check says no ad consent or privacy choice is required. In Europe, the UK,
//    Switzerland and US states with an opt-out it stays off and nothing is sent.
//  - Only the event, the product and the price are sent. Never the name, email, prompts, photos or account ID.
(function () {
  'use strict';
  var Cap = window.Capacitor;
  var android = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform() && Cap.getPlatform() === 'android');
  var Meta = android && Cap.Plugins ? Cap.Plugins.HansoraMetaEvents : null;
  var AdMob = android && Cap.Plugins ? Cap.Plugins.AdMob : null;

  function allowed(info) {
    return !!info && info.status === 'NOT_REQUIRED' && info.privacyOptionsRequirementStatus !== 'REQUIRED';
  }
  async function start() {
    if (!Meta || !AdMob) return false;
    try {
      // Checked once per app start, not on every page.
      if (sessionStorage.getItem('hansora.metaEvents') === 'checked') return true;
      var info = await AdMob.requestConsentInfo();
      sessionStorage.setItem('hansora.metaEvents', 'checked');
      if (!allowed(info)) return false;
      return !!(await Meta.enable()).enabled;
    } catch (error) { console.warn('Meta events off', error && error.message); return false; }
  }
  // Called after Google Play confirmed a purchase. It must never break or delay the purchase itself.
  function purchase(product) {
    if (!Meta || !product || !(Number(product.price) > 0) || !product.currencyCode) return Promise.resolve(false);
    return Meta.purchase({ amount: Number(product.price), currency: product.currencyCode, product: String(product.identifier || '') })
      .then(function (r) { return !!(r && r.logged); }, function () { return false; });
  }
  window.HansoraMetaEvents = { start: start, purchase: purchase, allowed: allowed };
  start();
})();
