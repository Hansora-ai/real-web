/* Shared customer prices: one stored credit is ten displayed credits.
 * Reference video seconds are billed alongside output; images/audio add none. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WanPricing = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  // Stored credits per billed second (shown ×10: 5 / 9.1 / 20 per second). reAPI charges $0.030 / $0.059 / $0.117
  // per second (1 Dec 2026): 480p 40% margin (50 shown for 10 s), 720p 35%; 1080p stays 2 (MAGI-2 is the low-price 1080p).
  const rates = Object.freeze({ '480p': .5, '720p': .91, '1080p': 2 });
  function quote({ resolution = '1080p', duration = 5, inputSeconds = 0 } = {}) {
    const quality = String(resolution).toLowerCase(), seconds = Number(duration), source = Number(inputSeconds);
    if (!Object.hasOwn(rates, quality)) throw Error('Choose 480p, 720p or 1080p.');
    if (!Number.isInteger(seconds) || seconds < 2 || seconds > 30) throw Error('Wan 3.0 output must be 2–30 seconds.');
    if (!Number.isFinite(source) || source < 0 || source > 15.0001) throw Error('Wan 3.0 reference videos can total no more than 15 seconds.');
    const billedSeconds = source + seconds;
    if (billedSeconds > 30.0001) throw Error('For Wan 3.0, reference-video duration plus output duration cannot exceed 30 seconds.');
    // Round money once to whole displayed credits, never each clip's duration.
    const displayedCredits = Math.ceil(billedSeconds * rates[quality] * 10 - 1e-8);
    return { internalCredits: displayedCredits / 10, displayedCredits, duration: seconds, inputSeconds: source, billedSeconds, resolution: quality };
  }
  return { quote, rates };
});
