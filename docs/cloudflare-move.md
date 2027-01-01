# Moving hansora.co from Netlify to Cloudflare

Read this whole file first. It is the checklist for the person or the Claude chat that does the move in Chrome.
**Do not rush and do not skip a check.** If something is unclear, stop and ask the owner.

- Live today: Netlify (site `webhansora`). Test copy: https://hansora-test.tight-pond-aa07.workers.dev (Worker `hansora-test`, updates from `main`).
- Both use the same database (Supabase), keys and customers. The test copy is real: no test payments, messages or generations without the owner's yes.
- Keys and passwords: only the owner types them. Never read them out, paste them in a chat or write them in a file.
- The owner pays, logs in and confirms. Ask before every step marked **OWNER YES**.

## The safe order

Nothing changes for visitors until step C, and step C can be undone in a minute.

### A. Ready before touching the domain
- [x] Pages, functions, background jobs, video container, keys (tested)
- [x] Images, videos, sound, 3D and Henshin made on the copy; charged once; Creem recorded
- [x] ChatGPT plugin and Automation answer like the live site; the phone app's server calls too
- [x] All 22 timers run in Cloudflare's engine with an empty fake database: right times, no errors
- [ ] `provider-cost-sync` runs on the copy every 10 minutes (Worker logs: `timer provider-cost-sync 200`)
- [ ] Owner compared the speed from Armenia (phone and computer). Slower = we do not move.
- [ ] Small real purchase on the copy: credits arrive once

### B. Domain managed by Cloudflare, still showing the Netlify site
1. In Netlify, Domains, hansora.co: write down **every** DNS record. The list below is only what can be seen from outside.
2. In Cloudflare add the domain hansora.co (Free plan is enough). Compare its imported records with Netlify's list, one by one.

| Type | Name | Value |
|---|---|---|
| A / CNAME | @ and www | the Netlify site for now, **DNS only (grey cloud)** |
| MX | @ | `1 smtp.google.com` (the owner's mail) |
| TXT | @ | `google-site-verification=…` (copy from Netlify) |
| TXT | _dmarc | `v=DMARC1; p=quarantine;` |
| TXT | resend._domainkey | long key `p=MIG…` (copy from Netlify, whole) |
| MX | send | `10 feedback-smtp.us-east-1.amazonses.com` |
| TXT | send | `v=spf1 include:amazonses.com ~all` |

Without the Resend records receipts and login emails stop or go to spam.

3. In Cloudflare, before the domain is active, check these. They can block the ChatGPT plugin, payments and bots:
   Bot Fight Mode **off**, "Block AI bots" **off**, managed robots.txt **off**, Email Address Obfuscation **off**, Rocket Loader **off**,
   Always Use HTTPS **on**, SSL **Full (strict)**.
4. **OWNER YES**: where the domain was bought, replace the name servers with Cloudflare's two. Keep the Netlify DNS zone as it is.
5. Wait until Cloudflare says Active and public DNS shows the new name servers. Check the site, and send and receive one email.

### C. The switch (quiet hour, about 15 minutes) - **OWNER YES**
1. Code: in `wrangler.jsonc` set `URL`, `DEPLOY_PRIME_URL`, `SITE_BASE`, `SITE_URL` to `https://hansora.co`, `TIMERS` to `all`.
   Ready as its own pull request. Merge it with `[skip netlify]` in the title.
2. Owner adds `TELEGRAM_BOT_TOKEN` to the Worker as a secret.
3. Stop Netlify's timers at the same moment. Never two sets: they could refund or send twice.
4. Worker `hansora-test`, Settings, Domains: add `hansora.co` and `www.hansora.co`.
5. Supabase cron `hf_sweeper_every_min` calls `webhansora.netlify.app`: change it to `https://hansora.co`.

### D. Check at once, on hansora.co
- [ ] Home, Models, History, Automation in 3 languages, on phone and computer; www and http go to https://hansora.co
- [ ] Google and Telegram login, login email arrives
- [ ] One image, one video; result appears in History; charged once
- [ ] ChatGPT plugin: connect, list models, one generation (it only works on hansora.co, so it was not tested before)
- [ ] Payment: Creem checkout opens; its webhook is answered
- [ ] Automation: one Instagram, Telegram and website chat answer; no double answers
- [ ] Phone app: open, login, one generation
- [ ] Every timer ran (Worker logs), nothing ran twice

### E. Go back (if anything important fails)
Remove both domains from the Worker and put back the Netlify records (grey cloud). Set `TIMERS` to empty, turn Netlify's timers on
and put back the Supabase cron address. Works at once because name servers do not change again. So Netlify stays on for a month.

### F. After a good month
Cancel Netlify; remove `scripts/copy-keys-to-cloudflare.mjs` and the `CLOUDFLARE_COPY_TOKEN`.
