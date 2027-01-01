'use strict';
// Background Change on MAGI-2 (reAPI), 1080p only. MAGI-2 has no edit mode: it makes a new video from the reference
// video, so the prompt says explicitly to keep the character and change only the background. Same flow as Henshin Lite:
// silent footage is sent, the original soundtrack is saved and put back by the Henshin completion worker
// (finish_video), and results are checked by henshin-check → reapi check. Video Relight: video-relight-magi.cjs.
const crypto = require('node:crypto');
const { BASE, KEY, auth, db, json, validate } = require('../henshin/common.cjs');
const { transition, callbackToken } = require('./billing.cjs');
const client = require('./client.cjs');
const { generationId } = require('./launch.cjs');
const { build, ASPECTS } = require('./magi-request.cjs');

const FEATURE = 'background-change';
const NAME = 'Background Change';

// "Keep the character" is said first and again last: video models follow the start and the end of a prompt most.
function magiPrompt({ prompt, imageCount = 0 }) {
  const images = Array.from({ length: imageCount }, (_, i) => `reference image ${i + 1}`).join(', ');
  return [
    'Keep every person and character from the reference video exactly the same. Only change the background.',
    `New background: ${prompt.trim()}`,
    images ? `Use ${images} only to see what the new background looks like. Never copy people or characters from ${imageCount > 1 ? 'these images' : 'this image'}.` : '',
    'Keep exactly as in the reference video, frame by frame: identity, face, hair, skin, body, clothing, accessories and the objects they hold or touch; every movement, gesture and facial expression; lip and mouth movements on the same frames; position and size in the frame; camera angle, camera movement, framing, cuts and timing.',
    'Do not add, remove, replace or restyle any person. The new background follows the original camera movement and perspective, with natural light, shadows and clean edges around the people.',
    'Most important: the characters, their faces and their lip movements stay unchanged. Only the background is new.'
  ].filter(Boolean).join('\n\n');
}

// MAGI-2 has no automatic shape: the closest supported one to the source video.
function closestAspect(width, height) {
  const ratio = Math.log(width / height);
  if (!Number.isFinite(ratio)) return '16:9';
  const distance = aspect => { const [w, h] = aspect.split(':').map(Number); return Math.abs(ratio - Math.log(w / h)); };
  return ASPECTS.reduce((best, aspect) => distance(aspect) < distance(best) ? aspect : best);
}

// Whole seconds, never shorter than the source; the completion worker trims to the exact source length.
const outputSeconds = seconds => Math.min(30, Math.max(4, Math.ceil(seconds - 1e-7)));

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
      const existing = (await d.db(`user_generations?user_id=eq.${user.id}&meta->>run_id=eq.${encodeURIComponent(body.run_id)}&select=id,meta,result_url`))?.[0];
      if (existing) return json(200, responseFor(existing));
      const claimed = Number(body.source_video_duration);
      if (!Number.isFinite(claimed) || claimed < 4 || claimed > 30.0001) throw Error('Upload a video 4–30 seconds long.');
      if (typeof body.prompt !== 'string' || !body.prompt.trim() || body.prompt.length > 1200) throw Error('Enter a valid editing instruction.');
      // A page opened before the change to MAGI-2 still offers 720p at the old price.
      if (body.resolution !== '1080p') throw Error('Background Change now makes 1080p videos at a lower price. Refresh the page and try again.');
      validate({ ...body, mode: 'edit', source_video_duration: Math.min(30, claimed) });
      if (body.image_urls.length > 10) throw Error('Background Change accepts up to 10 reference images.');
      const prepared = await d.prepareSource(body.video_url, { uid: user.id, id: id + '-' + crypto.randomUUID(), keepAudio: true, maxMB: 100, maxVideoMB: 95 });
      const seconds = prepared.seconds;
      const { payload, quote } = build({
        prompt: magiPrompt({ prompt: body.prompt, imageCount: body.image_urls.length }), duration: outputSeconds(seconds), resolution: '1080p',
        aspect_ratio: closestAspect(prepared.width, prepared.height), generate_audio: false,
        reference_video_urls: [prepared.videoURL], reference_image_urls: body.image_urls
      });
      if (Number(body.expected_credits) !== quote.displayedCredits) return json(409, { ok: false, error: 'The price changed. Refresh the page, review the new price and generate again.', input_seconds: seconds, displayed_credits: quote.displayedCredits });
      const meta = {
        source: 'reapi', engine: 'background-change-magi', model: payload.model, model_id: 'magi-2', run_id: body.run_id, status: 'pending', checker: 'henshin-check',
        resolution: quote.resolution, duration: payload.duration, aspect_ratio: payload.aspect_ratio, source_video_duration: seconds, charged_duration: quote.duration,
        billed_seconds: quote.billedSeconds, refund_amount: quote.internalCredits, reference_video_urls: payload.video_urls, reference_image_urls: payload.image_urls || [], reference_audio_urls: [],
        // The Henshin marker is what its protected audio worker accepts; tool_feature keeps the job in this feature's history.
        source_feature: 'henshin', tool_feature: FEATURE, audio_strategy: 'original', mode: 'edit', user_prompt: body.prompt.trim(), keep_audio: true,
        video_url: body.video_url, source_audio_url: prepared.audioURL, generate_audio: false, finish_video: true, source_width: prepared.width, source_height: prepared.height
      };
      reserved = await d.transition('reserve', id, user.id, { provider: NAME, prompt: body.prompt.trim(), meta });
      if (!reserved.created) return json(200, responseFor(reserved.row));
      const site = (process.env.DEPLOY_PRIME_URL || process.env.SITE_BASE || process.env.URL || 'https://hansora.co').replace(/\/+$/, '');
      payload.webhook_url = `${site}/.netlify/functions/henshin-check?uid=${encodeURIComponent(user.id)}&run_id=${encodeURIComponent(body.run_id)}&token=${callbackToken(user.id, id)}`;
      submissionStarted = true;
      acceptedTask = (await d.submit(payload)).id;
      const saved = await d.transition('attach', id, user.id, { task_id: acceptedTask });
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

module.exports = { handler, magiPrompt, closestAspect, outputSeconds };
