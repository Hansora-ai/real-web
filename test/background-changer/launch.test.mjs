import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

// The reAPI launcher with background_change: the model gets a silent copy and no sound of its own, and the run is
// marked so the completion worker puts the user's original sound back. Supabase and reAPI are fakes; ffmpeg is real.
process.env.SUPABASE_URL = 'https://supabase.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
process.env.REAPI_API_KEY = 'reapi-key';
process.env.URL = 'https://hansora.co';
const require = createRequire(import.meta.url);
const media = require('../../lib/henshin/server-media.cjs');
const { handler } = require('../../lib/reapi/launch.cjs');
const engine = await import('../../lib/background-changer/engine.mjs');

const SOURCE = 'https://supabase.test/storage/v1/object/public/media/videos/user-uploads/v.mp4';

async function sampleVideo(seconds) {
  return media.withCore(async (core) => {
    core.exec('-f', 'lavfi', '-i', `testsrc=size=360x640:rate=24:duration=${seconds}`, '-f', 'lavfi', '-i', `sine=frequency=440:duration=${seconds}`, '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', 'sample.mp4');
    return Buffer.from(core.FS.readFile('sample.mp4'));
  });
}

async function launch(version, body, bytes) {
  const realFetch = globalThis.fetch;
  const seen = { stored: [], reserved: null, submitted: null };
  globalThis.fetch = async (url, init = {}) => {
    const href = String(url);
    if (href === 'https://supabase.test/auth/v1/user') return Response.json({ id: 'user-1' });
    if (href === SOURCE) return new Response(bytes);
    if (href.startsWith('https://supabase.test/rest/v1/user_generations?')) return Response.json([]);
    if (href.startsWith('https://supabase.test/storage/v1/object/generation-history/')) { seen.stored.push(href.split('/').pop()); return new Response('{}'); }
    if (href === 'https://supabase.test/rest/v1/rpc/reapi_generation_transition') {
      const call = JSON.parse(init.body);
      if (call.p_action === 'reserve') { seen.reserved = call; return Response.json({ created: true, credits: 100, row: { id: call.p_id, meta: call.p_payload.meta } }); }
      return Response.json({ row: { id: call.p_id, meta: { ...seen.reserved.p_payload.meta, task_id: 'task-1', status: 'processing' } } });
    }
    if (href === 'https://reapi.ai/api/v1/videos/generations') { seen.submitted = JSON.parse(init.body); return Response.json({ id: 'task-1' }); }
    return new Response('{}', { status: 404 });
  };
  try {
    const reply = await handler(version)({ httpMethod: 'POST', headers: { authorization: 'Bearer user-token' }, body: JSON.stringify({ run_id: 'user-1-mcp-bgc-test-1', ...body }) });
    return { reply: { status: reply.statusCode, body: JSON.parse(reply.body) }, seen };
  } finally { globalThis.fetch = realFetch; }
}

for (const tier of engine.TIER_IDS) {
  test(`${engine.TIERS[tier].label} (${engine.TIERS[tier].name}): silent copy to the model, original sound saved and marked to be put back`, async () => {
    const bytes = await sampleVideo(6);
    const video = { seconds: 6, width: 360, height: 640 };
    const planned = engine.plan({ video_url: SOURCE, video, scene: engine.GENERAL_SCENE }, { tier, background: 'a calm library' });
    // The price is checked against the measured video; the encoder may make it a few frames longer than 6 s.
    const measured = await media.withCore(async (core) => { core.FS.writeFile('m.mp4', bytes); const p = media.probe(core, 'm.mp4'); return Number(p.streams.find((s) => s.codec_type === 'video').duration || p.format.duration); });
    const credits = engine.priceFor(tier, planned.resolution, { ...video, seconds: measured });
    const { reply, seen } = await launch(planned.model.version, { ...planned.body, expected_credits: credits }, bytes);
    assert.equal(reply.status, 201, JSON.stringify(reply.body));
    const meta = seen.reserved.p_payload.meta;
    assert.equal(meta.source_feature, 'background-change');
    assert.equal(meta.finish_video, true);
    assert.equal(meta.generate_audio, false);
    assert.equal(meta.video_url, SOURCE);
    assert.match(meta.source_audio_url, /source-audio\.m4a$/);
    assert.equal(meta.background_tier, tier);
    assert.ok(Math.abs(meta.source_video_duration - measured) < 0.01);
    assert.deepEqual(seen.stored.sort(), ['silent-source.mp4', 'source-audio.m4a']);
    // The model gets the silent copy, makes no sound, and gets the layered prompt.
    const sent = seen.submitted;
    // HappyWan takes a media list and runs as a true edit; the others take video_urls.
    const videos = sent.media ? sent.media.filter((m) => m.type === 'reference_video').map((m) => m.url) : sent.video_urls || [];
    if (sent.model === 'happywan') assert.equal(sent.reference_task_type, 'edit');
    assert.equal(videos.length, 1);
    assert.match(videos[0], /silent-source\.mp4$/);
    assert.equal(sent.generate_audio ?? sent.audio, false);
    assert.match(sent.prompt, /a calm library/);
    assert.match(sent.prompt, /@Video 1/);
    if (sent.model.startsWith('magi-2')) assert.equal(sent.aspect_ratio, '9:16', 'the video shape, not the 16:9 default');
  });
}

test('background_change refuses other models and more than one video before anything is charged', async () => {
  const bytes = await sampleVideo(5);
  const wan = await launch('wan-3', { prompt: 'x', reference_video_urls: [SOURCE], background_change: true, expected_credits: 1 }, bytes);
  assert.equal(wan.reply.status, 400);
  assert.equal(wan.seen.reserved, null);
  const two = await launch('seedance-2-6', { prompt: 'x', reference_video_urls: [SOURCE, SOURCE], background_change: true, expected_credits: 1 }, bytes);
  assert.equal(two.reply.status, 400);
  assert.match(two.reply.body.error, /exactly one video/);
  assert.equal(two.seen.reserved, null);
});

test('the price check answers with the measured length and shape and starts nothing', async () => {
  const bytes = await sampleVideo(6);
  const { reply, seen } = await launch('magi-2', { prompt: 'Background change price check', reference_video_urls: [SOURCE], background_change: true, expected_credits: -1 }, bytes);
  assert.equal(reply.status, 409);
  assert.ok(Math.abs(reply.body.input_seconds - 6) < 0.2);
  assert.deepEqual([reply.body.source_width, reply.body.source_height], [360, 640]);
  assert.equal(seen.reserved, null);
  assert.equal(seen.submitted, null);
});
