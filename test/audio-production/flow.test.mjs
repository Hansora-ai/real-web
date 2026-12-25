import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

// Hansora Music & Sounds productions: plan and price, the real mix (bundled ffmpeg core), the worker that waits for
// the parts and mixes them, and the ChatGPT tool. Storage, the database and the generators are fakes.
process.env.SUPABASE_URL = 'https://supabase.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
process.env.SUPABASE_BUCKET = 'media';
process.env.URL = 'https://hansora.co';
const require = createRequire(import.meta.url);
const media = require('../../lib/henshin/server-media.cjs');
const mix = require('../../lib/audio-production/mix.cjs');
const production = require('../../lib/audio-production/finish.cjs');
const { plan } = await import('../../lib/audio-production/plan.mjs');
const { APPS } = await import('../../lib/hansora-mcp/apps.mjs');
const { appSurface, openApp } = await import('../hansora-mcp/app-surface.mjs');

const tone = (source, filter) => media.withCore(async (core) => {
  core.reset();
  if (core.exec('-f', 'lavfi', '-i', source, ...(filter ? ['-af', filter] : []), '-c:a', 'libmp3lame', 'x.mp3')) throw Error('sample');
  return Buffer.from(core.FS.readFile('x.mp3'));
});
// Loudness (RMS) of a stretch of an MP3, from a mono decode.
const loudness = (bytes, from, to) => media.withCore(async (core) => {
  core.FS.writeFile('in.mp3', bytes);
  core.reset();
  core.exec('-i', 'in.mp3', '-ss', String(from), '-t', String(to - from), '-ac', '1', '-ar', '8000', '-f', 'f32le', 'out.raw');
  const raw = core.FS.readFile('out.raw');
  const samples = new Float32Array(raw.buffer, raw.byteOffset, Math.floor(raw.byteLength / 4));
  return Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / Math.max(1, samples.length));
});

test('plan: every piece is made of the right parts and costs the sum of its parts', () => {
  const intro = plan({ kind: 'intro', script: 'Welcome to The Daily Build.', opening_sound: 'soft whoosh' });
  assert.deepEqual(intro.parts.map((part) => [part.role, part.model_id, part.required]), [['voice', 'voice', true], ['music', 'music', true], ['sound1', 'sound-effects', false]]);
  assert.equal(intro.parts[1].request.instrumental, true);
  assert.equal(intro.credits, 30);
  assert.equal(plan({ kind: 'ad', script: 'Buy fresh bread at Anna’s bakery today.', closing_sound: 'chime' }).parts[2].at, 'end');
  const song = plan({ kind: 'song', lyrics: '[Verse]\nHappy birthday Anna', singer: 'female' });
  assert.equal(song.parts[0].request.instrumental, false);
  assert.equal(song.parts[0].request.vocal_gender, 'f');
  assert.equal(song.credits, 15);
  const kit = plan({ kind: 'kit', brand_style: 'warm marimba', sounds: [{ name: 'Intro', description: 'logo sting' }, { name: 'Loop', description: 'calm bed', loop: true }] });
  assert.match(kit.parts[1].request.prompt, /calm bed, in the style of: warm marimba, seamless loop/);
  assert.equal(kit.parts[1].request.duration, 15);
  for (const [input, code] of [[{ kind: 'intro' }, 'script_required'], [{ kind: 'song' }, 'lyrics_required'], [{ kind: 'kit', sounds: [{ name: 'a', description: 'b' }] }, 'sounds_required']]) {
    assert.throws(() => plan(input), (error) => error.code === code);
  }
});

test('mix: the music steps back under the voice, the sounds sit at the start and end, one loudness', async () => {
  const voice = await tone('sine=f=300:d=6');
  const music = await tone('sine=f=110:d=4');
  const whoosh = await tone('anoisesrc=d=0.8:a=0.5');
  const spot = await mix.mixSpot({ voice, music, sounds: [{ bytes: whoosh, at: 'start' }, { bytes: whoosh, at: 'end' }], lead: 1.5 });
  assert.ok(Math.abs(spot.seconds - 10) < 0.05, `1.5 s lead + 6 s voice + 2.5 s tail, got ${spot.seconds}`);
  const probe = await media.withCore(async (core) => { core.FS.writeFile('s.mp3', spot.bytes); return media.probe(core, 's.mp3'); });
  assert.equal(probe.streams[0].codec_type, 'audio');
  assert.ok(await loudness(spot.bytes, 0, 0.5) > 0.01, 'the opening sound plays at the very start');
  assert.ok(await loudness(spot.bytes, 7.6, 8.3) > 0.01, 'the closing sound plays right after the last word');
});

test('mix: the music really ducks while someone speaks', async () => {
  // Voice only between 1.5 s and 4.5 s; measure the bed in a version where the voice is a low tone we can filter out.
  const voice = await tone('sine=f=2000:d=3');
  const music = await tone('sine=f=100:d=12');
  const spot = await mix.mixSpot({ voice, music, sounds: [], lead: 1.5, tail: 4 });
  const bedLevel = (from, to) => media.withCore(async (core) => {
    core.FS.writeFile('in.mp3', spot.bytes);
    core.reset();
    core.exec('-i', 'in.mp3', '-ss', String(from), '-t', String(to - from), '-af', 'lowpass=f=300,lowpass=f=300', '-ac', '1', '-ar', '8000', '-f', 'f32le', 'out.raw');
    const raw = core.FS.readFile('out.raw');
    const samples = new Float32Array(raw.buffer, raw.byteOffset, Math.floor(raw.byteLength / 4));
    return Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
  });
  const before = await bedLevel(0.6, 1.4), during = await bedLevel(2.5, 4.0), after = await bedLevel(5.8, 6.6);
  assert.ok(during < before * 0.6, `music under the voice ${during.toFixed(4)} vs before ${before.toFixed(4)}`);
  assert.ok(after > during * 1.4, `music comes back after the voice ${after.toFixed(4)} vs ${during.toFixed(4)}`);
});

test('mix: a song gets a short version cut from its loudest part; a kit is trimmed and evened out', async () => {
  const song = await tone('sine=f=200:d=90', 'volume=0.15:enable=not(between(t\\,40\\,70))');
  const finished = await mix.finishSong(song);
  assert.ok(Math.abs(finished.full.seconds - 90) < 0.2);
  assert.equal(finished.short.seconds, 30);
  assert.equal(finished.short.from, 40);
  const padded = await tone('sine=d=1', 'adelay=700|700,apad=pad_dur=1');
  const loop = await tone('sine=f=110:d=4');
  const kit = await mix.finishKit([{ bytes: padded }, { bytes: loop, loop: true }]);
  assert.ok(kit.sounds[0].seconds < 1.3, `silence trimmed: ${kit.sounds[0].seconds}`);
  assert.ok(Math.abs(kit.sounds[1].seconds - 4) < 0.15, 'a loop keeps its length');
  assert.ok(kit.preview.seconds > kit.sounds[0].seconds + kit.sounds[1].seconds);
  assert.equal(mix.loudestStart(new Float32Array(10 * 8), 8, 10, 30), 0, 'a short song starts at 0');
});

// An in-memory user_generations table and storage behind the database helpers.
function fakeBackend({ parts = {}, audio = {} } = {}) {
  const rows = [], stored = new Map(), patches = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const href = decodeURIComponent(String(url));
    const method = init.method || 'GET';
    if (href.startsWith('https://supabase.test/rest/v1/user_generations')) {
      if (method === 'POST') { const row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), result_url: null, ...JSON.parse(init.body) }; rows.push(row); return Response.json([row], { status: 201 }); }
      const byId = href.match(/id=eq\.([0-9a-f-]{36})/);
      const inRuns = href.match(/meta->>run_id=in\.\(([^)]*)\)/);
      if (method === 'PATCH') {
        patches.push(href);
        const row = rows.find((r) => byId && r.id === byId[1]) || Object.values(parts).find((r) => byId && r.id === byId[1]);
        if (!row) return Response.json([]);
        const status = href.match(/meta->>status=(eq|in)\.\(?([a-z_,]+)\)?/);
        if (status && !status[2].split(',').includes(row.meta.status)) return Response.json([]);
        Object.assign(row, JSON.parse(init.body));
        return Response.json([row]);
      }
      if (inRuns) { const wanted = inRuns[1].split(',').map((v) => v.replace(/"/g, '')); return Response.json(Object.values(parts).filter((r) => wanted.includes(r.meta.run_id))); }
      if (byId) return Response.json(rows.filter((r) => r.id === byId[1]));
      return Response.json(rows);
    }
    if (href.startsWith('https://supabase.test/rest/v1/profiles')) return Response.json([{ credits: 100 }]);
    if (href.startsWith('https://supabase.test/rest/v1/')) return Response.json([]);
    if (href.startsWith('https://supabase.test/storage/v1/object/generation-history/') && method === 'POST') { stored.set(href.replace('/object/', '/object/public/'), Buffer.from(init.body)); return new Response('{}'); }
    if (audio[href]) return new Response(audio[href]);
    return realFetch ? new Response('{}', { status: 404 }) : null;
  };
  return { rows, stored, patches, restore: () => { globalThis.fetch = realFetch; } };
}

const partRow = (runId, url, status = 'ready') => ({ id: crypto.randomUUID(), user_id: 'user-1', created_at: new Date().toISOString(), result_url: status === 'ready' ? url : null, meta: { run_id: runId, status, charged: true, charged_cost: 1 } });

test('worker: when every part is ready it mixes them into one finished file; until then it waits', async () => {
  const voiceUrl = 'https://supabase.test/storage/v1/object/public/video/audio/generated/u/voice.mp3';
  const musicUrl = 'https://tempfile.aiquickdraw.com/r/song.mp3';
  const parts = { voice: partRow('p-voice', voiceUrl, 'processing'), music: partRow('p-music', musicUrl), sound1: partRow('p-sound1', '', 'failed') };
  const backend = fakeBackend({ parts, audio: { [voiceUrl]: await tone('sine=f=300:d=5'), [musicUrl]: await tone('sine=f=110:d=30') } });
  try {
    const row = await production.create({ userId: 'user-1', runId: 'p', kind: 'intro', title: 'The Daily Build', credits: 30, recipe: { type: 'spot', lead: 1.5, file_name: 'The Daily Build' },
      parts: [{ role: 'voice', run_id: 'p-voice', model_id: 'voice', required: true }, { role: 'music', run_id: 'p-music', model_id: 'music', required: true }, { role: 'sound1', run_id: 'p-sound1', model_id: 'sound-effects', required: false, at: 'start' }] });
    assert.equal(row.meta.status, 'processing');
    assert.equal(row.kind, 'audio');
    assert.equal((await production.finish(row.id)).waiting, true, 'the voice is not ready yet');
    parts.voice.result_url = voiceUrl; parts.voice.meta.status = 'ready';
    const done = await production.finish(row.id);
    assert.equal(done.status, 'ready', JSON.stringify(done));
    const finished = backend.rows[0];
    assert.equal(finished.meta.status, 'ready');
    assert.match(finished.result_url, /\/generation-history\/user-1\/production-[0-9a-f-]+\/finished\.mp3$/);
    assert.equal(finished.meta.result_files.length, 1);
    assert.ok(Math.abs(finished.meta.result_files[0].seconds - 9) < 0.1, 'the failed optional sound is left out, the piece is still made');
    assert.ok(backend.stored.has(finished.result_url));
  } finally { backend.restore(); }
});

test('worker: a needed part that fails closes the production and refunds the parts that were made', async () => {
  const parts = { voice: partRow('q-voice', 'https://supabase.test/storage/v1/object/public/video/a.mp3'), music: partRow('q-music', '', 'failed') };
  const backend = fakeBackend({ parts });
  try {
    const row = await production.create({ userId: 'user-1', runId: 'q', kind: 'ad', title: 'Ad', credits: 25, recipe: { type: 'spot' },
      parts: [{ role: 'voice', run_id: 'q-voice', model_id: 'voice', required: true }, { role: 'music', run_id: 'q-music', model_id: 'music', required: true }] });
    const result = await production.finish(row.id);
    assert.equal(result.status, 'failed');
    assert.equal(backend.rows[0].meta.status, 'failed');
    assert.ok(backend.patches.some((href) => href.includes(`id=eq.${parts.voice.id}`)), 'the finished voice is refunded too');
  } finally { backend.restore(); }
});

test('ChatGPT app: quote_production prices without a card, then make_production starts every part through the checked runner', async () => {
  const backend = fakeBackend();
  const sent = [];
  const fakeFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    if (String(url) === 'https://hansora.co/.netlify/functions/safe-run') { sent.push(JSON.parse(init.body)); return Response.json({ ok: true, submitted: true }, { status: 201 }); }
    return fakeFetch(url, init);
  };
  const opened = await openApp(`https://hansora.co${APPS.music.path}`);
  try {
    const input = { kind: 'intro', title: 'The Daily Build', script: 'Welcome to The Daily Build, the show about making things.', voice: 'George', music_style: 'lo-fi hip hop', opening_sound: 'soft whoosh' };
    const priced = (await opened.call('quote_production', input)).structuredContent;
    assert.equal(priced.ok, true, JSON.stringify(priced));
    assert.equal(priced.charged, false);
    const wrong = (await opened.call('make_production', { ...input, credits: 29 })).structuredContent;
    assert.equal(wrong.error, 'price_changed');
    assert.equal(priced.credits, 30);
    assert.equal(sent.length, 0, 'the price check starts nothing');
    const started = (await opened.call('make_production', { ...input, credits: 30 })).structuredContent;
    assert.equal(started.ok, true, JSON.stringify(started));
    assert.equal(sent.length, 3);
    assert.deepEqual(sent.map((call) => call.target_endpoint), Array(3).fill('/.netlify/functions/run-audio'));
    assert.deepEqual(sent.map((call) => call.payload.run_id).sort(), [`${started.run_id}-music`, `${started.run_id}-sound1`, `${started.run_id}-voice`]);
    const voice = sent.find((call) => call.payload.kind === 'voice');
    assert.equal(voice.payload.dialogue[0].voice, 'George');
    assert.equal(sent.find((call) => call.payload.kind === 'music').payload.instrumental, true);
    const row = backend.rows[0];
    assert.equal(row.meta.run_id, started.run_id);
    assert.equal(row.meta.source, 'audio-production');
    // While the parts are being made the card shows progress under Hansora's own name.
    const card = (await opened.call('get_generation', { run_id: started.run_id })).structuredContent;
    assert.equal(card.status, 'processing');
    assert.equal(card.model_name, 'Hansora Music & Sounds');
    assert.doesNotMatch(JSON.stringify(started) + JSON.stringify(card), /suno|elevenlabs/i);
  } finally { await opened.close(); backend.restore(); }
});

test('ChatGPT app: the finished-piece tool is only in Music & Sounds', async () => {
  const surface = await appSurface(`https://hansora.co${APPS.music.path}`);
  const tool = surface.tools.find((item) => item.name === 'make_production');
  assert.deepEqual(tool.inputSchema.properties.kind.enum, ['intro', 'ad', 'song', 'kit']);
  assert.match(surface.instructions, /Call quote_production first/);
  assert.equal(tool._meta?.['openai/outputTemplate'] !== undefined, true, 'starting draws the card');
  assert.equal(surface.tools.find((item) => item.name === 'quote_production')._meta?.['openai/outputTemplate'], undefined);
  const main = await appSurface('https://hansora.co/mcp');
  assert.equal(main.tools.some((item) => ['make_production', 'quote_production'].includes(item.name)), false);
});
