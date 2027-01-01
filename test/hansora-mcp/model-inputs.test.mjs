import assert from 'node:assert/strict';
import test from 'node:test';
import { buildGenerationPayload, getModel, getRunner, quote, VIDEO_SELECTION_GUIDE } from '../../lib/hansora-mcp/registry.mjs';
import { optionsWithinBalance } from '../../lib/hansora-mcp/credits.mjs';

const img = (name) => `https://s.test/${name}.png`;

test('several images for Seedance are sent as references, not a first frame', () => {
  const tagged = buildGenerationPayload('seedance25', { prompt: '@image1 eats @image3 next to @image2', image_urls: [img('a'), img('b'), img('c')] }, 'u', 'r');
  assert.equal(tagged.first_frame_url, undefined);
  assert.deepEqual(tagged.reference_image_urls, [img('a'), img('b'), img('c')]);
  const explicit = buildGenerationPayload('seedance25', { prompt: 'start on this shot', first_frame_url: img('a'), image_urls: [img('b')] }, 'u', 'r');
  assert.equal(explicit.first_frame_url, img('a'));
  // A single photo is a reference too; frames only when the assistant sets them.
  const single = buildGenerationPayload('seedance25', { prompt: 'make a trend video of this guy dancing', image_urls: [img('a')] }, 'u', 'r');
  assert.equal(single.first_frame_url, undefined);
  assert.deepEqual(single.reference_image_urls, [img('a')]);
  const frame = buildGenerationPayload('seedance25', { prompt: 'Usa questa foto come primo fotogramma', first_frame_url: img('a') }, 'u', 'r');
  assert.deepEqual([frame.first_frame_url, frame.reference_image_urls], [img('a'), []]);
  const both = buildGenerationPayload('seedance20', { prompt: 'go', first_frame_url: img('a'), last_frame_url: img('b') }, 'u', 'r');
  assert.deepEqual([both.first_frame_url, both.last_frame_url], [img('a'), img('b')]);
  assert.match(getModel('seedance25').image_handling, /Only when the user explicitly asks/);
});

test('Henshin is available through create_generation with the website price', () => {
  assert.equal(getModel('henshin').name, 'Henshin');
  assert.equal(getRunner('henshin'), '/.netlify/functions/run-henshin');
  const payload = buildGenerationPayload('henshin', { prompt: 'replace the bottle with my product', video_urls: ['https://s.test/v.mp4'], image_urls: [img('p')] }, 'u', 'u-mcp-1');
  assert.deepEqual([payload.mode, payload.video_url, payload.resolution, payload.keep_audio], ['swap', 'https://s.test/v.mp4', '720p', true]);
  assert.equal(buildGenerationPayload('henshin', { prompt: 'put her into this dance', video_urls: ['https://s.test/v.mp4'], image_urls: [img('w')] }, 'u', 'r').mode, 'motion');
  assert.equal(quote('henshin', { duration: 7.2, resolution: '480p' }).displayedCredits, 98);
  assert.throws(() => buildGenerationPayload('henshin', { prompt: 'x', image_urls: [img('p')] }, 'u', 'r'), /video_required/);
});

test('cheaper options never suggest clips shorter than 5 seconds', () => {
  const options = optionsWithinBalance('kling30', { prompt: 'x' }, 3, 10);
  assert.ok(options.length > 0);
  for (const option of options) assert.ok(!(option.settings.duration < 5), `${option.model_name} ${option.settings.duration}s`);
});

test('every video model uses images by its kind: frames, frames + references, references, or one image', () => {
  const build = (id, request) => buildGenerationPayload(id, { prompt: 'p', ...request }, 'u', 'r');
  // Frames only: one image is the first frame, two are first and last.
  assert.deepEqual([build('kling25', { image_urls: [img('a')] }).image_url, build('kling25', { image_urls: [img('a')] }).tail_image_url], [img('a'), undefined]);
  const kling = build('kling25', { image_urls: [img('a'), img('b')] });
  assert.deepEqual([kling.image_url, kling.tail_image_url], [img('a'), img('b')]);
  const kling30 = build('kling30', { image_urls: [img('a'), img('b')] });
  assert.deepEqual([kling30.first_frame_url, kling30.last_frame_url], [img('a'), img('b')]);
  const veo = build('veo31-lite', { image_urls: [img('a'), img('b')] });
  assert.deepEqual([veo.firstFrameUrl, veo.lastFrameUrl, veo.referenceImageUrls], [img('a'), img('b'), []]);
  // Frames + references: references unless a frame is passed explicitly.
  for (const id of ['seedance25', 'wan27-video', 'happyhorse10', 'wan-3']) {
    const one = build(id, { image_urls: [img('a')] });
    assert.equal(one.first_frame_url, undefined, id);
    assert.deepEqual(one.reference_image_urls, [img('a')], id);
  }
  const wanFrames = build('wan27-video', { first_frame_url: img('a'), last_frame_url: img('b') });
  assert.deepEqual([wanFrames.first_frame_url, wanFrames.last_frame_url, wanFrames.reference_image_urls], [img('a'), img('b'), []]);
  const horseFrame = build('happyhorse10', { first_frame_url: img('a') });
  assert.deepEqual([horseFrame.image_urls, horseFrame.reference_image_urls], [[img('a')], []]);
  // References only: a frame passed by the host is still a reference.
  assert.deepEqual(build('gemini-omni-video', { first_frame_url: img('a'), image_urls: [img('b')] }).image_urls, [img('a'), img('b')]);
  // One image: the first one is the starting image.
  assert.deepEqual(build('grok-video', { image_urls: [img('a'), img('b')] }).image_urls, [img('a')]);
  assert.equal(build('kling26', { image_urls: [img('a'), img('b')] }).image_url, img('a'));
  // ChatGPT is told the rule for each kind.
  assert.match(getModel('kling25').image_handling, /two images are the first and last frame/);
  assert.match(getModel('wan27-video').image_handling, /reference images .* by default/);
  assert.match(getModel('gemini-omni-flash-1-1').image_handling, /no first or last frame/);
  assert.match(getModel('kling26').image_handling, /one image/);
});

test('Wan MCP quotes, explicit source clips and all reference types match the website pricing',()=>{
 assert.equal(getModel('wan-3').provider,'reAPI');assert.equal(getModel('wan-3').input.max_prompt_chars,20000);
 assert.equal(quote('wan-3',{duration:10,resolution:'480p'}).displayedCredits,50);
 assert.equal(quote('wan-3',{duration:10,resolution:'720p',has_video_input:true,source_video_duration:5}).displayedCredits,137);
 assert.throws(()=>quote('wan-3',{has_video_input:true}),/source_video_duration/);
 const request={prompt:'Follow Video 1 with Image 1 and Audio 1',source_video_url:'https://s.test/a.mp4',video_urls:['https://s.test/a.mp4','https://s.test/b.mp4'],audio_urls:['https://s.test/a.mp3'],image_urls:[img('a')],duration:10,resolution:'720p',source_video_duration:5,generate_audio:false,prompt_extend:false};
 const payload=buildGenerationPayload('wan-3',request,'u','r');
 assert.deepEqual(payload.reference_video_urls,request.video_urls);assert.deepEqual(payload.reference_audio_urls,request.audio_urls);assert.equal(payload.expected_credits,137);assert.equal(payload.audio,false);assert.equal(payload.prompt_extend,false);
 const bare=buildGenerationPayload('wan-3',{prompt:'Text only'},'u','r');assert.equal(bare.resolution,'1080p');assert.equal(bare.expected_credits,quote('wan-3').displayedCredits);
 assert.throws(()=>buildGenerationPayload('wan-3',{...request,first_frame_url:img('first')},'u','r'),/frames_cannot_mix/);
});

test('Seedance from ChatGPT has sound unless the user asked for silence', () => {
  for (const id of ['seedance25', 'seedance20', 'seedance20-mini']) {
    assert.equal(buildGenerationPayload(id, { prompt: 'a village at sunrise, no dialogue' }, 'u', 'r').generate_audio, true, id);
    assert.equal(buildGenerationPayload(id, { prompt: 'silent clip', generate_audio: false }, 'u', 'r').generate_audio, false, id);
    assert.equal(buildGenerationPayload(id, { prompt: 'silent clip', sound: false }, 'u', 'r').generate_audio, false, id);
  }
});

test('the video guide keeps sound on unless the user explicitly asked for a silent video', async () => {
  const { VIDEO_SELECTION_GUIDE } = await import('../../lib/hansora-mcp/registry.mjs');
  assert.match(VIDEO_SELECTION_GUIDE, /Sound stays on\. Make a video silent .* only when the user explicitly asked for no sound\. Never decide it yourself/);
});

test('the video guide never drops speech in another language to fit a cheaper model', async () => {
  const { VIDEO_SELECTION_GUIDE } = await import('../../lib/hansora-mcp/registry.mjs');
  assert.match(VIDEO_SELECTION_GUIDE, /Never remove the speech or singing to fit a cheaper model that cannot speak the language/);
  assert.match(VIDEO_SELECTION_GUIDE, /ask the user first and name what changes \(no voice\) and both prices/);
});

test('Seedream 5.5, FLUX 3 Klein and Kling 4.0 Flash are available at the website prices, never as a default', async () => {
  const images = (await import('../../public/new-image-pricing.js')).default;
  assert.equal(getRunner('seedream-5.5'), '/.netlify/functions/run-seedream-5-5');
  assert.equal(getRunner('flux 3 klein'), '/.netlify/functions/run-flux-3-klein');
  assert.equal(getRunner('kling-4.0-flash'), '/.netlify/functions/run-kling-40-flash');
  assert.equal(quote('seedream-5-5', { resolution: '2K', image_count: 2 }).displayedCredits, images.quote('seedream-5-5', { resolution: '2K', imageCount: 2 }).displayedCredits);
  assert.deepEqual(['1K', '2K', '4K'].map((resolution) => quote('flux-3-klein', { resolution }).displayedCredits), [1.5, 2, 5]);
  assert.equal(quote('kling40-flash', { duration: 5 }).displayedCredits, 61);
  for (const id of ['seedream-5-5', 'flux-3-klein', 'kling40-flash']) assert.match(getModel(id).recommendation, /only when the user asks/);
  const framed = buildGenerationPayload('kling40-flash', { prompt: 'A cat', first_frame_url: 'https://cdn.test/a.png', image_urls: ['https://cdn.test/b.png'], duration: 25 }, 'u', 'r');
  assert.equal(framed.first_frame_url, 'https://cdn.test/a.png');
  assert.deepEqual(framed.image_urls, []);
  assert.equal(framed.duration, 20);
  assert.equal(framed.resolution, '720p');
  const refs = buildGenerationPayload('kling40-flash', { prompt: 'A cat like @image1', image_urls: ['https://cdn.test/b.png'], duration: 8 }, 'u', 'r');
  assert.equal(refs.prompt, 'A cat like @image_1');
  assert.deepEqual(refs.image_urls, ['https://cdn.test/b.png']);
});

test('HappyWan is the 2nd complex-video option and the 31-45 s model, at the website price', async () => {
  const { VIDEO_SELECTION_GUIDE } = await import('../../lib/hansora-mcp/registry.mjs');
  assert.equal(getRunner('happy wan'), '/.netlify/functions/run-happywan');
  assert.equal(getRunner('HappyWan'), '/.netlify/functions/run-happywan');
  // 30% margin: 480p / 720p / 1080p for 5, 10 and 45 seconds.
  assert.deepEqual(['480p', '720p', '1080p'].map((resolution) => [5, 10, 45].map((duration) => quote('happywan', { duration, resolution }).displayedCredits)),
    [[31, 61, 274], [61, 122, 547], [122, 243, 1093]]);
  // Without a resolution: 720p. A reference video adds its seconds (assumed as long as the output until measured).
  assert.equal(quote('happywan', { duration: 10 }).displayedCredits, 122);
  // With a video it is a video edit: the video's seconds in plus the same length out (10 s at 720p: 20 s billed).
  assert.equal(quote('happywan', { has_video_input: true, source_video_duration: 10 }).displayedCredits, 243);
  assert.equal(quote('happywan', { has_video_input: true, source_video_duration: 4.2, resolution: '480p' }).displayedCredits, 61);
  assert.equal(quote('happywan', { duration: 60 }).settings.duration, 45);
  const order = ['Our best, cinema quality: Seedance 2.6', 'Newest model, great quality, low price: HappyWan', 'Sharp 1080p, low price: MAGI-2', 'Normal quality, lowest price: Muse Video 2'].map((line) => VIDEO_SELECTION_GUIDE.indexOf(line));
  assert.ok(order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1])), String(order));
  const text = buildGenerationPayload('happywan', { prompt: 'A knight', duration: 40, resolution: '1080p' }, 'u', 'r');
  assert.deepEqual([text.duration, text.resolution, text.aspect_ratio, text.generate_audio], [40, '1080p', '16:9', true]);
  const refs = buildGenerationPayload('happywan', { prompt: 'A knight', image_urls: ['https://cdn.test/a.png'], video_urls: ['https://cdn.test/v.mp4', 'https://cdn.test/w.mp4'], duration: 10 }, 'u', 'r');
  assert.equal(refs.resolution, '720p');
  // One video is edited; extra videos are not sent.
  assert.deepEqual([refs.reference_image_urls, refs.reference_video_urls], [['https://cdn.test/a.png'], ['https://cdn.test/v.mp4']]);
  const frame = buildGenerationPayload('happywan', { prompt: 'A knight', first_frame_url: 'https://cdn.test/a.png', duration: 5 }, 'u', 'r');
  assert.deepEqual([frame.first_frame_url, frame.aspect_ratio, frame.reference_image_urls.length], ['https://cdn.test/a.png', 'adaptive', 0]);
  assert.throws(() => buildGenerationPayload('happywan', { prompt: 'A knight', first_frame_url: 'https://cdn.test/a.png', audio_urls: ['https://cdn.test/v.mp3'] }, 'u', 'r'), /frames_cannot_mix_with_references/);
});

test('MAGI-2 still runs when it is named, at the website price, 1080p only', async () => {
  const { VIDEO_SELECTION_GUIDE } = await import('../../lib/hansora-mcp/registry.mjs');
  assert.equal(getRunner('magi 2'), '/.netlify/functions/run-magi-2');
  assert.deepEqual([5, 10, 30].map((duration) => quote('magi-2', { duration }).displayedCredits), [58, 115, 343]);
  const refs = buildGenerationPayload('magi-2', { prompt: 'A knight', image_urls: ['https://cdn.test/a.png'], duration: 10, aspect_ratio: 'adaptive', resolution: '720p' }, 'u', 'r');
  assert.equal(refs.resolution, '1080p');
  assert.equal(refs.aspect_ratio, '16:9');
  assert.deepEqual(refs.reference_image_urls, ['https://cdn.test/a.png']);
  assert.throws(() => buildGenerationPayload('magi-2', { prompt: 'A knight', first_frame_url: 'https://cdn.test/a.png', image_urls: ['https://cdn.test/b.png'], audio_urls: ['https://cdn.test/v.mp3'] }, 'u', 'r'), /frames_cannot_mix_with_references/);
});

test('Kling 4.5: only on request, frames from photos, website price', () => {
  assert.equal(getModel('kling 4.5').id, 'kling45');
  assert.equal(getRunner('kling45'), '/.netlify/functions/run-kling-45');
  const text = buildGenerationPayload('kling45', { prompt: 'a fox in snow', duration: 10, resolution: '480p', aspect_ratio: '9:16' }, 'u', 'r');
  assert.deepEqual([text.duration, text.resolution, text.aspect_ratio, text.first_frame_url, text.last_frame_url], [10, '480p', '9:16', undefined, undefined]);
  const frames = buildGenerationPayload('kling45', { prompt: 'she turns around', image_urls: [img('a'), img('b')] }, 'u', 'r');
  assert.deepEqual([frames.first_frame_url, frames.last_frame_url], [img('a'), img('b')]);
  assert.equal(quote('kling45', { duration: 5, resolution: '1080p' }).displayedCredits, 127);
  assert.equal(quote('kling45', { duration: 10, resolution: '480p' }).displayedCredits, 63);
  assert.match(getModel('kling45').recommendation || JSON.stringify(getModel('kling45')), /asks for Kling 4.5/);
});

test('Muse Video 2: step 4 option, 720p price, frames or image, video and audio references', () => {
  assert.equal(quote('muse-video-2', { duration: 10 }).displayedCredits, 18);
  assert.equal(quote('muse-video-2', { duration: 10, has_video_input: true, source_video_duration: 20 }).displayedCredits, 18);
  assert.equal(quote('muse-video-2', { duration: 45 }).settings.duration, 30);
  assert.equal(quote('muse-video-2', {}).settings.resolution, '720p');
  assert.match(VIDEO_SELECTION_GUIDE, /   - Normal quality, lowest price: Muse Video 2, 720p \(up to 30 seconds\)\n/);
  assert.doesNotMatch(VIDEO_SELECTION_GUIDE, /High quality, smooth motion: Kling 4\.0/);
  assert.match(VIDEO_SELECTION_GUIDE, /Kling 4\.0 720p or 1080p \(high quality, smooth motion\)/);
  const text = buildGenerationPayload('muse-video-2', { prompt: 'A knight', duration: 12 }, 'u', 'r');
  assert.deepEqual([text.duration, text.resolution, text.aspect_ratio, text.reference_image_urls, text.first_frame_url], [12, '720p', 'auto', [], undefined]);
  // Images are references unless ChatGPT passes a frame explicitly.
  const refs = buildGenerationPayload('muse-video-2', { prompt: 'A knight', image_urls: ['https://cdn.test/a.png', 'https://cdn.test/b.png'], video_urls: ['https://cdn.test/v.mp4'], audio_urls: ['https://cdn.test/s.mp3'], aspect_ratio: '9:16' }, 'u', 'r');
  assert.deepEqual([refs.reference_image_urls, refs.reference_video_urls, refs.reference_audio_urls, refs.first_frame_url, refs.aspect_ratio], [['https://cdn.test/a.png', 'https://cdn.test/b.png'], ['https://cdn.test/v.mp4'], ['https://cdn.test/s.mp3'], undefined, '9:16']);
  const frames = buildGenerationPayload('muse-video-2', { prompt: 'A knight', first_frame_url: 'https://cdn.test/f.png', last_frame_url: 'https://cdn.test/l.png' }, 'u', 'r');
  assert.deepEqual([frames.first_frame_url, frames.last_frame_url, frames.reference_image_urls], ['https://cdn.test/f.png', 'https://cdn.test/l.png', []]);
  assert.throws(() => buildGenerationPayload('muse-video-2', { prompt: 'x', first_frame_url: 'https://cdn.test/f.png', video_urls: ['https://cdn.test/v.mp4'] }, 'u', 'r'), /frames_cannot_mix_with_references/);
});

test('MAGI-2.5 runs at the website price, with a request its launcher accepts (Ads and Photo Animator offer it)', async () => {
  const { default: request } = await import('../../lib/reapi/magi25-request.cjs');
  for (const name of ['magi-2.5', 'Magi 2.5', 'magi-2-5', 'magi25']) assert.equal(getRunner(name), '/.netlify/functions/run-magi-2-5', name);
  // Hansora AI keeps suggesting MAGI-2 (owner, 1 Jan 2027).
  assert.equal(getRunner('magi'), '/.netlify/functions/run-magi-2');
  assert.match(VIDEO_SELECTION_GUIDE, /Sharp 1080p, low price: MAGI-2, 1080p/);
  const photo = 'https://cdn.test/a.png', clip = 'https://cdn.test/v.mp4';
  for (const [input, options, inputSeconds] of [
    [{ duration: 10 }, {}, 0],
    [{ duration: 6, first_frame_url: photo }, {}, 0],
    [{ duration: 6, first_frame_url: photo, aspect_ratio: '21:9' }, {}, 0],
    [{ duration: 10, image_urls: [photo], aspect_ratio: '9:16' }, {}, 0],
    [{ duration: 10, source_video_url: clip }, { has_video_input: true, source_video_duration: 8 }, 8]
  ]) {
    const payload = buildGenerationPayload('magi-2-5', { prompt: 'A knight', ...input }, 'u', 'r');
    const built = request.build(payload, 'magi-2-5', { inputSeconds });
    assert.equal(built.payload.model, 'magi-2.5');
    assert.equal(built.quote.displayedCredits, quote('magi-2-5', { duration: input.duration, ...options }).displayedCredits, JSON.stringify(input));
    if (input.first_frame_url) { assert.deepEqual(built.payload.image_urls, [photo]); assert.equal(built.payload.aspect_ratio, undefined); assert.equal(built.payload.omni_reference_task_type, undefined); }
  }
  assert.deepEqual([5, 10, 30].map((duration) => quote('magi-2-5', { duration }).displayedCredits), [58, 115, 343]);
});
