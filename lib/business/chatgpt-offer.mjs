// Welcome offer: a one-time, 8-hour offer for every signed-in person who has never bought.
// (It began as a ChatGPT-only offer; ChatGPT signups are not always recorded as such, so nobody is left out now.
// The file, table and endpoint keep the "chatgpt" name.)
//   - every credit pack gives 25% of its base credits free (instead of its usual gift) on that first purchase;
//   - a small $4.99 starter pack is offered in a popup on the pricing page (never in the pack list). It stays on sale,
//     without a clock, after the 8 hours for anyone who still has not bought (once per account).
// Logged-out visitors see it too: their clock starts on their first look at the pricing page (kept in their browser)
// and carries into their account when they sign up (`since`), so it never restarts.
// The timer starts the first time the signed-in person opens the pricing page, runs once and
// never restarts. Before that, other pages only say that an offer is waiting. Nothing about the offer is said inside ChatGPT (OpenAI does not allow selling credits there); it lives on
// the website only. The server decides who gets it and how many credits a payment grants: the page only shows it.
// All credit amounts here are stored credits (1 stored = 10 displayed).
//
// Christmas chance (holiday sale, until HOLIDAY.ends_at): everyone signed in, buyers and people whose welcome offer
// ran out included, gets one more 8-hour window per season (table holiday_offers) with the same +25% on one pack.
// It starts on their first look at the pricing page once no welcome offer is running, and never restarts. One
// purchase gets one bonus: the welcome offer's if it runs, otherwise the Christmas one. The $4.99 starter stays a
// first-purchase pack. HOLIDAY_SALE=off switches the Christmas chance off.

export const OFFER_HOURS = 8;
export const BONUS_PERCENT = 25;
// A checkout opened just before the deadline still counts if it is paid within this time.
export const GRACE_MINUTES = 45;
export const STARTER = { credits: 45, price_cents: 499 };
// The holiday sale: its own season key (one window per person per season) and the moment it ends (8 Jan 00:00 in Armenia).
export const HOLIDAY = { season: "xmas-2026", ends_at: Date.parse("2027-01-07T20:00:00Z") };
// The $4.99 starter product in Dodo. DODO_CHATGPT_STARTER_PRODUCT (a checkout link or a product id) replaces it.
export const STARTER_PRODUCT_ID = "pdt_0NrmWsHzjAdxHAYd4QOSG";

// Dodo product -> what the pack normally grants, its base credits (without the usual gift) and its dollar price.
export const OFFER_PACKS = {
  pdt_Gi01FZTv21T44htKut7lG: { credits: 90, base: 90, price_cents: 999 },
  pdt_YNeJAH4NMLe8gJF7ff0Fe: { credits: 200, base: 180, price_cents: 1999 },
  pdt_oVJI6GNjziGZKrXtVczUY: { credits: 510, base: 450, price_cents: 4999 },
  pdt_e8UPGoRi6Sf36NoxV7fAF: { credits: 1050, base: 900, price_cents: 9999 }
};

// Stored credits are whole numbers, so half credits round up in the buyer's favour (112.5 -> 113).
export function offerCredits(pack, percent = BONUS_PERCENT) {
  return Math.max(pack.credits, Math.ceil(pack.base * (1 + percent / 100)));
}

export function config(env = process.env) {
  // The starter product is a Dodo checkout link or a product id (pdt_...), pasted as one setting.
  const raw = String(env.DODO_CHATGPT_STARTER_PRODUCT || "").trim();
  const starterProductId = (raw.match(/pdt_[A-Za-z0-9]+/) || [STARTER_PRODUCT_ID])[0];
  return {
    supabaseUrl: String(env.SUPABASE_URL || "").replace(/\/+$/, ""),
    serviceKey: env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_ROLE || "",
    enabled: String(env.CHATGPT_OFFER || "on").toLowerCase() !== "off",
    holidayEnabled: String(env.HOLIDAY_SALE || "on").toLowerCase() !== "off",
    starterProductId,
    starterCheckout: starterProductId ? `https://checkout.dodopayments.com/buy/${starterProductId}` : ""
  };
}

const q = encodeURIComponent;
const PAID_STATUSES = "succeeded,paid,completed,success";

export function db(cfg, fetchImpl = fetch) {
  async function call(path, { method = "GET", body, prefer } = {}) {
    const res = await fetchImpl(`${cfg.supabaseUrl}/rest/v1/${path}`, {
      method,
      headers: {
        apikey: cfg.serviceKey,
        Authorization: `Bearer ${cfg.serviceKey}`,
        Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(prefer ? { Prefer: prefer } : {})
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(6000)
    });
    const data = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  }
  const first = (result) => (result.ok && Array.isArray(result.data) && result.data.length ? result.data[0] : null);
  return {
    call,
    async offer(userId) {
      return first(await call(`chatgpt_offers?user_id=eq.${q(userId)}&select=*&limit=1`));
    },
    async hasPaid(userId) {
      return Boolean(first(await call(`payments?uid=eq.${q(userId)}&status=in.(${PAID_STATUSES})&select=transaction_id&limit=1`)));
    },
    // Starts the timer. If two page loads race, the first row wins and both read the same deadline.
    async start(userId, now = Date.now()) {
      const row = { user_id: userId, started_at: new Date(now).toISOString(), expires_at: new Date(now + OFFER_HOURS * 3600000).toISOString() };
      const made = first(await call("chatgpt_offers?on_conflict=user_id", { method: "POST", body: [row], prefer: "resolution=ignore-duplicates,return=representation" }));
      return made || (await this.offer(userId));
    },
    async holiday(userId, season = HOLIDAY.season) {
      return first(await call(`holiday_offers?user_id=eq.${q(userId)}&season=eq.${q(season)}&select=*&limit=1`));
    },
    // Starts the Christmas window: 8 hours, never past the end of the sale. The first row wins a race.
    async startHoliday(userId, now = Date.now(), season = HOLIDAY.season, endsAt = HOLIDAY.ends_at) {
      const row = { user_id: userId, season, started_at: new Date(now).toISOString(), expires_at: new Date(Math.min(now + OFFER_HOURS * 3600000, endsAt)).toISOString() };
      const made = first(await call("holiday_offers?on_conflict=user_id,season", { method: "POST", body: [row], prefer: "resolution=ignore-duplicates,return=representation" }));
      return made || (await this.holiday(userId, season));
    },
    async claimHoliday(userId, transactionId, productId, credits, now = Date.now(), season = HOLIDAY.season) {
      const patch = { used_at: new Date(now).toISOString(), used_transaction_id: transactionId, used_product: productId, granted_credits: credits };
      return first(await call(`holiday_offers?user_id=eq.${q(userId)}&season=eq.${q(season)}&used_at=is.null`, { method: "PATCH", body: patch, prefer: "return=representation" }));
    },
    // Marks the offer used by one payment. Only the first payment gets it; the same payment asking again
    // (a webhook retry) gets the same answer.
    async claim(userId, transactionId, productId, credits, now = Date.now()) {
      const patch = { used_at: new Date(now).toISOString(), used_transaction_id: transactionId, used_product: productId, granted_credits: credits };
      return first(await call(`chatgpt_offers?user_id=eq.${q(userId)}&used_at=is.null`, { method: "PATCH", body: patch, prefer: "return=representation" }));
    }
  };
}

// Whether this account may open a $4.99 starter checkout: its offer runs, or it ended unused and they never paid.
export async function starterAvailable(store, userId, now = Date.now()) {
  const offer = await store.offer(userId);
  if (!offer || offer.used_at) return false;
  if (isActive(offer, now)) return true;
  return !(await store.hasPaid(userId));
}

export function holidayOn(cfg, now = Date.now()) {
  return Boolean(cfg.enabled && cfg.holidayEnabled && now < HOLIDAY.ends_at);
}

export function isActive(offer, now = Date.now(), graceMinutes = 0) {
  if (!offer || offer.used_at) return false;
  const end = Date.parse(offer.expires_at || "");
  return Number.isFinite(end) && now <= end + graceMinutes * 60000;
}

// When a logged-out visitor's clock (started in their browser) may count for their new account: only a time in the
// past (it can only end sooner than a fresh start, never later) and not older than 30 days.
export function validSince(since, now = Date.now()) {
  const value = Number(since);
  if (!Number.isFinite(value) || value <= 0) return null;
  return value <= now && value >= now - 30 * 24 * 3600000 ? value : null;
}

// What a logged-out visitor sees: the offer itself, without a clock (their browser keeps the clock).
export function previewView(cfg) {
  if (!cfg.enabled) return { enabled: false };
  return {
    enabled: true,
    holiday: holidayOn(cfg),
    bonus_percent: BONUS_PERCENT,
    offer_hours: OFFER_HOURS,
    packs: Object.values(OFFER_PACKS).map((pack) => ({ credits: pack.credits, offer_credits: offerCredits(pack), price_cents: pack.price_cents })),
    starter: cfg.starterCheckout ? { credits: STARTER.credits, price_cents: STARTER.price_cents, checkout_url: cfg.starterCheckout } : null
  };
}

// What the website shows for this person. `start` is true on the pricing page: the first look there starts the timer.
// Elsewhere someone whose timer has not started gets { pending: true }: an offer is waiting, no clock yet.
// It carries the $4.99 starter too: other pages show it once as a gift without a clock, and its Buy starts the
// timer first (?start=1), so the checkout and the webhook treat it like the starter on the pricing page.
// `since` (ms) is when the clock started while they were logged out on this browser; their timer starts from it.
export async function offerView({ cfg, store, userId, start = false, since = null, now = Date.now() }) {
  const none = { eligible: false, active: false };
  if (!cfg.enabled || !userId) return none;
  const season = holidayOn(cfg, now);
  let paid = null;
  const hasPaid = async () => (paid === null ? (paid = await store.hasPaid(userId)) : paid);
  const running = (row, extra) => ({
    eligible: true,
    active: true,
    ...(season ? { holiday: true } : {}),
    expires_at: row.expires_at,
    seconds_left: Math.max(0, Math.round((Date.parse(row.expires_at) - now) / 1000)),
    bonus_percent: BONUS_PERCENT,
    packs: Object.values(OFFER_PACKS).map((pack) => ({ credits: pack.credits, offer_credits: offerCredits(pack), price_cents: pack.price_cents })),
    ...extra
  });
  // 1. The welcome offer, for people who never paid.
  let offer = await store.offer(userId);
  if (!offer && !(await hasPaid())) {
    const startedAt = validSince(since, now);
    if (!start && !startedAt) return { eligible: true, active: false, pending: true, ...(season ? { holiday: true } : {}), bonus_percent: BONUS_PERCENT, ...starterView(cfg) };
    offer = await store.start(userId, startedAt || now);
    if (!offer) return none;
  }
  // Someone who paid another way since the timer started (a plan, a Russian card) no longer has a first purchase.
  if (offer && isActive(offer, now) && !(await hasPaid())) return running(offer, { starter: starterView(cfg).starter || null });
  // The $4.99 starter is theirs (once) while they have never paid.
  const starter = offer && !offer.used_at && !(await hasPaid()) ? starterView(cfg).starter || null : null;
  // 2. The Christmas chance: one more 8-hour window per season for everyone, buyers included.
  if (season) {
    let gift = await store.holiday(userId).catch(() => null);
    if (!gift && start) gift = await store.startHoliday(userId, now).catch(() => null);
    if (gift && isActive(gift, now)) return running(gift, { christmas: true, starter });
    if (!gift) return { eligible: true, active: false, pending: true, holiday: true, christmas: true, bonus_percent: BONUS_PERCENT, ...(starter ? { starter } : {}) };
  }
  // 3. The 8 hours are over but they never bought: the $4.99 starter stays, without a clock or the +25%.
  if (starter) return { eligible: true, active: false, starter_only: true, ...(season ? { holiday: true } : {}), starter };
  if (!offer) return none;
  return { eligible: true, active: false, used: Boolean(offer.used_at) || Boolean(paid) };
}

function starterView(cfg) {
  return cfg.starterCheckout ? { starter: { credits: STARTER.credits, price_cents: STARTER.price_cents, checkout_url: cfg.starterCheckout } } : {};
}

// Called by the Dodo webhook for a paid one-time pack: how many credits this payment grants.
// Returns { credits, offer } where offer is "bonus", "starter" or null (the normal amount).
// Any failure here returns the normal amount: a payment is never held up by the offer.
// The Creem webhook passes its own product as `pack` ({ credits, base }) and `starter` for the Creem starter product.
export async function creditsForPayment({ cfg = config(), store, userId, productId, quantity = 1, credits, transactionId, paidAt, now = Date.now(), pack: givenPack, starter }) {
  const normal = { credits, offer: null };
  try {
    if (!cfg.enabled || !userId || !productId || !transactionId) return normal;
    const isStarter = starter ?? (Boolean(cfg.starterProductId) && productId === cfg.starterProductId);
    const pack = isStarter ? null : (givenPack || OFFER_PACKS[productId]);
    if (!isStarter && !pack) return normal;
    store = store || db(cfg);
    const paidTime = Date.parse(paidAt || "") || now;
    const offer = await store.offer(userId);
    // A retry of the payment that already used the welcome offer gets the same amount again.
    if (offer?.used_at && offer.used_transaction_id === transactionId && Number(offer.granted_credits) > 0) {
      return { credits: Number(offer.granted_credits), offer: isStarter ? "starter" : "bonus" };
    }
    if (isStarter) {
      // The starter grants its normal amount; buying it uses up the welcome offer, also after the 8 hours
      // (it stays on sale for people who never paid), so it is one per account.
      if (!offer || offer.used_at) return normal;
      const claimed = await store.claim(userId, transactionId, productId, credits, now);
      return claimed ? { credits, offer: "starter" } : normal;
    }
    // A pack gets the bonus on one unit.
    const granted = offerCredits(pack) + pack.credits * (Math.max(1, quantity) - 1);
    if (offer && !offer.used_at && isActive(offer, paidTime, GRACE_MINUTES)) {
      const claimed = await store.claim(userId, transactionId, productId, granted, now);
      if (claimed) return { credits: granted, offer: "bonus" };
    }
    // Christmas chance: its own window, one purchase per season.
    if (cfg.holidayEnabled && store.holiday) {
      const gift = await store.holiday(userId);
      if (gift?.used_at) {
        return gift.used_transaction_id === transactionId && Number(gift.granted_credits) > 0 ? { credits: Number(gift.granted_credits), offer: "holiday" } : normal;
      }
      if (gift && isActive(gift, paidTime, GRACE_MINUTES)) {
        const claimed = await store.claimHoliday(userId, transactionId, productId, granted, now);
        if (claimed) return { credits: granted, offer: "holiday" };
      }
    }
    return normal;
  } catch (error) {
    console.error("ChatGPT offer check failed; normal credits granted", error?.message || error);
    return normal;
  }
}
