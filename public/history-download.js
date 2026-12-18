// History: the Download buttons show a spinner ("Downloading…") until the file is ready, so a slow download (a long
// video) never looks like a button that does nothing. The file is fetched, then saved; if that fails for any reason,
// the browser opens the download link the old way.
// iPhone and iPad (Safari and Chrome there are both WebKit) do not reliably save a file made in the page, and
// loading a whole video into memory first is slow on a phone: there the link downloads the file itself, as before,
// and the spinner only shows that the tap worked.
(function () {
  "use strict";
  var IOS = /iPad|iPhone|iPod/.test(navigator.userAgent || "") || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  var LABEL = /_ru\.html$/.test(location.pathname) ? "Скачивание…" : /_arm\.html$/.test(location.pathname) ? "Ներբեռնվում է…" : "Downloading…";
  var SELECTOR = "a.download-btn[download], a.preview-action.download";

  var style = document.createElement("style");
  style.textContent = [
    ".is-downloading{pointer-events:none;opacity:.75;cursor:progress}",
    ".hd-spin{display:inline-block;width:13px;height:13px;margin-right:8px;border:2px solid rgba(255,255,255,.35);border-top-color:#fff;border-radius:50%;animation:hdSpin .8s linear infinite;vertical-align:-2px;flex:0 0 auto}",
    "@keyframes hdSpin{to{transform:rotate(360deg)}}",
    "@media (prefers-reduced-motion:reduce){.hd-spin{animation-duration:2.4s}}"
  ].join("\n");
  document.head.appendChild(style);

  function fileName(link, response) {
    try {
      var own = new URL(link.href, location.href).searchParams.get("name");
      if (own) return own;
      var final = new URL(response.url).searchParams.get("download");
      if (final) return final;
      return decodeURIComponent(new URL(response.url).pathname.split("/").pop() || "") || "download";
    } catch (_) { return "download"; }
  }

  function busy(link) {
    var label = link.querySelector("span") || link;
    var saved = { html: label.innerHTML, label: label };
    label.innerHTML = '<span class="hd-spin" aria-hidden="true"></span>' + LABEL;
    link.classList.add("is-downloading");
    link.setAttribute("aria-busy", "true");
    return function done() {
      saved.label.innerHTML = saved.html;
      link.classList.remove("is-downloading");
      link.removeAttribute("aria-busy");
    };
  }

  function save(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }

  document.addEventListener("click", function (event) {
    var link = event.target && event.target.closest ? event.target.closest(SELECTOR) : null;
    if (!link || !link.href || !window.fetch || !window.URL || !URL.createObjectURL) return;
    // Ctrl/Cmd-click or middle-click: leave it to the browser.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (link.classList.contains("is-downloading")) { event.preventDefault(); return; }
    if (IOS) {
      // The browser follows the link (no preventDefault); the spinner shows for a few seconds or until iOS
      // shows its download prompt.
      var stop = busy(link), timer = setTimeout(finish, 6000);
      function finish() {
        clearTimeout(timer);
        window.removeEventListener("blur", finish);
        document.removeEventListener("visibilitychange", finish);
        stop();
      }
      window.addEventListener("blur", finish);
      document.addEventListener("visibilitychange", finish);
      return;
    }
    event.preventDefault();
    var done = busy(link);
    var href = link.href;
    fetch(href, { credentials: "omit" }).then(function (response) {
      if (!response.ok || response.type === "opaque") throw new Error("download_failed");
      return response.blob().then(function (blob) {
        if (!blob || !blob.size) throw new Error("empty_file");
        save(blob, fileName(link, response));
      });
    }).catch(function () {
      // The old way: the browser follows the link and downloads the file itself.
      window.location.href = href;
    }).then(done, done);
  }, true);
})();
