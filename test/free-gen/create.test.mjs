import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'https://proj.supabase.co';
const { handler: create, readInput } = await import('../../netlify/functions/free-gen-create.mjs');
const { handler: check } = await import('../../netlify/functions/free-gen-check.mjs');
const { moderateFreeGeneration } = await import('../../lib/free-gen/moderation.mjs');
const aireiter = (await import('../../lib/free-gen/aireiter.cjs')).default;

const USER = { id: '11111111-1111-1111-1111-111111111111' };
const PHOTO = 'https://proj.supabase.co/storage/v1/object/public/uploads/a.png';
const post = (body) => ({ httpMethod: 'POST', headers: {}, body: JSON.stringify(body) });
const good = { kind: 'image', prompt: 'a red fox in snow', run_id: 'fg-12345678', aspect_ratio: '9:16', image_urls: [PHOTO] };

function harness({ spend = { ok: true }, moderation = { ok: true }, submitError = null, existing = null } = {}) {
  const calls = [];
  const deps = {
    supabaseUrl: 'https://proj.supabase.co',
    authenticate: async () => USER,
    moderate: async (input) => { calls.push(['moderate', input]); return moderation; },
    request: async (path, opts = {}) => {
      if (path.includes('/rpc/')) { calls.push([path.split('/rpc/')[1], opts.body]); return path.endsWith('free_gen_spend') ? spend : { ok: true }; }
      calls.push(['select']); return existing ? [existing] : [];
    },
    insert: async (table, value) => { calls.push(['insert', value]); return { id: 'row-1' }; },
    update: async (table, query, value) => { calls.push(['update', value.meta.status]); return []; },
    submitImage: async (payload) => { calls.push(['submitImage', payload]); if (submitError) throw submitError; return { id: 'task-1' }; },
    submitVideo: async (input) => { calls.push(['submitVideo', input]); return { id: input.runId }; }
  };
  return { deps, calls, names: () => calls.map((c) => c[0]) };
}

test('input: only our own storage photos, limits per kind, safe run ids', () => {
  assert.equal(readInput({ ...good, image_urls: ['https://evil.example/a.png'] }, 'https://proj.supabase.co').error, 'invalid_photo');
  assert.equal(readInput({ ...good, image_urls: ['https://proj.supabase.co/storage/v1/object/public/../x'] }, 'https://proj.supabase.co').error, 'invalid_photo');
  assert.equal(readInput({ ...good, image_urls: [PHOTO, PHOTO, PHOTO, PHOTO, PHOTO] }, 'https://proj.supabase.co').error, 'too_many_photos');
  assert.equal(readInput({ ...good, kind: 'video', image_urls: [PHOTO, PHOTO] }, 'https://proj.supabase.co').error, 'too_many_photos');
  assert.equal(readInput({ ...good, run_id: 'a b' }, 'https://proj.supabase.co').error, 'invalid_run_id');
  assert.equal(readInput({ ...good, prompt: '  ' }, 'https://proj.supabase.co').error, 'prompt_required');
  assert.equal(readInput({ ...good, prompt: 'x'.repeat(2001) }, 'https://proj.supabase.co').error, 'prompt_too_long');
  assert.equal(readInput({ ...good, aspect_ratio: 'auto' }, 'https://proj.supabase.co').aspectRatio, null);
});

test('happy path: content check, then spend, then row, then Muse Image; never charges credits', async () => {
  const h = harness();
  const res = await create(post(good), h.deps);
  assert.equal(res.statusCode, 201);
  assert.deepEqual(h.names(), ['select', 'moderate', 'free_gen_spend', 'insert', 'submitImage', 'update']);
  const row = h.calls.find((c) => c[0] === 'insert')[1];
  assert.equal(row.meta.free_gen, true);
  assert.equal(row.meta.provider_api, 'reapi-image');
  assert.equal(row.meta.refund_amount, 0);
  assert.equal('charged' in row.meta, false);
  assert.deepEqual(h.calls.find((c) => c[0] === 'submitImage')[1], { model: 'muse-image', prompt: good.prompt, n: 1, aspect_ratio: '9:16', image_urls: [PHOTO] });
  assert.equal(JSON.parse(res.body).cost, 0);
});

test('blocked or unchecked content spends nothing', async () => {
  for (const moderation of [{ ok: false, status: 422, message: 'blocked' }, { ok: false, status: 503, message: 'down' }]) {
    const h = harness({ moderation });
    const res = await create(post(good), h.deps);
    assert.equal(res.statusCode, moderation.status);
    assert.equal(h.names().includes('free_gen_spend'), false);
    assert.equal(h.names().includes('submitImage'), false);
  }
});

test('empty balance: nothing is sent to the provider', async () => {
  const h = harness({ spend: { ok: false, reason: 'none_left' } });
  const res = await create(post(good), h.deps);
  assert.equal(res.statusCode, 409);
  assert.equal(JSON.parse(res.body).error, 'none_left');
  assert.equal(h.names().includes('submitImage'), false);
});

test('provider refuses: the free image is given back and the row closed', async () => {
  const h = harness({ submitError: Object.assign(Error('nope'), { rejected: true }) });
  const res = await create(post(good), h.deps);
  assert.equal(res.statusCode, 502);
  assert.ok(h.names().includes('free_gen_refund'));
  assert.deepEqual(h.calls.filter((c) => c[0] === 'update').map((c) => c[1]), ['failed']);
});

test('the same tap twice spends once', async () => {
  const h = harness({ existing: { id: 'row-1', meta: { free_gen: true, status: 'processing' } } });
  const res = await create(post(good), h.deps);
  assert.equal(JSON.parse(res.body).already_submitted, true);
  assert.deepEqual(h.names(), ['select']);
});

test('a paid run id can never be reused as a free one', async () => {
  const h = harness({ existing: { id: 'row-9', meta: { charged: 'true' } } });
  const res = await create(post(good), h.deps);
  assert.equal(res.statusCode, 409);
});

test('video goes to AIReiter with our run id as its task id', async () => {
  const h = harness();
  const res = await create(post({ ...good, kind: 'video' }), h.deps);
  assert.equal(res.statusCode, 201);
  assert.equal(JSON.parse(res.body).task_id, good.run_id);
});

test('signed out: 401 and nothing else', async () => {
  const h = harness();
  h.deps.authenticate = async () => null;
  const res = await create(post(good), h.deps);
  assert.equal(res.statusCode, 401);
  assert.deepEqual(h.names(), []);
});

function checkHarness(rowsSeq, kieBody = { ok: false, status: 'pending' }, now = Date.parse('2026-12-12T10:05:00Z')) {
  const calls = [];
  let i = 0;
  const deps = {
    authenticate: async () => USER,
    now: () => now,
    request: async (path, opts = {}) => {
      if (path.includes('/rpc/')) { const name = path.split('/rpc/')[1]; calls.push(name); return name === 'free_gen_status' ? { images: 3, videos: 0 } : { ok: true }; }
      return [rowsSeq[Math.min(i++, rowsSeq.length - 1)]];
    },
    update: async () => { calls.push('update'); return []; },
    kieCheck: async () => { calls.push('kie'); return { body: JSON.stringify(kieBody) }; }
  };
  return { deps, calls };
}
const get = { httpMethod: 'GET', headers: {}, queryStringParameters: { run_id: 'fg-12345678' } };
const base = { id: 'row-1', kind: 'image', created_at: '2026-12-12T10:00:00Z', result_url: null, meta: { free_gen: true, status: 'processing' } };

test('check: still working stays pending and settles nothing', async () => {
  const h = checkHarness([base]);
  assert.equal(JSON.parse((await check(get, h.deps)).body).status, 'pending');
  assert.deepEqual(h.calls, ['kie']);
});

test('check: finished is settled once and shows the saved file', async () => {
  const done = { ...base, result_url: 'https://proj.supabase.co/storage/v1/object/public/generation-history/x.webp', meta: { free_gen: true, status: 'done' } };
  const h = checkHarness([base, done], { ok: true, status: 'done' });
  const body = JSON.parse((await check(get, h.deps)).body);
  assert.equal(body.status, 'done');
  assert.equal(body.url, done.result_url);
  assert.deepEqual(h.calls, ['kie', 'free_gen_settle', 'free_gen_status']);
});

test('check: blocked result gives the image back', async () => {
  const blocked = { ...base, meta: { free_gen: true, status: 'failed', error_code: 'CONTENT_POLICY_BLOCKED' } };
  const h = checkHarness([base, blocked], { ok: false, status: 'blocked' });
  const body = JSON.parse((await check(get, h.deps)).body);
  assert.equal(body.status, 'blocked');
  assert.ok(h.calls.includes('free_gen_refund'));
});

test('check: stuck too long is closed and given back', async () => {
  const failed = { ...base, meta: { free_gen: true, status: 'failed', error: 'timed_out' } };
  const h = checkHarness([base, failed], undefined, Date.parse('2026-12-12T10:30:00Z'));
  const body = JSON.parse((await check(get, h.deps)).body);
  assert.equal(body.status, 'failed');
  // The provider is asked one last time first: it may have finished while the page was closed.
  assert.deepEqual(h.calls.slice(0, 3), ['kie', 'update', 'free_gen_refund']);
});

test('check: someone else\'s or a paid row is not found', async () => {
  const h = checkHarness([{ ...base, meta: { status: 'processing', charged: 'true' } }]);
  assert.equal((await check(get, h.deps)).statusCode, 404);
});

test('moderation fails closed without a key', async () => {
  const result = await moderateFreeGeneration({ prompt: 'a cat' }, { env: {} });
  assert.equal(result.ok, false);
});

test('aireiter: unclear answers stay pending, both documented video fields work', async () => {
  process.env.AIREITER_API_KEY = 'test';
  const reply = (data) => async () => ({ ok: true, json: async () => ({ data }) });
  assert.deepEqual(await aireiter.state('fg-1', reply({ out_task_id: 'fg-1', status: 'completed', output: [{ video: 'https://a/v.mp4' }] })), { done: true, urls: ['https://a/v.mp4'] });
  assert.deepEqual(await aireiter.state('fg-1', reply({ out_task_id: 'fg-1', status: 'completed', output: [{ url: 'https://a/u.mp4' }] })), { done: true, urls: ['https://a/u.mp4'] });
  assert.deepEqual(await aireiter.state('fg-1', reply({ out_task_id: 'fg-1', status: 'completed', output: [] })), { pending: true });
  assert.deepEqual(await aireiter.state('fg-1', reply({ out_task_id: 'other', status: 'completed', output: [{ video: 'https://a/v.mp4' }] })), { pending: true });
  assert.equal((await aireiter.state('fg-1', reply({ out_task_id: 'fg-1', status: 'failed' }))).failed, true);
  delete process.env.AIREITER_API_KEY;
});
