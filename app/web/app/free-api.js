// Free generations: the signed-in person's calls to the server, shared by free.js and free-create.js.
// Same account and session as the rest of the app (login.js).
(function () {
  'use strict';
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
    if (!r.ok) { var err = new Error(data.error || ('http_' + r.status)); err.code = data.error || ('http_' + r.status); err.status = r.status; err.data = data; throw err; }
    return data;
  }
  window.HansoraFreeApi = { call: call, session: session, client: sb };
})();
