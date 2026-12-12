// Create with free generations (Hansora's recommended image and video models).
// Design only for now: no upload, no generation, nothing is used. Later: the balance comes from the server, the
// photos are uploaded like on the other create pages, and the server checks and uses one free generation.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };

  // Same lock as the Free generations page: while the feature is off, nobody stays here.
  if (!window.HansoraFreeGen || !window.HansoraFreeGen.visible()) { location.replace('/index.html'); return; }

  var type = /[?&]type=video\b/.test(location.search) ? 'video' : 'image';
  var demo = /[?&]demo=1\b/.test(location.search);
  var left = demo ? (type === 'video' ? 1 : 8) : 0; // placeholder; the server will send the real number
  var maxPhotos = type === 'video' ? 1 : 4;
  var ratio = type === 'video' ? '9:16' : '1:1';
  var photos = [];

  var word = function (n) { return type === 'video' ? (n === 1 ? 'video' : 'videos') : (n === 1 ? 'image' : 'images'); };
  document.title = (type === 'video' ? 'Free video' : 'Free image') + ' · Hansora';
  $('barTitle').textContent = type === 'video' ? 'Free video' : 'Free images';
  $('title').textContent = type === 'video' ? 'Free video' : 'Free image';
  $('prompt').placeholder = type === 'video' ? 'Describe your video: who, what happens, the camera…' : 'Describe your image…';
  $('photosLabel').textContent = type === 'video' ? 'Start from a photo' : 'Photos to use or edit';
  $('photosHint').textContent = 'Optional · up to ' + maxPhotos;
  $('goSub').textContent = 'Uses 1 free ' + word(1);
  $('resultText').textContent = 'Your ' + word(1) + ' will appear here. No watermark, and it’s saved in your History.';

  function render() {
    $('left').textContent = left + ' free ' + word(left) + ' left';
    $('add').hidden = photos.length >= maxPhotos;
    $('go').disabled = !$('prompt').value.trim() || left < 1;
    $('goText').textContent = left < 1 ? 'No free ' + word(2) + ' left' : 'Generate';
    document.querySelectorAll('#ratios button').forEach(function (b) {
      var on = b.dataset.r === ratio;
      b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on));
    });
  }

  document.querySelectorAll('#ratios button').forEach(function (b) {
    b.addEventListener('click', function () { ratio = b.dataset.r; render(); });
  });
  $('prompt').addEventListener('input', render);

  // Photos: shown on this phone only (nothing is uploaded yet).
  $('file').addEventListener('change', function () {
    var f = this.files && this.files[0];
    this.value = '';
    if (!f || !/^image\//.test(f.type) || photos.length >= maxPhotos) return;
    var url = URL.createObjectURL(f);
    photos.push(url);
    var tile = document.createElement('div');
    tile.className = 'photo';
    tile.innerHTML = '<img alt=""><button type="button" aria-label="Remove photo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
    tile.firstChild.src = url;
    tile.lastChild.addEventListener('click', function () {
      photos.splice(photos.indexOf(url), 1); URL.revokeObjectURL(url); tile.remove(); render();
    });
    $('photos').insertBefore(tile, $('add'));
    render();
  });

  var toastTimer = 0;
  function toast(text) {
    var t = $('toast'); t.textContent = text; t.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('on'); }, 2600);
  }
  $('go').addEventListener('click', function () { toast('Coming soon. Free generation is not connected yet.'); });

  $('back').addEventListener('click', function () {
    var go = history.length > 1 ? function () { history.back(); } : function () { location.href = '/app/free.html'; };
    if (window.HansoraLeave) window.HansoraLeave(go, true); else go();
  });

  render();
})();
