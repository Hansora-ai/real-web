'use strict';
// Henshin Lite on MAGI-2.5 (reAPI), the only model it uses. 1080p, 4–30 s, priced at a 30% margin on both the new
// video's and the source video's seconds (public/magi25-pricing.js quoteLite). The uploaded video goes to the model as
// it is, with its sound. The same sound is also saved, and the Henshin completion worker puts it on the finished video
// (finish_video). Results are checked by henshin-check → reapi check.
const crypto = require('node:crypto');
const { BASE, KEY, auth, db, json, validate } = require('../henshin/common.cjs');
const { transition, callbackToken } = require('./billing.cjs');
const client = require('./client.cjs');
const { generationId } = require('./launch.cjs');
const { build } = require('./magi25-request.cjs');
const { closestAspect } = require('./background-change-magi.cjs');
const pricing = require('../../public/magi25-pricing.js');
const prompts = require('../henshin/prompts.cjs');

// reAPI takes reference videos up to 50 MB.
const MAX_VIDEO_MB = 48;

// Henshin's built-in instructions refer to "@Video 1" / "@Image 1"; MAGI-2.5 has no @ names, so plain words.
function magiPrompt(body) {
  return prompts.build({ mode: body.mode, imageCount: body.image_urls.length, prompt: body.prompt })
    .replace(/@Video\s+\d+/gi, 'the reference video').replace(/@Image\s+(\d+)/gi, 'reference image $1');
}

function responseFor(row, extra = {}) {
  const m = row.meta;
  return { ok: m.status !== 'failed', submitted: true, already_submitted: true, taskId: m.task_id, checker: m.checker, run_id: m.run_id, row_id: row.id, status: m.status, result_url: row.result_url, debited: m.charged_cost, refunded: !!m.refunded, ...extra };
}

function handler(deps = {}) {
  const d = { auth, db, transition, submit: payload => client.submit(payload), prepareSource: (...args) => require('../henshin/server-media.cjs').prepareSource(...args), ...deps };
  return async event => {
    if (event.httpMethod === 'OPTIONS') return json(204, {});
    if (event.httpMethod !== 'POST') return json(405, { ok: false, error: 'Use POST.' });
    let id, user, reserved, acceptedTask, submissionStarted = false;
    try {
      if (!BASE || !KEY || !process.env.REAPI_API_KEY) throw Object.assign(Error('reAPI service is not configured.'), { status: 503 });
      user = await d.auth(event);
      const body = JSON.parse(event.body || '{}');
      if ((body.uid && body.uid !== user.id) || (body.user_id && body.user_id !== user.id)) throw Object.assign(Error('Account mismatch.'), { status: 403 });
      if (typeof body.run_id !== 'string' || body.run_id.length < 8 || body.run_id.length > 160) throw Error('Invalid run identifier.');
      id = generationId(user.id, body.run_id);
      // The same run never starts twice.
      const existing = (await d.db(`user_generations?user_id=eq.${user.id}&meta->>run_id=eq.${encodeURIComponent(body.run_id)}&select=id,meta,result_url`))?.[0];
      if (existing) return json(200, responseFor(existing));
      validate(body);
      if (body.image_urls.length > 10) throw Error('Henshin Lite accepts up to 10 reference images.');
      // Pages and apps opened before the change still send 720p and the old, higher price: they get 1080p at today's price.
      if (!['720p', '1080p'].includes(body.resolution)) throw Error('Henshin Lite makes 1080p videos.');
      const prepared = await d.prepareSource(body.video_url, { uid: user.id, id: id + '-' + crypto.randomUUID(), keepAudio: body.keep_audio !== false, maxMB: 100, maxVideoMB: MAX_VIDEO_MB, withSound: true });
      const seconds = prepared.seconds;
      const quote = pricing.quoteLite({ inputSeconds: seconds });
      if (!(Number(body.expected_credits) >= quote.displayedCredits)) return json(409, { ok: false, error: 'The verified duration changed the price. Review the updated quote and generate again.', input_seconds: seconds, displayed_credits: quote.displayedCredits });
      const userPrompt = prompts.extra(body.prompt);
      const { payload } = build({
        prompt: magiPrompt(body), duration: quote.duration, resolution: '1080p', aspect_ratio: closestAspect(prepared.width, prepared.height),
        generate_audio: false, reference_video_urls: [prepared.videoURL], reference_image_urls: body.image_urls
      }, 'magi-2-5', { inputSeconds: seconds });
      const meta = {
        source: 'reapi', engine: 'henshin-lite-magi', model: payload.model, model_id: 'magi-2-5', run_id: body.run_id, status: 'pending', checker: 'henshin-check',
        resolution: quote.resolution, duration: payload.duration, aspect_ratio: payload.aspect_ratio, source_video_duration: seconds, charged_duration: quote.duration,
        billed_seconds: quote.billedSeconds, refund_amount: quote.internalCredits, reference_video_urls: payload.video_urls, reference_image_urls: payload.image_urls || [], reference_audio_urls: [],
        source_feature: 'henshin', henshin_model: 'lite', audio_strategy: 'original', mode: body.mode, user_prompt: userPrompt, keep_audio: body.keep_audio !== false,
        video_url: body.video_url, source_audio_url: prepared.audioURL, generate_audio: false, finish_video: true, source_width: prepared.width, source_height: prepared.height
      };
      reserved = await d.transition('reserve', id, user.id, { provider: 'Hansora Henshin Lite', prompt: userPrompt || 'Henshin Lite · ' + body.mode, meta });
      if (!reserved.created) return json(200, responseFor(reserved.row));
      const site = (process.env.DEPLOY_PRIME_URL || process.env.SITE_BASE || process.env.URL || 'https://hansora.co').replace(/\/+$/, '');
      payload.webhook_url = `${site}/.netlify/functions/henshin-check?uid=${encodeURIComponent(user.id)}&run_id=${encodeURIComponent(body.run_id)}&token=${callbackToken(user.id, id)}`;
      submissionStarted = true;
      const task = await d.submit(payload);
      acceptedTask = task.id;
      const saved = await d.transition('attach', id, user.id, { task_id: task.id });
      return json(201, responseFor(saved.row, { already_submitted: false, credits: reserved.credits }));
    } catch (error) {
      if (reserved?.created) {
        if (submissionStarted && !error.rejected) {
          const latest = await d.transition(acceptedTask ? 'attach' : 'uncertain', id, user.id, acceptedTask ? { task_id: acceptedTask } : {}).catch(() => null);
          return json(202, responseFor(latest?.row || reserved.row, { ...(acceptedTask ? { taskId: acceptedTask } : {}), already_submitted: false, submission_uncertain: !latest?.row?.meta?.task_id, message: 'Submission is being confirmed. Check this generation before submitting another request.' }));
        }
        await d.transition('fail', id, user.id, { error: error.message }).catch(() => {});
      }
      return json(error.status || 400, { ok: false, error: error.message });
    }
  };
}

module.exports = { handler, magiPrompt, MAX_VIDEO_MB };
