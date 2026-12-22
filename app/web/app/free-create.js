// Create with free generations (Hansora's recommended image and video models).
// The balance comes from the server (free-gen-status). Generate uploads the photos (sign-upload), then the server
// checks the request (content rules), takes one free item and starts it (free-gen-create); this page follows it
// (free-gen-check). Like the general create page, the person's recent free results are shown as cards (Generating,
// Ready with Get, Failed), unfinished ones are followed again after a reload, and a new one can start while another
// runs. Get is a download link: the app saves the file and adds its Report button next to it.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };

  // Same lock as the Free generations page: while the feature is off, nobody stays here.
  if (!window.HansoraFreeGen || !window.HansoraFreeGen.visible()) { location.replace('/index.html'); return; }

  var type = /[?&]type=video\b/.test(location.search) ? 'video' : 'image';
  var demo = /[?&]demo=1\b/.test(location.search);
  var left = demo ? (type === 'video' ? 1 : 8) : 0; // the server sends the real number
  var server = { loaded: false, signedIn: null, on: false };
  var busy = false;
  // Remove background (Free page tile): one photo, a fixed instruction, the same free image model.
  var bg = type === 'image' && /[?&]tool=bg\b/.test(location.search);
  var BG_PROMPT = 'Remove the background completely. Keep the main subject exactly as it is, same pose, colors and details, and place it on a clean pure white background with soft natural edges.';
  var maxPhotos = bg ? 1 : type === 'video' ? 1 : 4;
  var ratio = type === 'video' ? '9:16' : '1:1';
  var photos = []; // { url (preview on this phone), file }

  var word = function (n) { return type === 'video' ? (n === 1 ? 'video' : 'videos') : (n === 1 ? 'image' : 'images'); };
  document.title = (type === 'video' ? 'Free video' : 'Free image') + ' · Hansora';
  // Free images/videos already made ready, plus what the ad uses can still become (1 use = N images, N uses = 1 video).
  var countLeft = function (st) {
    var uses = st.uses || 0;
    return type === 'video' ? (st.videos || 0) + Math.floor(uses / Math.max(1, st.ads_per_video || 3)) : (st.images || 0) + uses * Math.max(1, st.images_per_ad || 2);
  };
  $('barTitle').textContent = type === 'video' ? 'Free video' : 'Free images';
  $('title').textContent = type === 'video' ? 'Free video' : 'Free image';
  $('prompt').placeholder = type === 'video' ? 'Describe your video: who, what happens, the camera…' : 'Describe your image…';
  $('photosLabel').textContent = type === 'video' ? 'Start from a photo' : 'Photos to use or edit';
  $('photosHint').textContent = 'Optional · up to ' + maxPhotos;
  $('goSub').textContent = 'Uses 1 free ' + word(1);
  $('recentTitle').textContent = 'Your free ' + word(2);
  if (bg) {
    document.title = 'Remove background · Hansora';
    $('barTitle').textContent = 'Remove background';
    $('title').textContent = 'Remove background';
    $('prompt').value = BG_PROMPT;
    $('form').style.display = 'none';
    ratio = 'same'; // not a known shape: the server sends none, so the photo keeps its own shape
    $('ratios').style.display = 'none';
    if ($('ratios').previousElementSibling && $('ratios').previousElementSibling.classList.contains('label')) $('ratios').previousElementSibling.style.display = 'none';
    $('photosLabel').textContent = 'Your photo';
    $('photosHint').textContent = 'Add 1 photo';
  }

  function render() {
    $('left').textContent = left + ' free ' + word(left) + ' left';
    $('add').hidden = photos.length >= maxPhotos;
    var off = server.loaded && server.signedIn !== false && !server.on;
    var needLogin = server.loaded && server.signedIn === false;
    $('go').disabled = busy || (!needLogin && (off || !$('prompt').value.trim() || left < 1 || (bg && !photos.length)));
    $('goText').textContent = busy ? 'Creating…' : needLogin ? 'Log in to start' : off ? 'Not available right now' : left < 1 ? 'No free ' + word(2) + ' left' : bg && !photos.length ? 'Add a photo first' : bg ? 'Remove background' : 'Generate';
    document.querySelectorAll('#ratios button').forEach(function (b) {
      var on = b.dataset.r === ratio;
      b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on));
    });
  }

  document.querySelectorAll('#ratios button').forEach(function (b) {
    b.addEventListener('click', function () { ratio = b.dataset.r; render(); });
  });
  $('prompt').addEventListener('input', render);

  // Photos: previewed on this phone; uploaded only when Generate is tapped.
  $('file').addEventListener('change', function () {
    var f = this.files && this.files[0];
    this.value = '';
    if (!f || !/^image\//.test(f.type) || photos.length >= maxPhotos) return;
    var url = URL.createObjectURL(f);
    var photo = { url: url, file: f };
    photos.push(photo);
    var tile = document.createElement('div');
    tile.className = 'photo';
    tile.innerHTML = '<img alt=""><button type="button" aria-label="Remove photo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
    tile.firstChild.src = url;
    tile.lastChild.addEventListener('click', function () {
      if (busy) return;
      photos.splice(photos.indexOf(photo), 1); URL.revokeObjectURL(url); tile.remove(); render();
    });
    $('photos').insertBefore(tile, $('add'));
    render();
  });

  var toastTimer = 0;
  function toast(text) {
    var t = $('toast'); t.textContent = text; t.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('on'); }, 2600);
  }
  var api = window.HansoraFreeApi;
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var MESSAGES = {
    none_left: 'No free ' + word(2) + ' left. Watch an ad to get more.',
    off: 'Free generations are not available right now.',
    video_off: 'Free videos are coming soon.',
    invalid_photo: 'That photo could not be used. Please choose another one.',
    upload_failed: 'A photo could not be uploaded. Nothing was used, please try again.',
    authentication_required: 'Please log in again.'
  };

  function apply(st) {
    server.on = st.enabled === true && st.generation_enabled === true && (type === 'image' || st.video_enabled === true);
    left = countLeft(st);
  }
  async function refresh() {
    if (demo || !api) return;
    try { apply(await api.call('free-gen-status', { method: 'GET' })); server.signedIn = true; }
    catch (e) { if (e.code === 'authentication_required' || e.status === 401) server.signedIn = false; }
    server.loaded = true; render();
  }

  // Each photo goes to our own storage first (the server only accepts photos from there).
  // The content check (OpenAI) reads only JPG, PNG, WebP and GIF: other photos (AVIF, HEIC…) become a JPG first.
  async function asJpeg(file) {
    if (/^image\/(jpeg|png|webp|gif)$/.test(file.type || '')) return file;
    var bmp = await createImageBitmap(file);
    var scale = Math.min(1, 2048 / Math.max(bmp.width, bmp.height));
    var c = document.createElement('canvas'); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); if (bmp.close) bmp.close();
    var blob = await new Promise(function (r) { c.toBlob(r, 'image/jpeg', 0.9); });
    if (!blob) throw Object.assign(new Error('upload_failed'), { code: 'upload_failed' });
    return new File([blob], (file.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
  }
  async function upload(file) {
    file = await asJpeg(file);
    var signed = await api.call('sign-upload', { method: 'POST', body: JSON.stringify({ filename: file.name || 'photo.jpg', mime: file.type || 'image/jpeg' }) });
    var put = await fetch(signed.uploadUrl, { method: 'PUT', headers: { 'Content-Type': file.type || 'image/jpeg' }, body: file });
    if (!put.ok || !signed.publicUrl) throw Object.assign(new Error('upload_failed'), { code: 'upload_failed' });
    return signed.publicUrl;
  }

  // ---- Results: cards like the general create page
  var cards = {}; // run_id -> card element
  function card(run) {
    var el = cards[run.run_id];
    if (!el) {
      el = document.createElement('div');
      el.className = 'rc-card';
      el.innerHTML = '<div class="rc-pic"></div><span class="rc-badge"></span><div class="rc-foot"><div class="rc-meta"><b></b><small></small></div><div class="rc-acts"><span class="rc-state"></span></div></div>';
      cards[run.run_id] = el;
      $('strip').insertBefore(el, $('strip').firstChild);
      $('strip').scrollTo({ left: 0, behavior: 'smooth' });
    }
    el.querySelector('.rc-badge').textContent = run.kind === 'video' ? 'VIDEO' : 'IMAGE';
    el.querySelector('.rc-meta b').textContent = 'Recommended by Hansora';
    el.querySelector('.rc-meta small').textContent = run.prompt || '';
    var pic = el.querySelector('.rc-pic'), state = el.querySelector('.rc-state'), acts = el.querySelector('.rc-acts');
    var oldGet = acts.querySelector('.rc-get'); if (oldGet && run.status !== 'ready') { oldGet.remove(); }
    el.dataset.status = run.status;
    if (run.status === 'ready') {
      if (!pic.firstChild || pic.firstChild.getAttribute('src') !== run.url) {
        pic.innerHTML = '';
        var media = document.createElement(run.kind === 'video' ? 'video' : 'img');
        if (run.kind === 'video') { media.controls = true; media.playsInline = true; media.loop = true; media.preload = 'metadata'; } else media.alt = 'Your free image';
        media.src = run.url;
        pic.appendChild(media);
        // Tap: the same full-screen preview as the Create page (Create video, Recreate, Download, Report).
        if (run.kind !== 'video') { pic.style.cursor = 'pointer'; pic.onclick = function () { location.href = '/search-models.html?' + new URLSearchParams({ open: run.url, kind: 'image', prompt: run.prompt || '' }).toString(); }; }
        else { var openBtn = document.createElement('button'); openBtn.type = 'button'; openBtn.className = 'rc-open'; openBtn.textContent = 'Preview'; openBtn.onclick = function () { location.href = '/search-models.html?' + new URLSearchParams({ open: run.url, kind: 'video', prompt: run.prompt || '' }).toString(); }; el.appendChild(openBtn); }
      }
      state.textContent = 'Ready'; state.className = 'rc-state ready';
      if (!acts.querySelector('.rc-get')) {
        var get = document.createElement('a');
        get.className = 'rc-get'; get.textContent = 'Get'; get.href = run.url;
        get.setAttribute('download', 'hansora-free-' + run.kind + (run.kind === 'video' ? '.mp4' : '.webp'));
        // Get = save the file (not open it full screen): the app saves to the phone, a browser downloads it.
        get.addEventListener('click', function (e) {
          e.preventDefault(); e.stopPropagation();
          var name = get.getAttribute('download');
          if (window.HansoraSave && window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) return window.HansoraSave(run.url, name);
          get.textContent = '…';
          fetch(run.url).then(function (r) { if (!r.ok) throw Error('download'); return r.blob(); }).then(function (blob) {
            var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
            document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
          }).catch(function () { window.open(run.url, '_blank'); }).then(function () { get.textContent = 'Get'; });
        });
        acts.appendChild(get);
      }
    } else if (run.status === 'failed') {
      pic.innerHTML = '<p class="rc-msg"></p>'; pic.firstChild.textContent = run.message || 'This did not work. Nothing was used.';
      state.textContent = 'Failed'; state.className = 'rc-state failed';
    } else {
      pic.innerHTML = '<div class="rc-spin" aria-hidden="true"></div><p class="rc-msg"></p>';
      pic.lastChild.textContent = run.kind === 'video' ? 'Creating your video… 1 to 2 minutes' : 'Creating your image…';
      state.textContent = 'Generating'; state.className = 'rc-state';
    }
    $('recent').hidden = false;
    $('strip').classList.remove('empty');
  }

  // The person's recent free results (their own rows only; the database checks who is asking).
  async function loadRecent() {
    if (demo || !api) return;
    var s = await api.session(); var client = api.client();
    if (!s || !client || !s.user) return;
    var res = await client.from('user_generations').select('kind,prompt,result_url,meta,created_at')
      .eq('user_id', s.user.id).eq('meta->>source', 'free-gen').eq('kind', type)
      .order('created_at', { ascending: false }).limit(15);
    var list = (res && res.data) || [];
    for (var i = list.length - 1; i >= 0; i--) {
      var row = list[i], m = row.meta || {};
      if (!m.run_id) continue;
      var status = row.result_url ? 'ready' : (String(m.status || '').toLowerCase() === 'failed' ? 'failed' : 'working');
      card({ run_id: m.run_id, kind: row.kind, prompt: row.prompt, url: row.result_url, status: status, message: m.error_code === 'CONTENT_POLICY_BLOCKED' ? 'Blocked by our content rules. Nothing was used.' : 'This did not work. Nothing was used.' });
      if (status === 'working') follow({ run_id: m.run_id, kind: row.kind, prompt: row.prompt }, true);
    }
  }

  var following = {};
  async function follow(run, resumed) {
    if (following[run.run_id]) return;
    following[run.run_id] = true;
    // The server closes a job that takes too long (20 min image, 30 min video) and gives the item back.
    var until = Date.now() + (run.kind === 'video' ? 35 : 25) * 60000;
    var first = !resumed;
    while (Date.now() < until) {
      await wait(first ? (run.kind === 'video' ? 15000 : 4000) : (run.kind === 'video' ? 8000 : 3000));
      first = false;
      var r;
      try { r = await api.call('free-gen-check?run_id=' + encodeURIComponent(run.run_id), { method: 'GET' }); } catch (_) { continue; }
      if (r.balance) { left = countLeft(r.balance); render(); }
      if (r.status === 'done' && r.url) { card({ run_id: run.run_id, kind: r.kind || run.kind, prompt: run.prompt, url: r.url, status: 'ready' }); if (!resumed) toast('Done! Your free ' + word(1) + ' is ready.'); break; }
      if (r.status === 'failed' || r.status === 'blocked') { card({ run_id: run.run_id, kind: run.kind, prompt: run.prompt, status: 'failed', message: r.message }); if (!resumed) toast(r.message || 'This did not work. Nothing was used.'); break; }
    }
    following[run.run_id] = false;
  }

  async function generate() {
    if (busy) return;
    if (demo || !api) { toast('Preview: free generation is not connected here.'); return; }
    if (server.signedIn === false) { location.href = '/app/login.html?' + new URLSearchParams({ returnTo: location.pathname + location.search }); return; }
    var prompt = $('prompt').value.trim();
    if (!prompt || left < 1 || !server.on) return;
    busy = true; render();
    var run = null;
    try {
      var urls = [];
      for (var i = 0; i < photos.length; i++) urls.push(await upload(photos[i].file));
      run = { run_id: 'fg-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10), kind: type, prompt: prompt, status: 'working' };
      card(run);
      $('recent').scrollIntoView({ behavior: 'smooth', block: 'start' });
      await api.call('free-gen-create', { method: 'POST', body: JSON.stringify({ kind: type, prompt: prompt, image_urls: urls, aspect_ratio: ratio, run_id: run.run_id }) });
      left = Math.max(0, left - 1);
      follow(run, false);
    } catch (e) {
      if (run && cards[run.run_id]) { cards[run.run_id].remove(); delete cards[run.run_id]; }
      if (e.code === 'authentication_required' || e.status === 401) server.signedIn = false;
      toast((e.data && e.data.message) || MESSAGES[e.code] || 'Something went wrong. Nothing was used, please try again.');
    } finally {
      busy = false;
      render();
      refresh();
    }
  }
  $('go').addEventListener('click', generate);

  $('back').addEventListener('click', function () {
    var go = history.length > 1 ? function () { history.back(); } : function () { location.href = '/app/free.html'; };
    if (window.HansoraLeave) window.HansoraLeave(go, true); else go();
  });

  render();
  refresh();
  loadRecent().catch(function () {});
})();
