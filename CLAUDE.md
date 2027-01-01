# Hansora: rules for new features

## Creem content moderation (required by the payment provider)

Creem, the merchant of record, requires every image or video generation or edit to pass the Creem Moderation API
before it runs. That includes generations without user text: upload-only edits, upscaling, templates and
animations. Audio, music and text-only features are not covered by this rule.

- `run-*` functions in `netlify/functions/` are moderated automatically at build time
  (`scripts/build-netlify-functions.mjs` wraps them with `lib/content-safety/creem-moderation.mjs`).
  They must export a legacy `handler`, not a default export.
- Any other new feature that makes or edits images or video must call `moderateGeneration()` from
  `lib/content-safety/creem-moderation.mjs` **before charging credits** and return its response when `ok` is false.
  See `netlify/functions/motion-studio-start.mjs` for an example.
- Only `allow` may run. `deny` and `flag` are blocked, and if Creem cannot be reached nothing is generated (fail
  closed). Never add a fallback that generates without Creem's `allow`.
- `test/netlify/creem-moderation-coverage.test.mjs` fails if a function charges credits without moderation. Don't
  silence it; moderate the feature or, if it is not image/video, list it with the reason.

### Exception: free generations in the phone app

Free generations earned with rewarded ads (`netlify/functions/free-gen-*`, `lib/free-gen/`) are not paid on the
website, so by the owner's decision they use OpenAI moderation (`lib/free-gen/moderation.mjs`) instead of Creem.
That check must stay fail closed (no key or no answer means nothing is generated), check the prompt and every
uploaded photo before anything is spent, and finished images still go through `result-check.cjs`. Free generations
never charge or refund website credits and never record a Creem spend. Do not name them `run-*`.
Ad uses also unlock video template exports (`free-gen-template`): the on-screen text and a frame of every clip get the
same OpenAI check first. Template exports paid with credits (`template-unlock`, 20⚡, unlocks that template for good) go through Creem
moderation and the same frame check on every export, and record the Creem spend when charged. Free auto captions
(`free-gen-captions`, 1 ad = up to 2 minutes) are speech to text and need no image check.

### Exception: app-only tools paid with credits bought in the app

Lipsync Avatar (`netlify/functions/app-lipsync.mjs`) is not sold on the website. By the owner's decision it runs only
in the phone app and may only spend credits bought in the app (Apple / Google Play, `payments.transaction_id` starting
with `app:`). A user with no app purchase is refused; a user who also bought on the website may use at most what they
bought in the app. It uses the same OpenAI check as free generations (fail closed) instead of Creem, records no Creem
spend, and is not named `run-*`. The public `run-heygen-avatar` entry stays refused. Kid Cartoon
(`netlify/functions/app-kid-cartoon.mjs`, rules in `lib/app-credits/`) follows exactly the same rules; both tools share
one limit of app-bought credits. `run-kid-cartoon-seedance-2` only forwards there for app versions up to 1.2.0. Voice Changer is removed everywhere.

## Login on every generator

Every function that starts a generation or charges credits takes the user from the verified login, never from an ID in
the request. `run-*` functions either check the login themselves or are listed in `LOGIN_REQUIRED`
(`lib/netlify/require-login.mjs`, added at build time in front of moderation). `test/netlify/require-login.test.mjs`
fails for a new one that does neither; don't silence it.

## Creem Customer Credits

Paid image/video generations must also be spent from the user's Creem credit wallet with the moderation ID
(`lib/payments/creem*.mjs`). `run-*` functions are covered automatically: the moderation wrapper records what the
generator charged (`trackSpend`) and `creem-credits-sync` debits the wallet. A feature that uses `moderateGeneration()`
must call `recordGenerationSpend()` after charging (see `motion-studio-start.mjs`). Never add Creem credits from a
webhook to the Creem wallet: Creem adds purchased credits itself.

Also keep these Creem rules: no face-swap, deepfake or face-manipulation tools; no NSFW or "uncensored" wording;
the providers' own safety filters (for example `nsfw_checker`) stay on.
