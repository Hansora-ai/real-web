// Free generations (rewarded ads): on in the Android app only (iPhone has no ad unit), and every entry goes through one switch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../web/' + p, import.meta.url), 'utf8');

test('the app switch for free generations is on only in the Android app', () => {
  assert.match(read('app/app-shim.js'), /var FREE_GEN_ON = native && Cap\.getPlatform\(\) === 'android';/);
});

test('the home banner starts hidden and only home.js can show it, through the switch', () => {
  assert.match(read('index.html'), /<div class="ah-free" id="ahFree" hidden><a class="ah-free-link" href="\/app\/free\.html">/);
  assert.match(read('app/home.js'), /window\.HansoraFreeGen\.visible\(\) && !bannerClosed\(\)\) \$\('ahFree'\)\.hidden = false/);
});

test('the menu items appear only through the same switch', () => {
  assert.match(read('app/app-shim.js'), /function addFreeGenLinks\(\) \{\n    if \(isAutomation \|\| !window\.HansoraFreeGen\.visible\(\)\) return;/);
});

test('the free generations page leaves at once while the feature is off', () => {
  assert.match(read('app/free.js'), /if \(!window\.HansoraFreeGen \|\| !window\.HansoraFreeGen\.visible\(\)\) \{ location\.replace\('\/index\.html'\); return; \}/);
});

test('the page never grants a reward itself: it only reads status and asks for a ticket', () => {
  const js = read('app/free.js').replace(/^\s*\/\/.*$/gm, '');
  const calls = [...js.matchAll(/call\('([a-z-]+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual([...new Set(calls)], ['free-gen-offer', 'free-gen-status']);
  assert.doesNotMatch(js, /free-gen-ssv|free_gen_grant|rest\/v1/);
});

test('the free create screen has the same lock and only uses its own server calls', () => {
  const js = read('app/free-create.js');
  assert.match(js, /if \(!window\.HansoraFreeGen \|\| !window\.HansoraFreeGen\.visible\(\)\) \{ location\.replace\('\/index\.html'\); return; \}/);
  const code = js.replace(/^\s*\/\/.*$/gm, '');
  const calls = [...code.matchAll(/api\.call\('([a-z-]+)/g)].map((m) => m[1]).sort();
  assert.deepEqual([...new Set(calls)], ['free-gen-check', 'free-gen-create', 'free-gen-status', 'sign-upload']);
  // The only direct requests: the photo upload to the link sign-upload gave, and (in a browser) downloading the
  // person's own finished result for Get.
  assert.deepEqual([...code.matchAll(/fetch\(([^,)]+)[,)]/g)].map((m) => m[1]), ['signed.uploadUrl', 'run.url']);
  assert.doesNotMatch(code, /free_gen_spend|free_gen_refund|rest\/v1|AdMob|Plugins/);
});

test('free generation asks for the AI consent first, like every other generation (Apple 5.1.2)', () => {
  const shim = read('app/app-shim.js');
  const re = new RegExp(shim.match(/return (\/\^\(run-[^\n]+\/)\.test\(f\);/)[1].slice(1, -1));
  assert.ok(re.test('free-gen-create'));
  assert.ok(!re.test('free-gen-status'));
});

test('both free pages load the shared server helper before their own script', () => {
  for (const page of ['app/free.html', 'app/free-create.html']) {
    const html = read(page);
    const sb = html.indexOf('supabase-js'), api = html.indexOf('/app/free-api.js'), own = html.indexOf(page.replace('.html', '.js').replace('app/', '/app/'));
    assert.ok(sb > 0 && sb < api && api < own, page);
  }
});
