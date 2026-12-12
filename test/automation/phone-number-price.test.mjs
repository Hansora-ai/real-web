// A new Hansora phone number costs a one-time 200⚡ (20 stored credits): only for owners who bought credits, charged
// once per click, and given back when no number can be set up.
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'https://db.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
const { handler } = await import('../../netlify/functions/automation-phone-line.mjs');

const BUSINESS = '11111111-1111-4111-8111-111111111111', USER = 'user-1';

function database({ credits = 90, paid = true, numberAvailable = true } = {}) {
  const state = { credits, charges: [], assigned: [] };
  state.fetch = async (url, options = {}) => {
    const u = new URL(url), path = u.pathname, method = options.method || 'GET', body = options.body ? JSON.parse(options.body) : null;
    const reply = data => new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (path === '/auth/v1/user') return reply({ id: USER });
    if (path === '/rest/v1/automation_businesses') return reply(u.searchParams.has('owner_user_id') ? [{ id: BUSINESS, automation_agents: [{ id: 'a' }], automation_business_knowledge: [{ id: 'k' }] }] : [{ owner_user_id: USER }]);
    if (path === '/rest/v1/automation_phone_numbers') return reply(state.assigned);
    if (path === '/rest/v1/payments') return reply(paid ? [{ id: 1 }] : []);
    if (path === '/rest/v1/profiles') {
      if (method === 'PATCH') {
        if (Number(u.searchParams.get('credits').slice(3)) !== state.credits) return reply([]);
        state.credits = body.credits; return reply([{ credits: state.credits }]);
      }
      return reply([{ credits: state.credits }]);
    }
    if (path === '/rest/v1/automation_credit_charges') {
      if (method === 'POST') {
        if (state.charges.some(c => c.idempotency_key === body.idempotency_key)) return reply([]);
        const row = { id: state.charges.length + 1, ...body }; state.charges.push(row); return reply([row]);
      }
      const key = u.searchParams.get('idempotency_key')?.slice(3), id = u.searchParams.get('id')?.slice(3), status = u.searchParams.get('status')?.slice(3);
      const found = state.charges.filter(c => (key ? c.idempotency_key === key : true) && (id ? String(c.id) === id : true) && (status ? c.status === status : true));
      if (method === 'PATCH') { found.forEach(c => Object.assign(c, body)); return reply(found); }
      return reply(found);
    }
    if (path === '/rest/v1/rpc/automation_take_fraction') return reply(body.p_amount);
    if (path === '/rest/v1/rpc/automation_assign_new_phone_number') {
      if (!numberAvailable) return reply(null);
      const number = { e164: '+15550100001', country: body.p_country, status: 'assigned', provider: 'telnyx' }; state.assigned.push(number); return reply(number);
    }
    if (path === '/rest/v1/automation_channel_connections') return reply([]);
    throw new Error('unexpected ' + method + ' ' + path);
  };
  return state;
}
const activate = (requestId = 'click-0001') => ({ httpMethod: 'POST', headers: { authorization: 'Bearer session' }, body: JSON.stringify({ business_id: BUSINESS, action: 'activate', country: 'US', request_id: requestId }) });

async function withDb(options, work) { const db = database(options), original = global.fetch; global.fetch = db.fetch; try { await work(db); } finally { global.fetch = original; } }

test('a buyer with the $9.99 pack gets a number for a one-time 200⚡ (20 stored)', async () => {
  await withDb({ credits: 90 }, async db => {
    const res = await handler(activate()); const body = JSON.parse(res.body);
    assert.equal(res.statusCode, 200, res.body); assert.equal(body.number.e164, '+15550100001'); assert.equal(body.charged, 200);
    assert.equal(db.credits, 70);
    assert.equal(db.charges.length, 1); assert.equal(db.charges[0].kind, 'phone_number'); assert.equal(db.charges[0].status, 'charged');
  });
});

test('the same click sent twice charges once', async () => {
  await withDb({ credits: 90 }, async db => {
    await handler(activate('same-click-1')); await handler(activate('same-click-1'));
    assert.equal(db.credits, 70); assert.equal(db.charges.length, 1);
  });
});

test('no number available: the 200⚡ go back and the owner is told nothing was charged', async () => {
  await withDb({ credits: 90, numberAvailable: false }, async db => {
    const res = await handler(activate()); const body = JSON.parse(res.body);
    assert.equal(res.statusCode, 409); assert.equal(body.error, 'no_number_available'); assert.equal(body.refunded, true);
    assert.equal(db.credits, 90); assert.equal(db.charges[0].status, 'refunded');
  });
});

test('no credit purchase, or under 200⚡: nothing is charged and no number is set up', async () => {
  await withDb({ credits: 90, paid: false }, async db => {
    const res = await handler(activate()); assert.equal(res.statusCode, 402); assert.equal(JSON.parse(res.body).error, 'purchase_required');
    assert.equal(db.credits, 90); assert.equal(db.charges.length, 0); assert.equal(db.assigned.length, 0);
  });
  await withDb({ credits: 15 }, async db => {
    const res = await handler(activate()); assert.equal(res.statusCode, 402); assert.equal(JSON.parse(res.body).error, 'credits_required');
    assert.equal(db.credits, 15); assert.equal(db.charges.length, 0); assert.equal(db.assigned.length, 0);
  });
});
