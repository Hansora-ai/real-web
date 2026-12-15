/* Speech to text (ElevenLabs Scribe, at most $0.40 per hour of audio = $0.0067 per minute).
   Priced at a 40% margin (owner's decision, 15 Dec 2026): one shown credit sells for about $0.01, so
   1.2 shown credits (0.12 stored) per started minute of audio. Shared by run-audio, the background worker and
   ChatGPT. Stored credits; the site shows ×10. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TranscriptionPricing = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const PER_MINUTE = 0.12;
  const MAX_SECONDS = 4 * 60 * 60;
  // Unknown length: one minute is charged first; the worker charges the rest once it knows the real length.
  function minutesFor(seconds) {
    const value = Number(seconds);
    if (!Number.isFinite(value) || value <= 0) return 1;
    return Math.max(1, Math.ceil(Math.min(value, MAX_SECONDS) / 60));
  }
  function quote({ duration = null } = {}) {
    const minutes = minutesFor(duration);
    const internalCredits = Math.round(minutes * PER_MINUTE * 100) / 100;
    return { internalCredits, displayedCredits: Math.round(internalCredits * 1000) / 100, minutes };
  }
  return { quote, minutesFor, PER_MINUTE, MAX_SECONDS };
});
