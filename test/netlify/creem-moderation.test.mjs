// Every image/video generation is screened by Creem's Moderation API first: only `allow` runs, failures block.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withCreemModeration, isModeratedGenerator, screeningText } from '../../lib/content-safety/creem-moderation.mjs';

const post = body => ({ httpMethod: 'POST', headers: { authorization: 'Bearer x' }, body: JSON.stringify(body) });
function creem(decision, { status = 200, fail = false } = {}) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body), key: options.headers['x-api-key'] });
    if (fail) throw new Error('timeout');
    return new Response(JSON.stringify({ id: 'mod_1', object: 'moderation_result', decision, usage: { units: 1 } }), { status });
  };
  return { calls, fetchImpl };
}
function generator() {
  const seen = [];
  const handler = async event => { seen.push(event); return { statusCode: 200, body: '{"submitted":true}' }; };
  return { seen, handler };
}

test('allowed prompts run, with the moderation ID passed to the generator', async () => {
  const c = creem('allow'), g = generator();
  const res = await withCreemModeration(g.handler, 'run-kling-40', { apiKey: 'creem_live1', fetchImpl: c.fetchImpl })(post({ uid: 'u1', run_id: 'r1', prompt: 'a fox in snow' }));
  assert.equal(res.statusCode, 200); assert.equal(g.seen.length, 1);
  assert.equal(g.seen[0].headers['x-creem-moderation-id'], 'mod_1');
  assert.equal(c.calls[0].url, 'https://api.creem.io/v1/moderation/prompt');
  assert.equal(c.calls[0].body.prompt, 'a fox in snow'); assert.equal(c.calls[0].body.external_id, 'user_u1:run_r1');
});

test('deny and flag are blocked before the generator runs (nothing charged)', async () => {
  for (const decision of ['deny', 'flag']) {
    const c = creem(decision), g = generator();
    const res = await withCreemModeration(g.handler, 'run-seedance-2', { apiKey: 'creem_live1', fetchImpl: c.fetchImpl })(post({ prompt: 'something' }));
    assert.equal(res.statusCode, 422); assert.equal(JSON.parse(res.body).code, 'CONTENT_POLICY_BLOCKED'); assert.equal(g.seen.length, 0);
  }
});

test('fails closed: an error, timeout or bad status generates nothing', async () => {
  for (const opts of [{ fail: true }, { status: 500 }, { status: 401 }]) {
    const c = creem('allow', opts), g = generator();
    const res = await withCreemModeration(g.handler, 'run-veo31', { apiKey: 'creem_live1', fetchImpl: c.fetchImpl })(post({ prompt: 'a lighthouse' }));
    assert.equal(res.statusCode, 503); assert.equal(g.seen.length, 0);
  }
});

test('upload-only edits and upscales are screened too', async () => {
  const c = creem('allow'), g = generator();
  await withCreemModeration(g.handler, 'run-upscale', { apiKey: 'creem_live1', fetchImpl: c.fetchImpl })(post({ uid: 'u1', fileUrl: 'https://cdn.test/a.png' }));
  assert.equal(c.calls.length, 1); assert.match(c.calls[0].body.prompt, /uploaded file with the upscale tool/); assert.equal(g.seen.length, 1);
});

test('status checks and non-POST requests are not screened', async () => {
  const c = creem('deny'), g = generator();
  const wrapped = withCreemModeration(g.handler, 'run-gpt-image-2', { apiKey: 'creem_live1', fetchImpl: c.fetchImpl });
  await wrapped({ httpMethod: 'GET', queryStringParameters: { taskId: 't1' } });
  await wrapped(post({ taskId: 't1' }));
  await wrapped({ httpMethod: 'OPTIONS' });
  assert.equal(c.calls.length, 0); assert.equal(g.seen.length, 3);
});

test('test keys use the Creem sandbox', async () => {
  const c = creem('allow'), g = generator();
  await withCreemModeration(g.handler, 'run-z-image', { apiKey: 'creem_test_abc', fetchImpl: c.fetchImpl })(post({ prompt: 'a cat' }));
  assert.equal(c.calls[0].url, 'https://test-api.creem.io/v1/moderation/prompt');
});

test('which functions are moderated', () => {
  for (const name of ['run-kling-40', 'run-seedance-2', 'run-image-tools', 'run-upscale', 'run-heygen-avatar', 'run-henshin', 'kie-create']) assert.ok(isModeratedGenerator(name), name);
  for (const name of ['run-audio', 'run-video-prompt-builder', 'run-virality-predictor-background', 'safe-run', 'kie-check']) assert.ok(!isModeratedGenerator(name), name);
  assert.equal(screeningText({ httpMethod: 'POST', body: '{"prompt":"x","image_urls":["https://a"]}' }, 'run-x').text, 'x');
});

test('a brief Creem hiccup is retried once, so the user never sees it', async () => {
  let n = 0;
  const fetchImpl = async () => { n += 1; if (n === 1) throw new Error('timeout'); return new Response(JSON.stringify({ id: 'mod_2', decision: 'allow' }), { status: 200 }); };
  const g = generator();
  const res = await withCreemModeration(g.handler, 'run-kling-40', { apiKey: 'creem_live1', fetchImpl })(post({ prompt: 'a fox' }));
  assert.equal(res.statusCode, 200); assert.equal(n, 2); assert.equal(g.seen[0].headers['x-creem-moderation-id'], 'mod_2');
});

test('a rejected key is not retried', async () => {
  const c = creem('allow', { status: 401 }), g = generator();
  await withCreemModeration(g.handler, 'run-kling-40', { apiKey: 'creem_live1', fetchImpl: c.fetchImpl })(post({ prompt: 'a fox' }));
  assert.equal(c.calls.length, 1);
});

test('moderateGeneration (Motion Studio and other non run-* features)', async () => {
  const { moderateGeneration } = await import('../../lib/content-safety/creem-moderation.mjs');
  assert.deepEqual(await moderateGeneration({ text: 'x', userId: 'u', tool: 't' }, { apiKey: 'creem_live1', fetchImpl: creem('allow').fetchImpl }), { ok: true, moderationId: 'mod_1' });
  const denied = await moderateGeneration({ text: 'x' }, { apiKey: 'creem_live1', fetchImpl: creem('deny').fetchImpl });
  assert.equal(denied.ok, false); assert.equal(denied.status, 422);
  assert.equal((await moderateGeneration({ text: 'x' }, { apiKey: 'creem_live1', fetchImpl: creem('allow', { fail: true }).fetchImpl })).status, 503);
});
