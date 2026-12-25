// The first-purchase offer inside the phone app (Android): every credit pack gives 25% more credits on the first
// purchase, and a $4.99 starter pack. Same tables, hours and amounts as the website's offer (chatgpt-offer.mjs), so one
// person has one offer, wherever they open it. Two differences, by the owner's decision:
//   - someone who has already bought anything sees nothing in the app (no Christmas window for buyers);
//   - the popup can sell before the pricing page was opened, so a first purchase without a timer gets the 25% too.
// The 8 hours start only when the pricing page is opened (?start=1). The server decides; the app only shows it.
import { config, db, creditsForPayment, holidayOn, isActive, offerCredits, BONUS_PERCENT, HOLIDAY, STARTER } from './chatgpt-offer.mjs';

// Store product → what it normally gives and its base credits (without the usual gift), in stored credits (×10 shown).
export const APP_OFFER_PACKS = {
  'co.hansora.app.credits.900': { credits: 90, base: 90, price_cents: 999 },
  'co.hansora.app.credits.2000': { credits: 200, base: 180, price_cents: 1999 },
  'co.hansora.app.credits.5100': { credits: 510, base: 450, price_cents: 4999 },
  'co.hansora.app.credits.10500': { credits: 1050, base: 900, price_cents: 9999 }
};
export const APP_STARTER = { product: 'co.hansora.app.credits.450', credits: STARTER.credits, price_cents: STARTER.price_cents };

const packs = () => Object.entries(APP_OFFER_PACKS).map(([product, pack]) => ({ product, credits: pack.credits, base: pack.base, offer_credits: offerCredits(pack), price_cents: pack.price_cents }));

// { show: false } → nothing. Otherwise bonus: true while the 25% can be had, `expires_at`/`seconds_left` once the timer
// runs, and the starter pack.
export async function appOfferView({ cfg, store, userId, start = false, now = Date.now() }) {
  if (!cfg.enabled || !userId) return { show: false };
  if (await store.hasPaid(userId)) return { show: false, bought: true };
  const season = holidayOn(cfg, now);
  const base = { show: true, christmas: season, bonus_percent: BONUS_PERCENT, starter: APP_STARTER };
  const waiting = { ...base, bonus: true, packs: packs() };
  const running = (row) => ({ ...waiting, expires_at: row.expires_at, seconds_left: Math.max(0, Math.round((Date.parse(row.expires_at) - now) / 1000)) });

  let offer = await store.offer(userId);
  if (!offer && !start) return waiting;
  if (!offer) offer = await store.start(userId, now);
  if (!offer || offer.used_at) return { show: false };
  if (isActive(offer, now)) return running(offer);
  // The 8 hours are over. During the Christmas sale there is one more window, as on the website.
  if (season) {
    let gift = await store.holiday(userId, HOLIDAY.season);
    if (!gift && !start) return waiting;
    if (!gift) gift = await store.startHoliday(userId, now);
    if (gift && isActive(gift, now)) return running(gift);
  }
  return { ...base, bonus: false };
}

// How many credits a pack bought in the app gives. Any failure here gives the normal amount: a payment never waits.
export async function creditsForAppPayment({ info, supabaseUrl, serviceKey, fetchImpl = fetch, env = process.env, store, now = Date.now() }) {
  const normal = { credits: info.credits, offer: null };
  const starter = info.product === APP_STARTER.product, pack = APP_OFFER_PACKS[info.product];
  if ((!starter && !pack) || info.provider !== 'google') return normal; // the iPhone app does not show the offer
  try {
    const cfg = { ...config(env), supabaseUrl, serviceKey };
    if (!cfg.enabled) return normal;
    store = store || db(cfg, fetchImpl);
    if (await store.hasPaid(info.uid)) return normal; // not a first purchase
    if (!(await store.offer(info.uid))) await store.start(info.uid, Date.parse(info.paidAt || '') || now); // bought from the popup
    return await creditsForPayment({ cfg, store, userId: info.uid, productId: info.product, credits: info.credits, transactionId: info.paymentId, paidAt: info.paidAt, now, pack, starter });
  } catch (error) {
    console.error('app offer check failed; normal credits granted', error?.message || error);
    return normal;
  }
}
