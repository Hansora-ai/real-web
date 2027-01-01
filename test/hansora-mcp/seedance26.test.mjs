import assert from 'node:assert/strict';
import test from 'node:test';
import { buildGenerationPayload, getModel, getRunner, listModels, quote, VIDEO_SELECTION_GUIDE } from '../../lib/hansora-mcp/registry.mjs';
import { modelIdOf } from '../../lib/hansora-mcp/failures.mjs';
import seedance26Pricing from '../../public/seedance26-pricing.js';
import { build } from '../../lib/reapi/seedance26-request.cjs';

const img = (name) => `https://s.test/${name}.png`;

test('Seedance 2.6 is the first complex-video option; Muse Video 2 is fourth, normal quality at the lowest price', () => {
  const order = ['Our best, cinema quality: Seedance 2.6, 720p', 'Newest model, great quality, low price: HappyWan, 720p', 'Sharp 1080p, low price: MAGI-2.5, 1080p', 'Normal quality, lowest price: Muse Video 2, 720p']
    .map((line) => VIDEO_SELECTION_GUIDE.indexOf(line));
  assert.ok(order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1])), String(order));
  assert.doesNotMatch(VIDEO_SELECTION_GUIDE, /Our best, cinema quality: Seedance 2\.5/);
  // 2.6 Flash only on request.
  assert.match(VIDEO_SELECTION_GUIDE, /Seedance 2\.6 Flash, 720p or 1080p \(only when the user asks for it/);
  assert.match(getModel('seedance26-flash').recommendation, /Not in the step 4 question/);
});

test('Seedance 2.6 and 2.6 Flash run on their launchers at the website price', () => {
  assert.equal(getRunner('seedance 2.6'), '/.netlify/functions/run-seedance-26');
  assert.equal(getRunner('seedance-2-6-flash'), '/.netlify/functions/run-seedance-26-flash');
  assert.ok(listModels({ category: 'video' }).some((m) => m.id === 'seedance26' && m.availability === 'available'));
  assert.equal(modelIdOf({ provider: 'Seedance 2.6', meta: { model_id: 'seedance26' } }), 'seedance26');
  assert.equal(modelIdOf({ provider: 'Seedance 2.6 Flash', meta: { model_id: 'seedance26-flash' } }), 'seedance26-flash');
  for (const [model, resolution, duration, inputSeconds] of [['seedance26', '720p', 10, 0], ['seedance26', '1080p', 5, 0], ['seedance26', '4k', 10, 0], ['seedance26', '720p', 10, 5], ['seedance26-flash', '720p', 10, 0], ['seedance26-flash', '1080p', 10, 5]]) {
    const expected = seedance26Pricing.quote({ model, resolution, duration, inputSeconds }).displayedCredits;
    const got = quote(model, { duration, resolution, has_video_input: inputSeconds > 0, source_video_duration: inputSeconds || undefined });
    assert.equal(got.displayedCredits, expected, `${model} ${resolution} ${duration}s +${inputSeconds}`);
  }
  assert.equal(quote('seedance26', { duration: 10 }).displayedCredits, 322);
  assert.equal(quote('seedance26', { duration: 10 }).settings.resolution, '720p');
  assert.equal(quote('seedance26-flash', { duration: 10, resolution: '4K' }).settings.resolution, '720p');
  assert.equal(quote('seedance26', { duration: 10, resolution: '4K' }).settings.resolution, '4K');
});

test('Seedance 2.6 requests send every image as a reference and pass the launcher\'s own checks', () => {
  const p = buildGenerationPayload('seedance26', { prompt: '@image1 meets @image2', image_urls: [img('a'), img('b')], video_urls: ['https://s.test/v.mp4'], audio_urls: ['https://s.test/a.mp3'], first_frame_url: img('c'), duration: 12, resolution: '4K' }, 'u', 'r');
  assert.equal(p.first_frame_url, undefined);
  assert.equal(p.last_frame_url, undefined);
  assert.deepEqual(p.reference_image_urls, [img('c'), img('a'), img('b')]);
  assert.deepEqual([p.duration, p.resolution, p.aspect_ratio, p.generate_audio], [12, '4k', 'adaptive', true]);
  const sent = build(p, 'seedance-2-6', { inputSeconds: 5 }).payload;
  assert.deepEqual([sent.model, sent.resolution, sent.duration, sent.image_urls.length, sent.video_urls.length, sent.audio_urls.length], ['seedance-2-6', '4k', 12, 3, 1, 1]);
  const text = buildGenerationPayload('seedance26-flash', { prompt: 'A fox runs', duration: 40, resolution: '4K', sound: false }, 'u', 'r');
  assert.deepEqual([text.duration, text.resolution, text.aspect_ratio, text.generate_audio], [30, '720p', '16:9', false]);
  assert.equal(build(text, 'seedance-2-6-flash').payload.model, 'seedance-2-6-flash');
  const many = buildGenerationPayload('seedance26-flash', { prompt: 'x', image_urls: Array.from({ length: 12 }, (_, i) => img(i)) }, 'u', 'r');
  assert.equal(many.reference_image_urls.length, 10);
});
