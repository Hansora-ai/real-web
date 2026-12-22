// Rewarded ads for Free generations (Google AdMob through @capacitor-community/admob v8). Android only for now.
//
// Rules this follows (Google AdMob docs and policies):
//  - Ads are opt-in: an ad only starts when the person taps "Watch ad".
//  - Consent (EEA, UK, Switzerland): Google's consent form (UMP) is asked before any ad is requested, and ads are
//    requested only when it says canRequestAds. "Privacy choices" is offered when Google says it is required.
//  - The app never grants a reward. It asks the server for a one-time ticket, gives it to AdMob as server-side
//    verification data, and the server adds the reward only after Google's signed callback (free-gen-ssv).
//  - Ad content is capped at PG (most audiences, no adult topics like gambling, alcohol or dating); more categories are blocked in AdMob.
//  - Hansora's own rewarded ad unit is used, so Google's signed callback reaches hansora.co. Phones of the team
//    must be added in AdMob (Settings > Test devices) so they get "Test Ad" ads; never tap a real ad on them.
//    TEST = true switches back to Google's sample unit, which never sends the callback (no reward is added).
(function () {
  'use strict';
  var Cap = window.Capacitor;
  var native = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  var platform = native ? Cap.getPlatform() : 'web';
  var AdMob = native && Cap.Plugins ? Cap.Plugins.AdMob : null;

  // Hansora's own rewarded ad unit "Free generations" (AdMob). iPhone has no ad unit yet (ads are Android only).
  var TEST = false;
  var AD_UNITS = {
    android: 'ca-app-pub-1384495018475694/1212271513',
    ios: ''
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
    try {
      await AdMob.prepareRewardVideoAd({ adId: AD_UNITS[platform], isTesting: TEST, ssv: { userId: userId, customData: offer } });
    } catch (error) {
      // Google's load error 3 = "no fill": the request was fine but Google had no ad to give right now.
      var code = String((error && error.code) || '');
      throw Object.assign(new Error(code === '3' ? 'no_fill' : 'ad_failed_to_load'), { code: code === '3' ? 'no_fill' : 'ad_failed_to_load', adCode: code });
    }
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
