// Kid Cartoon is removed from the website (payment provider review, Dec 2026); the phone app keeps it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

process.env.KIE_API_KEY = 'kie-test';
process.env.SUPABASE_URL = 'https://db.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-test';
const { handler } = require('../../netlify/functions/run-kid-cartoon-seedance-2.js');
const root = path.join(__dirname, '../..');

test('website requests are refused before anything is read or charged; the app still reaches the tool', async () => {
  const calls = [];
  global.fetch = async (url) => { calls.push(String(url)); return new Response(JSON.stringify({}), { status: 401 }); };
  for (const origin of ['https://hansora.co', 'https://www.hansora.co']) {
    const out = await handler({ httpMethod: 'POST', headers: { origin, authorization: 'Bearer t' }, body: JSON.stringify({ uid: 'u', guardian_consent: true, image_urls: ['https://x/a.png'] }) });
    assert.equal(out.statusCode, 410);
    assert.equal(JSON.parse(out.body).error, 'tool_retired');
  }
  assert.equal(calls.length, 0);
  const app = await handler({ httpMethod: 'POST', headers: { authorization: 'Bearer t' }, body: JSON.stringify({ uid: 'u', run_id: 'r1', image_urls: ['https://x/a.png'] }) });
  assert.notEqual(app.statusCode, 410);
  assert.ok(calls.length > 0, 'the app request goes on to sign-in checks');
});

test('no website page or menu links to Kid Cartoon; its pages are notices', () => {
  const files = ['public/header.js', 'netlify/edge-functions/inject-bottom-nav-inline.js',
    ...['', '_ru', '_arm'].flatMap((s) => [`public/models${s}.html`, `public/index${s}.html`])];
  for (const file of files) assert.doesNotMatch(fs.readFileSync(path.join(root, file), 'utf8'), /kid-cartoon/, file);
  for (const s of ['', '_ru', '_arm']) {
    const page = fs.readFileSync(path.join(root, `public/kid-cartoon${s}.html`), 'utf8');
    assert.match(page, /noindex/);
    assert.doesNotMatch(page, /run-kid-cartoon|<script/);
  }
  const home = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
  assert.match(home, /home-feature-card" href="\/video-relight\.html"/);
  assert.match(home, /home-feature-card" href="\/audio\.html\?tool=sound-effects"/);
});
