// Free generations (rewarded ads) must stay OFF until every step (server checks, ads, rules) is ready.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../web/' + p, import.meta.url), 'utf8');

test('the app switch for free generations is off', () => {
  assert.match(read('app/app-shim.js'), /var FREE_GEN_ON = false;/);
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

test('step 1 grants nothing: no network calls and no ad plugin on the page yet', () => {
  const js = read('app/free.js').replace(/^\s*\/\/.*$/gm, ''); // code only, not comments
  assert.doesNotMatch(js, /fetch\(|XMLHttpRequest|AdMob|Plugins|functions\/v1/);
});

test('the free create screen has the same lock and does nothing on the network yet', () => {
  const js = read('app/free-create.js');
  assert.match(js, /if \(!window\.HansoraFreeGen \|\| !window\.HansoraFreeGen\.visible\(\)\) \{ location\.replace\('\/index\.html'\); return; \}/);
  assert.doesNotMatch(js.replace(/^\s*\/\/.*$/gm, ''), /fetch\(|XMLHttpRequest|AdMob|Plugins|functions\/v1/);
});
