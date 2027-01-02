// Kling Motion Control is charged by the length Hansora measures, not by the length the request names.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
process.env.SUPABASE_URL = 'https://db.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
process.env.KIE_API_KEY = 'kie-key';
const media = require('../../lib/henshin/server-media.cjs');
const realInspect = media.inspectVideo;
const runner = require('../../netlify/functions/run-kling-motion-control.js');
const UID = '11111111-1111-1111-1111-111111111111';
const VIDEO = 'https://db.test/storage/v1/object/public/video/clip.mp4';
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function world({ credits = 50, seconds = null, file = null } = {}) {
  const state = { credits, rows: [], kie: [], fetched: [] };
  media.inspectVideo = seconds === null ? realInspect : async (url) => ({ seconds, url });
  globalThis.fetch = async (url, options = {}) => {
    const href = String(url), method = options.method || 'GET';
    state.fetched.push(href);
    if (href.endsWith('/auth/v1/user')) return reply(200, { id: UID });
    if (href === VIDEO && file) return new Response(file);
    if (href.includes('/jobs/createTask')) { state.kie.push(JSON.parse(options.body)); return reply(200, { code: 200, data: { taskId: 'task_motion_1' } }); }
    if (href.includes('/rest/v1/profiles')) {
      if (method === 'PATCH') state.credits = JSON.parse(options.body).credits;
      return reply(200, [{ credits: state.credits }]);
    }
    if (href.includes('/rest/v1/user_generations')) {
      if (method === 'POST') { const row = { id: 'row-1', ...JSON.parse(options.body) }; state.rows.push(row); return reply(201, [row]); }
      if (method === 'PATCH') { Object.assign(state.rows[0], JSON.parse(options.body)); return reply(200, []); }
      return reply(200, state.rows);
    }
    throw new Error(`unexpected fetch ${href}`);
  };
  return state;
}
const call = async (body) => {
  const res = await runner.handler({ httpMethod: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer token' },
    body: JSON.stringify({ uid: UID, run_id: 'run-motion-1', videoUrl: VIDEO, imageUrl: 'https://db.test/a.png', resolution: '720p', duration_seconds: 13, ...body }) });
  return { status: res.statusCode, ...JSON.parse(res.body) };
};
const nothingHappened = (state) => { assert.equal(state.kie.length, 0); assert.equal(state.credits, 50); assert.equal(state.rows.length, 0); };

test('the cheat: a 13 second video sent as 1 second is refused with the real price, nothing starts or is charged', async () => {
  const state = world({ seconds: 13.05 });
  const res = await call({ duration_seconds: 1, motionModel: 'kling30' });
  assert.equal(res.status, 409);
  assert.equal(res.submitted, false);
  assert.equal(res.displayed_credits, 169);
  assert.match(res.error, /13 seconds long, so the price is 169 credits/);
  nothingHappened(state);
});

test('an honest request pays the same as before, and never more than the real length', async () => {
  for (const [seconds, claimed, motionModel, resolution, cost] of [
    [12.4, 13, 'kling26', '720p', 9.1], [13.02, 14, 'kling26', '720p', 9.1], [10, 10, 'kling30', '1080p', 18],
    [30.03, 30, 'kling26', '720p', 21], [4.2, 30, 'kling26', '1080p', 6], [5.6, 5, 'kling26', '720p', 4.2],
  ]) {
    const state = world({ seconds });
    const res = await call({ duration_seconds: claimed, motionModel, resolution });
    assert.equal(res.submitted, true, `${seconds} s: ${res.error}`);
    assert.equal(Number((50 - state.credits).toFixed(1)), cost, `${seconds} s`);
    assert.equal(res.debited, cost);
    assert.equal(state.kie.length, 1);
    assert.deepEqual(state.kie[0].input.video_urls, [VIDEO]);
    assert.equal(state.rows[0].meta.charged_cost, cost);
  }
});

test('a video on another site cannot be measured, so it is refused and never opened', async () => {
  const state = world();
  const res = await call({ videoUrl: 'https://some-name.trycloudflare.com/motion_13s.mp4', duration_seconds: 1 });
  assert.equal(res.submitted, false);
  assert.match(res.error, /upload the video to Hansora/);
  assert.ok(!state.fetched.some((url) => url.includes('trycloudflare')));
  nothingHappened(state);
});

test('a real file is measured by Hansora; a broken file and a too long video start nothing', async () => {
  const file = fs.readFileSync(new URL('../henshin/fixtures/source.mp4', import.meta.url));
  const real = world({ file });
  const cheat = await call({ duration_seconds: 1 });
  assert.equal(cheat.status, 409, cheat.error);
  assert.ok(cheat.input_seconds > 2);
  nothingHappened(real);
  const honest = world({ file });
  const paid = await call({ duration_seconds: cheat.input_seconds });
  assert.equal(paid.submitted, true, paid.error);
  assert.equal(Number((50 - honest.credits).toFixed(1)) * 10, cheat.displayed_credits);

  const broken = world({ file: Buffer.from('not a video') });
  assert.match((await call({})).error, /could not be read|Nothing was charged/);
  nothingHappened(broken);

  const long = world();
  media.inspectVideo = async () => { throw Error('Video duration is outside the supported range.'); };
  assert.match((await call({ duration_seconds: 30 })).error, /no more than 30 seconds/);
  nothingHappened(long);
});
