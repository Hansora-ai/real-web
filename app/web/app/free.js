// Free generations page (rewarded ads).
// Step 1: design only. No ads are loaded and nothing is granted; the "Watch ad" buttons only explain that.
// Later steps: the numbers below come from the server (offers, daily limit, progress), the ad comes from the
// AdMob plugin, and the reward is granted only by the server after Google's server-side verification.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };

  // Second lock: while the feature is off (and this phone isn't in preview), nobody stays on this page.
  if (!window.HansoraFreeGen || !window.HansoraFreeGen.visible()) { location.replace('/index.html'); return; }

  // Placeholder numbers, shown only in the preview. The server will send the real ones.
  var offer = { adsPerVideo: 3, imagesPerAd: 2, dailyAds: 4 };
  var state = { adsToday: 0, videoProgress: 0 };

  function render() {
    document.querySelectorAll('[data-n]').forEach(function (el) {
      var v = offer[el.getAttribute('data-n')];
      if (v != null) el.textContent = String(v);
    });
    $('todayCount').textContent = state.adsToday + ' of ' + offer.dailyAds;
    var meter = $('todayMeter');
    meter.setAttribute('aria-valuemax', String(offer.dailyAds));
    meter.setAttribute('aria-valuenow', String(state.adsToday));
    meter.firstElementChild.style.width = Math.min(100, (state.adsToday / Math.max(1, offer.dailyAds)) * 100) + '%';

    var steps = $('videoSteps');
    steps.innerHTML = '';
    // One circle per ad (a tick once watched), then the video at the end.
    for (var i = 0; i < offer.adsPerVideo; i++) {
      var dot = document.createElement('i');
      if (i < state.videoProgress) { dot.className = 'on'; dot.textContent = '✓'; } else dot.textContent = String(i + 1);
      steps.appendChild(dot);
    }
    var prize = document.createElement('i');
    prize.className = 'prize';
    prize.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="15" height="14" rx="3"/><path d="M17 10l5-3v10l-5-3z"/></svg>';
    steps.appendChild(prize);
    $('videoLabel').textContent = state.videoProgress + ' of ' + offer.adsPerVideo + ' ads watched';

    var left = state.adsToday >= offer.dailyAds;
    document.querySelectorAll('.watch').forEach(function (b) {
      b.disabled = left;
      b.lastElementChild.textContent = left ? 'Come back tomorrow' : 'Watch ad';
    });
  }

  var toastTimer = 0;
  function toast(text) {
    var t = $('toast');
    t.textContent = text;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('on'); }, 2600);
  }

  document.querySelectorAll('.watch').forEach(function (b) {
    b.addEventListener('click', function () { toast('Coming soon. Ads are not connected yet.'); });
  });

  $('back').addEventListener('click', function () {
    var go = history.length > 1 ? function () { history.back(); } : function () { location.href = '/index.html'; };
    if (window.HansoraLeave) window.HansoraLeave(go, true); else go();
  });

  render();
})();
