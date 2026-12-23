import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASSETS, barMarkup, barStyles, buildInstantHeader } from '../../scripts/build-instant-header.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const publicDir = join(root, 'public');
const headerJs = readFileSync(join(publicDir, 'header.js'), 'utf8');
const headerCss = readFileSync(join(publicDir, 'header.css'), 'utf8');

test('the bar is made from header.js in each language and has no ids', () => {
  for (const [language, login, href] of [['en', 'Login', '/models.html'], ['ru', 'Войти', '/models_ru.html'], ['hy', 'Մուտք', '/models_arm.html']]) {
    const bar = barMarkup(headerJs, language);
    assert.match(bar, new RegExp(`data-bar="btnLoginSignup"[^>]*>${login}<`));
    assert.ok(bar.includes(`href="${href}"`));
    assert.doesNotMatch(bar, /\sid=|undefined|\$\{|mega/);
  }
  const css = barStyles(headerJs, headerCss);
  assert.match(css, /\.site-header \.nav-links\{/);
  assert.equal(css.split('{').length, css.split('}').length);
  assert.doesNotMatch(css, /#btn|#nav|mega/);
});

test('every page with the shared header gets one bar; other pages and markup stay as they are', () => {
  const dir = mkdtempSync(join(tmpdir(), 'instant-header-'));
  try {
    for (const name of readdirSync(publicDir)) if (/\.(html|js|css)$/.test(name)) cpSync(join(publicDir, name), join(dir, name));
    const { bars } = buildInstantHeader(dir);
    assert.ok(bars > 70);
    for (const name of readdirSync(publicDir).filter(n => n.endsWith('.html'))) {
      const before = readFileSync(join(publicDir, name), 'utf8');
      const after = readFileSync(join(dir, name), 'utf8');
      const count = after.split('<header class="site-header auth-checking"><div class="shell nav"><a class="brand"').length - 1;
      const expected = before.includes('id="sharedHeader"') && /header\.js"/.test(before) && /header\.css"/.test(before) && !/^caption-studio/.test(name);
      assert.equal(count, expected ? 1 : 0, name);
      const restored = after.replace(/<div id="sharedHeader"><style[\s\S]*?<\/header><\/div><script>[\s\S]*?<\/script>/, '<div id="sharedHeader"></div>');
      const plain = html => html.replace(/\.(js|css)\?v=[^"]*"/g, '.$1"');
      assert.equal(plain(restored), plain(before), name);
      assert.doesNotMatch(after, /(?:src|href)="(?:https:\/\/hansora\.co\/|\.?\/)?header\.(?:js|css)"/, name);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('only files with a hashed address may be kept by the browser, never payment scripts', () => {
  const toml = readFileSync(join(root, 'netlify.toml'), 'utf8');
  const cached = [...toml.matchAll(/for = "\/([^"]+)"\s+\[headers\.values\]\s+Cache-Control = "public, max-age=300/g)].map(m => m[1]).filter(n => !n.startsWith('automation-'));
  assert.deepEqual(cached.sort(), readdirSync(publicDir).filter(n => ASSETS.test(n)).sort());
  assert.ok(!cached.some(n => /creem|checkout|buy|dodo/.test(n)));
});
