import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAppReport } from '../../lib/business/app-report.mjs';
import { handler } from '../../netlify/functions/business-app.mjs';
const at = (m) => `2026-12-26T10:${String(m).padStart(2, '0')}:00Z`;
const step = (m, user, visitor, id, label, page = '/') => [at(m), user, visitor, 'app-1', 'step', id, label || id, page];
const data = { rows: [
  step(0, null, 'v1', 'app_open', '2026.12.25-2 es-CO America/Bogota'), step(1, null, 'v1', 'account_asked', 'create', '/search-models.html'),
  step(2, 'u1', 'v1', 'offer_shown', 'time'), step(3, 'u1', 'v1', 'buy_tapped', 'pack', '/pricing.html'), step(4, 'u1', 'v1', 'buy_done', 'pack', '/pricing.html'),
  step(5, null, 'v2', 'app_open', 'x es-EC America/Guayaquil'), step(6, null, 'v2', 'screen', '/pricing.html', '/pricing.html'), step(7, null, 'v2', 'why_not', 'price'), step(8, null, 'v2', 'app_left'),
  step(9, 'boss', 'v3', 'screen') ], made: { u1: 2 }, paid: ['u1'], signed_up: ['u1'] };
test('one phone is one person before and after signing in; the owner is left out', () => {
  const r = buildAppReport(data, ['boss']);
  assert.deepEqual(Object.fromEntries(r.funnel), { 'Opened the app': 2, 'Signed in': 1, 'New account': 1, 'Created something': 1, 'Saw the offer': 1, 'Opened prices': 2, 'Tapped Buy': 1, Paid: 1 });
  assert.deepEqual(r.why, [['price', 1]]); assert.equal(r.left.length, 1);
  assert.equal(r.people.find((p) => p.paid).where, 'America/Bogota');
  assert.equal(r.people.find((p) => !p.paid).last_step, 'why_not');
});
test('only the owner can open it', async () => {
  const no = await handler({ httpMethod: 'GET', queryStringParameters: {} }, { requireOwner: async () => { throw Object.assign(new Error('no'), { status: 403 }); } });
  assert.equal(no.statusCode, 403);
  const ok = await handler({ httpMethod: 'GET', queryStringParameters: { start: '2026-12-26', end: '2026-12-26' } }, { requireOwner: async () => ({}), database: async () => data });
  assert.equal(ok.statusCode, 200);
});
