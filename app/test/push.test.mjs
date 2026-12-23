import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const code = readFileSync(new URL('../web/app/push.js', import.meta.url), 'utf8');
const tick = () => new Promise((r) => setTimeout(r, 15));
async function run({ ready = true, permission = 'prompt', signedIn = true, path = '/index.html', saved = '', platform = 'android' } = {}) {
  const calls = [], posts = [], on = {}, store = new Map();
  if (signedIn) store.set('sb-x-auth-token', JSON.stringify({ access_token: 'jwt', user: { id: 'u' } }));
  if (saved) store.set('hansora.push.saved', saved);
  const location = { pathname: path, href: '' };
  const window = { Capacitor: { isNativePlatform: () => true, getPlatform: () => platform, Plugins: {
    HansoraPushSetup: { ready: async () => ({ ready }) },
    PushNotifications: { createChannel: async () => {}, register: async () => { calls.push('register'); on.registration({ value: 'address' }); },
      checkPermissions: async () => ({ receive: permission }), requestPermissions: async () => { calls.push('ask'); return { receive: 'granted' }; }, addListener: (n, f) => { on[n] = f; } } } },
    fetch: async (url, o) => { posts.push([url, o]); return { ok: true }; } };
  vm.runInNewContext(code, { window, location, console: { warn() {} }, setTimeout: (f) => setTimeout(f, 0), localStorage: { get length() { return store.size; }, key: (i) => [...store.keys()][i], getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) } });
  await tick();
  return { calls, posts, on, window, location, store };
}

test('never asks at start; asks once after a creation starts, then saves the phone', async () => {
  const a = await run();
  assert.deepEqual(a.calls, []);
  await a.window.fetch('https://hansora.co/.netlify/functions/run-veo', { method: 'POST' }); await tick();
  assert.deepEqual(a.calls, ['ask', 'register']);
  assert.ok(a.posts.some(([u, o]) => /app-push-device/.test(u) && o.headers.Authorization === 'Bearer jwt'));
  await a.window.fetch('/.netlify/functions/run-veo', { method: 'POST' }); await tick();
  assert.equal(a.calls.filter((c) => c === 'ask').length, 1);
});

test('stays off without Firebase, without sign-in and on iPhone', async () => {
  for (const o of [{ ready: false, permission: 'granted' }, { signedIn: false, permission: 'granted' }, { platform: 'ios', permission: 'granted' }]) assert.deepEqual((await run(o)).calls, []);
});

test('after sign-out the phone is forgotten; a tap opens only the app\'s own pages', async () => {
  const out = await run({ signedIn: false, saved: 'u|address|2026-12-23' });
  assert.equal(JSON.parse(out.posts[0][1].body).remove, true);
  const a = await run();
  const tap = (url) => { a.location.href = ''; a.on.pushNotificationActionPerformed({ notification: { data: { url } } }); return a.location.href; };
  assert.equal(tap('/automation-inbox.html?business=b&conversation=c'), '/automation-inbox.html?business=b&conversation=c');
  for (const bad of ['https://evil.example/a.html', '//evil.example/a.html', 'javascript:alert(1)']) assert.equal(tap(bad), '');
});
