import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appOfferView, creditsForAppPayment, APP_OFFER_PACKS, APP_STARTER } from '../../lib/business/app-offer.mjs';
import { APP_PACKS, describeEvent } from '../../lib/business/app-purchases.mjs';
import { deviceHash } from '../../lib/business/app-device.mjs';
import { handler as deviceHandler } from '../../netlify/functions/app-device.mjs';
import { handler as adOffer } from '../../netlify/functions/free-gen-offer.mjs';

const UID = '11111111-2222-4333-8444-555555555555', HOUR = 3600000;
const NOW = Date.parse('2026-12-26T10:00:00Z'), JAN = Date.parse('2027-02-01T10:00:00Z');
const cfg = { enabled: true, holidayEnabled: true };
function fakeStore({ paid = false, offer = null, gift = null } = {}) {
  const row = (now) => ({ started_at: new Date(now).toISOString(), expires_at: new Date(now + 8 * HOUR).toISOString(), used_at: null });
  const claim = (r, tx, product, credits) => { if (!r || r.used_at) return null; Object.assign(r, { used_at: 'x', used_transaction_id: tx, granted_credits: credits }); return r; };
  return {
    paid, hasPaid: async function () { return this.paid; }, offer: async () => offer, start: async (u, now) => (offer = offer || row(now)),
    holiday: async () => gift, startHoliday: async (u, now) => (gift = gift || row(now)),
    claim: async (u, tx, p, c) => claim(offer, tx, p, c), claimHoliday: async (u, tx, p, c) => claim(gift, tx, p, c), rows: () => ({ offer, gift })
  };
}
const view = (store, extra) => appOfferView({ cfg, store, userId: UID, now: NOW, ...extra });
const buy = (store, product, extra = {}) => creditsForAppPayment({ info: { uid: UID, provider: 'google', product, credits: APP_PACKS[product], paymentId: 'app:google:1', paidAt: new Date(NOW).toISOString(), ...extra }, store, env: {}, now: NOW });

test('every offer pack is a real store pack with the same normal credits', () => {
  for (const [id, pack] of Object.entries(APP_OFFER_PACKS)) assert.equal(APP_PACKS[id], pack.credits);
  assert.equal(APP_PACKS[APP_STARTER.product], APP_STARTER.credits);
});
test('the timer starts only on the pricing page and never restarts', async () => {
  const store = fakeStore();
  const before = await view(store);
  assert.equal(before.show, true); assert.equal(before.bonus, true); assert.equal(before.expires_at, undefined); assert.equal(store.rows().offer, null);
  assert.deepEqual(before.packs.map(p => p.offer_credits), [113, 225, 563, 1125]);
  assert.equal((await view(store, { start: true })).seconds_left, 8 * 3600);
  assert.equal((await view(store, { start: true, now: NOW + 2 * HOUR })).seconds_left, 6 * 3600);
});
test('someone who bought sees nothing, not even at Christmas', async () => {
  const store = fakeStore({ paid: true });
  assert.deepEqual(await view(store, { start: true }), { show: false, bought: true });
  assert.deepEqual(store.rows(), { offer: null, gift: null });
});
test('after 8 hours only the starter stays; at Christmas there is one more window', async () => {
  const old = () => ({ expires_at: new Date(NOW - HOUR).toISOString(), used_at: null });
  const late = await view(fakeStore({ offer: { ...old(), expires_at: new Date(JAN - HOUR).toISOString() } }), { now: JAN, start: true });
  assert.equal(late.show, true); assert.equal(late.bonus, false); assert.equal(late.starter.credits, 45); assert.equal(late.christmas, false);
  const store = fakeStore({ offer: old() });
  assert.equal((await view(store)).expires_at, undefined);
  assert.equal((await view(store, { start: true })).seconds_left, 8 * 3600);
  assert.equal((await view(store, { start: true, now: NOW + 9 * HOUR })).bonus, false);
});
test('a first purchase gets 25% more, also from the popup before the timer; a retry gets the same', async () => {
  const store = fakeStore();
  assert.deepEqual(await buy(store, 'co.hansora.app.credits.900'), { credits: 113, offer: 'bonus' });
  assert.deepEqual(await buy(store, 'co.hansora.app.credits.900'), { credits: 113, offer: 'bonus' });
  store.paid = true;
  assert.deepEqual(await buy(store, 'co.hansora.app.credits.900', { paymentId: 'app:google:2' }), { credits: 90, offer: null });
});
test('starter, late purchase, iPhone and a database failure give the normal amount', async () => {
  assert.deepEqual(await buy(fakeStore(), APP_STARTER.product), { credits: 45, offer: 'starter' });
  assert.equal((await buy(fakeStore(), 'co.hansora.app.credits.2000', { provider: 'apple' })).credits, 200);
  const broken = { hasPaid: async () => { throw new Error('down'); } };
  assert.equal((await buy(broken, 'co.hansora.app.credits.2000')).credits, 200);
  const late = fakeStore({ offer: { expires_at: new Date(NOW - 2 * HOUR).toISOString(), used_at: null } });
  assert.equal((await buy(late, 'co.hansora.app.credits.2000')).credits, 200);
});
test('the store event carries the payment time', () => {
  const info = describeEvent({ type: 'NON_RENEWING_PURCHASE', app_user_id: UID, product_id: APP_STARTER.product, transaction_id: 'a', store: 'PLAY_STORE', purchased_at_ms: NOW });
  assert.equal(info.credits, 45); assert.equal(info.paidAt, new Date(NOW).toISOString());
});
test('phone numbers are hashed; broken ones never cost anyone the gift', async () => {
  assert.match(deviceHash('A1B2C3D4E5F60718'), /^[0-9a-f]{64}$/);
  for (const bad of ['', null, '9774d56d682e549c', '0000000000000000', 'x; drop']) assert.equal(deviceHash(bad), null);
  const call = async (request, env = {}) => { let sent; const r = await deviceHandler({ httpMethod: 'POST', body: '{"device_id":"a1b2c3d4e5f60718"}' }, { authenticate: async () => ({ id: UID }), env, request: async (p, o) => { sent = o.body; return request(); } }); return [JSON.parse(r.body), sent]; };
  assert.equal((await call(() => ({ gift: 'removed' })))[0].gift, 'removed');
  assert.equal((await call(() => { throw new Error('down'); }))[0].gift, 'kept');
  assert.equal((await call(() => ({}), { APP_DEVICE_GIFT: 'off' }))[1].p_limit, false);
});
test('ads: a phone that reached the limit gets no ticket; older apps and a failed check still work', async () => {
  const ask = async (body, full) => { const calls = []; const r = await adOffer({ httpMethod: 'POST', body: JSON.stringify({ kind: 'use', ...body }) }, { authenticate: async () => ({ id: UID }), request: async (p) => { calls.push(p); if (/ads_full/.test(p)) return full(); return { ok: true, offer: 'o' }; } }); return [r.statusCode, calls.length]; };
  const device_id = 'a1b2c3d4e5f60718';
  assert.deepEqual(await ask({ device_id }, () => true), [409, 1]);
  assert.deepEqual(await ask({ device_id }, () => false), [200, 2]);
  assert.deepEqual(await ask({ device_id }, () => { throw new Error('down'); }), [200, 2]);
  assert.deepEqual(await ask({}, () => true), [200, 1]);
});
