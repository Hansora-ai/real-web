import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { finishedPage, readToml } from '../../lib/cloudflare/pages.mjs';
import { backgroundJobs } from '../../lib/cloudflare/objects.mjs';
import { createSite, createWorker, isDue, toNetlifyRequest } from '../../lib/cloudflare/worker.mjs';

const seen = [];
const worker = createWorker({
  hello: { load: async () => ({ default: async (request, context) => { seen.push([request, context]); return new Response('hi'); } }) },
  plugin: { paths: ['/mcp'], load: async () => ({ default: async () => new Response('plugin') }) },
  'work-background': { background: true, load: async () => assert.fail('must not run') },
  sweep: { schedule: '*/5 * * * *', load: async () => assert.fail('must not run') },
});
const waited = [];
const get = (path, headers) => worker.fetch(new Request(`https://test.dev${path}`, { headers }), {}, { waitUntil: (p) => waited.push(p) });

test('functions answer at their Netlify address and at their own address', async () => {
  assert.equal(await (await get('/.netlify/functions/hello')).text(), 'hi');
  assert.equal(await (await get('/mcp')).text(), 'plugin');
  seen[0][1].waitUntil(Promise.resolve());
  assert.equal(waited.length, 1);
});

test('background functions become jobs, timers cannot be started from outside; unknown names are not found', async () => {
  const env = { JOBS: { newUniqueId: () => 'id', get: () => ({ fetch: async (request) => new Response(new URL(request.url).pathname, { status: 202 }) }) } };
  const queued = await worker.fetch(new Request('https://test.dev/.netlify/functions/work-background', { method: 'POST' }), env, {});
  assert.equal(queued.status, 202);
  for (const name of ['sweep', 'nothing', 'constructor', '__proto__']) assert.equal((await get(`/.netlify/functions/${name}`)).status, 404, name);
});

test('the visitor\'s address comes from Cloudflare; a faked Netlify header is dropped', () => {
  const headers = toNetlifyRequest(new Request('https://test.dev/', { headers: { 'cf-connecting-ip': '1.2.3.4', 'x-nf-client-connection-ip': '9.9.9.9', 'x-nf-event': 'schedule', 'x-forwarded-for': '9.9.9.9' } })).headers;
  assert.equal(headers.get('x-nf-client-connection-ip'), '1.2.3.4');
  assert.equal(headers.get('x-forwarded-for'), '1.2.3.4');
  assert.equal(headers.get('x-nf-event'), null);
});

test('links answer like on Netlify: other spellings, the retired editor, storage files and unknown pages', async () => {
  const site = createSite({ pages: ['/', '/models', '/answers/'], files: ['/models.html', '/Voice.mp3'], media: { '/media/x/': 'https://storage.dev/x/' } });
  const go = (path, init) => site(new Request(`https://test.dev${path}`, init), { ASSETS: { fetch: async (request) => new Response(new URL(request.url).pathname) } });
  for (const [from, to] of [['/Models?ref=A', '/models?ref=A'], ['/models/', '/models'], ['/index', '/'], ['/answers', '/answers/'], ['/video-edit_ru.html', '/henshin_ru.html?mode=edit']]) assert.equal((await go(from)).headers.get('location'), to, from);
  assert.equal(await (await go('/voice.MP3')).text(), '/Voice.mp3');
  for (const path of ['/nothing', '/%E0%A4%A']) assert.equal((await go(path)).status, 404, path);
  assert.equal((await go('/', { method: 'POST' })).status, 405);
  const real = globalThis.fetch; let sent;
  globalThis.fetch = async (url, init) => { sent = [url, init]; return new Response('file'); };
  try { await go('/media/x/a/b.mp4', { headers: { range: 'bytes=0-1', cookie: 'secret', authorization: 'secret' } }); } finally { globalThis.fetch = real; }
  assert.equal(sent[0], 'https://storage.dev/x/a/b.mp4');
  assert.deepEqual([...sent[1].headers.keys()], ['range']);
});

test('pages get the phone menu and link preview while building; netlify.toml rules are carried over', async () => {
  const html = '<!DOCTYPE html><html><head><title>A</title></head><body>x</body></html>';
  const page = await finishedPage(html, '/models.html');
  assert.match(page, /class="hs-bottom-nav"/); assert.match(page, /og:image/);
  assert.doesNotMatch(await finishedPage(html, '/automation.html'), /class="hs-bottom-nav"/);
  const { redirects, headers } = readToml(await readFile(new URL('../../netlify.toml', import.meta.url), 'utf8'));
  assert.ok(redirects.length > 50 && redirects.every(({ from, to, status }) => from && to && status));
  assert.ok(headers.length > 25 && headers.every((rule) => rule.for && Object.keys(rule.values).length));
  assert.equal(headers.find((rule) => rule.for === '/header.js').values['Cache-Control'], 'public, max-age=300, stale-while-revalidate=604800');
  assert.equal(headers.find((rule) => rule.for === '/business.html').values['X-Frame-Options'], 'DENY');
});

test('a file over 25 MB is stored compressed and served at its own address', async () => {
  const site = createSite({ files: ['/vendor/core.wasm.br'] });
  const env = { ASSETS: { fetch: async (request) => { assert.equal(new URL(request.url).pathname, '/vendor/core.wasm.br'); return new Response('packed', { headers: { etag: '"a"', 'content-type': 'application/octet-stream' } }); } } };
  const answer = await site(new Request('https://site.dev/vendor/core.wasm'), env);
  assert.equal(answer.status, 200); assert.equal(answer.headers.get('content-type'), 'application/wasm');
  assert.equal(answer.headers.get('content-encoding'), 'br'); assert.equal(answer.headers.get('etag'), '"a"');
  assert.equal((await site(new Request('https://site.dev/vendor/other.wasm'), env)).status, 404);
});

test('timers: nothing runs unless TIMERS allows it, and only at its own minute', async () => {
  const started = [];
  const env = (TIMERS) => ({ TIMERS, URL: 'https://test.dev', JOBS: { getByName: (name) => ({ fetch: async (request) => { started.push([name, request.headers.get('x-nf-event'), (await request.json()).next_run]); return new Response(null, { status: 202 }); } }) } });
  const at = (time) => ({ scheduledTime: Date.parse(time) });
  for (const off of [undefined, '', 'other']) await worker.scheduled(at('2027-01-01T10:05:00Z'), env(off));
  await worker.scheduled(at('2027-01-01T10:06:00Z'), env('all'));
  assert.deepEqual(started, []);
  await worker.scheduled(at('2027-01-01T10:05:00Z'), env('all'));
  await worker.scheduled(at('2027-01-01T10:10:00Z'), env('other, sweep'));
  assert.deepEqual(started, [['timer-sweep', 'schedule', '2027-01-01T10:06:00.000Z'], ['timer-sweep', 'schedule', '2027-01-01T10:11:00.000Z']]);
});

test('timer times are read like on Netlify (UTC); an unknown spelling is an error, not silence', () => {
  const due = (schedule, time) => isDue(schedule, Date.parse(`2027-01-01T${time}:00Z`));
  for (const [schedule, yes, no] of [['20 3 * * *', '03:20', '15:20'], ['7 * * * *', '22:07', '22:08'], ['*/2 * * * *', '01:04', '01:05'], ['*/1 * * * *', '01:05', null]]) {
    assert.equal(due(schedule, yes), true, schedule); if (no) assert.equal(due(schedule, no), false, schedule);
  }
  assert.throws(() => isDue('@daily', 0), /Unknown timer/);
});

test('a slow timer never runs beside itself; a crashed one waits for its next turn, a normal job is tried again', async () => {
  class Base { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }
  const make = (run) => { const data = new Map(); let alarm = null; return [new (backgroundJobs(Base, run))({ storage: { get: async (key) => data.get(key), put: async (key, value) => void data.set(key, value), setAlarm: async (time) => { alarm = time; }, deleteAll: async () => { data.clear(); alarm = null; } } }, {}), () => alarm]; };
  const ask = (timer) => new Request('https://test.dev/.netlify/functions/sweep', { method: 'POST', body: '{}', headers: timer ? { 'x-timer': '1' } : {} });
  let runs = 0;
  const [slow] = make(async () => { runs += 1; });
  assert.equal((await slow.fetch(ask(true))).status, 202); assert.equal((await slow.fetch(ask(true))).status, 409);
  await slow.alarm(); assert.equal(runs, 1); assert.equal((await slow.fetch(ask(true))).status, 202);
  for (const [timer, again] of [[true, false], [false, true]]) {
    const [job, alarm] = make(async () => { throw new Error('crash'); });
    await job.fetch(ask(timer)); await job.alarm(); assert.equal(alarm() !== null, again);
  }
});

test('www goes to the main address, with the page and its settings', async () => {
  const answer = await worker.fetch(new Request('https://www.test.dev/models?ref=A'), {}, {});
  assert.equal(answer.status, 301); assert.equal(answer.headers.get('location'), 'https://test.dev/models?ref=A');
  assert.equal((await worker.fetch(new Request('https://www.test.dev/mcp', { method: 'POST' }), {}, {})).status, 308);
});

test('every timer run leaves one line in the log, and a job that answers with an error does too', async () => {
  const answers = { good: 200, bad: 500 }, lines = [], real = { log: console.log, error: console.error };
  const jobs = createWorker(Object.fromEntries(Object.entries(answers).map(([name, status]) => [name, { schedule: '* * * * *', load: async () => ({ default: async () => new Response('why', { status }) }) }])));
  console.log = (...line) => lines.push(line.slice(0, 3)); console.error = (...line) => lines.push(line);
  try { for (const name of ['good', 'bad']) await jobs.runJob(new Request(`https://test.dev/.netlify/functions/${name}`, { method: 'POST' }), {}); } finally { Object.assign(console, real); }
  assert.deepEqual(lines, [['timer', 'good', 200], ['failed', 'bad', 500, 'why']]);
});
