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
  var state = { adsToday: 0, uses: 0, images: 0, videos: 0 };
  var demo = /[?&]demo=1\b/.test(location.search);
  // Design check only: ?preview=1&demo=1 shows a user who already watched ads today.
  if (demo) state = { adsToday: 3, uses: 3, images: 0, videos: 0 };
  var server = { loaded: false, enabled: false, videoOn: true, signedIn: null, canRequestAds: false };
  var busy = false;

  function render() {
    document.querySelectorAll('[data-n]').forEach(function (el) {
      var v = offer[el.getAttribute('data-n')];
      if (v != null) el.textContent = String(v);
    });
    $('usesCount').textContent = String(state.uses);
    $('todayCount').textContent = state.adsToday + ' of ' + offer.dailyAds;
    var meter = $('todayMeter');
    meter.setAttribute('aria-valuemax', String(offer.dailyAds));
    meter.setAttribute('aria-valuenow', String(state.adsToday));
    meter.firstElementChild.style.width = Math.min(100, (state.adsToday / Math.max(1, offer.dailyAds)) * 100) + '%';
    $('usesNote').textContent = state.uses > 0
      ? 'Tap what you want to make below. Watched ads stay 24 hours after your last one.'
      : 'Watch an ad to the end, then spend it on what you want below. Watched ads stay 24 hours.';

    // A tile is "Ready" when the uses (or free images/videos already earned) are enough for it.
    var images = state.images + state.uses * offer.imagesPerAd;
    var videos = state.videos + Math.floor(state.uses / Math.max(1, offer.adsPerVideo));
    var tiles = {
      image: images > 0 ? images + (images === 1 ? ' image' : ' images') : '',
      video: !server.videoOn && server.loaded ? 'Soon' : videos > 0 ? 'Ready' : state.uses > 0 ? (offer.adsPerVideo - state.uses) + ' more' : '',
      template: state.uses > 0 ? 'Ready' : '',
      captions: state.uses > 0 ? 'Ready' : '',
      bg: images > 0 ? 'Ready' : ''
    };
    Object.keys(tiles).forEach(function (k) {
      var el = document.querySelector('.perk[data-perk=' + k + ']');
      el.querySelector('[data-state]').textContent = tiles[k];
      el.classList.toggle('ready', /ready|image/i.test(tiles[k]));
    });

    var left = state.adsToday >= offer.dailyAds;
    var label = left ? 'Come back tomorrow' : busy ? 'Loading ad…' : state.uses > 0 ? 'Watch another ad' : 'Watch ad';
    if (server.loaded && server.signedIn === false) label = 'Log in to start';
    else if (server.loaded && !server.enabled) label = 'Not available right now';
    var b = $('watch');
    b.disabled = busy || (server.loaded && server.signedIn !== false && (!server.enabled || left)) || (!server.loaded && left);
    b.classList.toggle('ghost', state.uses > 0);
    b.lastElementChild.textContent = label;
  }

  // ---- Server (sign-in and calls: free-api.js)
  var call = window.HansoraFreeApi.call;
  function apply(st) {
    server.enabled = !!st.enabled;
    // Free videos have their own switch on the server (off until checked with real videos).
    server.videoOn = st.video_enabled === true;
    offer = { adsPerVideo: st.ads_per_video || offer.adsPerVideo, imagesPerAd: st.images_per_ad || offer.imagesPerAd, dailyAds: st.daily_ads != null ? st.daily_ads : offer.dailyAds };
    state = { adsToday: st.ads_today || 0, uses: st.uses || 0, images: st.images || 0, videos: st.videos || 0 };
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
    toastTimer = setTimeout(function () { t.classList.remove('on'); }, Math.max(2600, text.length * 60));
  }

  var REASONS = {
    daily_limit: 'You reached today\u2019s limit. Come back tomorrow.',
    off: 'Free generations are not available right now.',
    too_many_open: 'Please wait a moment and try again.',
    // AdMob error 3 ("no fill"): Google had no ad to give right now.
    no_fill: 'There\u2019s no ad to show right now. We\u2019re filling the app with ads as soon as possible, please check back later.',
    consent_required: 'Ads can\u2019t be shown without your privacy choice.',
    ads_unavailable: 'Free generations work in the Hansora app on Android for now.'
  };
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  async function watchAd() {
    if (busy) return;
    if (demo || !window.HansoraAds) { toast('Preview: ads are not connected here.'); return; }
    if (server.signedIn === false) { location.href = '/app/login.html?' + new URLSearchParams({ returnTo: '/app/free.html' }); return; }
    busy = true; render();
    try {
      if (!window.HansoraAds.available()) throw Object.assign(new Error('ads_unavailable'), { code: 'ads_unavailable' });
      if (!server.canRequestAds) { var c = await window.HansoraAds.prepare(); server.canRequestAds = c.canRequestAds; showPrivacyLink(c.privacyOptions); }
      if (!server.canRequestAds) throw Object.assign(new Error('consent_required'), { code: 'consent_required' });
      var before = state.adsToday;
      var ticket = await call('free-gen-offer', { method: 'POST', body: JSON.stringify({ kind: 'use', platform: window.HansoraAds.platform }) });
      var result = await window.HansoraAds.watch(ticket.offer, ticket.user_id);
      if (!result.rewarded) { toast('Watch the whole ad to get your reward.'); return; }
      toast('Thanks for watching! Adding your reward…');
      // Google's callback can take a few seconds: check the server until the reward shows up.
      for (var i = 0; i < 10; i++) {
        await wait(i < 3 ? 1500 : 3000);
        var st = await refresh();
        if (st && st.ads_today > before) {
          toast('Done! +1 ad. Pick what to make below.');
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
  $('watch').addEventListener('click', function () { watchAd(); });
  // Video while free videos are off: say so instead of opening the page.
  document.querySelector('.perk[data-perk=video]').addEventListener('click', function (e) {
    if (server.loaded && !server.videoOn) { e.preventDefault(); toast('Free videos are coming soon.'); }
  });

  // ---- Your free creations (their own rows only; the database checks who is asking). Tap = full screen + Download.
  async function loadMine() {
    if (demo || !window.HansoraFreeApi) return;
    var s = await window.HansoraFreeApi.session(); var client = window.HansoraFreeApi.client();
    if (!s || !client || !s.user) return;
    var res = await client.from('user_generations').select('kind,prompt,result_url,meta,created_at')
      .eq('user_id', s.user.id).eq('meta->>source', 'free-gen').order('created_at', { ascending: false }).limit(18);
    var list = ((res && res.data) || []).filter(function (r) { return r.result_url || String((r.meta || {}).status || '').toLowerCase() !== 'failed'; });
    if (!list.length) return;
    var grid = $('mineGrid'); grid.innerHTML = '';
    list.forEach(function (row) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'mine-item' + (row.result_url ? '' : ' wait');
      if (!row.result_url) { b.textContent = 'Creating…'; grid.appendChild(b); return; }
      var m = document.createElement(row.kind === 'video' ? 'video' : 'img');
      if (row.kind === 'video') { m.muted = true; m.playsInline = true; m.preload = 'metadata'; m.src = row.result_url + '#t=0.5'; } else { m.loading = 'lazy'; m.alt = row.prompt || 'Free image'; m.src = row.result_url; }
      var tag = document.createElement('span'); tag.textContent = row.kind === 'video' ? 'VIDEO' : 'IMAGE';
      b.append(m, tag);
      b.addEventListener('click', function () { location.href = previewLink(row); });
      grid.appendChild(b);
    });
    $('mine').hidden = false;
  }
  // The same full-screen preview as the Create page (Create video, Recreate, Download, Report).
  function previewLink(row) {
    return '/search-models.html?' + new URLSearchParams({ open: row.result_url, kind: row.kind === 'video' ? 'video' : 'image', prompt: row.prompt || '', at: row.created_at || '' }).toString();
  }
  function openViewer(row) {
    var box = $('viewerMedia'); box.innerHTML = '';
    var m = document.createElement(row.kind === 'video' ? 'video' : 'img');
    if (row.kind === 'video') { m.controls = true; m.playsInline = true; m.autoplay = true; m.loop = true; } else m.alt = row.prompt || 'Free image';
    m.src = row.result_url; box.appendChild(m);
    var dl = $('viewerDl'); dl.href = row.result_url; dl.setAttribute('download', 'hansora-free-' + row.kind + (row.kind === 'video' ? '.mp4' : '.webp'));
    $('viewer').hidden = false;
  }
  $('viewerX').addEventListener('click', function () { var v = $('viewerMedia').querySelector('video'); if (v) v.pause(); $('viewer').hidden = true; });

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
    loadMine().catch(function () {});
    // Google's consent check when the page opens (Google: before any ad request).
    if (!demo && server.enabled && server.signedIn && window.HansoraAds && window.HansoraAds.available()) {
      window.HansoraAds.prepare().then(function (c) { server.canRequestAds = c.canRequestAds; showPrivacyLink(c.privacyOptions); }).catch(function () {});
    }
  });
})();
