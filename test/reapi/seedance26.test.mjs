import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { runCost } from '../../lib/business/costs.mjs';

const require = createRequire(import.meta.url);
const pricing = require('../../public/seedance26-pricing.js');
const { build } = require('../../lib/reapi/seedance26-request.cjs');

test('Seedance 2.6 prices: reAPI rate / 0.75, rounded up (25% margin)', () => {
  const shown = (o) => pricing.quote(o).displayedCredits;
  assert.equal(shown({ model: 'seedance26', duration: 10, resolution: '720p' }), 322);
  assert.equal(shown({ model: 'seedance26', duration: 10, resolution: '1080p' }), 788);
  assert.equal(shown({ model: 'seedance26', duration: 10, resolution: '4k' }), 1282);
  assert.equal(shown({ model: 'seedance26-flash', duration: 10, resolution: '720p' }), 136);
  assert.equal(shown({ model: 'seedance26-flash', duration: 10, resolution: '1080p' }), 274);
  assert.equal(shown({ model: 'seedance26', duration: 4, resolution: '720p' }), 129);
  assert.equal(shown({ model: 'seedance26-flash', duration: 4, resolution: '720p' }), 55);
  // A reference video: "ref" rate on output + max(output, input) seconds.
  const withVideo = pricing.quote({ model: 'seedance26-flash', duration: 10, resolution: '720p', inputSeconds: 12.4 });
  assert.equal(withVideo.billedSeconds, 23);
  assert.equal(withVideo.displayedCredits, Math.ceil(0.061 * 23 / 0.75 * 100 - 1e-9));
  assert.equal(pricing.quote({ model: 'seedance26', duration: 10, inputSeconds: 3 }).billedSeconds, 20);
  assert.throws(() => pricing.quote({ model: 'seedance26-flash', resolution: '4k' }), /720p, 1080p/);
  assert.throws(() => pricing.quote({ model: 'seedance26', duration: 3 }), /4–30/);
  assert.throws(() => pricing.quote({ model: 'seedance26', duration: 31 }), /4–30/);
});

test('Seedance 2.6 request: flat reAPI fields, references only', () => {
  const { payload, quote } = build({ prompt: 'A cat', duration: 8, resolution: '1080p', aspect_ratio: 'auto',
    reference_image_urls: ['https://a/i.png'], reference_audio_urls: ['https://a/v.mp3'] }, 'seedance-2-6');
  assert.deepEqual(payload, { model: 'seedance-2-6', prompt: 'A cat', size: 'adaptive', resolution: '1080p', duration: 8,
    generate_audio: true, watermark: false, content_filter: true, omni_reference_task_type: 'reference',
    image_urls: ['https://a/i.png'], audio_urls: ['https://a/v.mp3'] });
  assert.equal(quote.displayedCredits, pricing.quote({ model: 'seedance26', duration: 8, resolution: '1080p' }).displayedCredits);
  const text = build({ prompt: 'Sea', aspect_ratio: '9:16' }, 'seedance-2-6-flash').payload;
  assert.equal(text.model, 'seedance-2-6-flash');
  assert.equal('omni_reference_task_type' in text, false);
  assert.equal(text.size, '9:16');
  assert.equal(text.duration, 5);
});

test('Seedance 2.6 request: refusals before anything is charged', () => {
  assert.throws(() => build({ prompt: '' }, 'seedance-2-6'), /prompt/);
  assert.throws(() => build({ prompt: 'x', first_frame_url: 'https://a/f.png' }, 'seedance-2-6'), /not first or last frames/);
  assert.throws(() => build({ prompt: 'x', reference_image_urls: Array(11).fill('https://a/i.png') }, 'seedance-2-6-flash'), /up to 10 images/);
  assert.throws(() => build({ prompt: 'x', reference_video_urls: Array(6).fill('https://a/v.mp4') }, 'seedance-2-6-flash'), /5 videos/);
  assert.ok(build({ prompt: 'x', reference_image_urls: Array(30).fill('https://a/i.png') }, 'seedance-2-6'));
  assert.throws(() => build({ prompt: 'x', reference_image_urls: Array(31).fill('https://a/i.png') }, 'seedance-2-6'), /up to 30 images/);
  assert.throws(() => build({ prompt: 'x', aspect_ratio: '3:2' }, 'seedance-2-6'), /aspect ratio/);
  assert.throws(() => build({ prompt: 'x', resolution: '480p' }, 'seedance-2-6'), /720p/);
});

test('Seedance 2.6 business cost follows the reAPI rate card', () => {
  assert.equal(runCost({ provider: 'Seedance 2.6', model: 'seedance-2-6', resolution: '1080p', duration: 10, status: 'done' }).usd, 5.91);
  const flash = runCost({ provider: 'Seedance 2.6 Flash', model: 'seedance-2-6-flash', resolution: '720p', duration: 10, billed_seconds: 22, input_seconds: 12, status: 'done' });
  assert.equal(flash.model, 'Seedance 2.6 Flash');
  assert.ok(Math.abs(flash.usd - 1.342) < 1e-9);
  assert.equal(runCost({ provider: 'Seedance 2.5', model: 'doubao-seedance-2.5-face', resolution: '720p', duration: 10, status: 'done' }).model, 'Seedance 2.5');
});

test('Seedance 2.6 is wired into the run functions, menus and pages (NEW)', () => {
  const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
  assert.match(read('netlify/functions/run-seedance-26.js'), /handler\('seedance-2-6'\)/);
  assert.match(read('netlify/functions/run-seedance-26-flash.js'), /handler\('seedance-2-6-flash'\)/);
  const safe = read('netlify/functions/safe-run.cjs');
  for (const name of ['run-seedance-26', 'run-seedance-26-flash']) {
    assert.match(safe, new RegExp(`'/\\.netlify/functions/${name}'`));
    assert.match(read('netlify.toml'), new RegExp(`\\[functions\\."${name}"\\]`));
  }
  const header = read('public/header.js');
  assert.match(header, /id: 'seedance26'.*badge: 'NEW'/);
  assert.match(header, /id: 'seedance26-flash'.*badge: 'NEW'/);
  for (const id of ['kling45', 'muse-video-2', 'kling40-flash']) assert.doesNotMatch(header, new RegExp(`id: '${id}'.*badge: 'NEW'`));
  for (const suffix of ['', '_ru', '_arm']) {
    const page = read(`public/search-models${suffix}.html`);
    assert.match(page, /VIDEO_MODEL_ORDER = \['seedance25', 'happywan', 'seedance26', 'seedance26-flash', 'magi-2-5', 'seedance25-flash', 'magi-2'/);
    assert.match(page, /id: 'seedance26', name: 'Seedance 2\.6'[\s\S]*?endpoint: '\/\.netlify\/functions\/run-seedance-26'[\s\S]*?resolutionOptions: \['720p','1080p','4k'\][\s\S]*?isNew: true/);
    assert.match(page, /id: 'seedance26-flash', name: 'Seedance 2\.6 Flash'[\s\S]*?endpoint: '\/\.netlify\/functions\/run-seedance-26-flash'[\s\S]*?isNew: true/);
    assert.match(page, /'seedance26', 'seedance26-flash'\]\.includes\(model\?\.id\) \? 'reapi-check'/);
    assert.match(page, /seedance26-pricing\.js\?v=/);
    assert.match(page, /case 'seedance26':\s*case 'seedance26-flash':/);
    const models = read(`public/models${suffix}.html`);
    assert.match(models, /id: 'seedance26', logo: 5/);
    assert.match(models, /'seedance26': 'NEW', 'seedance26-flash': 'NEW'/);
    assert.match(models, /'happywan': 'NEW', 'magi-2': 'NEW'/);
    for (const id of ['muse-video-2', 'kling45', 'kling40-flash', 'seedance25-flash', 'gemini-omni-flash-1-2', 'wan-3']) assert.doesNotMatch(models, new RegExp(`'${id}': 'NEW'`));
  }
});
