import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

process.env.SUPABASE_URL = 'https://database.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
process.env.ELEVENLABS_API_KEY = 'provider-key';
process.env.AUDIO_WORKER_SECRET = 'worker-secret';
const require = createRequire(import.meta.url);
const pricing = require('../../public/sfx-pricing.js');

test('Sound Effects price: 5 shown credits for auto or up to 10 s, 10 up to 30 s', () => {
  for (const duration of [null, undefined, '', 'auto', 0.5, 5, 10]) assert.equal(pricing.quote({ duration }).displayedCredits, 5, String(duration));
  for (const duration of [10.5, 20, 30, 99]) assert.equal(pricing.quote({ duration }).displayedCredits, 10, String(duration));
  assert.equal(pricing.quote({ duration: 5 }).internalCredits, 0.5);
  assert.equal(pricing.normalizeDuration(99), 30);
  assert.equal(pricing.normalizeDuration(0.1), 0.5);
});

test('run-audio charges the Sound Effects price once and hands the v3 request to the ElevenLabs worker', async () => {
  const { handler } = require('../../netlify/functions/run-audio.js');
  const calls = [];
  let credits = 10;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    const href = String(url);
    calls.push({ href, method: options.method || 'GET', body: options.body ? JSON.parse(options.body) : null });
    if (href.includes('/auth/v1/user')) return Response.json({ id: 'user-1' });
    if (href.includes('/rest/v1/profiles')) {
      if (options.method === 'PATCH') { credits = JSON.parse(options.body).credits; return Response.json([{ credits }]); }
      return Response.json([{ credits }]);
    }
    if (href.includes('/rest/v1/rpc/')) { credits -= 1; return Response.json(true); }
    if (href.includes('/user_generations')) return Response.json([]);
    if (href.includes('audio-eleven-background')) return new Response('', { status: 202 });
    return Response.json({});
  };
  try {
    const reply = await handler({ httpMethod: 'POST', headers: { authorization: 'Bearer token', host: 'hansora.test' },
      body: JSON.stringify({ uid: 'user-1', run_id: 'user-1-audio-1', kind: 'sfx', text: '  Rain   on a tin roof ', duration_seconds: 20, loop: true, prompt_influence: 0.6 }) });
    const body = JSON.parse(reply.body);
    assert.equal(body.submitted, true, reply.body);
    const worker = calls.find((c) => c.href.includes('audio-eleven-background'));
    assert.ok(worker, 'worker invoked');
    assert.equal(worker.body.kind, 'sfx');
    assert.equal(worker.body.cost, 1, 'a 20 s sound costs 10 shown credits (1 stored)');
    assert.deepEqual(worker.body.body, { text: 'Rain on a tin roof', duration_seconds: 20, loop: true, prompt_influence: 0.6, model_id: 'eleven_text_to_sound_v3' });
    const empty = JSON.parse((await handler({ httpMethod: 'POST', headers: { authorization: 'Bearer token', host: 'hansora.test' }, body: JSON.stringify({ uid: 'user-1', run_id: 'user-1-audio-2', kind: 'sfx', text: '  ' }) })).body);
    assert.equal(empty.submitted, false);
  } finally { globalThis.fetch = originalFetch; }
});

test('the ElevenLabs worker calls sound-generation with v3 and saves the sound as ready', async () => {
  const { default: worker } = await import('../../netlify/functions/audio-eleven-background.mjs');
  let row = { id: 'row-1', user_id: 'user-1', meta: { run_id: 'run-sfx', status: 'processing', charged: true, refund_amount: 0.5 } };
  let sent = null;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    const href = String(url);
    if (href.includes('api.elevenlabs.io')) { sent = { href, body: JSON.parse(options.body) }; return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'audio/mpeg' } }); }
    if (href.includes('/storage/')) return Response.json({ Key: 'ok' });
    if (href.includes('/user_generations')) {
      if (options.method === 'PATCH') { const body = JSON.parse(options.body); row = { ...row, ...body, meta: body.meta || row.meta }; }
      return Response.json([row]);
    }
    return Response.json({});
  };
  try {
    const res = await worker(new Request('https://hansora.test/.netlify/functions/audio-eleven-background', {
      method: 'POST', headers: { 'x-hansora-worker-secret': 'worker-secret', 'Content-Type': 'application/json' },
      body: JSON.stringify({ uid: 'user-1', run_id: 'run-sfx', kind: 'sfx', cost: 0.5, body: { text: 'Cat purring', duration_seconds: null, loop: false, prompt_influence: 0.3, model_id: 'eleven_text_to_sound_v3' } })
    }));
    assert.equal((await res.json()).ok, true);
  } finally { globalThis.fetch = originalFetch; }
  assert.match(sent.href, /\/v1\/sound-generation\?output_format=mp3_44100_128$/);
  assert.deepEqual(sent.body, { text: 'Cat purring', model_id: 'eleven_text_to_sound_v3', loop: false, prompt_influence: 0.3 });
  assert.equal(row.meta.status, 'ready');
  assert.equal(row.meta.provider, 'Sound Effects');
});

test('Voice Changer is refused everywhere (website and phone app) before anything is charged', async () => {
  const { handler } = require('../../netlify/functions/run-audio.js');
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => { calls.push(String(url)); return Response.json({}); };
  try {
    for (const headers of [{ authorization: 'Bearer token', origin: 'https://hansora.co' }, { authorization: 'Bearer token' }]) {
      const reply = await handler({ httpMethod: 'POST', headers, body: JSON.stringify({ uid: 'user-1', run_id: 'user-1-vc', kind: 'voice-changer', audio_url: 'https://x.test/a.mp3' }) });
      assert.equal(reply.statusCode, 410);
    }
    assert.deepEqual(calls, []);
  } finally { globalThis.fetch = originalFetch; }
});
