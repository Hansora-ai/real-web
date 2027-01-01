# Moving hansora.co from Netlify to Cloudflare

Read this whole file first. It is the checklist for the person or the Claude chat that does the move in Chrome.
**Do not rush and do not skip a check.** If something is unclear, stop and ask the owner.

- Live today: Netlify (site `webhansora`). Test copy: https://hansora-test.tight-pond-aa07.workers.dev (Worker `hansora-test`, updates from `main`).
- Both use the same database (Supabase), keys and customers. The test copy is real: no test payments, messages or generations without the owner's yes.
- Keys and passwords: only the owner types them. Never read them out, paste them in a chat or write them in a file.
- The owner pays, logs in and confirms. Ask before every step marked **OWNER YES**.

## The safe order

Nothing changes for visitors until step C, and step C can be undone in minutes.

### A. Ready before touching the domain
- [x] Pages, functions, background jobs, video container, keys (tested)
- [x] Images, videos, sound, 3D and Henshin made on the copy; charged once; Creem recorded
- [x] ChatGPT plugin and Automation answer like the live site; the phone app's server calls too
- [x] All 22 timers run in Cloudflare's engine with an empty fake database: right times, no errors
- [x] `provider-cost-sync` runs on the copy by itself (first run 1 January 2027, 10:50 UTC)
- [x] Owner compared the speed from Armenia: good
- [x] Both switch steps are ready as drafts: pull requests 560 and 561

### B. Domain managed by Cloudflare, still showing the Netlify site
1. In Netlify, Domains, hansora.co: write down **every** DNS record. The list below is only what can be seen from outside.
2. In Cloudflare add the domain hansora.co (Free plan is enough). Compare its imported records with Netlify's list, one by one.

| Type | Name | Value |
|---|---|---|
| CNAME | @ | `apex-loadbalancer.netlify.com`, **DNS only (grey cloud)**, TTL 1 minute |
| CNAME | www | `webhansora.netlify.app`, **DNS only (grey cloud)**, TTL 1 minute |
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
4. **OWNER YES**: where the domain was bought, replace the name servers with Cloudflare's two
   (Namecheap, Domain List, hansora.co, Nameservers, Custom DNS). Keep the Netlify DNS zone and the domain in Netlify as they are.
5. Wait until Cloudflare says Active and public DNS shows the new name servers. Check the site, and send and receive one email.
6. SSL/TLS, Edge Certificates: wait until the certificate for hansora.co and *.hansora.co is **Active**. Without it the switch shows an error.
7. Worker `hansora-test`, Settings, Domains & Routes: add two **Routes** (not custom domains), zone hansora.co:
   `hansora.co/*` and `www.hansora.co/*`. They do nothing while the cloud is grey.
8. Leave it like this for a day, so everybody's internet provider knows the new name servers.

### C. The switch (quiet hour, about 20 minutes) - **OWNER YES**
The Claude chat with the code does 1, 2 and 4. The chat in Chrome does 3.
1. Merge 560 as a normal Netlify build. Netlify's timers stop, and the Telegram key goes to Cloudflare. Check that the build is live and its
   log says the keys were copied. Until step 2 no timer runs: that is fine for some minutes, two sets would not be.
2. Merge 561 with `[skip netlify]` in the title. Check that the Cloudflare build is green, the timers are in the Worker logs and both
   routes from B7 are still there.
3. DNS: turn the cloud of `@` and `www` to **Proxied (orange)**. Only these two; never the mail records.
4. Supabase cron `hf_sweeper_every_min` calls `webhansora.netlify.app`: change it to `https://hansora.co`.

### D. Check at once, on hansora.co
- [ ] Home, Models, History, Automation in 3 languages, on phone and computer; www and http go to https://hansora.co
- [ ] Google and Telegram login, login email arrives
- [ ] One image, one video; result appears in History; charged once
- [ ] ChatGPT plugin: connect, list models, one generation (it only works on hansora.co, so it was not tested before)
- [ ] Payment: one small real purchase, credits arrive once (Creem always reports to hansora.co, so it cannot be tested before)
- [ ] Automation: one Instagram, Telegram and website chat answer; no double answers
- [ ] Phone app: open, login, one generation
- [ ] Every timer ran (Worker logs), nothing ran twice

### E. Go back (if anything important fails)
1. DNS: turn the cloud of `@` and `www` back to **DNS only (grey)**. Visitors are on Netlify again in a few minutes.
2. Revert 561 (`[skip netlify]`), wait until Cloudflare's timers are off, then revert 560 with a normal build. Never the other way round.
3. Put back the Supabase cron address.

Netlify stays on for a month for this. Its certificate for hansora.co ends on 30 January 2027 and may not renew while the domain shows
Cloudflare: after that date, going back can take longer.

### F. After a good month
Cancel Netlify; remove `scripts/copy-keys-to-cloudflare.mjs` and the `CLOUDFLARE_COPY_TOKEN`.
