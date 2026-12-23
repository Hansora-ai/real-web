import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

async function run({ platform = 'android', info, rejectPurchase = false }) {
  const calls = [];
  const store = new Map();
  const window = { Capacitor: {
    isNativePlatform: () => true, getPlatform: () => platform,
    Plugins: {
      AdMob: { requestConsentInfo: async () => { calls.push(['consent']); if (info instanceof Error) throw info; return info; } },
      HansoraMetaEvents: {
        enable: async () => { calls.push(['enable']); return { enabled: true }; },
        purchase: async (p) => { calls.push(['purchase', p]); if (rejectPurchase) throw new Error('x'); return { logged: true }; }
      }
    }
  } };
  vm.runInNewContext(read('web/app/meta-events.js'), { window, console: { warn() {} }, sessionStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) } });
  await new Promise((r) => setTimeout(r, 5));
  return { calls, meta: window.HansoraMetaEvents };
}
const names = (calls) => calls.map((c) => c[0]);

test('Meta starts only where no ad consent or privacy choice is required', async () => {
  assert.deepEqual(names((await run({ info: { status: 'NOT_REQUIRED', privacyOptionsRequirementStatus: 'NOT_REQUIRED' } })).calls), ['consent', 'enable']);
  for (const info of [
    { status: 'REQUIRED', privacyOptionsRequirementStatus: 'REQUIRED' },
    { status: 'OBTAINED', privacyOptionsRequirementStatus: 'REQUIRED' },
    { status: 'NOT_REQUIRED', privacyOptionsRequirementStatus: 'REQUIRED' },
    { status: 'UNKNOWN' }, new Error('offline')
  ]) assert.ok(!names((await run({ info })).calls).includes('enable'));
});

test('the iPhone app never uses Meta events', async () => {
  assert.deepEqual((await run({ platform: 'ios', info: { status: 'NOT_REQUIRED' } })).calls, []);
});

test('a purchase sends only the product, price and currency, and a failure never reaches the buyer', async () => {
  const ok = await run({ info: { status: 'NOT_REQUIRED' } });
  assert.equal(await ok.meta.purchase({ identifier: 'co.hansora.app.credits.900', price: 9.99, currencyCode: 'USD', title: 'x' }), true);
  assert.deepEqual(JSON.parse(JSON.stringify(ok.calls.at(-1))), ['purchase', { amount: 9.99, currency: 'USD', product: 'co.hansora.app.credits.900' }]);
  assert.equal(await ok.meta.purchase({ identifier: 'a', price: 0, currencyCode: 'USD' }), false);
  const bad = await run({ info: { status: 'NOT_REQUIRED' }, rejectPurchase: true });
  assert.equal(await bad.meta.purchase({ identifier: 'a', price: 1, currencyCode: 'USD' }), false);
});

test('everything automatic in the Meta SDK is off in the manifest, and no App Secret is in the app', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  for (const key of ['AutoInitEnabled', 'AutoLogAppEventsEnabled', 'AdvertiserIDCollectionEnabled', 'AutoLogMetaDataEnabled', 'AutoLogProductImprovementEnabled'])
    assert.match(manifest, new RegExp(`com\\.facebook\\.sdk\\.${key}" android:value="false"`));
  assert.doesNotMatch(read('android/app/src/main/res/values/strings.xml'), /name="facebook_app_secret"/i);
});

test('the Meta App ID and Client Token are filled in', () => {
  const strings = read('android/app/src/main/res/values/strings.xml');
  assert.match(strings, /name="facebook_app_id"[^>]*>\d{10,20}</);
  assert.match(strings, /name="facebook_client_token"[^>]*>[0-9a-f]{32}</);
});
