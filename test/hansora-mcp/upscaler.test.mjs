import assert from 'node:assert/strict';
import test from 'node:test';

// Storage and the website's upscaler are reached through fetch in this test (set before the server modules load).
process.env.SUPABASE_URL = 'https://supabase.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
process.env.SUPABASE_BUCKET = 'media';
const { APPS } = await import('../../lib/hansora-mcp/apps.mjs');
const { imageFactorFor, normalizeSize, sizesFor } = await import('../../lib/hansora-mcp/upscaler.mjs');
const { appSurface, openApp } = await import('./app-surface.mjs');
const imagePricing = (await import('../../public/image-upscale-pricing.js')).default;
const videoPricing = (await import('../../public/video-upscale-pricing.js')).default;

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const UPLOADS = 'https://supabase.test/storage/v1/object/public/media/images/user-uploads/';
const reply = (status, value) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });

test('sizes: the names people use map to the sizes each kind offers', () => {
  assert.deepEqual(sizesFor('video'), ['1080p', '2K', '4K']);
  assert.deepEqual(sizesFor('image'), ['2K', '4K', '8K']);
  assert.equal(normalizeSize('video', '4k'), '4K');
  assert.equal(normalizeSize('video', '2160p'), '4K');
  assert.equal(normalizeSize('video', 'Full HD'), '1080p');
  assert.equal(normalizeSize('video', '8K'), '');
  assert.equal(normalizeSize('image', '1080p'), '');
  assert.equal(normalizeSize('image', '8k'), '8K');
  assert.equal(normalizeSize('image', 'huge'), '');
});

test('image scale: the largest scale that stays within the chosen size, priced at that size by the website', () => {
  for (const [w, h, size, factor] of [[1000, 1000, '2K', 2], [1000, 1000, '4K', 4], [1000, 1000, '8K', 8], [512, 512, '2K', 4], [2000, 2000, '2K', null], [2000, 2000, '4K', 2], [4000, 2000, '8K', 2], [1024, 768, '4K', 4]]) {
    assert.equal(imageFactorFor(w, h, size), factor, `${w}×${h} to ${size}`);
    // The website prices the chosen scale at exactly that size (2 / 4 / 10 credits).
    if (factor) assert.equal(imagePricing.quote({ factor, width: w, height: h }).resolution, size);
  }
  // A very wide image never goes past 16384 pixels on a side.
  assert.equal(imageFactorFor(4000, 100, '8K'), 4);
  assert.deepEqual(['2K', '4K', '8K'].map((size) => imagePricing.quote({ factor: imageFactorFor(1000, 1000, size), width: 1000, height: 1000 }).displayedCredits), [2, 4, 10]);
});

test('Hansora Upscaler has its own address and only its tools; Hansora AI does not show them', async () => {
  const app = APPS.upscaler;
  for (const path of [app.path, app.testPath]) {
    const surface = await appSurface('https://hansora.co' + path);
    assert.equal(surface.serverInfo.name, 'Hansora Upscaler');
    assert.deepEqual(surface.tools.map((tool) => tool.name).sort(), [...app.tools].sort());
    const quote = surface.tools.find((tool) => tool.name === 'quote_upscale');
    assert.deepEqual(quote._meta['openai/fileParams'], ['image_files', 'video_files']);
    assert.match(quote.description, /Nothing is charged/);
    const start = surface.tools.find((tool) => tool.name === 'upscale_media');
    assert.match(start.description, /quote_upscale/);
    // The card shows the progress and the result.
    assert.match(String(start._meta['openai/outputTemplate']), /^ui:\/\/hansora\//);
    assert.match(surface.instructions, /only upscales images and videos/);
  }
  for (const other of ['/mcp', APPS.ads.path, APPS.music.path, APPS.photoAnimator.path]) {
    const tools = (await appSurface('https://hansora.co' + other)).tools.map((tool) => tool.name);
    assert.ok(!tools.includes('quote_upscale') && !tools.includes('upscale_media'), other);
  }
});

// A fake hansora.co: storage keeps the copies, run-upscale answers like lib/kie/upscale.cjs.
function fakeSite({ width = 1000, height = 1000, seconds = 10, videoHeight = 720, credits = 1000, blocked = false } = {}) {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    const href = String(url);
    if (href.startsWith('https://files.chatgpt.test/')) return new Response(PNG, { status: 200, headers: { 'Content-Type': 'image/png' } });
    if (href.startsWith('https://supabase.test/storage/v1/object/media/')) return reply(200, { Key: 'ok' });
    if (href.endsWith('/.netlify/functions/run-upscale')) {
      const body = JSON.parse(options.body);
      calls.push(body);
      if (blocked) return reply(422, { submitted: false, code: 'CONTENT_POLICY_BLOCKED', error: 'This request was blocked by the content policy.' });
      if (body.kind === 'image' && !String(body.fileUrl).startsWith(UPLOADS)) return reply(400, { submitted: false, error: 'Upload an original image file first.' });
      let quote;
      if (body.kind === 'image') {
        try { quote = imagePricing.quote({ factor: body.upscale_factor, width, height }); } catch (error) { return reply(400, { submitted: false, error: error.message }); }
      } else {
        if (body.videoResolution === '1080P' && videoHeight >= 1080) return reply(400, { submitted: false, error: 'This video is already 1080p or sharper.', code: 'already_1080p' });
        quote = videoPricing.quote({ resolution: body.videoResolution, seconds });
      }
      if (body.expected_credits !== quote.displayedCredits) {
        return reply(409, { submitted: false, displayed_credits: quote.displayedCredits, ...(body.kind === 'image' ? { width, height } : { duration_seconds: seconds }) });
      }
      if (quote.displayedCredits > credits) return reply(402, { submitted: false, error: 'Not enough credits.' });
      return reply(201, { submitted: true, run_id: body.run_id, status: 'pending' });
    }
    if (href.startsWith('https://supabase.test/rest/v1/user_generations')) {
      // The user's own Hansora video, found by its result link.
      return reply(200, href.includes('result_url') ? [{ id: 1, kind: 'video', prompt: 'A cat', result_url: 'https://supabase.test/storage/v1/object/public/media/v.mp4', created_at: new Date().toISOString(), meta: { run_id: 'test-user-mcp-1-abc', status: 'completed' } }] : []);
    }
    if (href.startsWith('https://supabase.test/')) return reply(200, []);
    throw new Error(`unexpected fetch ${href}`);
  };
  return { calls, fetchImpl };
}

async function withSite(options, run) {
  const site = fakeSite(options);
  const realFetch = globalThis.fetch;
  globalThis.fetch = site.fetchImpl;
  const opened = await openApp('https://hansora.co' + APPS.upscaler.path);
  try { await run(opened, site.calls); } finally { await opened.close(); globalThis.fetch = realFetch; }
}
const value = (result) => result.structuredContent ?? JSON.parse(result.content[0].text);
const image = [{ download_url: 'https://files.chatgpt.test/photo', file_id: 'file_1', mime_type: 'image/png' }];

test('an attached image: quoted at the scale that fits 4K, then started at exactly that price', async () => {
  await withSite({ width: 1000, height: 1000 }, async (opened, calls) => {
    const quoted = value(await opened.call('quote_upscale', { media: 'image', size: '4k', image_files: image }));
    assert.equal(quoted.ok, true, JSON.stringify(quoted));
    assert.equal(quoted.size, '4K');
    assert.equal(quoted.credits, 4);
    assert.equal(quoted.scale, 4);
    assert.equal(quoted.output_width, 4000);
    assert.equal(quoted.charged, false);
    assert.ok(quoted.file_ref.startsWith(UPLOADS), quoted.file_ref);
    assert.match(quoted.next_step, /4 credits/);
    // Only price checks so far: nothing was started.
    assert.ok(calls.every((call) => call.expected_credits === -1));
    assert.equal(calls[0].upscale_factor, 1);

    const started = await opened.call('upscale_media', { media: 'image', size: '4K', file_ref: quoted.file_ref, credits: 4 });
    const run = value(started);
    assert.notEqual(started.isError, true, JSON.stringify(run));
    assert.equal(run.generated, true);
    assert.equal(run.credits_used, 4);
    assert.match(run.run_id, /^test-user-mcp-/);
    assert.equal(run.model_name, 'Image Upscale · 4K');
    const submitted = calls.at(-1);
    assert.deepEqual([submitted.expected_credits, submitted.upscale_factor, submitted.fileUrl, submitted.uid], [4, 4, quoted.file_ref, 'test-user']);
  });
});

test('a video: priced per second for 2K and 4K; 1080p is refused for a video that is already 1080p', async () => {
  await withSite({ seconds: 10, videoHeight: 1080 }, async (opened, calls) => {
    const link = 'https://supabase.test/storage/v1/object/public/media/v.mp4';
    const fourK = value(await opened.call('quote_upscale', { media: 'video', size: '4K', source_url: link }));
    assert.equal(fourK.ok, true, JSON.stringify(fourK));
    assert.equal(fourK.credits, videoPricing.quote({ resolution: '4K', seconds: 10 }).displayedCredits);
    assert.equal(fourK.file_ref, 'hansora-run:test-user-mcp-1-abc');
    assert.equal(calls.at(-1).source_run_id, 'test-user-mcp-1-abc');
    assert.equal(calls.at(-1).videoResolution, '4K');
    const sharp = await opened.call('quote_upscale', { media: 'video', size: '1080p', source_url: link });
    assert.equal(sharp.isError, true);
    assert.equal(value(sharp).error, 'already_sharp');
    const started = value(await opened.call('upscale_media', { media: 'video', size: '4K', file_ref: fourK.file_ref, credits: fourK.credits }));
    assert.equal(started.generated, true, JSON.stringify(started));
    assert.equal(calls.at(-1).expected_credits, fourK.credits);
  });
});

test('nothing starts on a wrong price, a size that is not offered, too few credits, a blocked file or a made-up file', async () => {
  await withSite({ width: 1000, height: 1000, credits: 3 }, async (opened, calls) => {
    const quoted = value(await opened.call('quote_upscale', { media: 'image', size: '4K', image_files: image }));
    const wrong = await opened.call('upscale_media', { media: 'image', size: '4K', file_ref: quoted.file_ref, credits: 2 });
    assert.equal(value(wrong).error, 'price_changed');
    assert.equal(value(wrong).credits_required, 4);
    assert.ok(calls.every((call) => call.expected_credits === -1));
    const poor = await opened.call('upscale_media', { media: 'image', size: '4K', file_ref: quoted.file_ref, credits: 4 });
    assert.equal(value(poor).error, 'insufficient_credits');
    assert.equal(value(await opened.call('quote_upscale', { media: 'image', size: '1080p', image_files: image })).error, 'size_not_offered');
    assert.equal(value(await opened.call('upscale_media', { media: 'image', size: '4K', file_ref: 'https://evil.test/x.png', credits: 4 })).error, 'file_needed');
    assert.equal(value(await opened.call('quote_upscale', { media: 'image', size: '4K' })).error, 'file_needed');
  });
  await withSite({ width: 3000, height: 3000 }, async (opened) => {
    const small = value(await opened.call('quote_upscale', { media: 'image', size: '2K', image_files: image }));
    assert.equal(small.error, 'size_too_small');
    assert.deepEqual(small.sizes, ['8K']);
  });
  await withSite({ blocked: true }, async (opened, calls) => {
    const blocked = await opened.call('quote_upscale', { media: 'image', size: '4K', image_files: image });
    assert.equal(value(blocked).error, 'blocked');
    assert.ok(calls.every((call) => call.expected_credits === -1));
  });
});
