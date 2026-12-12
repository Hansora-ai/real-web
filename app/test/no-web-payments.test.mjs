import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// Store rule (Apple 3.1.1 / 2.5.19, Google Play payments): the app never offers the website's own payments
// (cards via Dodo Payments, YooMoney, saved cards for auto top-up). Apple rejected build 9 for the auto top-up on
// the Profile page, which came back with a website sync. These checks fail if a sync brings such a path back
// without the app's guards.
const web = new URL('../web/', import.meta.url);
const read = path => readFileSync(new URL(path, web), 'utf8');
const pages = readdirSync(web).filter(f => f.endsWith('.html') && !/_(arm|ru)\.html$/.test(f));
const css = read('app/app.css');
const shim = read('app/app-shim.js');

test('every page loads the app shim and app styles (the payment guards live there)', () => {
  const missing = pages.filter(f => !/\/app\/app-shim\.js/.test(read(f)) || !/\/app\/app\.css/.test(read(f)))
    .filter(f => !/^(oauth|404|offline)/.test(f));
  assert.deepEqual(missing, []);
});

test('the shim blocks payment sites, the website home copy and auto top-up', () => {
  assert.match(shim, /PAY_SITE = .*dodopayments.*yoomoney/);
  assert.match(shim, /website-home\(\\\.html\)\?\$\/i\.test\(location\.pathname\)\) \{ location\.replace\('\/'\)/);
  assert.match(shim, /functions\\\/\(auto-topup\|creem-\)/);
  assert.match(shim, /PAY_SITE = .*creem/);
});

test('auto top-up and payment links are hidden in the app', () => {
  for (const sel of ['#autoTopupCard', '[data-auto-topup-slot]', 'a[href*="dodopayments.com"]', 'a[href*="yoomoney.ru"]', 'a[href*="website-home.html"]']) {
    assert.ok(css.includes(sel), `app.css hides ${sel}`);
  }
});

test('no page loads the website auto top-up widget', () => {
  assert.deepEqual(pages.filter(f => /auto-topup-widget\.js/.test(read(f))), []);
});

test('pages with website checkout links also load the store purchases (iap.js turns them into App Store / Google Play)', () => {
  const checkout = pages.filter(f => f !== 'website-home.html' && /checkout\.dodopayments\.com|yoomoney\.ru\/quickpay/.test(read(f)));
  const withoutIap = checkout.filter(f => !/\/app\/iap\.js/.test(read(f)) && !/automation-pricing\.js/.test(read(f)));
  assert.deepEqual(withoutIap, []);
});

test('no page loads website checkout or ad tracking scripts (Creem, auto top-up, OpenAI Ads pixel)', () => {
  assert.deepEqual(pages.filter(f => /creem-checkout\.js|oai-ads\.js|bzrcdn\.openai\.com/.test(read(f))), []);
});
