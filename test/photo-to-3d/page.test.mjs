import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';

process.env.SUPABASE_URL = 'https://supabase.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
process.env.SUPABASE_BUCKET = 'media';
process.env.KIE_API_KEY = 'kie-key';
process.env.CREEM_API_KEY = 'creem-key';
process.env.URL = 'https://hansora.co';
const { PRICES } = await import('../../public/photo-to-3d/prices.mjs');
const { TEXT } = await import('../../public/photo-to-3d/i18n.mjs');
const { localizedPage, PAGES } = await import('../../scripts/build-photo-to-3d-locales.mjs');
const options = await import('../../lib/photo-to-3d/options.mjs');
const { default: handler } = await import('../../netlify/functions/photo-to-3d.mjs');

const read = (name) => readFileSync(new URL(`../../public/${name}`, import.meta.url), 'utf8');
const PHOTO = 'https://supabase.test/storage/v1/object/public/media/images/user-uploads/2026/12/29/0011223344556677-photo-3d.jpg';

test('the page shows the same prices the server charges', () => {
  for (const quality of options.QUALITIES) {
    assert.equal(PRICES['4k'][quality], options.displayCredits({ quality, texture: true, texture_resolution: '4k' }));
    assert.equal(PRICES['8k'][quality], options.displayCredits({ quality, texture: true, texture_resolution: '8k' }));
    assert.equal(PRICES.off[quality], options.displayCredits({ quality, texture: false }));
  }
});

test('three languages: the same texts exist, and the built pages match the English page', () => {
  for (const lang of ['ru', 'hy']) assert.deepEqual(Object.keys(TEXT[lang]).sort(), Object.keys(TEXT.en).sort());
  const source = read('photo-to-3d.html');
  for (const [lang, suffix] of Object.entries(PAGES)) assert.equal(read(`photo-to-3d${suffix}.html`), localizedPage(source, lang), `run node scripts/build-photo-to-3d-locales.mjs (${lang})`);
});

test('the feature is in News, Top features and the Models page in every language, and its files exist', () => {
  for (const suffix of ['', '_ru', '_arm']) {
    const home = read(`index${suffix}.html`);
    assert.equal(home.split(`href="/photo-to-3d${suffix}.html"`).length - 1, 2, suffix);
    assert.match(read(`models${suffix}.html`), /href: '\/photo-to-3d\.html'/);
  }
  assert.match(read('header.js'), /href: '\/photo-to-3d\.html'/);
  for (const file of ['media/site/photo-to-3d-news.mp4', 'media/site/photo-to-3d-news-poster.jpg', 'media/features/photo-to-3d.mp4', 'media/features/photo-to-3d.webp', 'icons/photo-to-3d.svg', ...['grandpa', 'cat', 'dog', 'boy'].flatMap((n) => [`photo-to-3d/samples/${n}.glb`, `photo-to-3d/samples/${n}.webp`])]) {
    assert.ok(existsSync(new URL(`../../public/${file}`, import.meta.url)), file);
  }
});

// A small world behind fetch: sign-in, balance, Creem, KIE and the runs table.
function world({ decision = 'allow', credits = 50, user = 'user-1' } = {}) {
  const log = [], state = { credits, rows: [], log };
  const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input), method = init.method || 'GET', body = typeof init.body === 'string' ? JSON.parse(init.body || 'null') : null;
    if (url.includes('/auth/v1/user')) return reply({ id: user });
    if (method === 'HEAD') return new Response(null, { status: 200 });
    if (url.includes('creem.io')) { if (!url.includes('moderation')) return reply({}); log.push('moderate'); if (decision === 'down') return reply({}, 500); return reply({ id: 'mod_1', decision }); }
    if (url.includes('/rest/v1/profiles')) {
      if (method === 'PATCH') { log.push(body.credits < state.credits ? 'debit' : 'refund'); state.credits = body.credits; return reply([{ credits: body.credits }]); }
      return reply([{ credits: state.credits }]);
    }
    if (url.includes('/rest/v1/user_generations')) {
      if (method === 'POST') { const row = { id: '00000000-0000-4000-8000-000000000001', created_at: new Date().toISOString(), result_url: null, ...body }; state.rows.push(row); return reply([row]); }
      if (method === 'PATCH') { Object.assign(state.rows[0], body); return reply([state.rows[0]]); }
      state.listed = url; return reply(state.rows);
    }
    if (url.includes('createTask')) { log.push('kie'); state.kie = body; return reply({ code: 200, data: { taskId: 'task-1' } }); }
    return reply([]);
  };
  return state;
}
const call = (body, auth = 'Bearer t') => handler(new Request('https://hansora.co/.netlify/functions/photo-to-3d', { method: body ? 'POST' : 'GET', headers: auth ? { authorization: auth } : {}, body: body ? JSON.stringify(body) : undefined }));
const order = (extra = {}) => ({ photos: [{ view: 'front', url: PHOTO }], options: { quality: 'medium', texture: true, texture_resolution: '4k', file_format: 'glb', detail: '' }, credits: 72, ...extra });

test('a start is moderated by Creem, then charged once, then sent; the run is marked as made on the website', async () => {
  const w = world({ user: 'user-ok' });
  const response = await call(order());
  const data = await response.json();
  assert.equal(response.status, 200, JSON.stringify(data));
  assert.deepEqual(w.log.slice(0, 3), ['moderate', 'debit', 'kie']);
  assert.equal(w.credits, 42.8);
  assert.match(data.run_id, /^user-ok-web-3d-/);
  assert.equal(w.rows[0].meta.creem_moderation_id, 'mod_1');
  assert.equal(w.kie.input.front_image_url, PHOTO);
  assert.equal((await call(order())).status, 429, 'a double click does not start a second one');
  const listed = await (await call()).json();
  assert.match(w.listed, /user_id=eq\.user-ok/);
  assert.equal(listed.runs[0].status, 'working');
  assert.equal(JSON.stringify(listed).includes('task-1'), false);
});

test('nothing is charged or sent when Creem blocks, cannot be reached, or the balance, price, photo or sign-in is wrong', async () => {
  const cases = [
    [{ decision: 'deny', user: 'a' }, order(), 422, 'moderation_blocked'],
    [{ decision: 'flag', user: 'b' }, order(), 422, 'moderation_blocked'],
    [{ decision: 'down', user: 'c' }, order(), 503, 'unavailable'],
    [{ credits: 5, user: 'd' }, order(), 402, 'insufficient_credits'],
    [{ user: 'e' }, order({ credits: 10 }), 409, 'price_changed'],
    [{ user: 'f' }, order({ photos: [{ view: 'front', url: 'https://example.com/x.jpg' }] }), 400, 'photo_not_saved'],
    [{ user: 'g' }, order({ photos: [] }), 400, 'photo_missing'],
  ];
  for (const [settings, body, status, error] of cases) {
    const w = world(settings);
    const response = await call(body);
    assert.equal(response.status, status, error);
    assert.equal((await response.json()).error, error);
    assert.equal(w.log.includes('debit') || w.log.includes('kie'), false, error);
  }
  world();
  assert.equal((await call(order(), '')).status, 401);
});
