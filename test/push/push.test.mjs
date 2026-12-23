import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { alertPush, pushAccount, resultsPush, sendPushToUser } from '../../lib/push/fcm.mjs';
import { handlePushDevice } from '../../netlify/functions/app-push-device.mjs';
import { notifyOwner } from '../../lib/automation/notify.mjs';

const account = { project_id: 'p', client_email: 'a@b', private_key: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) };

test('off without the Firebase key; sends to every phone and forgets phones that removed the app', async () => {
  assert.equal(pushAccount({}), null);
  assert.deepEqual(await sendPushToUser({ userId: 'u', title: 't', body: 'b' }, { account: null }), { sent: 0, devices: 0 });
  const deleted = [], messages = [];
  const result = await sendPushToUser({ userId: 'u', ...resultsPush({ videos: 1, total: 1 }) }, {
    account,
    request: async (path, o) => { if (o?.method === 'DELETE') { deleted.push(path); return null; } return [{ token: 'good' }, { token: 'gone' }]; },
    fetchImpl: async (url, o) => {
      if (String(url).includes('oauth2')) return Response.json({ access_token: 'x' });
      const m = JSON.parse(o.body).message; messages.push(m);
      return m.token === 'good' ? Response.json({}) : Response.json({ error: { details: [{ errorCode: 'UNREGISTERED' }] } }, { status: 404 });
    }
  });
  assert.deepEqual(result, { sent: 1, devices: 2 });
  assert.equal(deleted.length, 1); assert.match(deleted[0], /gone/);
  assert.equal(messages[0].notification.title, 'Your video is ready');
  assert.equal(messages[0].android.notification.channel_id, 'results');
});

test('a phone is saved only for a signed-in person', async () => {
  const calls = []; const request = async (path, o) => { calls.push([path, o]); };
  const post = (body, auth) => handlePushDevice({ httpMethod: 'POST', headers: {}, body: JSON.stringify(body) }, { auth, request }).then((r) => r.statusCode);
  const token = 'abc:DEF_123-456789012345';
  assert.equal(await post({ token }, async () => null), 401);
  assert.equal(await post({ token: 'x' }, async () => ({ id: 'u' })), 400);
  assert.equal(calls.length, 0);
  assert.equal(await post({ token, user_id: 'someone-else' }, async () => ({ id: 'u' })), 200);
  assert.equal(calls[0][1].body.p_user, 'u');
});

test('"a customer needs you" also reaches the phone, opens the chat, and can never stop the email', async () => {
  const run = async (sendPush) => {
    const emails = [];
    const results = await notifyOwner({ businessId: 'b', event: 'handoff_requested', idempotencyKey: 'k', data: { businessId: 'b', conversationId: 'c', business: 'Shop', customer: 'Ana', details: 'private text' }, deps: {
      first: async (p) => (p.includes('settings') ? { events: ['handoff_requested'], email_enabled: true, email: 'o@x.co' } : { owner_user_id: 'owner' }),
      serviceInsert: async () => ({ id: 'd' }), serviceUpdate: async () => [], sendEmail: async (m) => { emails.push(m); return {}; }, sendPush } });
    return { emails, results };
  };
  const pushes = [];
  const ok = await run(async (m) => { pushes.push(m); return { sent: 1, devices: 1 }; });
  assert.deepEqual(ok.results.map((r) => `${r.channel}:${r.status}`), ['email:sent', 'push:sent']);
  assert.equal(pushes[0].userId, 'owner');
  assert.equal(pushes[0].url, '/automation-inbox.html?business=b&conversation=c');
  assert.doesNotMatch(JSON.stringify(pushes[0]), /private text/);
  const broken = await run(async () => { throw new Error('down'); });
  assert.equal(broken.emails.length, 1);
  assert.equal(alertPush('order_created', { reference: 7, customer: 'Ana' }, 'x.html').body, '#7 · Ana');
});
