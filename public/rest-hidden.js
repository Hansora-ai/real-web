/* Animations in parts of the page that are not on screen rest, so phones and older computers stay smooth.
   They go on from the same place shortly before that part is seen. Nothing on screen changes. */
(() => {
  'use strict';
  if (!('IntersectionObserver' in window)) return;
  const style = document.createElement('style');
  style.textContent = '.is-resting *,.is-resting *::before,.is-resting *::after{animation-play-state:paused!important}';
  document.head.append(style);
  const rest = (entries) => entries.forEach((entry) => entry.target.classList.toggle('is-resting', !entry.isIntersecting));
  const watch = (parts, margin) => { const observer = new IntersectionObserver(rest, { rootMargin: margin }); document.querySelectorAll(parts).forEach((part) => observer.observe(part)); };
  watch('main section, main > footer, main > div, body > footer', '120px 0px');
  // The Features cards on the home page move the most: each one rests by itself.
  watch('.home-features-section a', '20px 0px');
})();
