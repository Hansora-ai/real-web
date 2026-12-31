import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { decode, encode, HEAVY_FILES, HEAVY_FUNCTIONS, packError, remoteTask, runTask, workerSource } from '../../lib/cloudflare/heavy-tasks.mjs';
import { askContainer, backgroundJobs, heavyContainer, IDLE_MS } from '../../lib/cloudflare/objects.mjs';
import { createWorker } from '../../lib/cloudflare/worker.mjs';

const root = new URL('../../', import.meta.url);
class Base { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }
const storage = () => { const data = new Map(); let alarm = null; return { data, get: async (key) => data.get(key), put: async (key, value) => void data.set(key, value), deleteAll: async () => data.clear(), setAlarm: async (time) => { alarm = time; }, getAlarm: async () => alarm }; };

test('every ffmpeg and sharp step still exists in the code, and the Worker gets it without the video tool', async () => {
  for (const file of Object.keys(HEAVY_FILES)) {
    const source = workerSource(file, await readFile(new URL(file, root), 'utf8'));
    assert.doesNotMatch(source, /require\('[^']*ffmpeg-core\.js'\)/, file);
    for (const task of HEAVY_FILES[file].tasks) assert.match(source, new RegExp(`${task} = `), task);
  }
  assert.throws(() => workerSource('lib/henshin/inspect.cjs', 'async function renamed(){}'), /not found/);
});

test('ffmpeg is used nowhere else: new code that needs it must be added to heavy-tasks.mjs', async () => {
  const { glob } = await import('node:fs/promises');
  const users = [];
  for await (const file of glob('{lib,netlify/functions}/**/*.{js,cjs,mjs}', { cwd: root.pathname })) {
    if (!file.startsWith('lib/cloudflare/') && /withCore\s*\(|ffmpeg-core\.js'\)/.test(await readFile(new URL(file, root), 'utf8'))) users.push(file);
  }
  // mix.cjs and upscale.cjs only run inside HEAVY_FUNCTIONS (the finishing job and run-upscale).
  assert.deepEqual(users.sort(), ['lib/audio-production/mix.cjs', 'lib/henshin/inspect.cjs', 'lib/henshin/server-media.cjs', 'lib/kie/upscale.cjs', 'lib/reapi/launch.cjs']);
  for (const name of HEAVY_FUNCTIONS) assert.ok(await readFile(new URL(`netlify/functions/${name}.js`, root), 'utf8'));
});

test('a step asked from the container gives the same result, bytes, changed lists and errors', async () => {
  const steps = {
    inspectReferences: async (videos) => { videos[0] = 'new'; return 7; },
    convertImageForProviders: async (body) => ({ body: Buffer.from(body).reverse(), mime: 'image/png' }),
    inspectVideo: async () => { throw Object.assign(Error('Too long.'), { code: 'long', status: 400, permanent: true }); },
  };
  globalThis.hansoraHeavy = async (path, init) => {
    try { return new Response(encode(await runTask(async () => steps, decode(init.body)))); } catch (error) { return new Response(encode({ error: packError(error) })); }
  };
  const videos = ['old', 'same'];
  assert.equal(await remoteTask('lib/reapi/launch.cjs', 'inspectReferences')(videos, [], 'v', 'u'), 7);
  assert.deepEqual(videos, ['new', 'same']);
  const image = await remoteTask('lib/hansora-mcp/file-inputs.mjs', 'convertImageForProviders')(Buffer.from([1, 2, 3]), 'image/webp');
  assert.ok(Buffer.isBuffer(image.body)); assert.deepEqual([...image.body], [3, 2, 1]);
  await assert.rejects(remoteTask('lib/henshin/server-media.cjs', 'inspectVideo')('x'), { message: 'Too long.', code: 'long', status: 400, permanent: true });
  await assert.rejects(remoteTask('lib/henshin/server-media.cjs', 'store')('x'), /Unknown task/);
  delete globalThis.hansoraHeavy;
});

test('a background job answers at once, runs later and is tried three times at most', async () => {
  let runs = 0, fail = true; const seen = [];
  const Job = backgroundJobs(Base, async (request) => { runs += 1; seen.push(await request.text()); if (fail) throw Error('boom'); });
  const ctx = { storage: storage() }; const job = new Job(ctx, {});
  assert.equal((await job.fetch(new Request('https://a.dev/.netlify/functions/x-background', { method: 'POST', body: 'hi' }))).status, 202);
  assert.equal(runs, 0);
  const error = console.error; console.error = () => {};
  try { for (let i = 0; i < 5; i += 1) await job.alarm(); } finally { console.error = error; }
  assert.equal(runs, 3); assert.deepEqual(seen, ['hi', 'hi', 'hi']); assert.equal(ctx.storage.data.size, 0);
  fail = false; runs = 0; await job.fetch(new Request('https://a.dev/x', { method: 'POST', body: 'a' })); await job.alarm(); await job.alarm();
  assert.equal(runs, 1);
});

test('the container stays awake while it works, sleeps when it is quiet, and gets the secrets', async () => {
  let state = { active: 1, idleMs: IDLE_MS * 2 }, destroyed = 0, started, quiet, image = 'v2';
  const container = { images: { base: 'v2' }, inspect: async () => ({ image }), running: false, start(options) { started = options; this.running = true; }, setInactivityTimeout: async (ms) => { quiet = ms; }, monitor: async () => {}, destroy: async () => { destroyed += 1; }, getTcpPort: () => ({ fetch: async (url) => (url.endsWith('/idle') ? Response.json(state) : new Response(url)) }) };
  const box = new (heavyContainer(Base))({ container, storage: storage() }, { KEY: 'v', ASSETS: {} });
  assert.equal(await (await box.fetch(new Request('https://container/task'))).text(), 'http://container/task');
  assert.deepEqual(started, { image: 'v2', instance: 'standard-2', env: { KEY: 'v' }, enableInternet: true });
  assert.ok(quiet > 15 * 60_000, 'Cloudflare must not stop it during the longest job');
  await box.alarm(); assert.equal(destroyed, 0);
  state = { active: 0, idleMs: IDLE_MS }; await box.alarm(); assert.equal(destroyed, 1);
  state = { active: 0, idleMs: 0 }; await box.alarm(); assert.equal(destroyed, 1);
  image = 'v1'; await box.alarm(); assert.equal(destroyed, 2);
});

test('a container that does not come up is replaced once; then the work fails with a clear error', async () => {
  const run = async (good) => {
    let starts = 0, quiet;
    const container = { images: {}, running: false, start() { starts += 1; this.running = starts === good; }, setInactivityTimeout: async (ms) => { quiet = ms; }, monitor: async () => { if (starts !== good) throw Error('no image'); }, destroy: async () => {}, getTcpPort: () => ({ fetch: async () => Response.json({}) }) };
    const box = new (heavyContainer(Base))({ container, storage: storage() }, {});
    const error = console.error; console.error = () => {};
    try { return [(await box.fetch(new Request('https://container/task'))).status, starts]; } catch (problem) { return [problem.message, starts]; } finally { console.error = error; }
  };
  assert.deepEqual(await run(2), [200, 2]);
  assert.deepEqual(await run(0), ['The video container did not start: no image', 2]);
});

test('a full container passes the work to the next one', async () => {
  const asked = [];
  const ask = askContainer({ getByName: (name) => ({ fetch: async (request) => { asked.push([name, await request.text()]); return name === 'heavy-0' ? new Response('', { status: 503, headers: { 'x-busy': '1' } }) : new Response('ok'); } }) }, 2);
  assert.equal(await (await ask('/task', { method: 'POST', body: 'b' })).text(), 'ok');
  assert.deepEqual(asked, [['heavy-0', 'b'], ['heavy-1', 'b']]);
});

test('functions reach each other directly; visitors cannot reach the container or the job system', async () => {
  const real = globalThis.fetch; const direct = [];
  const worker = createWorker({ a: { load: async () => ({ default: async () => fetch('https://site.dev/.netlify/functions/b', { method: 'POST' }) }) } });
  const env = { URL: 'https://site.dev', SELF: { fetch: async (request) => { direct.push(request.url); return new Response('direct'); } } };
  try {
    assert.equal(await (await worker.fetch(new Request('https://site.dev/.netlify/functions/a'), env, { waitUntil() {} })).text(), 'direct');
    for (const path of ['/task', '/idle']) assert.equal((await worker.fetch(new Request(`https://site.dev${path}`), env, {})).status, 404);
  } finally { globalThis.fetch = real; }
  assert.deepEqual(direct, ['https://site.dev/.netlify/functions/b']);
});
