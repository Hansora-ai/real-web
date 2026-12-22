// Video templates: unlock the export before the video is saved. Two ways:
//  - 1 watched ad (Android app, see free.js), server: free-gen-template. One ad = one video.
//  - 20⚡ credits, server: template-unlock (Creem moderation + the credits charge). Bought once, the template stays
//    unlocked for good: later exports skip this box (the server still checks the clips every time).
// Before either, the server checks a small frame of every clip and the text on screen. Nothing is charged or used
// when the check fails. window.HansoraTemplateUnlock.open(info) resolves true when the export may start.
(function () {
  'use strict';
  var api = function () { return window.HansoraFreeApi; };
  var adsOn = function () { return !!(window.HansoraFreeGen && window.HansoraFreeGen.visible() && window.HansoraAds && window.HansoraAds.available()); };
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var MESSAGES = {
    authentication_required: 'Log in to save your video.',
    blocked: 'This video was blocked by our content rules. Nothing was used.',
    check_unavailable: 'The content check is not available right now. Nothing was used, please try again.',
    CONTENT_POLICY_BLOCKED: 'This video was blocked by our content rules. Nothing was charged.',
    MODERATION_UNAVAILABLE: 'Our safety check is not available right now. Nothing was charged, please try again.',
    not_enough_credits: 'Not enough credits. Unlocking a template costs 20⚡.',
    none_left: 'No watched ads left. Watch an ad to get one.',
    daily_limit: 'You reached today\u2019s ad limit. You can still use credits.',
    too_many_open: 'Please wait a moment and try again.',
    consent_required: 'Ads can\u2019t be shown without your privacy choice.',
    no_fill: 'There\u2019s no ad to show right now. We\u2019re filling the app with ads as soon as possible, please check back later or use credits.',
    too_fast: 'Please wait a few seconds and try again.'
  };
  var say = function (e, fallback) { return MESSAGES[e && (e.code || e.message)] || (e && e.data && (e.data.message || e.data.error)) || fallback; };

  var sheet, statusText, adBtn, creditBtn, uses = 0;
  function build() {
    sheet = document.createElement('div');
    sheet.className = 'unlock'; sheet.hidden = true;
    sheet.innerHTML =
      '<div class="unlock-card" role="dialog" aria-modal="true" aria-labelledby="ulTitle">' +
      '<div class="unlock-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/></svg></div>' +
      '<b id="ulTitle">Save your video</b><p>Watch 1 ad for this video, or unlock this template for good. No watermark.</p>' +
      '<button type="button" class="ul-btn ad" id="ulAd"><span class="ul-l"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg><span>Watch 1 ad</span></span><small>Free</small></button>' +
      '<button type="button" class="ul-btn" id="ulCredits"><span class="ul-l"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg><span>Unlock forever</span></span><small>20⚡</small></button>' +
      '<p class="ul-status" id="ulStatus" role="status" aria-live="polite"></p>' +
      '<button type="button" class="ul-cancel" id="ulCancel">Cancel</button></div>';
    document.body.appendChild(sheet);
    statusText = sheet.querySelector('#ulStatus');
    adBtn = sheet.querySelector('#ulAd');
    creditBtn = sheet.querySelector('#ulCredits');
  }

  function setBusy(on, text) {
    adBtn.disabled = creditBtn.disabled = on;
    sheet.querySelector('#ulCancel').disabled = on;
    statusText.textContent = text || '';
  }
  function adLabel() {
    adBtn.querySelector('.ul-l span').textContent = uses > 0 ? 'Use 1 watched ad' : 'Watch 1 ad';
    adBtn.querySelector('small').textContent = uses > 0 ? (uses + (uses === 1 ? ' ad ready' : ' ads ready')) : 'Free';
  }

  // Plays one rewarded ad and waits until the server has added the use (Google's signed callback).
  async function earnUse() {
    if (!window.HansoraAds.available()) throw Object.assign(new Error('ads_unavailable'), { code: 'ads_unavailable' });
    var c = await window.HansoraAds.prepare();
    if (!c.canRequestAds) throw Object.assign(new Error('consent_required'), { code: 'consent_required' });
    var ticket = await api().call('free-gen-offer', { method: 'POST', body: JSON.stringify({ kind: 'use', platform: window.HansoraAds.platform }) });
    var result = await window.HansoraAds.watch(ticket.offer, ticket.user_id);
    if (!result.rewarded) throw Object.assign(new Error('not_rewarded'), { code: 'not_rewarded' });
    setBusy(true, 'Thanks for watching! Adding your ad…');
    for (var i = 0; i < 10; i++) {
      await wait(i < 3 ? 1500 : 3000);
      var st = await api().call('free-gen-status', { method: 'GET' }).catch(function () { return null; });
      if (st && (st.uses || 0) > 0) { uses = st.uses; return; }
    }
    throw Object.assign(new Error('reward_late'), { code: 'reward_late' });
  }

  // A template bought with credits: no box, the server only checks the clips (never charges again).
  async function owned(info, body) {
    try {
      var r = await api().call('template-unlock', { method: 'POST', body: JSON.stringify({ check: true, template: info.template }) });
      if (!r.owned) return null;
    } catch (_) { return null; }
    try { await api().call('template-unlock', { method: 'POST', body: body }); return true; }
    catch (e) { if (info.toast) info.toast(say(e && e.data && e.data.code ? { code: e.data.code } : e, 'Could not check your clips. Please try again.')); return false; }
  }

  async function open(info) {
    if (!sheet) build();
    var pre = await owned(info, JSON.stringify({ run_id: info.runId, template: info.template, name: info.name, texts: info.texts, frames: info.frames }));
    if (pre !== null) return pre;
    uses = 0;
    var body = JSON.stringify({ run_id: info.runId, template: info.template, name: info.name, texts: info.texts, frames: info.frames });
    adBtn.hidden = !adsOn();
    adLabel();
    setBusy(false, '');
    sheet.hidden = false;
    if (adsOn()) api().call('free-gen-status', { method: 'GET' }).then(function (st) { uses = st.uses || 0; adLabel(); }).catch(function () {});

    return new Promise(function (resolve) {
      function close(ok) { sheet.hidden = true; adBtn.onclick = creditBtn.onclick = sheet.querySelector('#ulCancel').onclick = null; resolve(ok); }
      sheet.querySelector('#ulCancel').onclick = function () { close(false); };
      adBtn.onclick = async function () {
        try {
          if (uses < 1) { setBusy(true, 'Loading ad…'); await earnUse(); }
          setBusy(true, 'Checking your clips…');
          await api().call('free-gen-template', { method: 'POST', body: body });
          close(true);
        } catch (e) {
          var msg = e && e.code === 'not_rewarded' ? 'Watch the whole ad to unlock your video.'
            : e && e.code === 'reward_late' ? 'Your ad is on its way. Tap again in a moment.'
            : e && e.code === 'ads_unavailable' ? 'Ads work in the Hansora app on Android.' : say(e, 'The ad couldn\u2019t load. Please try again in a moment.');
          setBusy(false, msg); adLabel();
        }
      };
      creditBtn.onclick = async function () {
        setBusy(true, 'Checking your clips…');
        try {
          await api().call('template-unlock', { method: 'POST', body: body });
          close(true);
        } catch (e) { setBusy(false, say(e && e.data && e.data.code ? { code: e.data.code } : e, 'Could not unlock the video. Nothing was charged, please try again.')); }
      };
    });
  }

  window.HansoraTemplateUnlock = { open: open };
})();
