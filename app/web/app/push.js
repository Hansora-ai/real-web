// Phone notifications (Android): "your video is ready", "a customer needs you", news. Loaded by app-shim.js.
//  - Off while the build has no Firebase file (PushSetupPlugin).
//  - Android's own permission question is shown once, when it makes sense: after the person starts a creation, or when a
//    signed-in business owner opens the Automation inbox. Never at first start.
//  - Each kind has its own channel, so people can switch off only "News and offers" in the phone's settings.
(function () {
  'use strict';
  var Cap = window.Capacitor;
  if (!(Cap && Cap.isNativePlatform && Cap.isNativePlatform() && Cap.getPlatform() === 'android')) return;
  var Push = Cap.Plugins && Cap.Plugins.PushNotifications, Setup = Cap.Plugins && Cap.Plugins.HansoraPushSetup;
  if (!Push || !Setup) return;
  var ASKED = 'hansora.push.asked', SAVED = 'hansora.push.saved', API = '/.netlify/functions/app-push-device';
  var get = function (k) { try { return localStorage.getItem(k) || ''; } catch (_) { return ''; } };
  var set = function (k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (_) {} };

  function session() {
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i);
        if (!/^sb-.*-auth-token$/.test(key)) continue;
        var v = JSON.parse(localStorage.getItem(key) || 'null'); v = (v && v.currentSession) || v;
        if (v && v.access_token && v.user && v.user.id) return { token: v.access_token, user: v.user.id };
      }
    } catch (_) {}
    return null;
  }
  // Only the app's own pages can be opened from a notification.
  function pageFrom(url) { return /^\/[a-z0-9][a-z0-9/_-]*\.html(\?[^#\s]*)?$/i.test(String(url || '')) ? String(url) : ''; }
  function post(body, bearer) {
    var headers = { 'Content-Type': 'application/json' }; if (bearer) headers.Authorization = 'Bearer ' + bearer;
    return window.fetch(API, { method: 'POST', headers: headers, body: JSON.stringify(body) });
  }
  // SAVED = "user|address". Sent again when the person or the address changes, and once a day.
  function save(address) {
    var s = session(); if (!s) return;
    var mark = [s.user, address, new Date().toISOString().slice(0, 10)].join('|');
    if (get(SAVED) === mark) return;
    post({ token: address, platform: 'android' }, s.token).then(function (r) { if (r.ok) set(SAVED, mark); }).catch(function () {});
  }
  function forgetAfterSignOut() {
    var saved = get(SAVED).split('|'); if (!saved[1] || session()) return;
    post({ token: saved[1], remove: true }).then(function (r) { if (r.ok) set(SAVED, ''); }).catch(function () {});
  }

  var ready = Setup.ready().then(function (r) { return !!(r && r.ready); }, function () { return false; });
  function register() {
    return Promise.all([
      Push.createChannel({ id: 'results', name: 'Your creations', description: 'When an image or video is ready', importance: 4 }),
      Push.createChannel({ id: 'chats', name: 'Customers', description: 'When a customer needs you, new orders and bookings', importance: 5 }),
      Push.createChannel({ id: 'news', name: 'News and offers', description: 'New models and discounts', importance: 3 })
    ]).then(function () { return Push.register(); });
  }
  function ask() {
    return ready.then(async function (on) {
      if (!on || !session() || get(ASKED)) return;
      var p = await Push.checkPermissions();
      if (p.receive === 'granted') return;
      set(ASKED, '1');
      p = await Push.requestPermissions();
      if (p.receive === 'granted') await register();
    }).catch(function (e) { console.warn('Notifications off', e && e.message); });
  }

  ready.then(async function (on) {
    if (!on) return;
    Push.addListener('registration', function (t) { if (t && t.value) save(t.value); });
    Push.addListener('registrationError', function (e) { console.warn('Notifications off', e && e.error); });
    Push.addListener('pushNotificationActionPerformed', function (a) {
      var page = pageFrom(a && a.notification && a.notification.data && a.notification.data.url);
      if (page) location.href = page;
    });
    forgetAfterSignOut();
    if (session() && (await Push.checkPermissions()).receive === 'granted') await register();
    else if (/automation-inbox/.test(location.pathname)) setTimeout(ask, 1200);
  }).catch(function (e) { console.warn('Notifications off', e && e.message); });

  // A creation was accepted by the server: a good moment to offer "tell me when it is ready".
  var STARTS = /\/\.netlify\/functions\/(run-|app-(lipsync|kid-cartoon)|free-gen-create|motion-studio-start|kie-create)/;
  var before = window.fetch;
  window.fetch = function (input, init) {
    var result = before.apply(this, arguments);
    var url = typeof input === 'string' ? input : (input && (input.url || input.href)) || '';
    if (STARTS.test(url) && String((init && init.method) || (input && input.method) || '').toUpperCase() === 'POST') {
      result.then(function (r) { if (r.ok) setTimeout(ask, 1500); }, function () {});
    }
    return result;
  };
  window.HansoraPush = { ask: ask, pageFrom: pageFrom };
})();
