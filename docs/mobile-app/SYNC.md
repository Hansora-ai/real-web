# Website → app change list

The owner keeps improving the website while the app is built. Every website change the owner reports goes here, and
gets ticked when the app has it too. Newest at the top.

| Date | Website change | Where in the app | Done in app |
|---|---|---|---|
| 2026-12-03 | All website changes 2026-11-22 → 12-03 (110 commits): Sound Effects tool, new image models (Magi, Flux), upscale UI, Full Angles on GPT Image 2.6, Automation phone number purchase card, Feedback in header, WhatsApp calls Coming soon, own-employee links, ChatGPT page | 3-way merge into `app/web` (43 files) + `sfx-pricing.js`, `magi-pricing.js`, `new-image-pricing.js`, `video-upscale-ui.js`, icons. Kept app-only: home page, local fonts/Supabase/Tailwind, IAP (Lite = App Store), "Video edit and motion control". App fix: storage uploads bypass Capacitor HTTP (Android video uploads) | ✅ |
| 2026-11-22 | All website changes 2026-11-13 → 11-22 (134 commits): Automation pages and header, Armenian/Russian for Automation (i18n), ChatGPT page, pricing, models, search-models, policy | 3-way merge into `app/web` (40 files) + new `automation-chatgpt.*`, `automation-i18n*.js`. Kept app-only: local fonts/Supabase, IAP (Lite = App Store), Messenger hidden, "Video edit and motion control" wording. App stays English: language switch hidden, saved website language ignored | ✅ |
| 2026-11-13 | All website changes 2026-11-06 → 11-13 (62 commits): Automation pages (new Website chat channel, Lite plan, 30% OFF pricing link, has-employees CTA, inbox, phone, voices), Creative pricing/models/upscale/search-models, header | 3-way merge into `app/web` (46 files) + new `automation-website.*`, `voices/`, upscale/Gemini pricing scripts. Kept app-only: home page, local fonts/Supabase, IAP; dropped website auto top-up and the welcome offer (website checkout). WhatsApp shown again; Messenger still hidden. Lite plan added as store product `co.hansora.app.automation.lite.monthly` | ✅ |
| 2026-11-05 | Phone: nothing pre-selected, Edit settings for existing numbers (PR 252, open); Automation packs and prices match Creative, new demo videos (PR 251) | `automation-phone.html/js`, `automation.html`, `automation-pricing.*`, `automation-ui.css`, `automation-landing.css`, `automation.js` (the "From $9.99" line stays out of the app) | ✅ |
| 2026-11-04 | Phone: SIP number waits for a test call ("Finish connecting" box, no option pre-chosen), voice samples preloaded; server: voice preview key/fallbacks, team alert for left contacts (PRs 247–249) | `automation-phone.html/js` (server parts need nothing in the app) | ✅ |
| 2026-11-04 | Phone: voice picker with ▶ samples, own SIP trunk number, call automations (warm transfer, order confirm, booking reminder, calling hours), Call with AI from the Inbox; Instagram account photo after connecting; Comments-only "Add AI employee" (PRs 240–246) | `automation-phone.*`, `automation-inbox.*`, `automation-connect.js`, `automation-header.js`, `automation-ui.css`, `automation-setup.js`; app-shim plays server sounds from hansora.co | ✅ |
| 2026-11-03 | Phone calls: several numbers per business, 3 options (new number / forward / WhatsApp calls), contact box for countries without numbers (PRs 216, 237) | `automation-phone.html/js` | ✅ |
| 2026-11-03 | Comments-only mode: choose AI employee or Comments only when starting, "Add AI employee" later (PR 238) | `automation-setup.html/js`, `automation-dashboard.js`, `automation-agent.js`, `automation-comments.js`, `automation-connect.js` | ✅ |
| 2026-11-03 | Video Edit moved into Henshin (`/henshin.html?mode=edit`); background change, video relight, lipsync updates (PR 239) | `henshin.js`, `background-change.html`, `video-relight.html`, `lipsync.html`, menu link on every page | ✅ |

## How website changes reach the app

The app has its own copy of the website files in `app/web/` (made 2026-11-02 from `public/`, English pages).
The app does not read the website's folder, so each website change the owner reports is made again in `app/web/`
and listed in the table above.
