// Rewarded ads for Free generations (Google AdMob through @capacitor-community/admob v8). Android only for now.
//
// Rules this follows (Google AdMob docs and policies):
//  - Ads are opt-in: an ad only starts when the person taps "Watch ad".
//  - Consent (EEA, UK, Switzerland): Google's consent form (UMP) is asked before any ad is requested, and ads are
//    requested only when it says canRequestAds. "Privacy choices" is offered when Google says it is required.
//  - The app never grants a reward. It asks the server for a one-time ticket, gives it to AdMob as server-side
//    verification data, and the server adds the reward only after Google's signed callback (free-gen-ssv).
//  - Ad content is capped at Parental Guidance (no mature ads); more categories are blocked in the AdMob account.
//  - While TEST is true only Google's official test ads are used (safe; they never pay or count as real traffic).
(function () {
  'use strict';
  var Cap = window.Capacitor;
  var native = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  var platform = native ? Cap.getPlatform() : 'web';
  var AdMob = native && Cap.Plugins ? Cap.Plugins.AdMob : null;

  // Google's official TEST rewarded ad units (https://developers.google.com/admob/android/test-ads).
  // Replace with Hansora's own rewarded ad units and set TEST to false only when going live.
  var TEST = true;
  var AD_UNITS = {
    android: 'ca-app-pub-3940256099942544/5224354917',
    ios: 'ca-app-pub-3940256099942544/1712485313'
  };

  var consent = null, started = null;

  function available() { return !!AdMob && platform === 'android'; }

  // Google's consent check (every time the page opens, as Google recommends), then the form when it is required.
  async function prepare() {
    if (!available()) return { canRequestAds: false, privacyOptions: false };
    try {
      consent = await AdMob.requestConsentInfo();
      if (consent.isConsentFormAvailable && consent.status === 'REQUIRED') consent = await AdMob.showConsentForm();
    } catch (error) {
      console.warn('AdMob consent failed', error && error.message);
      consent = consent || { canRequestAds: false };
    }
    var can = !!(consent && consent.canRequestAds);
    if (can && !started) {
      started = AdMob.initialize({ maxAdContentRating: 'ParentalGuidance', initializeForTesting: TEST }).catch(function (error) { started = null; throw error; });
    }
    if (can) await started;
    return { canRequestAds: can, privacyOptions: !!(consent && consent.privacyOptionsRequirementStatus === 'REQUIRED') };
  }

  function showPrivacyOptions() { return available() ? AdMob.showPrivacyOptionsForm() : Promise.resolve(); }

  // Plays one ad. Resolves { rewarded: true } when Google says it was watched to the end, { rewarded: false } when it
  // was closed early. The free generation itself is added by the server when Google's callback arrives.
  async function watch(offer, userId) {
    if (!available()) throw new Error('ads_unavailable');
    if (!consent || !consent.canRequestAds) throw new Error('consent_required');
    await started;
    await AdMob.prepareRewardVideoAd({ adId: AD_UNITS[platform], isTesting: TEST, ssv: { userId: userId, customData: offer } });
    return new Promise(function (resolve, reject) {
      var rewarded = false, handles = [], done = false;
      function finish(fn, value) {
        if (done) return; done = true;
        handles.forEach(function (h) { Promise.resolve(h).then(function (x) { x && x.remove && x.remove(); }); });
        fn(value);
      }
      handles.push(AdMob.addListener('onRewardedVideoAdReward', function () { rewarded = true; }));
      handles.push(AdMob.addListener('onRewardedVideoAdDismissed', function () { finish(resolve, { rewarded: rewarded }); }));
      handles.push(AdMob.addListener('onRewardedVideoAdFailedToShow', function (e) { finish(reject, new Error((e && e.message) || 'ad_failed_to_show')); }));
      // Resolves only when the reward is earned; closing early is handled by the "dismissed" listener above.
      AdMob.showRewardVideoAd().then(function () { rewarded = true; }, function (e) { finish(reject, e instanceof Error ? e : new Error('ad_failed_to_show')); });
    });
  }

  window.HansoraAds = { available: available, prepare: prepare, watch: watch, showPrivacyOptions: showPrivacyOptions, platform: platform, test: TEST };
})();
