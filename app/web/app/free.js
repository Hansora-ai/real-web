// Free generations page (rewarded ads).
// The numbers come from the server (free-gen-status). "Watch ad" asks the server for a one-time ticket
// (free-gen-offer), plays the ad (free-ads.js), and the server adds the reward after Google's signed callback.
// The page never adds a reward itself; it only shows what the server says.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };

  // Second lock: while the feature is off (and this phone isn't in preview), nobody stays on this page.
  if (!window.HansoraFreeGen || !window.HansoraFreeGen.visible()) { location.replace('/index.html'); return; }

  // Shown until the server answers (and in the browser design preview).
  var offer = { adsPerVideo: 3, imagesPerAd: 2, dailyAds: 4 };
  var state = { adsToday: 0, videoProgress: 0, images: 0, videos: 0 };
  var demo = /[?&]demo=1\b/.test(location.search);
  // Design check only: ?preview=1&demo=1 shows a user who already earned free generations.
  if (demo) state = { adsToday: 4, videoProgress: 0, images: 8, videos: 1 };
  var server = { loaded: false, enabled: false, signedIn: null, canRequestAds: false };
  var busy = false;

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
    var label = left ? 'Come back tomorrow' : busy ? 'Loading ad…' : 'Watch ad';
    if (server.loaded && server.signedIn === false) label = 'Log in to start';
    else if (server.loaded && !server.enabled) label = 'Not available right now';
    document.querySelectorAll('.watch').forEach(function (b) {
      b.disabled = busy || (server.loaded && server.signedIn !== false && (!server.enabled || left)) || (!server.loaded && left);
      b.lastElementChild.textContent = label;
    });
  }

  // ---- Server
  function sb() {
    if (window.__HANSORA_SB__) return window.__HANSORA_SB__;
    if (!window.supabase || !window.supabase.createClient) return null;
    // Same account and session as the rest of the app (see login.js).
    window.__HANSORA_SB__ = window.supabase.createClient('https://qmaealblegvcwodlmeht.supabase.co', SUPABASE_ANON_KEY);
    return window.__HANSORA_SB__;
  }
  var SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFtYWVhbGJsZWd2Y3dvZGxtZWh0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTg2MjkzNzMsImV4cCI6MjA3NDIwNTM3M30.bUV6W0zBtkd_6gtfPGBSpskybUmpLC-1znljoDpYy4c';
  async function session() {
    var client = sb(); if (!client) return null;
    try { return (await client.auth.getSession()).data.session || null; } catch (_) { return null; }
  }
  async function call(path, options) {
    var s = await session();
    if (!s) { var e = new Error('authentication_required'); e.code = 'authentication_required'; throw e; }
    var r = await fetch('/.netlify/functions/' + path, Object.assign({}, options, { headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + s.access_token } }));
    var data = {}; try { data = await r.json(); } catch (_) {}
    if (!r.ok) { var err = new Error(data.error || ('http_' + r.status)); err.code = data.error || ('http_' + r.status); throw err; }
    return data;
  }
  function apply(st) {
    server.enabled = !!st.enabled;
    offer = { adsPerVideo: st.ads_per_video || offer.adsPerVideo, imagesPerAd: st.images_per_ad || offer.imagesPerAd, dailyAds: st.daily_ads != null ? st.daily_ads : offer.dailyAds };
    state = { adsToday: st.ads_today || 0, videoProgress: st.video_progress || 0, images: st.images || 0, videos: st.videos || 0 };
  }
  async function refresh() {
    if (demo) return null;
    try { var st = await call('free-gen-status', { method: 'GET' }); server.signedIn = true; apply(st); server.loaded = true; render(); return st; }
    catch (e) {
      if (e.code === 'authentication_required' || e.code === 'http_401') { server.signedIn = false; server.loaded = true; render(); }
      return null;
    }
  }

  var toastTimer = 0;
  function toast(text) {
    var t = $('toast');
    t.textContent = text;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('on'); }, 2600);
  }

  var REASONS = {
    daily_limit: 'You reached today\u2019s limit. Come back tomorrow.',
    off: 'Free generations are not available right now.',
    too_many_open: 'Please wait a moment and try again.',
    consent_required: 'Ads can\u2019t be shown without your privacy choice.',
    ads_unavailable: 'Free generations work in the Hansora app on Android for now.'
  };
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  async function watchAd(kind) {
    if (busy) return;
    if (demo || !window.HansoraAds) { toast('Preview: ads are not connected here.'); return; }
    if (server.signedIn === false) { location.href = '/app/login.html?' + new URLSearchParams({ returnTo: '/app/free.html' }); return; }
    busy = true; render();
    try {
      if (!window.HansoraAds.available()) throw Object.assign(new Error('ads_unavailable'), { code: 'ads_unavailable' });
      if (!server.canRequestAds) { var c = await window.HansoraAds.prepare(); server.canRequestAds = c.canRequestAds; showPrivacyLink(c.privacyOptions); }
      if (!server.canRequestAds) throw Object.assign(new Error('consent_required'), { code: 'consent_required' });
      var before = state.adsToday;
      var ticket = await call('free-gen-offer', { method: 'POST', body: JSON.stringify({ kind: kind, platform: window.HansoraAds.platform }) });
      var result = await window.HansoraAds.watch(ticket.offer, ticket.user_id);
      if (!result.rewarded) { toast('Watch the whole ad to get your reward.'); return; }
      toast('Thanks for watching! Adding your reward…');
      // Google's callback can take a few seconds: check the server until the reward shows up.
      for (var i = 0; i < 10; i++) {
        await wait(i < 3 ? 1500 : 3000);
        var st = await refresh();
        if (st && st.ads_today > before) {
          toast(kind === 'image' ? 'Done! Your free images are ready.' : (state.videoProgress === 0 && state.videos > 0 ? 'Done! Your free video is ready.' : 'Done! One step closer to your free video.'));
          return;
        }
      }
      toast('Your reward is on its way. It will show up here shortly.');
    } catch (e) {
      console.warn('free ad failed', e && (e.code || e.message));
      toast(REASONS[e && e.code] || REASONS[e && e.message] || 'The ad couldn\u2019t load. Please try again in a moment.');
    } finally {
      busy = false; render();
    }
  }
  document.querySelectorAll('.watch').forEach(function (b) {
    b.addEventListener('click', function () { watchAd(b.dataset.offer); });
  });

  // Google's "Privacy choices" (only when Google says it is required, e.g. in Europe).
  function showPrivacyLink(on) { var a = $('privacyChoices'); if (a) a.hidden = !on; }
  if ($('privacyChoices')) $('privacyChoices').addEventListener('click', function (e) {
    e.preventDefault();
    window.HansoraAds.showPrivacyOptions().catch(function () {});
  });

  $('back').addEventListener('click', function () {
    var go = history.length > 1 ? function () { history.back(); } : function () { location.href = '/index.html'; };
    if (window.HansoraLeave) window.HansoraLeave(go, true); else go();
  });

  render();
  refresh().then(function () {
    // Google's consent check when the page opens (Google: before any ad request).
    if (!demo && server.enabled && server.signedIn && window.HansoraAds && window.HansoraAds.available()) {
      window.HansoraAds.prepare().then(function (c) { server.canRequestAds = c.canRequestAds; showPrivacyLink(c.privacyOptions); }).catch(function () {});
    }
  });
})();
