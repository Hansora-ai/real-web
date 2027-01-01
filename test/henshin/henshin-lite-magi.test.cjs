'use strict';
process.env.SUPABASE_URL = 'https://db.test';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
process.env.REAPI_API_KEY = 'reapi';
const test = require('node:test');
const assert = require('node:assert/strict');
const magi = require('../../lib/reapi/henshin-lite-magi.cjs');
const pricing = require('../../public/kling4-pricing.js');

const URL_VIDEO = 'https://db.test/storage/v1/object/public/video/u/source.mp4';
const URL_IMAGE = 'https://db.test/storage/v1/object/public/video/u/face.jpg';
const body = (extra = {}) => ({ run_id: 'run-12345678', henshin_model: 'lite', mode: 'motion', video_url: URL_VIDEO, image_urls: [URL_IMAGE], resolution: '720p', source_video_duration: 20, keep_audio: true, ...extra });
const event = b => ({ httpMethod: 'POST', headers: { authorization: 'Bearer t' }, body: JSON.stringify(b) });

function deps({ seconds = 19.6, existing = null, width = 720, height = 1280 } = {}) {
  const log = { reserve: null, submitted: null, attach: null };
  return {
    log,
    deps: {
      auth: async () => ({ id: '11111111-1111-1111-1111-111111111111' }),
      db: async () => (existing ? [existing] : []),
      prepareSource: async (url, options) => { log.prepare = options; return { seconds, videoURL: 'https://db.test/storage/v1/object/public/video/u/silent-source.mp4', audioURL: 'https://db.test/a.m4a', width, height }; },
      transition: async (step, id, uid, data) => {
        if (step === 'reserve') { log.reserve = data; return { created: true, credits: 1, row: { id, meta: data.meta, result_url: null } }; }
        if (step === 'attach') { log.attach = data; return { row: { id, meta: { ...log.reserve.meta, task_id: data.task_id, status: 'processing' }, result_url: null } }; }
        return { row: { id, meta: {} } };
      },
      submit: async payload => { log.submitted = payload; return { id: 'task_1' }; }
    }
  };
}

test('a 19.6 s video runs on MAGI-2.5 at the usual Henshin Lite price, with the original sound restored afterwards', async () => {
  for (const resolution of ['720p', '1080p']) {
    const { deps: d, log } = deps();
    const price = pricing.quote({ resolution, inputSeconds: 19.6, lite: true });
    const res = await magi.handler(d)(event(body({ resolution, expected_credits: price.displayedCredits })));
    assert.equal(res.statusCode, 201);
    const { prompt, webhook_url: hook, ...p } = log.submitted;
    assert.deepEqual(p, {
      model: 'magi-2.5', duration: 20, resolution: '1080p', aspect_ratio: '9:16', generate_audio: false, content_filter: true, omni_reference_task_type: 'reference',
      image_urls: [URL_IMAGE], video_urls: ['https://db.test/storage/v1/object/public/video/u/silent-source.mp4']
    });
    assert.match(prompt, /in the reference video with the character or characters shown in reference image 1\./);
    assert.doesNotMatch(prompt, /@Video|@Image/);
    assert.match(hook, /\/\.netlify\/functions\/henshin-check\?uid=/);
    assert.ok(log.prepare.maxVideoMB < 50);
    const m = log.reserve.meta;
    assert.equal(log.reserve.provider, 'Hansora Henshin Lite');
    assert.deepEqual([m.source, m.checker, m.henshin_model, m.source_feature, m.finish_video, m.audio_strategy], ['reapi', 'henshin-check', 'lite', 'henshin', true, 'original']);
    assert.equal(m.source_audio_url, 'https://db.test/a.m4a');
    assert.equal(m.refund_amount, price.internalCredits);
    // The price covers the cost: $0.08 per output second and $0.05 per source second.
    assert.ok(price.displayedCredits / 100 > (0.08 + 0.05) * 20 * 1.3);
  }
});

test('the full 30 seconds and every shape are accepted', async () => {
  for (const [width, height, shape] of [[1920, 1080, '16:9'], [1080, 1080, '1:1'], [1080, 1350, '3:4'], [0, 0, '16:9']]) {
    const { deps: d, log } = deps({ seconds: 30, width, height });
    const price = pricing.quote({ resolution: '720p', inputSeconds: 30, lite: true });
    const res = await magi.handler(d)(event(body({ source_video_duration: 30, expected_credits: price.displayedCredits })));
    assert.equal(res.statusCode, 201, res.body);
    assert.deepEqual([log.submitted.duration, log.submitted.aspect_ratio], [30, shape]);
  }
});

test('a changed price or a run that already exists is not started again', async () => {
  const { deps: d, log } = deps();
  const res = await magi.handler(d)(event(body({ expected_credits: 1 })));
  assert.equal(res.statusCode, 409);
  assert.equal(log.submitted, null);
  const again = deps({ existing: { id: 'g1', result_url: null, meta: { status: 'processing', checker: 'henshin-check', run_id: 'run-12345678', task_id: 't0' } } });
  assert.equal((await magi.handler(again.deps)(event(body({ expected_credits: 440 })))).statusCode, 200);
  assert.equal(again.log.submitted, null);
});

test('run-henshin: up to 15 s on Wan 3.0, longer on MAGI-2.5, Kling 4.0 only when MAGI is switched off, full Henshin untouched', async () => {
  const Module = require('node:module'), load = Module._load, calls = [];
  const fake = name => async () => { calls.push(name); return { statusCode: 200 }; };
  let tooLong = false;
  Module._load = function (request, ...rest) {
    if (request.endsWith('lib/reapi/launch.cjs')) return { handler: () => fake('henshin') };
    if (request.endsWith('lib/kling4/launch.cjs')) return { handler: () => fake('kling') };
    if (request.endsWith('henshin-lite-magi.cjs')) return { handler: () => fake('magi') };
    if (request.endsWith('henshin-lite-wan.cjs')) return { fitsWan: b => b.source_video_duration <= 15, handler: () => async () => { calls.push('wan'); if (tooLong) throw Object.assign(Error('x'), { tooLongForWan: true }); return { statusCode: 200 }; } };
    return load.call(this, request, ...rest);
  };
  const file = require.resolve('../../netlify/functions/run-henshin.js');
  delete require.cache[file];
  let run;
  try { run = require(file).handler; } finally { Module._load = load; delete require.cache[file]; }
  const go = async (extra) => { calls.length = 0; await run(event(body(extra))); return calls.join(); };
  assert.equal(await go({ source_video_duration: 10 }), 'wan');
  assert.equal(await go({ source_video_duration: 20 }), 'magi');
  assert.equal(await go({ source_video_duration: 20, henshin_model: 'standard' }), 'henshin');
  tooLong = true;
  assert.equal(await go({ source_video_duration: 15 }), 'wan,magi');
  process.env.HENSHIN_LITE_MAGI = 'off';
  try { assert.equal(await go({ source_video_duration: 20 }), 'kling'); } finally { delete process.env.HENSHIN_LITE_MAGI; }
});
