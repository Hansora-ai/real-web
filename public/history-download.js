// History: tapping Download shows a spinner ("Downloading…") so the tap never looks like it did nothing.
// The download itself is unchanged: the link downloads the file as it always did. A page cannot see when the
// browser's download ends, so the spinner shows for a few seconds, or until the browser opens its download prompt.
(function () {
  "use strict";
  var LABEL = /_ru\.html$/.test(location.pathname) ? "Скачивание…" : /_arm\.html$/.test(location.pathname) ? "Ներբեռնվում է…" : "Downloading…";
  var SELECTOR = "a.download-btn[download], a.preview-action.download";
  var SHOW_MS = 8000;

  var style = document.createElement("style");
  style.textContent = [
    ".is-downloading{opacity:.75;cursor:progress}",
    ".hd-spin{display:inline-block;width:13px;height:13px;margin-right:8px;border:2px solid rgba(255,255,255,.35);border-top-color:#fff;border-radius:50%;animation:hdSpin .8s linear infinite;vertical-align:-2px;flex:0 0 auto}",
    "@keyframes hdSpin{to{transform:rotate(360deg)}}",
    "@media (prefers-reduced-motion:reduce){.hd-spin{animation-duration:2.4s}}"
  ].join("\n");
  document.head.appendChild(style);

  document.addEventListener("click", function (event) {
    var link = event.target && event.target.closest ? event.target.closest(SELECTOR) : null;
    if (!link) return;
    // A second tap while the first download is starting would download the file twice.
    if (link.classList.contains("is-downloading")) { event.preventDefault(); return; }
    var label = link.querySelector("span") || link;
    var saved = label.innerHTML;
    label.innerHTML = '<span class="hd-spin" aria-hidden="true"></span>' + LABEL;
    link.classList.add("is-downloading");
    link.setAttribute("aria-busy", "true");
    var timer = setTimeout(finish, SHOW_MS);
    function finish() {
      clearTimeout(timer);
      window.removeEventListener("blur", finish);
      document.removeEventListener("visibilitychange", finish);
      label.innerHTML = saved;
      link.classList.remove("is-downloading");
      link.removeAttribute("aria-busy");
    }
    // Leave a moment for the tap itself before listening (some browsers blur at once).
    setTimeout(function () {
      window.addEventListener("blur", finish);
      document.addEventListener("visibilitychange", finish);
    }, 300);
  }, true);
})();
