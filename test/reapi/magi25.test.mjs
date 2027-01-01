import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { runCost } from '../../lib/business/costs.mjs';

const require = createRequire(import.meta.url);
const pricing = require('../../public/magi25-pricing.js');
const { build } = require('../../lib/reapi/magi25-request.cjs');
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('MAGI-2.5 prices: $0.08 per second plus $0.05 per reference video second, 30% margin', () => {
  const shown = (o) => pricing.quote(o).displayedCredits;
  assert.deepEqual([4, 5, 10, 30].map((duration) => shown({ duration })), [46, 58, 115, 343]);
  assert.equal(shown({ duration: 10, inputSeconds: 10 }), 186);
  assert.equal(pricing.quote({ duration: 5, inputSeconds: 7.2 }).inputSeconds, 8);
  for (const bad of [{ duration: 3 }, { duration: 31 }, { duration: 5.5 }, { resolution: '720p' }, { inputSeconds: 31 }]) assert.throws(() => pricing.quote(bad));
  // Never below our cost, also when reAPI rounds each of ten clips up.
  assert.ok(pricing.quote({ duration: 4, inputSeconds: 25 }).displayedCredits / 100 > 0.08 * 4 + 0.05 * 30);
});

test('MAGI-2.5 request: one model, three modes, only documented fields', () => {
  assert.deepEqual(build({ prompt: 'A cat', duration: 8, aspect_ratio: '9:16' }).payload,
    { model: 'magi-2.5', prompt: 'A cat', duration: 8, resolution: '1080p', aspect_ratio: '9:16', generate_audio: true, content_filter: true });
  const frames = build({ prompt: 'Go', aspect_ratio: 'auto', first_frame_url: 'https://a/1.png', last_frame_url: 'https://a/2.png' }).payload;
  assert.deepEqual(frames.image_urls, ['https://a/1.png', 'https://a/2.png']);
  assert.equal('aspect_ratio' in frames || 'omni_reference_task_type' in frames, false);
  const refs = build({ prompt: 'Go', reference_image_urls: ['https://a/1.png'], reference_video_urls: ['https://a/v.mp4'] }, 'magi-2-5', { inputSeconds: 6 });
  assert.equal(refs.payload.omni_reference_task_type, 'reference');
  assert.deepEqual(refs.payload.video_urls, ['https://a/v.mp4']);
  assert.equal(refs.quote.displayedCredits, 100);
});

test('MAGI-2.5 request: refusals before anything is charged', () => {
  assert.throws(() => build({ prompt: '', first_frame_url: 'https://a/1.png' }), /prompt/);
  assert.throws(() => build({ prompt: 'x', last_frame_url: 'https://a/1.png' }), /first frame/);
  assert.throws(() => build({ prompt: 'x', first_frame_url: 'https://a/1.png', reference_image_urls: ['https://a/2.png'] }), /combined/);
  assert.throws(() => build({ prompt: 'x', first_frame_url: 'https://a/1.png', aspect_ratio: '21:9' }), /21:9/);
  assert.throws(() => build({ prompt: 'x', aspect_ratio: '3:2' }), /aspect ratio/);
  assert.throws(() => build({ prompt: 'x', reference_image_urls: Array(31).fill('https://a/i.png') }), /up to 30 images/);
});

test('MAGI-2.5 business cost', () => {
  const plain = runCost({ provider: 'MAGI-2.5', model: 'magi-2.5', resolution: '1080p', duration: 10, status: 'done' });
  assert.equal(plain.model, 'MAGI-2.5'); assert.equal(plain.usd, 0.8);
  assert.ok(Math.abs(runCost({ provider: 'MAGI-2.5', model: 'magi-2.5', resolution: '1080p', duration: 10, input_seconds: 8, status: 'done' }).usd - 1.2) < 1e-9);
  assert.equal(runCost({ provider: 'MAGI-2', model: 'magi-2-text-to-video', duration: 10, status: 'done' }).model, 'MAGI-2');
});

test('MAGI-2.5 is in the run functions, menus and pages, before MAGI-2', () => {
  assert.match(read('netlify/functions/run-magi-2-5.js'), /handler\('magi-2-5'\)/);
  assert.match(read('netlify/functions/safe-run.cjs'), /'\/\.netlify\/functions\/run-magi-2-5'/);
  assert.match(read('netlify.toml'), /\[functions\."run-magi-2-5"\]/);
  const header = read('public/header.js');
  assert.ok(header.indexOf("id: 'magi-2-5'") < header.indexOf("id: 'magi-2',"));
  for (const suffix of ['', '_ru', '_arm']) {
    const page = read(`public/search-models${suffix}.html`);
    assert.match(page, /id: 'magi-2-5', name: 'MAGI-2\.5'[\s\S]*?endpoint: '\/\.netlify\/functions\/run-magi-2-5'[\s\S]*?isNew: true/);
    assert.match(page, /case 'magi-2-5':\s*case 'magi-2':/);
    assert.match(page, /magi25-pricing\.js\?v=/);
    const models = read(`public/models${suffix}.html`);
    assert.ok(models.indexOf("id: 'magi-2-5'") < models.indexOf("id: 'magi-2',"));
    assert.match(models, /'magi-2-5': 'NEW'/);
  }
});

test('The Pricing page shows the newest models at their real prices', () => {
  const p = (file, options) => require(`../../public/${file}`).quote(options).internalCredits;
  const images = require('../../public/new-image-pricing.js');
  const real = {
    'Seedance 2.5 720p': p('seedance-pricing.js', { model: 'seedance25', variant: 'standard', resolution: '720p', duration: 5, inputSeconds: 0 }),
    'HappyWan 720p': p('happywan-pricing.js', { resolution: '720p', duration: 5 }),
    'Seedance 2.6 720p': p('seedance26-pricing.js', { duration: 5 }),
    'Seedance 2.6 Flash 720p': p('seedance26-pricing.js', { model: 'seedance26-flash', duration: 5 }),
    'MAGI-2.5 1080p': p('magi25-pricing.js', { duration: 5 }),
    'Seedance 2.5 Flash 720p': p('seedance-pricing.js', { model: 'seedance25', variant: 'flash', resolution: '720p', duration: 5, inputSeconds: 0 }),
    'MAGI-2 1080p': p('magi-pricing.js', { duration: 5 }),
    'Kling 4.5 480p': p('kling45-pricing.js', { resolution: '480p', duration: 5 }),
    'Kling 4.5 1080p': p('kling45-pricing.js', { resolution: '1080p', duration: 5 }),
    'Muse Video 2 720p': p('muse2-pricing.js', { duration: 10 }),
    'Kling 4.0 Flash 720p': p('kling4-pricing.js', { flash: true, duration: 5 }),
    'Kling 4.0 720p': p('kling4-pricing.js', { duration: 5 }),
    'Wan 3.0 720p': p('wan-pricing.js', { resolution: '720p', duration: 5 }),
    'Gemini Omni 1.2 Flash 720p': p('gemini-omni-12-pricing.js', { resolution: '720p', duration: 5 }),
    'Seedream 5.5 1K': images.quote('seedream-5-5').internalCredits,
    'FLUX 3 Klein 1K': images.quote('flux-3-klein').internalCredits
  };
  for (const suffix of ['', '_ru', '_arm']) {
    const page = read(`public/pricing${suffix}.html`);
    for (const [name, credits] of Object.entries(real)) {
      const row = page.split(`<strong>${name}</strong><small>`)[1]?.split('\n</div>')[0];
      assert.ok(row, `${name} in pricing${suffix}`);
      assert.equal(parseFloat(row), credits, `${name}: update pricing${suffix}.html`);
      assert.deepEqual([...row.matchAll(/">(\d+) /g)].map((m) => Number(m[1])), [90, 200, 510, 1050].map((pack) => Math.floor(pack / credits + 1e-9)), name);
    }
  }
});
