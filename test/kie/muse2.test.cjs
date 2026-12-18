// Muse Video 2 on KIE: price, request shape (references, first frame), and nothing is charged when KIE refuses.
const test = require('node:test');
const assert = require('node:assert/strict');
const pricing = require('../../public/muse2-pricing.js');

process.env.KIE_API_KEY = 'kie-test';
process.env.SUPABASE_URL = 'https://db.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-test';
const { handler } = require('../../netlify/functions/run-muse-video-2.js');

function fakeWorld({ credits = 100, kie = { status: 200, body: { code: 200, msg: 'success', data: { taskId: 'task-muse' } } } } = {}) {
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

test('price: $0.03 per second / 0.7, rounded up to a whole displayed credit; 720p, 4-30 s', () => {
  for (const [seconds, shown] of [[4, 18], [5, 22], [10, 43], [15, 65], [30, 129]]) {
    const q = pricing.quote({ duration: seconds });
    assert.equal(q.displayedCredits, shown); assert.equal(q.internalCredits, shown / 10);
  }
  for (let duration = 4; duration <= 30; duration++) {
    const q = pricing.quote({ duration });
    assert.ok(1 - q.providerCostUSD / (q.displayedCredits / 100) >= 0.3 - 1e-9, `${duration}s keeps 30%`);
  }
  assert.throws(() => pricing.quote({ duration: 3 })); assert.throws(() => pricing.quote({ duration: 31 }));
  assert.throws(() => pricing.quote({ duration: 5, resolution: '1080p' }));
});

test('text and references: documented fields only, safety filter on, charged after KIE accepts', async () => {
  const world = fakeWorld();
  const out = await call({ prompt: 'Restyle @Video1 as anime with @Image1', duration: 10, aspect_ratio: '9:16', expected_credits: 43,
    reference_image_urls: ['https://x/a.png'], reference_video_urls: ['https://x/v.mp4'], reference_audio_urls: ['https://x/s.mp3'] });
  assert.equal(out.statusCode, 201, out.body);
  assert.equal(world.kieCalls[0].model, 'muse/video-2-0');
  assert.deepEqual(world.kieCalls[0].input, { prompt: 'Restyle @Video1 as anime with @Image1', ratio: '9:16', resolution: '720p', duration: 10,
    reference_images: ['https://x/a.png'], reference_videos: ['https://x/v.mp4'], reference_audios: ['https://x/s.mp3'], nsfw_checker: true });
  assert.match(world.kieCalls[0].callBackUrl, /kie-check\?uid=user-1&run_id=/);
  assert.equal(world.credits, 95.7);
  assert.equal(world.rows[0].provider, 'Muse Video 2');
  assert.equal(world.rows[0].meta.source, 'kie');
  assert.equal(world.rows[0].meta.refund_amount, 4.3);
  assert.deepEqual(world.rows[0].meta.reference_video_urls, ['https://x/v.mp4']);
});

test('a first frame becomes @Image1 and the prompt says so; unknown ratios fall back to auto', async () => {
  const world = fakeWorld();
  const out = await call({ prompt: 'The knight walks', duration: 5, aspect_ratio: '3:2', first_frame_url: 'https://x/f.png', image_urls: ['https://x/a.png'] });
  assert.equal(out.statusCode, 201, out.body);
  assert.deepEqual(world.kieCalls[0].input.reference_images, ['https://x/f.png', 'https://x/a.png']);
  assert.equal(world.kieCalls[0].input.prompt, 'Use @Image1 as the first frame. The knight walks');
  assert.equal(world.kieCalls[0].input.ratio, 'auto');
  assert.equal(world.credits, 97.8);
});

test('KIE refuses inside an HTTP 200: the row is failed and nothing is charged', async () => {
  const world = fakeWorld({ kie: { status: 200, body: { code: 422, msg: 'reference videos too long' } } });
  const out = await call({ prompt: 'x', duration: 5 });
  assert.equal(out.statusCode, 502);
  assert.equal(world.credits, 100);
  assert.equal(world.rows[0].meta.status, 'failed');
  assert.equal(world.rows[0].meta.charged, false);
});

test('refused before anything: no credits, no prompt, too many references, a stale price, bad settings', async () => {
  const poor = fakeWorld({ credits: 1 });
  assert.equal((await call({ prompt: 'x', duration: 10 })).statusCode, 402);
  assert.equal(poor.rows.length, 0); assert.equal(poor.kieCalls.length, 0);
  const world = fakeWorld();
  assert.equal((await call({ duration: 5 })).statusCode, 400);
  assert.equal((await call({ prompt: 'x', reference_video_urls: Array(6).fill('https://x/v.mp4') })).statusCode, 400);
  assert.equal((await call({ prompt: 'x', image_urls: Array(21).fill('https://x/a.png') })).statusCode, 400);
  assert.equal((await call({ prompt: 'x', duration: 10, expected_credits: 18 })).statusCode, 409);
  assert.equal((await call({ prompt: 'x', resolution: '1080p', duration: 5 })).statusCode, 400);
  assert.equal((await call({ prompt: 'x', duration: 31 })).statusCode, 400);
  assert.equal(world.kieCalls.length, 0); assert.equal(world.rows.length, 0);
});
