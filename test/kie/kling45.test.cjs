// Kling 4.5 Preview (KIE): price, request shape, and nothing is charged when KIE does not start the video.
const test = require('node:test');
const assert = require('node:assert/strict');
const pricing = require('../../public/kling45-pricing.js');

process.env.KIE_API_KEY = 'kie-test';
process.env.SUPABASE_URL = 'https://db.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-test';
const { handler } = require('../../netlify/functions/run-kling-45.js');

function fakeWorld({ credits = 100, kie = { status: 200, body: { code: 200, msg: 'success', data: { taskId: 'task-45' } } } } = {}) {
  const world = { credits, rows: [], kieCalls: [], patches: [] };
  global.fetch = async (url, opt = {}) => {
    const u = String(url), method = (opt.method || 'GET').toUpperCase();
    const res = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    if (u.endsWith('/auth/v1/user')) return res(200, { id: 'user-1' });
    if (u.includes('api.kie.ai')) { world.kieCalls.push(JSON.parse(opt.body)); return res(kie.status, kie.body); }
    if (u.includes('/rest/v1/profiles')) {
      if (method === 'PATCH') { world.credits = JSON.parse(opt.body).credits; return res(200, [{ credits: world.credits }]); }
      return res(200, [{ credits: world.credits }]);
    }
    if (u.includes('/rest/v1/user_generations')) {
      if (method === 'POST') { const row = { id: `row-${world.rows.length + 1}`, ...JSON.parse(opt.body) }; world.rows.push(row); return res(201, [row]); }
      if (method === 'PATCH') { const meta = JSON.parse(opt.body).meta; world.patches.push(meta); world.rows.at(-1).meta = meta; return res(200, {}); }
      return res(200, []);
    }
    throw new Error(`unexpected ${method} ${u}`);
  };
  return world;
}
const call = (body) => handler({ httpMethod: 'POST', headers: { authorization: 'Bearer t' }, body: JSON.stringify({ uid: 'user-1', run_id: `run-${Math.random()}`, ...body }) });

test('price: KIE rate / 0.7, rounded up to a whole displayed credit', () => {
  assert.equal(pricing.quote({ resolution: '1080p', duration: 5 }).displayedCredits, 127);
  assert.equal(pricing.quote({ resolution: '1080p', duration: 10 }).displayedCredits, 253);
  assert.equal(pricing.quote({ resolution: '480p', duration: 10 }).displayedCredits, 63);
  assert.equal(pricing.quote({ resolution: '480p', duration: 3 }).internalCredits, 1.9);
  for (const resolution of ['480p', '1080p']) for (let duration = 3; duration <= 45; duration++) {
    const q = pricing.quote({ resolution, duration });
    assert.ok(1 - q.providerCostUSD / (q.displayedCredits / 100) >= 0.3 - 1e-9, `${resolution} ${duration}s keeps 30%`);
  }
  assert.throws(() => pricing.quote({ resolution: '720p', duration: 5 }));
  assert.throws(() => pricing.quote({ resolution: '1080p', duration: 46 }));
  assert.throws(() => pricing.quote({ resolution: '1080p', duration: 2 }));
});

test('text to video: documented fields only, charged after KIE accepts', async () => {
  const world = fakeWorld();
  const out = await call({ prompt: 'A cat dancing', resolution: '1080p', duration: 5, aspect_ratio: '9:16' });
  assert.equal(out.statusCode, 201);
  assert.deepEqual(world.kieCalls[0].model, 'kling-4.5-preview/text-to-video');
  assert.deepEqual(world.kieCalls[0].input, { prompt: 'A cat dancing', resolution: '1080p', duration: 5, aspect_ratio: '9:16' });
  assert.equal(world.credits, 87.3);
  assert.equal(world.rows[0].provider, 'Kling 4.5');
  assert.equal(world.rows[0].meta.status, 'processing');
  assert.equal(world.rows[0].meta.refund_amount, 12.7);
});

test('image to video: first and last frame, no aspect ratio', async () => {
  const world = fakeWorld();
  const out = await call({ prompt: 'Turn around', resolution: '480p', duration: 10, aspect_ratio: '16:9', first_frame_url: 'https://x/a.png', last_frame_url: 'https://x/b.png' });
  assert.equal(out.statusCode, 201);
  assert.equal(world.kieCalls[0].model, 'kling-4.5-preview/image-to-video');
  assert.deepEqual(world.kieCalls[0].input, { first_frame_url: 'https://x/a.png', last_frame_url: 'https://x/b.png', prompt: 'Turn around', resolution: '480p', duration: 10 });
  assert.equal(world.credits, 93.7);
});

test('KIE refuses inside an HTTP 200: the row is failed and nothing is charged', async () => {
  const world = fakeWorld({ kie: { status: 200, body: { code: 422, msg: 'invalid image' } } });
  const out = await call({ prompt: 'x', resolution: '1080p', duration: 5 });
  assert.equal(out.statusCode, 502);
  assert.equal(world.credits, 100);
  assert.equal(world.rows[0].meta.status, 'failed');
  assert.equal(world.rows[0].meta.charged, false);
});

test('not enough credits: no row, no KIE call; bad settings are refused before anything', async () => {
  const poor = fakeWorld({ credits: 1 });
  assert.equal((await call({ prompt: 'x', resolution: '1080p', duration: 5 })).statusCode, 402);
  assert.equal(poor.rows.length, 0); assert.equal(poor.kieCalls.length, 0);
  const world = fakeWorld();
  assert.equal((await call({ prompt: 'x', last_frame_url: 'https://x/b.png' })).statusCode, 400);
  assert.equal((await call({ prompt: 'x', resolution: '720p', duration: 5 })).statusCode, 400);
  assert.equal((await call({ prompt: 'x', resolution: '1080p', duration: 60 })).statusCode, 400);
  assert.equal(world.kieCalls.length, 0); assert.equal(world.rows.length, 0);
});
