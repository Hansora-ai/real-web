// Rewarded ads safety: test ads until we deliberately go live, mature ads excluded, iPhone app unchanged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const ads = read('web/app/free-ads.js');
const GOOGLE_TEST = { android: 'ca-app-pub-3940256099942544/5224354917', ios: 'ca-app-pub-3940256099942544/1712485313' };
const SAMPLE_APP_ID = 'ca-app-pub-3940256099942544~3347511713';
const androidAppId = (read('android/app/src/main/res/values/strings.xml').match(/name="admob_app_id">([^<]+)</) || [])[1];

test('Android has an AdMob app ID in the manifest (the SDK crashes without one)', () => {
  assert.match(read('android/app/src/main/AndroidManifest.xml'), /android:name="com\.google\.android\.gms\.ads\.APPLICATION_ID"\s+android:value="@string\/admob_app_id"/);
  assert.match(androidAppId || '', /^ca-app-pub-\d{16}~\d{10}$/);
});

test('test mode uses only Google\'s official test ad units; live mode never does', () => {
  const testMode = /var TEST = true;/.test(ads);
  assert.ok(testMode || /var TEST = false;/.test(ads));
  if (testMode) {
    assert.ok(ads.includes(`android: '${GOOGLE_TEST.android}'`) && ads.includes(`ios: '${GOOGLE_TEST.ios}'`));
  } else {
    assert.ok(!ads.includes('ca-app-pub-3940256099942544'), 'live mode must use Hansora\'s own ad units');
    assert.notEqual(androidAppId, SAMPLE_APP_ID, 'live mode needs Hansora\'s own AdMob app ID');
    const unit = (ads.match(/android: '([^']*)'/) || [])[1] || '';
    assert.match(unit, /^ca-app-pub-\d{16}\/\d{10}$/, 'Android needs a rewarded ad unit ID');
    assert.equal(unit.split('/')[0], androidAppId.split('~')[0], 'the ad unit must belong to the same AdMob account as the app');
  }
});

test('mature ads are excluded, and an ad only plays after Google\'s consent check allows it', () => {
  // Ads are capped at PG: no T or MA ads (gambling, alcohol, dating, sexual content).
  assert.match(ads, /maxAdContentRating: 'ParentalGuidance'/);
  assert.doesNotMatch(ads, /'Teen'|'MatureAudience'|maxAdContentRating: 'General'/);
  assert.match(ads, /if \(!consent \|\| !consent\.canRequestAds\) throw new Error\('consent_required'\)/);
  assert.match(ads, /ssv: \{ userId: userId, customData: offer \}/);
});

test('the iPhone app does not get the ad plugin yet', () => {
  const cfg = read('capacitor.config.ts');
  const list = (cfg.match(/includePlugins: \[([\s\S]*?)\]/) || [])[1] || '';
  assert.ok(list.includes('@revenuecat/purchases-capacitor'));
  assert.ok(!list.includes('admob'));
  assert.ok(!read('ios/App/CapApp-SPM/Package.swift').includes('admob'));
});

test('the app uses Hansora\'s own AdMob app ID, from the same account as hansora.co/app-ads.txt', () => {
  assert.notEqual(androidAppId, SAMPLE_APP_ID);
  const publisher = (readFileSync(new URL('../../public/app-ads.txt', import.meta.url), 'utf8').match(/^google\.com, pub-(\d{16}), DIRECT, f08c47fec0942fa0$/m) || [])[1];
  assert.ok(publisher, 'app-ads.txt must have the AdMob line');
  assert.equal(androidAppId.slice('ca-app-pub-'.length, 'ca-app-pub-'.length + 16), publisher);
});
