import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Video templates: static checks (drawing and MP4 export are checked in a real browser).
const web = fileURLToPath(new URL('../web/', import.meta.url));
const media = new URL('../../public/templates-media/', import.meta.url).pathname;
const { TEMPLATES } = await import(new URL('../web/app/templates/library.mjs', import.meta.url));

test('every template is complete: samples, music, preview, clip limits, text fields', () => {
  const ids = new Set();
  assert.ok(TEMPLATES.length >= 12);
  for (const t of TEMPLATES) {
    assert.ok(t.id && !ids.has(t.id), `unique id ${t.id}`); ids.add(t.id);
    assert.ok(t.name && t.category && typeof t.draw === 'function', t.id);
    assert.ok(t.min >= 1 && t.min === t.max && t.samples.length === t.max, `${t.id}: takes an exact number of clips, the same as its samples`);
    assert.ok(t.shot > 0 && t.intro >= 0 && t.outro >= 0, `${t.id}: timing`);
    assert.ok(existsSync(media + t.music), `${t.id}: music ${t.music}`);
    assert.ok(existsSync(`${media}previews/${t.id}.mp4`) && existsSync(`${media}previews/${t.id}.jpg`), `${t.id}: gallery preview`);
    for (const s of t.samples) assert.ok(existsSync(media + s), `${t.id}: sample ${s}`);
    const keys = new Set(t.fields.map((f) => f.key));
    assert.equal(keys.size, t.fields.length, `${t.id}: field keys are unique`);
    for (const [, key] of t.draw.toString().matchAll(/f\.v\.(\w+)/g)) assert.ok(keys.has(key), `${t.id}: text "${key}" has an edit field`);
  }
});

test('the automatic edit and the editor keep every clip inside its limits', async () => {
  const { newProject, timing, maxDur, MIN_DUR } = await import(new URL('../web/app/templates/project.mjs', import.meta.url));
  for (const t of TEMPLATES) {
    const items = t.samples.map((s) => (/\.mp4$/.test(s) ? { kind: 'video', duration: 5 } : { kind: 'image' }));
    const p = newProject(t, items), tm = timing(p);
    assert.equal(p.shots.length, t.samples.length);
    for (const s of p.shots) assert.ok(s.dur >= MIN_DUR && s.dur <= maxDur(s), `${t.id}: clip length ${s.dur}`);
    assert.ok(tm.total > 3 && tm.total < 30, `${t.id}: ${tm.total}s`);
  }
});

test('template media stays small enough for the app download', () => {
  let total = 0;
  const walk = (d) => readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(d + e.name + '/') : (total += statSync(d + e.name).size)));
  walk(media);
  assert.ok(total < 14e6, `templates media is ${(total / 1e6).toFixed(1)} MB`);
});

test('template fonts ship with the app and their licence', () => {
  const engine = readFileSync(web + 'app/templates/engine.mjs', 'utf8');
  const files = [...engine.matchAll(/'([a-z-]+-\d00-(?:normal|italic)\.woff2)'/g)].map((m) => m[1]);
  assert.ok(files.length >= 10);
  for (const f of files) assert.ok(existsSync(web + 'app/templates/fonts/' + f), f);
  const readme = readFileSync(web + 'app/templates/fonts/README.txt', 'utf8');
  for (const name of ['Anton', 'Caveat', 'Courier Prime', 'Playfair', 'Montserrat', 'Bebas Neue', 'Great Vibes']) assert.match(readme, new RegExp(name), name);
});

test('templates never send photos or videos to a server', () => {
  for (const f of ['app/templates.js', 'app/templates/engine.mjs', 'app/templates/export.mjs', 'app/templates/library.mjs', 'app/templates/media.mjs', 'app/templates/project.mjs']) {
    const src = readFileSync(web + f, 'utf8');
    assert.doesNotMatch(src, /XMLHttpRequest|sendBeacon|netlify\/functions|method:\s*['"]POST/i, f);
    for (const [, url] of src.matchAll(/fetch\(([^)]*)\)/g)) assert.doesNotMatch(url, /https?:/, `${f}: fetch only reads files inside the app`);
  }
});
