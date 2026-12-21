import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Video templates: static checks (the drawing and MP4 export are checked in a real browser).
const web = fileURLToPath(new URL('../web/', import.meta.url));
const { TEMPLATES } = await import(new URL('../web/app/templates/library.mjs', import.meta.url));

test('every template is complete and stays inside the 1080x1920 video', () => {
  const ids = new Set();
  for (const t of TEMPLATES) {
    assert.ok(t.id && !ids.has(t.id), `unique id ${t.id}`); ids.add(t.id);
    assert.ok(t.name && t.duration > 0 && t.duration <= 15, t.id);
    const keys = new Set(t.fields.map((f) => f.key));
    for (const l of t.layers) {
      if (l.key) assert.ok(keys.has(l.key), `${t.id}: text "${l.key}" has an edit field`);
      if (l.type === 'photo') {
        assert.ok(t.slots.includes(l.slot), `${t.id}: ${l.slot} is a slot`);
        assert.ok(l.x >= 0 && l.y >= 0 && l.x + l.w <= 1080 && l.y + l.h <= 1920, `${t.id}: ${l.slot} inside the video`);
      }
    }
    for (const s of t.slots) assert.ok(t.layers.some((l) => l.type === 'photo' && l.slot === s), `${t.id}: ${s} is drawn`);
  }
});

test('template fonts ship with the app and their licence', () => {
  const engine = readFileSync(web + 'app/templates/engine.mjs', 'utf8');
  for (const [, file] of engine.matchAll(/'([a-z-]+-\d00-(?:normal|italic)\.woff2)'/g)) assert.ok(existsSync(web + 'app/templates/fonts/' + file), file);
  assert.ok(existsSync(web + 'app/templates/fonts/OFL.txt'));
  assert.ok(existsSync(web + 'app/templates/fonts/README.txt'));
});

test('templates never send photos to a server', () => {
  for (const f of ['app/templates.js', 'app/templates/engine.mjs', 'app/templates/export.mjs', 'app/templates/library.mjs'])
    assert.doesNotMatch(readFileSync(web + f, 'utf8'), /fetch\(|XMLHttpRequest|sendBeacon|netlify\/functions/, f);
});
