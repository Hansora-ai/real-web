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
  var state = { adsToday: 0, videoProgress: 0, images: 0, videos: 0 };
  // Design check only: ?preview=1&demo=1 shows a user who already earned free generations.
  if (/[?&]demo=1\b/.test(location.search)) state = { adsToday: 4, videoProgress: 0, images: 8, videos: 1 };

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
    // One numbered circle per ad; a circle fills with colour once that ad is watched.
    for (var i = 0; i < offer.adsPerVideo; i++) {
      var dot = document.createElement('i');
      dot.textContent = String(i + 1);
      if (i < state.videoProgress) dot.className = 'on';
      steps.appendChild(dot);
    }
    $('videoLabel').textContent = state.videoProgress + ' of ' + offer.adsPerVideo + ' ads watched';

    // Earned and not used yet: a Create button above "Watch ad" (which then becomes the second choice).
    var plural = function (n, one, many) { return n + ' ' + (n === 1 ? one : many); };
    $('haveVideo').hidden = state.videos < 1;
    $('haveVideoLeft').textContent = plural(state.videos, 'video', 'videos') + ' ready';
    $('haveVideo').querySelector('b').textContent = state.videos === 1 ? 'Create your free video' : 'Create your free videos';
    $('haveImage').hidden = state.images < 1;
    $('haveImageLeft').textContent = plural(state.images, 'image', 'images') + ' ready';
    document.querySelector('.watch[data-offer=video]').classList.toggle('ghost', state.videos > 0);
    document.querySelector('.watch[data-offer=image]').classList.toggle('ghost', state.images > 0);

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
