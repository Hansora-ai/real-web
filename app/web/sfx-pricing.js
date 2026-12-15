/* Sound Effects (ElevenLabs text to sound, model eleven_text_to_sound_v3, $0.12 per minute of audio).
   Shared by the Audio page, run-audio and ChatGPT/Claude. Stored credits; the site shows ×10:
   auto length or up to 10 seconds = 5 shown credits, 10–30 seconds = 10 shown credits. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SfxPricing = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const MIN_SECONDS = 0.5, MAX_SECONDS = 30, SHORT_SECONDS = 10;
  // null, '' or 'auto' lets the model pick the length (always 30 s or less).
  function normalizeDuration(value) {
    if (value === null || value === undefined || value === '' || String(value).toLowerCase() === 'auto') return null;
    const seconds = Number(value);
    if (!Number.isFinite(seconds)) return null;
    return Math.round(Math.max(MIN_SECONDS, Math.min(MAX_SECONDS, seconds)) * 10) / 10;
  }
  function quote({ duration = null } = {}) {
    const seconds = normalizeDuration(duration);
    const internalCredits = seconds !== null && seconds > SHORT_SECONDS ? 1 : 0.5;
    return { internalCredits, displayedCredits: internalCredits * 10, duration: seconds };
  }
  return { quote, normalizeDuration, MIN_SECONDS, MAX_SECONDS, SHORT_SECONDS };
});
