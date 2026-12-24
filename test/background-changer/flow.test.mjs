import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

// Storage, Claude and the generators are reached through fakes in this test (set before the modules load).
process.env.SUPABASE_URL = 'https://supabase.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
process.env.SUPABASE_BUCKET = 'media';
process.env.REAPI_API_KEY = 'reapi-key';
process.env.URL = 'https://hansora.co';
const require = createRequire(import.meta.url);
const engine = await import('../../lib/background-changer/engine.mjs');
const media = require('../../lib/henshin/server-media.cjs');
const jobs = require('../../lib/henshin/jobs.cjs');
const magi = require('../../lib/reapi/magi-request.cjs');
const happywan = require('../../lib/reapi/happywan-request.cjs');
const seedance26 = require('../../lib/reapi/seedance26-request.cjs');
const { APPS } = await import('../../lib/hansora-mcp/apps.mjs');
const { appSurface, openApp } = await import('../hansora-mcp/app-surface.mjs');

const STORED = (name) => `https://supabase.test/storage/v1/object/public/media/videos/user-uploads/${name}`;
const SCENE_JSON = { suitable: true, problem: null, summary: 'A woman talks to the camera at a desk', keep: 'the woman (black sweater, long hair) and the desk with a laptop', background_now: 'a white wall', camera: 'tripod, static', framing: 'medium close-up, eye level, normal lens', light: 'soft window light from the left, warm', depth: 'background 2-4 m, softly blurred', contact: 'her arms rest on the desk', edges: 'loose hair', suggestions: [{ title: 'Tokyo night', description: 'A neon street seen through a big window, near plants, far towers.' }, { title: 'Cosy library', description: 'Warm shelves of books, a lamp nearby, an arched window far behind.' }, { title: 'Beach terrace', description: 'A wooden terrace, palm leaves near, the sea and sunset far away.' }] };

// A real 6-second video with sound, made with the same ffmpeg core the server uses.
async function sampleVideo({ seconds = 6, width = 360, height = 640 } = {}) {
  return media.withCore(async (core) => {
    core.exec('-f', 'lavfi', '-i', `testsrc=size=${width}x${height}:rate=24:duration=${seconds}`, '-f', 'lavfi', '-i', `sine=frequency=440:duration=${seconds}`, '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', 'sample.mp4');
    return Buffer.from(core.FS.readFile('sample.mp4'));
  });
}

test('prices are exactly what each model asks for the measured length, at its default quality', () => {
  const video = { seconds: 10, width: 1080, height: 1920 };
  const table = engine.priceTable(video);
  assert.deepEqual(table.map((t) => [t.tier, t.default_resolution, t.prices[t.default_resolution]]), [['lite', '1080p', 115], ['standard', '720p', 243], ['cinema', '720p', 384]]);
  assert.deepEqual(table[1].prices, { '480p': 122, '720p': 243, '1080p': 486 });
  assert.deepEqual(table[2].prices, { '720p': 384, '1080p': 950, '4k': 1576 });
  // The same numbers the launchers compute (they refuse any other expected_credits).
  const url = STORED('a.mp4');
  assert.equal(magi.build({ prompt: 'x', reference_video_urls: [url], duration: 10, aspect_ratio: '9:16', generate_audio: false }, 'magi-2', { inputSeconds: 10 }).quote.displayedCredits, 115);
  assert.equal(happywan.build({ prompt: 'x', reference_video_urls: [url], duration: 10, resolution: '720p', generate_audio: false }, 'happywan', { inputSeconds: 10 }).quote.displayedCredits, 243);
  assert.equal(seedance26.build({ prompt: 'x', reference_video_urls: [url], duration: 10, resolution: '720p', generate_audio: false }, 'seedance-2-6', { inputSeconds: 10 }).quote.displayedCredits, 384);
  // A part second is counted as a whole one; a short clip is made 4 s long and cut back.
  assert.equal(engine.outputSeconds(9.02), 10);
  assert.equal(engine.outputSeconds(4), 4);
  assert.equal(engine.outputSeconds(3.9), 4);
});

test('MAGI-2 gets the nearest of its shapes; the others keep the video shape', () => {
  assert.equal(engine.aspectFor('lite', 1080, 1920), '9:16');
  assert.equal(engine.aspectFor('lite', 1920, 1080), '16:9');
  assert.equal(engine.aspectFor('lite', 1080, 1350), '3:4');
  assert.equal(engine.aspectFor('standard', 1080, 1350), 'adaptive');
  assert.equal(engine.aspectFor('cinema', 1080, 1350), 'adaptive');
  assert.equal(engine.imageAspect(1080, 1350), '4:5');
});

test('the analysis is read from Claude\'s answer; anything unreadable is refused', () => {
  const scene = engine.parseAnalysis(`Here it is:\n${JSON.stringify(SCENE_JSON)}\nDone.`);
  assert.equal(scene.suitable, true);
  assert.equal(scene.suggestions.length, 3);
  assert.match(scene.keep, /desk with a laptop/);
  assert.equal(engine.parseAnalysis('no json here'), null);
  assert.equal(engine.parseAnalysis('{"suitable": true}'), null);
  const slides = engine.parseAnalysis('{"suitable": false, "problem": "a screen recording of slides", "summary": "slides"}');
  assert.equal(slides.suitable, false);
  assert.match(slides.problem, /screen recording/);
});

test('the prompt locks the people frame by frame, keeps the camera, and adds depth, matched light and clean edges', () => {
  const scene = engine.parseAnalysis(JSON.stringify(SCENE_JSON));
  const prompt = engine.buildPrompt(scene, { background: 'a quiet Japanese garden at dawn' });
  const lock = prompt.split('\n\n')[0];
  assert.match(lock, /@Video 1.*frame by frame/);
  assert.match(lock, /lip and mouth movements/);
  assert.equal(prompt.trim().endsWith(lock), true, 'said again at the end');
  assert.match(prompt, /Keep exactly: the woman \(black sweater, long hair\) and the desk with a laptop\./);
  assert.match(prompt, /tripod, static/);
  assert.match(prompt, /a quiet Japanese garden at dawn/);
  assert.match(prompt, /near, middle and far/);
  assert.match(prompt, /parallax/);
  assert.match(prompt, /soft window light from the left/);
  assert.match(prompt, /her arms rest on the desk/);
  assert.match(prompt, /loose hair/);
  assert.match(prompt, /white wall/);
  assert.doesNotMatch(prompt, /@Image 1/);
  const withPicture = engine.buildPrompt(scene, { hasImage: true });
  assert.match(withPicture, /use @Image 1 as the new environment/);
  assert.match(withPicture, /Do not copy any person or text from @Image 1/);
  // Without Claude's analysis the general instructions still keep everything in front.
  const general = engine.buildPrompt(engine.GENERAL_SCENE, { background: 'a forest' });
  assert.match(general, /every person and every object in front of the background/);
  assert.doesNotMatch(general, /\(\)/);
});

test('analyze: a real video is measured and 4 frames go to Claude; the scene is saved for this user only', async () => {
  const bytes = await sampleVideo();
  const stored = new Map();
  let asked = null;
  const fakeStore = async (uid, id, name, data) => { const url = `https://supabase.test/storage/v1/object/generation-history/${uid}/${id}/${name}`; stored.set(url, Buffer.from(data)); return url; };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => (String(url) === STORED('v1.mp4') ? new Response(bytes, { headers: { 'content-length': String(bytes.length) } }) : new Response('', { status: 404 }));
  try {
    const looked = await engine.analyze({ userId: 'user-1', videoUrl: STORED('v1.mp4'), note: 'something calm' }, { store: fakeStore, ask: async (frames, note) => { asked = { frames, note }; return engine.parseAnalysis(JSON.stringify(SCENE_JSON)); } });
    assert.equal(looked.ok, true);
    assert.match(looked.video_ref, engine.SCENE_REF);
    assert.equal(Math.round(looked.video.seconds), 6);
    assert.deepEqual([looked.video.width, looked.video.height, looked.video.has_sound], [360, 640, true]);
    assert.equal(asked.frames.length, 4);
    for (const frame of asked.frames) assert.equal(frame.bytes.subarray(0, 2).toString('hex'), 'ffd8', 'JPEG');
    assert.ok(asked.frames[0].at < asked.frames[3].at);
    assert.equal(asked.note, 'something calm');
    assert.equal(looked.prices.length, 3);
    // Saved under the user's own folder, read back only by that user.
    const [savedUrl, savedBytes] = [...stored.entries()][0];
    assert.match(savedUrl, new RegExp(`/user-1/bgc-${looked.video_ref.slice(5)}/scene\\.json$`));
    globalThis.fetch = async (url) => (String(url) === savedUrl ? new Response(savedBytes) : new Response('', { status: 404 }));
    const mine = await engine.readScene('user-1', looked.video_ref);
    assert.equal(mine.video_url, STORED('v1.mp4'));
    assert.equal(await engine.readScene('user-2', looked.video_ref), null);
    assert.equal(await engine.readScene('user-1', 'bgc1_../../x'), null);
    // Claude unreachable: the change still works with the general instructions.
    globalThis.fetch = async (url) => (String(url) === STORED('v1.mp4') ? new Response(bytes) : new Response('', { status: 404 }));
    const general = await engine.analyze({ userId: 'user-1', videoUrl: STORED('v1.mp4') }, { store: fakeStore, ask: async () => { throw new Error('down'); } });
    assert.equal(general.ok, true);
    assert.equal(general.scene.general, true);
  } finally { globalThis.fetch = realFetch; }
});

test('analyze: videos shorter than 4 s or longer than 30 s are refused before anything else', async () => {
  const short = await sampleVideo({ seconds: 2 });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(short);
  try {
    const looked = await engine.analyze({ userId: 'user-1', videoUrl: STORED('short.mp4') }, { store: async () => { throw new Error('must not save'); }, ask: async () => { throw new Error('must not ask'); } });
    assert.equal(looked.ok, false);
    assert.equal(looked.error, 'video_length');
    assert.equal(Math.round(looked.seconds), 2);
  } finally { globalThis.fetch = realFetch; }
  assert.equal((await engine.analyze({ userId: 'u', videoUrl: 'https://evil.test/v.mp4' })).error, 'video_missing');
});

test('plan: the chosen level becomes the launcher request with the measured price and the original sound kept', () => {
  const saved = { video_url: STORED('v.mp4'), video: { seconds: 9.4, width: 1080, height: 1920 }, scene: engine.parseAnalysis(JSON.stringify(SCENE_JSON)) };
  const standard = engine.plan(saved, { tier: 'standard', background: 'a rooftop garden at sunset' });
  assert.equal(standard.ok, true);
  assert.equal(standard.resolution, '720p');
  assert.equal(standard.credits, engine.priceFor('standard', '720p', saved.video));
  assert.equal(standard.model.runner, '/.netlify/functions/run-happywan');
  assert.deepEqual(standard.body.reference_video_urls, [STORED('v.mp4')]);
  assert.equal(standard.body.background_change, true);
  assert.equal(standard.body.generate_audio, false);
  assert.equal(standard.body.duration, 10);
  assert.match(standard.body.prompt, /rooftop garden/);
  const picture = 'https://supabase.test/storage/v1/object/public/generation-history/u/bg.png';
  const cinema = engine.plan(saved, { tier: 'Cinema', resolution: '1080P', imageUrl: picture });
  assert.equal(cinema.ok, true);
  assert.deepEqual(cinema.body.reference_image_urls, [picture]);
  assert.match(cinema.body.prompt, /@Image 1/);
  assert.equal(cinema.model.runner, '/.netlify/functions/run-seedance-26');
  const lite = engine.plan(saved, { tier: 'lite', background: 'a forest' });
  assert.equal(lite.body.aspect_ratio, '9:16');
  assert.equal(engine.plan(saved, { tier: 'lite', resolution: '720p', background: 'x' }).error, 'unknown_resolution');
  assert.equal(engine.plan(saved, { tier: 'ultimate', background: 'x' }).error, 'unknown_tier');
  assert.equal(engine.plan(saved, { tier: 'standard' }).error, 'background_missing');
  assert.equal(engine.plan(saved, { tier: 'standard', imageUrl: 'https://evil.test/x.png' }).error, 'background_image_invalid');
  assert.equal(engine.plan({ ...saved, scene: { ...saved.scene, suitable: false, problem: 'slides' } }, { tier: 'standard', background: 'x' }).error, 'not_suitable');
});

test('the original sound is put back for background changes as for Henshin, and for nothing else', () => {
  assert.equal(jobs.restoresSound({ meta: { source_feature: 'background-change' } }), true);
  assert.equal(jobs.restoresSound({ meta: { source_feature: 'henshin' } }), true);
  assert.equal(jobs.restoresSound({ meta: {} }), false);
  assert.equal(jobs.audioPending({ result_url: 'https://x/y.mp4', meta: { source_feature: 'background-change', finish_video: true, source_audio_url: 'https://x/a.m4a' } }), true);
});

test('ChatGPT app: Hansora Background Changer shows its own tools; Hansora AI does not show them', async () => {
  const app = APPS.backgroundChanger;
  assert.equal(app.path, '/background-changer/app/mcp');
  const surface = await appSurface(`https://hansora.co${app.path}`);
  assert.deepEqual(surface.tools.map((t) => t.name).sort(), [...app.tools].sort());
  const analyzeTool = surface.tools.find((t) => t.name === 'analyze_video');
  assert.deepEqual(analyzeTool._meta['openai/fileParams'], ['video_files']);
  const startTool = surface.tools.find((t) => t.name === 'start_background_change');
  assert.equal(startTool._meta['openai/outputTemplate'], 'ui://hansora/generation-v9.html');
  assert.deepEqual(startTool._meta['openai/fileParams'], ['image_files']);
  assert.equal(surface.tools.find((t) => t.name === 'make_background')._meta['openai/outputTemplate'], 'ui://hansora/generation-v9.html');
  assert.match(surface.instructions, /own sound stay/);
  assert.match(surface.instructions, /never changes or swaps faces/);
  assert.doesNotMatch(surface.instructions, /MAGI|HappyWan|Seedance|Nano Banana/);
  const main = await appSurface('https://hansora.co/mcp');
  assert.equal(main.tools.some((t) => ['analyze_video', 'make_background', 'start_background_change'].includes(t.name)), false);
});

test('ChatGPT app: analyze_video → start_background_change sends one moderated request to the chosen model at the agreed price', async () => {
  const bytes = await sampleVideo();
  const realFetch = globalThis.fetch;
  const saved = new Map(), runs = [];
  let videoUrl = '';
  globalThis.fetch = async (url, init = {}) => {
    const href = String(url);
    if (href.startsWith('https://files.openai.test/')) return new Response(bytes, { headers: { 'Content-Type': 'video/mp4' } });
    if (href.startsWith('https://supabase.test/storage/v1/object/media/') && init.method === 'POST') { videoUrl = href.replace('/object/media/', '/object/public/media/'); return new Response('{}'); }
    if (videoUrl && href === videoUrl) return new Response(bytes);
    if (href === 'https://api.reapi.ai/v1/messages') return Response.json({ content: [{ type: 'text', text: JSON.stringify(SCENE_JSON) }] });
    if (href.startsWith('https://supabase.test/storage/v1/object/generation-history/')) {
      if (init.method === 'POST') { saved.set(href, Buffer.from(init.body)); return new Response('{}'); }
      return saved.has(href) ? new Response(saved.get(href)) : new Response('', { status: 404 });
    }
    if (href === 'https://hansora.co/.netlify/functions/safe-run') { runs.push(JSON.parse(init.body)); return Response.json({ ok: true, submitted: true, status: 'pending' }, { status: 201 }); }
    return new Response('{}', { status: 404 });
  };
  const opened = await openApp(`https://hansora.co${APPS.backgroundChanger.path}`);
  try {
    const looked = (await opened.call('analyze_video', { video_files: [{ download_url: 'https://files.openai.test/v', file_id: 'file_v', mime_type: 'video/mp4', file_name: 'v.mp4' }], wish: 'something calm' })).structuredContent;
    assert.equal(looked.ok, true, JSON.stringify(looked));
    assert.equal(looked.charged, false);
    assert.equal(looked.ideas.length, 3);
    assert.equal(looked.prices[1].prices['720p'], engine.priceFor('standard', '720p', { seconds: looked.video.seconds, width: 360, height: 640 }));
    assert.equal(runs.length, 0, 'nothing started or charged by looking');
    const price = looked.prices[1].prices['720p'];
    const wrong = await opened.call('start_background_change', { video_ref: looked.video_ref, level: 'standard', background: 'a calm library', credits: price + 1 });
    assert.equal(wrong.structuredContent.error, 'price_changed');
    assert.equal(wrong.structuredContent.credits, price);
    assert.equal(runs.length, 0);
    const started = (await opened.call('start_background_change', { video_ref: looked.video_ref, level: 'standard', background: 'a calm library', credits: price })).structuredContent;
    assert.equal(started.ok, true, JSON.stringify(started));
    assert.equal(started.credits_used, price);
    assert.equal(runs.length, 1);
    const [run] = runs;
    assert.equal(run.target_endpoint, '/.netlify/functions/run-happywan');
    assert.equal(run.payload.expected_credits, price);
    assert.equal(run.payload.background_change, true);
    assert.equal(run.payload.run_id, started.run_id);
    assert.match(run.prompt, /a calm library/);
    assert.match(run.prompt, /desk with a laptop/);
    const stranger = await opened.call('start_background_change', { video_ref: 'bgc1_000000000000000000000000', level: 'standard', background: 'x', credits: price });
    assert.equal(stranger.structuredContent.error, 'video_ref_unknown');
  } finally { await opened.close(); globalThis.fetch = realFetch; }
});
